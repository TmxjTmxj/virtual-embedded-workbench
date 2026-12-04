const identifier=/^[a-z0-9][a-z0-9_-]{0,47}$/;
const colorPattern=/^#[0-9a-f]{6}$/i;
const between=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const shortText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
export function pointInOutline([x,y],outline) {
  let inside=false;
  for(let index=0,prev=outline.length-1;index<outline.length;prev=index++) {
    const [ax,ay]=outline[prev],[bx,by]=outline[index];
    const cross=(x-ax)*(by-ay)-(y-ay)*(bx-ax);
    if(Math.abs(cross)<1e-7&&x>=Math.min(ax,bx)&&x<=Math.max(ax,bx)&&y>=Math.min(ay,by)&&y<=Math.max(ay,by))return true;
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}
export function outlineArea(outline) {
  return outline.reduce((total,[x,y],i)=>{
    const [nextX,nextY]=outline[(i+1)%outline.length];
    return total+x*nextY-nextX*y;
  },0)/2;
}

export function normalizeBoardPack(value,lookup) {
  if(value?.format!=='workbench-board'||value.version!==1||typeof value.id!=='string'||
    !value.id.startsWith('custom:')||!identifier.test(value.id.slice(7))||
    !shortText(value.name,60)||!shortText(value.revision,32)||typeof value.base!=='string') {
    throw new Error('板包需要 workbench-board v1、custom: 开头的编号、板名、修订和兼容板型。');
  }
  const base=lookup(value.base);
  const {width,depth,clockHz}=value;
  if(clockHz!==undefined&&(base.renode?.platform!=='f103'||![8_000_000,72_000_000].includes(clockHz))) {
    throw new Error('当前板包时钟配置支持 STM32F103 的 8 MHz 或 72 MHz。');
  }
  if(!between(width,8,200)||!between(depth,8,160)||!colorPattern.test(value.color)) {
    throw new Error('板包尺寸须为 8–200 × 8–160 mm，颜色须为 #RRGGBB。');
  }
  const validPoint=point=>Array.isArray(point)&&point.length===2&&between(point[0],0,width)&&between(point[1],0,depth);
  if(!record(value.pads)||Object.entries(value.pads).some(([pin,point])=>!Object.hasOwn(base.anchors,pin)||!validPoint(point))) {
    throw new Error('板包焊盘须使用兼容板的端点名称，坐标须位于板框内。');
  }
  const pads=Object.fromEntries(Object.entries(value.pads).map(([pin,point])=>[pin,[...point]]));
  if(!Object.hasOwn(pads,base.ground)||!base.pins.some(pin=>Object.hasOwn(pads,pin))) {
    throw new Error('板包至少需要一个 GPIO 和兼容板的 '+base.ground+' 地端。');
  }
  if(new Set(Object.values(pads).map(point=>point.join(','))).size!==Object.keys(pads).length) {
    throw new Error('多个端点使用了同一个焊盘坐标。');
  }
  let outline,holes;
  const connections=[];
  if(value.connections!==undefined) {
    if(!Array.isArray(value.connections)||value.connections.length>Object.keys(pads).length)throw new Error('板内导通组格式无效。');
    const used=new Set();
    for(const group of value.connections) {
      if(!Array.isArray(group)||group.length<2||group.some(pin=>typeof pin!=='string'||!Object.hasOwn(pads,pin))) {
        throw new Error('板内导通组须包含至少两个已映射端点。');
      }
      for(const pin of group) {
        if(used.has(pin))throw new Error('板内导通组重复使用端点 '+pin+'。');
        used.add(pin);
      }
      connections.push([...group]);
    }
  }
  if(value.outline!==undefined) {
    if(!Array.isArray(value.outline)||value.outline.length<3||value.outline.length>800||!value.outline.every(validPoint)) {
      throw new Error('板框须包含 3–800 个板内轮廓顶点。');
    }
    outline=value.outline.map(point=>[...point]);
    if(Math.abs(outlineArea(outline))<.5)throw new Error('板框轮廓面积无效。');
  }
  if(value.holes!==undefined) {
    const boundary=outline??[[0,0],[width,0],[width,depth],[0,depth]];
    if(!Array.isArray(value.holes)||value.holes.length>32||value.holes.some(loop=>!Array.isArray(loop)||
      loop.length<3||loop.length>200||!loop.every(point=>validPoint(point)&&pointInOutline(point,boundary))||
      Math.abs(outlineArea(loop))<.01))throw new Error('板框开孔轮廓须位于外框内。');
    holes=value.holes.map(loop=>loop.map(point=>[...point]));
  }
  if(Object.values(pads).some(point=>outline&&!pointInOutline(point,outline)||holes?.some(loop=>pointInOutline(point,loop)))) {
    throw new Error('映射焊盘须位于板框材料区域内。');
  }
  return {format:'workbench-board',version:1,id:value.id,name:value.name.trim(),revision:value.revision.trim(),base:base.id,
    width,depth,color:value.color.toLowerCase(),pads,...(clockHz!==undefined?{clockHz}:{}),
    ...(outline?{outline}:{}),...(holes?.length?{holes}:{}),
    ...(connections.length?{connections}:{})};
}

export function materializeBoard(data,base) {
  const has=pin=>Object.hasOwn(data.pads,pin);
  const pins=base.pins.filter(has);
  const defaultTraces=[...new Set([...base.defaultTraces.filter(has),...pins])].slice(0,3);
  while(defaultTraces.length<3)defaultTraces.push(defaultTraces[0]);
  const portAvailable=port=>port&&Object.entries(port).every(([key,pin])=>key==='instance'||has(pin));
  const exposedRail=pin=>has(pin)?pin:base.internalNets.find(group=>group.includes(pin))?.find(has);
  const supplies=Object.fromEntries(Object.entries(base.supplies).flatMap(([pin,voltage])=>{
    const endpoint=exposedRail(pin);
    return endpoint?[[endpoint,voltage]]:[];
  }));
  const cat=data.id===catBoardId&&base.renode?.platform==='f103';
  if(cat&&has('5V'))supplies['5V']=5;
  // Internal pull-ups still connect to the MCU rail when its pad is absent.
  const baseSupply=base.logicSupply??'5V';
  const logicSupply=exposedRail(baseSupply)??baseSupply;
  return {...base,id:data.id,name:data.name,shortName:data.name,revision:data.revision,source:undefined,packKey:JSON.stringify(data),
    toolchainBase:base.id,
    ...(cat?{cat,modelVersion:base.modelVersion+1,
      supportedParts:[...base.supportedParts,'rcServo','sh1106','catVoice','catRadio','catBattery','catMic','catSpeaker']}:{}),
    clockHz:data.clockHz??base.clockHz,renode:data.clockHz===undefined?base.renode:{...base.renode,timerHz:data.clockHz},
    anchors:Object.fromEntries(Object.entries(data.pads).map(([pin,[x,z]])=>[pin,[x,6.1,z]])),pins,
    supplies,logicSupply,internalLogicSupply:base.supplies[baseSupply]??base.gpioVoltage,
    gpio:base.gpio&&Object.fromEntries(Object.entries(base.gpio).filter(([pin])=>has(pin))),connectors:undefined,
    internalNets:[...base.internalNets.map(group=>group.filter(has)).filter(group=>group.length>1),...data.connections??[]],
    adcPins:(base.adcPins??[]).filter(has),defaultProbe:has(base.defaultProbe)?base.defaultProbe:pins[0],defaultTraces,
    i2c:cat&&has('PB8')&&has('PB9')?{instance:'软件 I²C',scl:'PB8',sda:'PB9'}:
      portAvailable(base.i2c)?base.i2c:undefined,spi:portAvailable(base.spi)?base.spi:undefined,
    render:{kind:'imported',width:data.width,depth:data.depth,color:data.color,outline:data.outline,holes:data.holes},
    capabilities:[
      {instance:'GPIO',mode:'外部焊盘映射到 '+base.shortName+' 的 GPIO。',status:'experimental'},
      {instance:'固件',mode:'继承 '+base.compileTarget+' 编译与执行。',status:'experimental'},
    ]};
}

export function normalizePartPack(value,lookup) {
  if(value?.format!=='workbench-part'||value.version!==1||typeof value.id!=='string'||
    !value.id.startsWith('custom:')||!identifier.test(value.id.slice(7))||
    !shortText(value.name,60)||typeof value.base!=='string') {
    throw new Error('器件包需要 workbench-part v1、自定义编号、器件名称和行为模型。');
  }
  const base=lookup(value.base);
  if(!base)throw new Error('器件行为模型不存在：'+value.base+'。');
  const color=value.color??'#384d55';
  if(!colorPattern.test(color))throw new Error('器件颜色须为 #RRGGBB。');
  const mark=value.mark??value.name;
  if(!shortText(mark,60))throw new Error('器件丝印无效。');
  const offsets=value.offsets??base.offsets;
  if(!Array.isArray(offsets)||offsets.length!==base.pins.length||offsets[0]!==0||
    offsets.some(offset=>!Number.isInteger(offset)||offset<0||offset>16)) {
    throw new Error('封装孔距须与基础模型的引脚数量匹配，并从 0 开始。');
  }
  const split=base.layout==='dip8'?4:base.layout==='dip16'?8:base.id==='button'?2:offsets.length;
  for(const side of [offsets.slice(0,split),offsets.slice(split)]) {
    if(new Set(side).size!==side.length)throw new Error('封装同一排的引脚不能使用相同孔位。');
  }
  const pinLabels=value.pins??base.pins;
  if(!Array.isArray(pinLabels)||pinLabels.length!==base.pins.length||pinLabels.some(pin=>!shortText(pin,24))) {
    throw new Error('封装引脚名须与基础模型的引脚顺序匹配。');
  }
  const setting=value.value??base.value;
  if(setting!==undefined&&(!base.unit||!between(setting,base.min,base.max)||base.step===1&&!Number.isInteger(setting))) {
    throw new Error('器件初值超出 '+base.label+' 的模型范围。');
  }
  return {format:'workbench-part',version:1,id:value.id,name:value.name.trim(),base:base.id,color:color.toLowerCase(),
    mark:mark.trim(),offsets:[...offsets],pins:pinLabels.map(pin=>pin.trim()),...(setting!==undefined?{value:setting}:{})};
}
import {catBoardId} from './cat-profile.mjs';

