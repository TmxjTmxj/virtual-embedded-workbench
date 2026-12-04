import {partModel,supportsPart} from './parts.mjs';
import { f407BoardId,getBoard,projectBoard } from './boards.mjs';
import { catalog, normalizeParts, partKinds } from './parts.mjs';
import { nativeCatBoard } from './cat-carrier.mjs';
import { defaultMount,freeAssemblyLayout,freeLayoutId,mountPose,placePoint } from './free-assembly.mjs';
import { assemblyBoard,solveMechanical } from './mechanical-assembly.mjs';
export { catalog, normalizeParts, partKinds };

export const boardAnchors = getBoard().anchors;

export const hole = name => 'BB:' + name;
export const endpointName = name => name.startsWith('BB:') ? name.slice(3) : name;
function makeBreadboard(rows, label, maxParts, maxWires,x=79) {
  const z=5,height=6,width=34.5,length=46.4+(rows-17)*2.54;
  const anchors={}, groups=[];
  for (let row=1;row<=rows;row++) {
    const halves=[[],[]];
    for (let column=0;column<10;column++) {
      const id=hole('ABCDEFGHIJ'[column]+row);
      const side=Number(column>=5);
      anchors[id]=[x+2.88+(row-1)*2.54,height+.1,z+4.55+(column+side)*2.54];
      halves[side].push(id);
    }
    groups.push(...halves);
  }
  return {label,rows,maxParts,maxWires,x,z,height,width,length,anchors,groups};
}

export const breadboards = Object.freeze({
  mini:makeBreadboard(17,'紧凑 · 170 孔',48,70),
  full:makeBreadboard(63,'长型 · 630 孔',120,220),
});
export const breadAnchors=breadboards.mini.anchors;
export function getBreadboard(id='mini') {
  if(!Object.hasOwn(breadboards,id)) throw new Error('未支持的面包板：'+String(id));
  return breadboards[id];
}
const shiftedBreadboards=new WeakMap();
const assembledBoards=new WeakMap();
export function circuitBoard(project) {
  const board=projectBoard(project);
  if(project.breadboard===freeLayoutId) {
    const inputMount=project.boardMount??defaultMount;
    const mechanical=project.mechanical;
    const cached=mechanical&&assembledBoards.get(mechanical);
    if(cached?.inputMount===inputMount&&cached.parts===project.parts&&
      cached.assembly.id===board.id&&cached.assembly.packKey===board.packKey)return cached.assembly;
    const baseMount=project.boardMount?mountPose(project.boardMount):defaultMount;
    const poses=mechanical&&solveMechanical(mechanical,baseMount,project.parts??[]);
    const mount=poses?.get(assemblyBoard)??baseMount;
    const anchors=Object.fromEntries(Object.entries(board.anchors).map(([pin,point])=>[pin,placePoint(point,mount)]));
    const assembly={...board,anchors,localAnchors:board.anchors,mount,breadboard:freeAssemblyLayout(project.parts,poses),
      ...(mechanical?{mechanical,baseMount,poses}:{})};
    if(mechanical)assembledBoards.set(mechanical,{inputMount,parts:project.parts,assembly});
    return assembly;
  }
  if(project.breadboard==='carrier') {
    if(!board.cat||board.revision!=='v1.1 / 2025-02-11')throw new Error('专用载板布局适用于 CAT v1.1。');
    return nativeCatBoard(board);
  }
  const layout=getBreadboard(project.breadboard);
  const x=Math.max(layout.x,Math.ceil((board.render.width??0)+11));
  if(x===layout.x)return {...board,breadboard:layout};
  let variants=shiftedBreadboards.get(layout);
  if(!variants)shiftedBreadboards.set(layout,variants=new Map());
  if(!variants.has(x))variants.set(x,makeBreadboard(layout.rows,layout.label,layout.maxParts,layout.maxWires,x));
  return {...board,breadboard:variants.get(x)};
}
export const anchorsFor = board => ({ ...board.anchors, ...(board.breadboard??breadboards.mini).anchors });
export const anchors = anchorsFor(getBoard());
export const pinNames = getBoard().pins;

