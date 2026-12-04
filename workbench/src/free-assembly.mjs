import {partModel} from './parts.mjs';
import {mechanicalPose,placeMechanicalPoint} from './mechanical-assembly.mjs';

export const freeLayoutId='free';
export const freeLayoutLabel='自由装配 · 无面包板';
export const defaultMount={x:0,y:0,z:0,rotation:0};
export const mountAngles=[0,90,180,270];
const idPattern=/^[a-z0-9_-]{1,64}$/i;

export function mountPose(value) {
  if(value?.orientation)return {...mechanicalPose(value),rotation:0};
  if(!value||!Number.isFinite(value.x)||!Number.isFinite(value.y)||!Number.isFinite(value.z)||
    Math.abs(value.x)>400||Math.abs(value.y)>400||Math.abs(value.z)>400||!mountAngles.includes(value.rotation)) {
    throw new Error('装配位置需要 X/Y/Z 为 −400 至 400 mm，平面旋转为 0°、90°、180° 或 270°。');
  }
  return {x:value.x,y:value.y,z:value.z,rotation:value.rotation};
}

export function placePoint([x,y,z],mount) {
  if(mount.orientation)return placeMechanicalPoint([x,y,z],mount);
  const angle=mount.rotation*Math.PI/180;
  return [
    mount.x+x*Math.cos(angle)+z*Math.sin(angle),
    mount.y+y,
    mount.z-x*Math.sin(angle)+z*Math.cos(angle),
  ];
}

export const freeTerminal=(id,pin)=>'P:'+id+':'+(pin+1);
export const partTerminalPattern=/^P:([a-z0-9_-]{1,64}):([1-9][0-9]?)$/i;

export function makeFreePart(id,kind,mount,pack) {
  if(typeof id!=='string'||!idPattern.test(id))throw new Error('器件编号无效。');
  const model=partModel({kind,pack});
  if(!model)throw new Error('器件类型无效。');
  return {id,kind,mount:mountPose(mount),pins:model.pins.map((_,index)=>freeTerminal(id,index)),...(pack?{pack}:{})};
}

export function localTerminals(part) {
  const model=partModel(part);
  const split={dip8:4,dip16:8}[model.layout]??(part.kind==='button'?2:Infinity);
  const spacing=part.kind==='button'?5.08:7.62;
  return Object.fromEntries(model.offsets.map((offset,index)=>[
    part.pins[index],[offset*2.54,6.1,index>=split?spacing:0],
  ]));
}

const layouts=new WeakMap();
const empty=[];
export function freeAssemblyLayout(parts=empty,poses) {
  if(!Array.isArray(parts))throw new Error('自由装配器件须为列表。');
  if(!poses&&layouts.has(parts))return layouts.get(parts);
  if(parts.length>120)throw new Error('自由装配最多放置 120 个器件。');
  const anchors={},fixtures=Object.create(null),ids=new Set();
  for(const part of parts) {
    const tidy=makeFreePart(part?.id,part?.kind,part?.mount,part?.pack);
    if(ids.has(tidy.id)||!Array.isArray(part.pins)||part.pins.length!==tidy.pins.length||
      !tidy.pins.every((terminal,index)=>part.pins[index]===terminal))throw new Error('自由装配器件编号或接线端有误。');
    ids.add(tidy.id);
    const local=localTerminals(tidy);
    const mount=poses?.get(part.id)??tidy.mount;
    fixtures[part.id]={local,mount};
    for(const [terminal,point] of Object.entries(local))anchors[terminal]=placePoint(point,mount);
  }
  const layout={label:freeLayoutLabel,unmounted:true,anchors,fixtures,rows:0,groups:[],maxWires:220,maxParts:120,length:0};
  if(!poses)layouts.set(parts,layout);
  return layout;
}

export function nextPartMount(board,parts) {
  const base=board.mount??defaultMount;
  const occupied=[...parts.map(part=>board.poses?.get(part.id)??part.mount),
    ...(board.mechanical?.models??[]).map(model=>board.poses?.get(model.id)??model.mount)];
  const edge=(board.render.width??60)+14;
  const candidates=[];
  for(let row=0;row<8;row++)for(let level=0;level<4;level++)for(let column=0;column<6;column++) {
    const side=column<3?1:-1;
    const x=base.x+(side===1?edge:-20)+side*(column%3)*31;
    const y=base.y+10+level*26,z=base.z+(row%2?1:-1)*Math.ceil(row/2)*28;
    if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<=400)candidates.push({x,y,z,rotation:0});
  }
  return candidates.find(({x,y,z})=>occupied.every(p=>Math.hypot(p.x-x,p.y-y,p.z-z)>19))??{x:0,y:20,z:0,rotation:0};
}
