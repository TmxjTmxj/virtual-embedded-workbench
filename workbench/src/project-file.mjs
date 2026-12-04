import {anchorsFor,circuitBoard,endpointName,hole,initialParts,normalizeParts,partFootprint,scenarios,topology,validateWires} from './circuit.mjs';
import {freeLayoutId,mountPose} from './free-assembly.mjs';
import {normalizeCatMounts} from './cat-motion.mjs';
import {normalizeMechanical} from './mechanical-assembly.mjs';
import {decodeBoardPack,defaultBoardId} from './boards.mjs';
import {decodePartPack,partModel} from './parts.mjs';
import {readHex} from './intel-hex.mjs';
import {normalizeEnvironment} from './environment.mjs';
import {picoImage} from './pico-elf.mjs';

export function projectFromScenario(scenario,source,firmware=null,board=scenarios[scenario]?.board??defaultBoardId,breadboard) {
  breadboard??=scenarios[scenario]?.breadboard;
  return parseProject({version:6,board,scenario,wires:structuredClone(scenarios[scenario]?.wires),
    parts:initialParts(scenario),source,firmware,breadboard});
}

export function largeAssemblyProject(source,firmware) {
  const project=projectFromScenario('button',source,firmware,defaultBoardId,'full');
  const board=circuitBoard(project);
  const baseNode=topology(project.wires,false,project.scenario,project.parts,board);
  const baseContacts=[...project.parts.flatMap(part=>part.pins),...project.wires.flatMap(wire=>[wire.a,wire.b])];
  const activeGroups=new Set(baseContacts.map(baseNode));
  for(let block=18;block<=60&&project.parts.length<100;block+=6) {
    for(const column of 'ABFGH') for(let row=block;row<block+3&&project.parts.length<100;row++) {
      project.parts.push({id:'load-'+project.parts.length,kind:'resistor',value:1000,
        pins:partFootprint('resistor',hole(column+row),1,board.breadboard)});
    }
  }
  const occupied=new Set(project.parts.flatMap(part=>part.pins));
  const free=Object.keys(board.breadboard.anchors).filter(end=>!occupied.has(end)&&!activeGroups.has(baseNode(end)));
  const colors=['#2f7e7b','#936641','#536d9a','#a35b6a'];
  for(let index=0;project.wires.length<200;index+=2) {
    const wire=project.wires.length;
    project.wires.push({id:'jumper-'+wire,a:free[index],b:free[index+1],color:colors[wire%colors.length],lift:6+wire%5});
  }
  return parseProject({...project,name:'装配基准 · 100 件 / 200 线'});
}

export function assemblyManifest(input) {
  const project=parseProject(input);
  const board=circuitBoard(project);
  const terminalParts=new Map(project.parts.flatMap(part=>{
    const model=partModel(part);
    return part.pins.map((pin,index)=>[pin,{component:model.label,label:model.pins[index]}]);
  }));
  const identify=name=>({endpoint:name,...(Object.hasOwn(board.anchors,name)?{component:board.name,label:endpointName(name)}:
    board.breadboard.unmounted||board.nativeCarrier?terminalParts.get(name):{component:'面包板',label:endpointName(name)})});
  const bom=new Map();
  const devices=project.parts.map(part=>{
    const {id,kind,pins,value,pack}=part;
    const model=partModel(part);
    const modelId=pack?.id??kind;
    // Potentiometer position is a setting; it does not change the purchased resistance.
    const setting=Number.isFinite(value)?{value,unit:model.unit}:{};
    const purchaseValue=model.unit&&kind!=='pot'?value:null;
    const key=JSON.stringify([modelId,purchaseValue]);
    if(!bom.has(key)) bom.set(key,{kind:modelId,label:model.label,value:purchaseValue,unit:purchaseValue===null?null:model.unit,quantity:0});
    bom.get(key).quantity++;
    return {id,kind:modelId,label:model.label,...setting,...(part.mount?{mount:part.mount}:{}),
      pins:pins.map((pin,i)=>({number:i+1,signal:model.pins[i],...identify(pin)}))};
  });
  return {version:1,board:board.id,boardRevision:board.revision,template:project.scenario,
    ...(project.breadboard?{breadboard:project.breadboard}:{}),
    ...(project.boardMount?{boardMount:project.boardMount}:{}),...(project.catMounts?{catMounts:project.catMounts}:{}),
    ...(project.mechanical?{mechanical:{...project.mechanical,models:project.mechanical.models.map(({id,name,mount})=>({id,name,mount}))}}:{}),
    bom:[...bom.values()],devices,
    wires:project.wires.map(({id,a,b,color})=>({id,from:identify(a),to:identify(b),color}))};
}