const branch = [
  { id: 'led-feed', a: 'D9', b: hole('C4'), color: '#dd8c26', lift: 19 },
  { id: 'led-ground', a: 'GND2', b: hole('C8'), color: '#344b60', lift: 14 },
];
const jumper=(id,a,b,color='#a18b56')=>({id,a,b,color,lift:9});
const sensorCircuit = [
  ['vdd','5V',hole('C8'),'#cc6053'],['rail1',hole('D8'),hole('G5'),'#cc6053'],
  ['rail2',hole('B8'),hole('G6'),'#cc6053'],
  ['therm-vcc',hole('E8'),hole('H15'),'#cc6053'],
  ['gnd','GND1',hole('C2'),'#405967'],['g1',hole('E2'),hole('C3'),'#405967'],
  ['g2',hole('E3'),hole('C4'),'#405967'],['g3',hole('E4'),hole('C5'),'#405967'],
  ['wp',hole('B2'),hole('H4'),'#405967'],['g4',hole('B5'),hole('C12'),'#405967'],
  ['g5',hole('E12'),hole('H12'),'#405967'],['g6',hole('G12'),hole('H13'),'#405967'],
  ['g7',hole('G13'),hole('H14'),'#405967'],
  ['uno-sda','A4',hole('G2'),'#21866f'],['lm75-sda',hole('I2'),hole('C15'),'#21866f'],
  ['uno-scl','A5',hole('G3'),'#387a9d'],['lm75-scl',hole('I3'),hole('C14'),'#387a9d'],
].map(args=>jumper(...args));
export const scenarios = {
  blank: {
    name: '空白 UNO 工程',
    detail: '放置元件并接线，再编译自己的 Arduino C++ 程序。',
    wires: [],
  },
  button: {
    name: '按键控制 LED',
    detail: '按下按钮，固件去抖后切换 LED。断开回路可观察 D9 与 LED 状态分离。',
    wires: [...branch,
      { id: 'button-in', a: 'D2', b: hole('C12'), color: '#edb83d', lift: 12 },
      { id: 'button-ground', a: 'GND1', b: hole('H14'), color: '#557397', lift: 10 }],
  },
  thermal: {
    name: '温度报警器',
    detail: 'LM35 接 A0。达到 30 °C 点亮，降至 28 °C 熄灭。可换线后修改固件。',
    wires: [...branch,
      { id: 'sensor-vcc', a: '5V', b: hole('C12'), color: '#c95645', lift: 14 },
      { id: 'sensor-out', a: 'A0', b: hole('C13'), color: '#77873c', lift: 10 },
      { id: 'sensor-ground', a: 'GND1', b: hole('C14'), color: '#557397', lift: 16 }],
  },
  i2cLogger: {
    name:'I²C 温度记录器',
    detail:'LM75B 与 EEPROM 共用带上拉的总线。可改变温度，再拔掉传感器 SDA 观察 NACK 和串口诊断。',
    wires:sensorCircuit,
  },
  i2cDisplay: {
    name:'I²C 温度显示',
    detail:'LM75B 采温，SSD1306 显示温度条。拔去传感器信号后屏幕显示故障线。',
    wires:[
      ['power','5V','B1'],['power-pulls','C1','C2'],['power-temp','D1','H15'],['power-oled','E1','G6'],
      ['ground','GND1','C12'],['ground-a2','E12','H12'],['ground-a1','G12','H13'],
      ['ground-a0','G13','H14'],['ground-oled','G14','G5'],['ground-sa0','H5','G9'],
      ['sda-host','A4','H8'],['sda-temp','I8','C15'],['sda-pull','G8','C5'],
      ['scl-host','A5','H7'],['scl-temp','G7','C14'],['scl-pull','I7','C4'],
    ].map(([id,a,b])=>jumper(id,/^[A-J]\d+$/.test(a)&&a!=='A4'&&a!=='A5'?hole(a):a,hole(b))),
  },
  spiStorage: {
    name:'SPI 存储 · 25LC256',
    detail:'UNO 经硬件 SPI 读写 25LC256。运行后在串口查看回读结果，断开 MISO 可复验。',
    wires:[
      jumper('chip-select','D10',hole('C5')),jumper('miso','D12',hole('C4')),jumper('mosi','D11',hole('G2')),
      jumper('sck','D13',hole('G3')),jumper('ground','GND1',hole('C2')),jumper('vcc','5V',hole('G5')),
      jumper('hold',hole('H5'),hole('G4')),jumper('wp',hole('I5'),hole('C3')),
    ],
  },
  servoPosition: {
    name:'脉宽控制 · RC 舵机',
    detail:'固件每 20 ms 在 D9 输出一次控制脉冲，依次请求 20% 和 80% 行程。可拔去信号线后复验。',
    wires:[jumper('servo-signal','D9',hole('C9')),jumper('servo-power','5V',hole('C8')),
      jumper('servo-ground','GND1',hole('C7'))],
  },
  dualBusLogger: {
    name:'UNO · I²C 采温与双 SPI 存储',
    detail:'LM75B 经 I²C 采温，两颗 25LC256 由 D10 和 D7 独立片选。验证存储内容或拆一根线观察故障隔离。',
    breadboard:'full',
    wires:[
      ['primary-cs','D10','C5'],['primary-miso','D12','C4'],['primary-mosi','D11','G2'],
      ['primary-sck','D13','G3'],['ground','GND1','C2'],['power','5V','G5'],
      ['primary-hold','H5','G4'],['primary-wp','I5','C3'],
      ['backup-cs','D7','C25'],['backup-miso','B4','C24'],['backup-mosi','H2','G22'],
      ['backup-sck','H3','G23'],['backup-ground','B2','C22'],['backup-power','J5','G25'],
      ['backup-hold','H25','G24'],['backup-wp','I25','C23'],
      ['sensor-sda','A4','C45'],['sensor-scl','A5','C44'],
      ['sensor-ground','A22','C42'],['sensor-power','J25','G45'],
      ['addr-ground','E42','G42'],['addr-ai','H42','G43'],['addr-aj','H43','G44'],
      ['pull-power','J45','D41'],['pull-link','C41','C48'],
    ].map(([id,a,b])=>jumper(id,['D10','D12','D11','D13','D7','A4','A5','5V','GND1'].includes(a)?a:hole(a),hole(b))),
  },
  precisionLogger:{
    name:'UNO · SPI ADC 与 I²C 时钟',
    detail:'MCP3008 采样 CH0，DS3231 将 2022 年末寄存器以虚拟时间推进到 2023 年元旦。',
    breadboard:'full',
    wires:[
      jumper('power','5V',hole('C4')),jumper('ground','GND1',hole('C7')),
      jumper('adc-cs','D10',hole('C20')),jumper('adc-miso','D12',hole('C18')),
      jumper('adc-mosi','D11',hole('C19')),jumper('adc-clock','D13',hole('C17')),
      jumper('adc-power',hole('B4'),hole('C14')),jumper('adc-ref',hole('B14'),hole('C15')),
      jumper('adc-dgnd',hole('B7'),hole('C21')),jumper('adc-agnd',hole('B21'),hole('C16')),
      jumper('divider-power',hole('A4'),hole('J11')),jumper('divider-ground',hole('A7'),hole('J17')),
      jumper('rtc-power',hole('D4'),hole('G31')),jumper('rtc-ground',hole('D7'),hole('G30')),
      jumper('rtc-sda','A4',hole('G32')),jumper('rtc-scl','A5',hole('G33')),
      jumper('pull-sda-link',hole('H32'),hole('C36')),jumper('pull-scl-link',hole('H33'),hole('C37')),
      jumper('pull-power',hole('E4'),hole('C39')),jumper('pull-cross',hole('B39'),hole('C40')),
    ],
  },
  proMiniTiming: {
    board:'arduino:avr:pro-mini-3v3',
    name:'Pro Mini 3.3 V · 延时与模拟采样',
    detail:'8 MHz 固件在 3.3 V 参考下采样分压，并在虚拟时间 40 ms 后驱动外部 LED。',
    wires:[
      jumper('divider-supply','VCC',hole('C2')),jumper('divider-return','GND1',hole('C8')),
      jumper('adc-a0','A0',hole('C5')),
      jumper('led-feed','D9',hole('G5')),jumper('led-ground','GND2',hole('G9')),
    ],
  },
  nanoDivider: {
    board:'arduino:avr:nano',
    name:'Nano Classic · 双通道模拟采样',
    detail:'A6 测量 1:1 分压，A7 测量 5 V 参考端。采样有效时，D9 点亮外接 LED。',
    wires:[
      jumper('divider-supply','5V',hole('C2')),jumper('divider-return','GND1',hole('C8')),
      jumper('adc-a6','A6',hole('C5')),jumper('adc-a7','A7',hole('D2')),
      jumper('led-feed','D9',hole('G5')),jumper('led-ground','GND2',hole('G9')),
    ],
  },
  f407Button: {
    board:f407BoardId,
    name:'F407 · 外部中断与 LED',
    detail:'外部按钮用 3.3 V 触发 PB1 上升沿。EXTI1 固件切换 PE7，并从 USART2 输出日志。',
    wires:[
      jumper('led-feed','PE7',hole('C4')),jumper('led-ground','GND2',hole('C8')),
      jumper('button-in','PB1',hole('C12')),jumper('button-vcc','3V3',hole('H14')),
    ],
  },
  f407Environment: {
    board:f407BoardId,
    name:'F407 · FreeRTOS 环境记录仪',
    detail:'采集任务经队列把 BME280 温度传给显示任务。拔掉传感器 SDA 后，OLED 显示故障线。',
    wires:[
      ['power','3V3','B1'],['power-pulls','C1','C2'],['power-temp','D1','C12'],['power-oled','E1','G6'],
      ['ground','GND1','C13'],['ground-oled','E13','G5'],['ground-sa0','H5','G9'],
      ['sda-host','PB7','H8'],['sda-temp','I8','C15'],['sda-pull','G8','C5'],
      ['scl-host','PB6','H7'],['scl-temp','G7','C14'],['scl-pull','I7','C4'],
    ].map(([id,a,b])=>jumper(id,/^[A-J]\d+$/.test(a)?hole(a):a,hole(b))),
  },
};

