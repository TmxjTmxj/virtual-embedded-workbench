import {circuitBoard,findSupplyConflict,topology,validateWires} from './circuit.mjs';
import {decodePartPack} from './parts.mjs';
import {freeLayoutId,makeFreePart,partTerminalPattern} from './free-assembly.mjs';
import {assemblyBoard,emptyMechanical,normalizeMechanical} from './mechanical-assembly.mjs';

const holePattern=/^BB:([A-J])([1-9]\d?)$/;
const portPattern=/^[A-Z0-9][A-Z0-9_-]{0,31}$/;
const idPattern=/^[a-z0-9_-]{1,64}$/i;

export function decodeAssemblyPack(value) {
  if(value?.format!=='workbench-assembly'||value.version!==1||typeof value.name!=='string'||
    !value.name.trim()||value.name.length>80||!Array.isArray(value.parts)||!Array.isArray(value.wires)||
    !Array.isArray(value.ports)||value.parts.length>120||value.wires.length>220||value.ports.length>99||
    !value.parts.length&&!value.wires.length&&!value.mechanical?.models?.length)throw new Error('需要含器件、导线或机械零件的装配包。');
  if(value.layout!==undefined&&value.layout!==freeLayoutId)throw new Error('装配包的布局类型无效。');
  const free=value.layout===freeLayoutId;
  const usedPorts=new Set();
  const ports=value.ports.map(port=>{
    if(!port||typeof port.pin!=='string'||!portPattern.test(port.pin)||usedPorts.has(port.pin)||
      port.voltage!==undefined&&(!Number.isFinite(port.voltage)||port.voltage<0||port.voltage>12)) {
      throw new Error('装配包端点声明无效。');
    }
    usedPorts.add(port.pin);
    return {pin:port.pin,...(port.voltage!==undefined?{voltage:port.voltage}:{})};
  });
  const parts=value.parts.map(part=>{
    if(!part||typeof part.kind!=='string'||!idPattern.test(part.id??'')||
      !Array.isArray(part.pins)||!part.pins.length||part.pins.length>24||
      !part.pins.every(pin=>typeof pin==='string'&&(free?partTerminalPattern:holePattern).test(pin))) {
      throw new Error('装配包中的器件端点无效。');
    }
    const pack=part.pack!==undefined?decodePartPack(part.pack):undefined;
    const item=free?makeFreePart(part.id,part.kind,part.mount,pack):
      {id:part.id,kind:part.kind,pins:[...part.pins],...(pack?{pack}:{})};
    if(free&&(item.pins.length!==part.pins.length||!item.pins.every((pin,index)=>pin===part.pins[index]))) {
      throw new Error('自由器件的端子须与器件编号和型号匹配。');
    }
    return {...item,...(part.value!==undefined?{value:part.value}:{})};
  });
  const terminals=new Set(parts.flatMap(part=>part.pins));
  const wires=value.wires.map(wire=>{
    if(!wire||typeof wire.id!=='string'||!wire.id.length||wire.id.length>80||typeof wire.a!=='string'||typeof wire.b!=='string'||
      ![wire.a,wire.b].every(pin=>(free?terminals.has(pin):holePattern.test(pin))||usedPorts.has(pin))||
      !/^#[0-9a-f]{6}$/i.test(wire.color)||!Number.isFinite(wire.lift))throw new Error('装配包中的导线或板端连接无效。');
    const {id,a,b,color,lift}=wire;
    return {id,a,b,color,lift};
  });
  if(new Set(parts.map(part=>part.id)).size!==parts.length||new Set(wires.map(wire=>wire.id)).size!==wires.length) {
    throw new Error('装配包含有重复的器件或导线编号。');
  }
  if(!free&&value.mechanical!=null)throw new Error('机械零件需要自由装配。');
  const mechanical=free?normalizeMechanical(value.mechanical,parts):undefined;
  if(mechanical?.mates.some(mate=>mate.child===assemblyBoard))throw new Error('主板作为从动件的装配请使用完整工程文件。');
  const boardReference=mechanical?.mates.some(mate=>mate.parent===assemblyBoard);
  if(boardReference&&(typeof value.mountBoard!=='string'||!/^[\w:-]{1,80}$/.test(value.mountBoard)))
    throw new Error('装配包缺少安装基准的主板型号。');
  return {format:'workbench-assembly',version:1,name:value.name.trim(),...(free?{layout:freeLayoutId}:{}),parts,wires,ports,
    ...(mechanical?{mechanical}:{}),...(boardReference?{mountBoard:value.mountBoard}:{})};
}

export function exportAssemblyPack(project) {
  const board=circuitBoard(project);
  if(board.nativeCarrier)throw new Error('整套专用载板请使用「导出工程」。');
  const boardNet=topology([],false,'blank',[],board);
  const rails=new Map(Object.entries(board.supplies).map(([pin,value])=>[boardNet(pin),value]));
  const used=[...new Set(project.wires.flatMap(({a,b})=>[a,b]))].filter(pin=>Object.hasOwn(board.anchors,pin)).sort();
  const ports=used.map(pin=>({pin,voltage:rails.get(boardNet(pin))}));
  return decodeAssemblyPack({format:'workbench-assembly',version:1,name:project.name??'未命名装配',
    layout:board.breadboard.unmounted?freeLayoutId:undefined,parts:project.parts,wires:project.wires,ports,
    mechanical:project.mechanical,mountBoard:project.mechanical?.mates.some(mate=>mate.parent===assemblyBoard)?project.board:undefined});
}

export function mergeAssemblyPack(project,input,{offset=0,routes={},newId=()=>crypto.randomUUID()}={}) {
  const pack=decodeAssemblyPack(input);
  const board=circuitBoard(project);
  const free=pack.layout===freeLayoutId;
  if(free!==Boolean(board.breadboard.unmounted)||board.nativeCarrier) {
    throw new Error(free?'请在自由装配工程中导入此装配包。':'请在使用面包板的工程中导入此装配包。');
  }
  if(!Number.isInteger(offset)||offset<-62||offset>62)throw new Error((free?'X 偏移（mm）':'行偏移')+'须为 −62 至 62 的整数。');
  for(const {pin} of pack.ports) {
    if(!Object.hasOwn(routes,pin)||!Object.hasOwn(board.anchors,routes[pin]))throw new Error('请为 '+pin+' 指定目标板端。');
  }
  const remapped=new Map();
  const bodies=new Map([[assemblyBoard,assemblyBoard]]);
  const translate=endpoint=>{
    if(free)return remapped.get(endpoint)??routes[endpoint];
    const hole=holePattern.exec(endpoint);
    if(!hole)return routes[endpoint];
    const row=Number(hole[2])+offset;
    if(row<1||row>board.breadboard.rows)throw new Error('行偏移使 '+endpoint.slice(3)+' 超出面包板。');
    return 'BB:'+hole[1]+row;
  };
  const additions=pack.parts.map(part=>{
    const id=newId();
    bodies.set(part.id,id);
    if(!free)return {...part,id,pins:part.pins.map(translate)};
    const next=makeFreePart(id,part.kind,{...part.mount,x:part.mount.x+offset},part.pack);
    part.pins.forEach((pin,index)=>remapped.set(pin,next.pins[index]));
    return {...part,...next};
  });
  const parts=[...project.parts,...additions];
  const wires=[...project.wires,...pack.wires.map(wire=>({...wire,id:newId(),a:translate(wire.a),b:translate(wire.b)}))];
  let mechanical=project.mechanical;
  if(pack.mechanical) {
    if(pack.mechanical.mates.some(mate=>mate.parent===assemblyBoard)&&pack.mountBoard!==project.board)
      throw new Error('此装配包使用了源主板的安装基准。请选择同型号主板，或从完整工程中重新指定基准。');
    const current=mechanical??emptyMechanical;
    const models=pack.mechanical.models.map(model=>{
      const id=newId();
      bodies.set(model.id,id);
      return {...model,id,mount:{...model.mount,x:model.mount.x+offset}};
    });
    const mates=pack.mechanical.mates.map(mate=>({...mate,id:newId(),parent:bodies.get(mate.parent),child:bodies.get(mate.child),
      ...(mate.servo?{servo:bodies.get(mate.servo)}:{})}));
    const ground=pack.mechanical.ground.filter(id=>id!==assemblyBoard).map(id=>bodies.get(id));
    mechanical=normalizeMechanical({models:[...current.models,...models],mates:[...current.mates,...mates],ground:[...current.ground,...ground]},parts);
  }
  const assembled=circuitBoard({...project,parts,mechanical});
  validateWires(wires,project.scenario,parts,assembled);
  const conflict=findSupplyConflict(wires,project.scenario,parts,assembled);
  if(conflict)throw new Error(conflict);
  return {parts,wires,...(mechanical?{mechanical}:{})};
}