export function electricalNetlist(input) {
  const project=parseProject(input);
  const board=circuitBoard(project);
  const node=topology(project.wires,false,project.scenario,project.parts,board);
  const nets=new Map();
  for(const endpoint of Object.keys(anchorsFor(board))) {
    const root=node(endpoint);
    if(!nets.has(root)) nets.set(root,{id:endpoint,endpoints:[],terminals:[],wires:[]});
    nets.get(root).endpoints.push(endpoint);
  }
  for(const endpoint of Object.keys(board.anchors)) {
    nets.get(node(endpoint)).terminals.push({component:board.shortName,signal:endpoint,endpoint});
  }
  for(const part of project.parts) part.pins.forEach((endpoint,index)=>{
    const model=partModel(part);
    nets.get(node(endpoint)).terminals.push({component:model.label,id:part.id,signal:model.pins[index],endpoint});
  });
  for(const wire of project.wires) nets.get(node(wire.a)).wires.push(wire.id);
  return {version:1,board:board.id,breadboard:project.breadboard??'mini',switchState:'released',nets:[...nets.values()]};
}

export function parseProject(value) {
  if(!value || ![2,3,4,5,6].includes(value.version) || !Object.hasOwn(scenarios,value.scenario) ||
      typeof value.source!=='string' || value.source.length>50000) throw new Error('工程格式无效。');
  if(value.version===6 && typeof value.board!=='string') throw new Error('工程缺少板卡编号。');
  const breadboard=value.version===6?value.breadboard:undefined;
  const boardPack=value.version===6&&value.boardPack!==undefined?decodeBoardPack(value.boardPack):undefined;
  const parts=value.version===2?initialParts(value.scenario):normalizeParts(value.parts).map(part=>
    part?.pack===undefined?part:{...part,pack:decodePartPack(part.pack)});
  const boardMount=breadboard===freeLayoutId&&value.boardMount!==undefined?mountPose(value.boardMount):undefined;
  if(value.mechanical!=null&&breadboard!==freeLayoutId)throw new Error('机械配合适用于自由装配工程。');
  const mechanical=breadboard===freeLayoutId?normalizeMechanical(value.mechanical,parts):undefined;
  const board=circuitBoard({board:value.version===6?value.board:defaultBoardId,boardPack,breadboard,parts,boardMount,mechanical});
  const catMounts=board.nativeCarrier?normalizeCatMounts(value.catMounts):undefined;
  if(value.scenario!=='blank' && board.id!==(scenarios[value.scenario].board??defaultBoardId)) {
    throw new Error('示例与工程板卡不匹配。');
  }
  validateWires(value.wires,value.scenario,parts,board);
  let firmware=null;
  if(value.firmware) {
    const {hex,elf,source,origin}=value.firmware;
    if(typeof source!=='string' || source.length>50000) {
      throw new Error('工程内固件格式无效。');
    }
    if(board.firmwareFormat==='elf') {
      if(typeof elf!=='string'||elf.length>2_700_000||!/^f0VMRg[A-Za-z0-9+/]*={0,2}$/.test(elf)||
        elf.length%4!==0) throw new Error('工程需要 Arm ELF 固件。');
      if(board.pico)picoImage(elf,board.pico);
      firmware={elf,source,origin:['builtin','compiler'].includes(origin)?origin:'elf'};
    } else {
      if(typeof hex!=='string'||hex.length>(board.flashBytes??32768)*3) throw new Error('工程需要 Intel HEX 固件。');
      readHex(hex,board.flashBytes);
      firmware={hex,source,origin:['hex','builtin'].includes(origin)?origin:'compiler'};
    }
  }
  const environment=normalizeEnvironment(value.version>=5?value.environment:undefined,parts);
  const testPlan=value.version===6?value.testPlan:undefined;
  if(testPlan!==undefined&&(!testPlan||testPlan.version!==1||!Array.isArray(testPlan.cases)||
    !testPlan.cases.length||testPlan.cases.length>20||JSON.stringify(testPlan).length>100_000)) {
    throw new Error('工程内验收计划须为版本 1，含 1 至 20 个工况。');
  }
  const identity={};
  if(value.version===6 && value.id!==undefined) {
    if(typeof value.id!=='string'||!/^[\w-]{1,80}$/.test(value.id)) throw new Error('工程编号无效。');
    identity.id=value.id;
  }
  if(typeof value.name==='string' && value.name.trim()) identity.name=value.name.trim().slice(0,80);
  return {version:6,board:board.id,scenario:value.scenario,...identity,
    ...(boardPack?{boardPack}:{}),
    ...(breadboard&&breadboard!=='mini'?{breadboard}:{}),
    ...(boardMount?{boardMount}:{}),
    ...(catMounts?{catMounts}:{}),
    ...(mechanical?{mechanical}:{}),
    wires:value.wires,parts,source:value.source,firmware,environment,
    ...(testPlan?{testPlan}:{})};
}