export function initialParts(scenario) {
  if (scenario==='blank') return [];
  if(scenario==='precisionLogger') {
    const place=(id,kind,start,value)=>({id,kind,pins:partFootprint(kind,hole(start),1,breadboards.full),
      ...(value===undefined?{}:{value})});
    return [place('adc','mcp3008','F14'),place('rtc','ds3231','J30'),
      place('divider-high','resistor','H11',10000),place('divider-low','resistor','I14',10000),
      place('pull-sda','resistor','A36',4700),place('pull-scl','resistor','A37',4700)];
  }
  if (scenario==='dualBusLogger') {
    const place=(id,kind,start,direction,value)=>({id,kind,
      pins:partFootprint(kind,hole(start),direction,breadboards.full),...(value===undefined?{}:{value})});
    return [place('primary','eeprom25lc256','D5',-1),place('backup','eeprom25lc256','D25',-1),
      place('sensor','lm75b','D45',-1),place('pull-scl','resistor','A41',1,4700),
      place('pull-sda','resistor','B48',-1,4700)];
  }
  if (['nanoDivider','proMiniTiming'].includes(scenario)) return [
    {id:'divider-high',kind:'resistor',pins:partFootprint('resistor',hole('A2'),1),value:10000},
    {id:'divider-low',kind:'resistor',pins:partFootprint('resistor',hole('B5'),1),value:10000},
    {id:'led-resistor',kind:'resistor',pins:partFootprint('resistor',hole('H5'),1),value:330},
    {id:'led',kind:'led',pins:partFootprint('led',hole('J8'),1)},
  ];
  if (scenario==='spiStorage') return [{id:'spi-memory',kind:'eeprom25lc256',pins:partFootprint('eeprom25lc256',hole('D5'),-1)}];
  if (scenario==='servoPosition') return [{id:'servo',kind:'rcServo',pins:partFootprint('rcServo',hole('A7'),1)}];
  if (scenario==='i2cLogger') {
    return [
      {id:'memory',kind:'eeprom24lc256',pins:partFootprint('eeprom24lc256',hole('D5'),-1)},
      {id:'sensor',kind:'lm75b',pins:partFootprint('lm75b',hole('D15'),-1)},
      {id:'pull-sda',kind:'resistor',pins:partFootprint('resistor',hole('H2'),1),value:4700},
      {id:'pull-scl',kind:'resistor',pins:partFootprint('resistor',hole('H3'),1),value:4700},
    ];
  }
  if (scenario==='i2cDisplay') return [
    {id:'sensor',kind:'lm75b',pins:partFootprint('lm75b',hole('D15'),-1)},
    {id:'display',kind:'ssd1306',pins:partFootprint('ssd1306',hole('J5'),1)},
    {id:'pull-scl',kind:'resistor',pins:partFootprint('resistor',hole('A1'),1),value:4700},
    {id:'pull-sda',kind:'resistor',pins:partFootprint('resistor',hole('A2'),1),value:4700},
  ];
  if (scenario==='f407Environment') return [
    {id:'sensor',kind:'bme280',pins:partFootprint('bme280',hole('D12'),1)},
    {id:'display',kind:'ssd1306',pins:partFootprint('ssd1306',hole('J5'),1)},
    {id:'pull-scl',kind:'resistor',pins:partFootprint('resistor',hole('A1'),1),value:4700},
    {id:'pull-sda',kind:'resistor',pins:partFootprint('resistor',hole('A2'),1),value:4700},
  ];
  return normalizeParts({
    led:['B7','B8'].map(hole),resistor:['A4','A7'].map(hole),
    ...(['button','f407Button'].includes(scenario) ? {button:['E12','E14','F12','F14'].map(hole)} :
      {lm35:['A12','A13','A14'].map(hole)}),
  });
}

export function partFootprint(kind, start, direction, layout=breadboards.mini, pack) {
  const match=/^BB:([A-J])([1-9]\d?)$/.exec(start??'');
  if(!match || !Object.hasOwn(partKinds,kind) || ![1,-1].includes(direction)) {
    throw new Error('请选择器件、起始孔与方向。');
  }
  const col=match[1],row=Number(match[2]);
  const model=partModel({kind,pack});
  const dipSize={dip8:8,dip16:16}[model.layout];
  const dip=Boolean(dipSize);
  if (kind==='button' && col!=='E') throw new Error('按钮须从 E 列跨面包板中槽安装。');
  if (dip && col!==(direction===1?'F':'D')) throw new Error('DIP-'+dipSize+' 编号递增时从 F 列放置，编号递减时从 D 列放置。');
  const point=(label,delta)=>hole(label+(row+delta*direction));
  const secondRow=dip?dipSize/2:kind==='button'?2:Infinity;
  const across=dip && direction===1?'D':'F';
  const footprint=model.offsets.map((offset,i)=>point(i>=secondRow?across:col,offset));
  if(footprint.some(name=>!Object.hasOwn(layout.anchors,name))) throw new Error('器件超出面包板边界。');
  return footprint;
}

export function occupiedHoles(scenario, parts=initialParts(scenario)) {
  return normalizeParts(parts).flatMap(part=>part.pins);
}

export function verifyParts(parts,layout=breadboards.mini) {
  const instances=normalizeParts(parts);
  if(instances.length>layout.maxParts) throw new Error('当前面包板最多放置 '+layout.maxParts+' 个器件。');
  const seen=new Set();
  const ids=new Set();
  for(const instance of instances) {
    const {kind,id,pins:footprint,value,pack}=instance??{};
    if(typeof id!=='string' || !/^[a-z0-9_-]{1,64}$/i.test(id) || ids.has(id)) throw new Error('器件编号无效或重复。');
    ids.add(id);
    const fixed=layout.fixtures?.[id];
    const placement=layout.unmounted?Boolean(fixed):layout.fixtures?fixed?.kind===kind&&fixed.pins.every((pin,index)=>pin===footprint?.[index])&&
      fixed.pins.length===footprint?.length:[1,-1].some(direction=>{
        try { return JSON.stringify(partFootprint(kind,footprint[0],direction,layout,pack))===JSON.stringify(footprint); }
        catch { return false; }
      });
    if(!Array.isArray(footprint)||!Object.hasOwn(partKinds,kind)||!placement) throw new Error('器件 '+kind+' 的引脚布局无效。');
    const model=partModel(instance);
    if(model.unit && (!Number.isFinite(value)||value<model.min||value>model.max||model.step===1&&!Number.isInteger(value))) {
      throw new Error(model.label+' 的数值须在 '+model.min+' 至 '+model.max+' '+model.unit+' 之间。');
    }
    for(const socket of footprint) {
      if(seen.has(socket)) throw new Error('器件占用同一个孔 '+endpointName(socket)+'。');
      seen.add(socket);
    }
  }
  return instances;
}

export function validateWires(wires, scenario, parts=initialParts(scenario), board=getBoard()) {
  const layout=board.breadboard??breadboards.mini;
  if (!Object.hasOwn(scenarios, scenario) || !Array.isArray(wires) || wires.length > layout.maxWires) {
    throw new Error('接线数据格式无效。');
  }
  const instances=verifyParts(parts,layout);
  const incompatible=instances.find(part=>!supportsPart(board,catalog[part.kind]));
  if(incompatible)throw new Error(partModel(incompatible).label+' 当前只支持对应执行后端。');
  const terminals = new Set(instances.flatMap(part=>part.pins));
  const ends = new Set(board.nativeCarrier||layout.unmounted?[]:terminals);
  const pairs=new Set();
  const ids = new Set();
  for (const wire of wires) {
    if (!wire || typeof wire.id !== 'string' || !wire.id || wire.id.length > 80 ||
        ids.has(wire.id) || wire.a === wire.b ||
        !/^#[a-f0-9]{6}$/i.test(wire.color) || !Number.isFinite(wire.lift) ||
        wire.lift < 4 || wire.lift > 42) throw new Error('导线编号或几何参数无效。');
    for (const end of [wire.a, wire.b]) {
      if (!Object.hasOwn(board.anchors,end) && !Object.hasOwn(layout.anchors,end)) throw new Error('找不到端点 ' + end + '。');
      if (board.nativeCarrier&&Object.hasOwn(layout.anchors,end)&&!terminals.has(end)) throw new Error('端点 '+end+' 的模块尚未安装。');
      if (!layout.unmounted) {
        if (ends.has(end)) throw new Error('端点 ' + end + ' 已占用。');
        ends.add(end);
      }
    }
    const pair=[wire.a,wire.b].sort().join('\0');
    if(pairs.has(pair))throw new Error('两个端点之间已有导线。');
    pairs.add(pair);
    ids.add(wire.id);
  }
}

export function wiresWithEdits(wires,{removedWires=[],rewired=[]}) {
  if(!removedWires.length&&!rewired.length)return wires;
  const removed=new Set(removedWires);
  const changes=new Map(rewired.map(change=>[change.id,change]));
  return wires.filter(wire=>!removed.has(wire.id)).map(wire=>{
    const change=changes.get(wire.id);
    return change?{...wire,a:change.a??wire.a,b:change.b??wire.b}:wire;
  });
}

export function topology(wires, pressed = false, scenario = 'button', parts=initialParts(scenario), board=getBoard()) {
  const parents = new Map(Object.keys(anchorsFor(board)).map(name => [name, name]));
  const node = end => {
    let parent = end;
    while (parents.get(parent) !== parent) parent = parents.get(parent);
    if(parent!==end&&parent!==undefined) parents.set(end,parent);
    return parent;
  };
  const join = (a, b) => parents.set(node(a), node(b));
  for (const group of [...(board.breadboard??breadboards.mini).groups,...board.internalNets]) {
    for (const end of group.slice(1)) join(group[0], end);
  }
  for(const {id,kind,pins,value} of normalizeParts(parts)) {
    const pairs=catalog[kind].connections?.(value)??[];
    for(const [a,b] of pairs) join(pins[a],pins[b]);
    if(kind!=='button') continue;
    const [a,b,c,d]=pins;
    join(a,b);
    join(c,d);
    if (pressed===true || pressed instanceof Set && pressed.has(id)) join(a,c);
  }
  wires.forEach(({a, b}) => join(a,b));
  return node;
}

export function findSupplyConflict(wires, scenario, parts=initialParts(scenario), board=getBoard()) {
  const switches=normalizeParts(parts).filter(part=>part.kind==='button');
  const rails=Object.keys(board.supplies);
  for (const pressed of [false,...switches.map(part=>new Set([part.id]))]) {
    const node = topology(wires, pressed, scenario, parts,board);
    if (new Set(rails.map(node)).size < rails.length) return '检测到电源轨短接：'+rails.join(' / ')+'。';
  }
  return null;
}
