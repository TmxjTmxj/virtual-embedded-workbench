import { circuitBoard,findSupplyConflict } from './circuit.mjs';
import { parseProject } from './project-file.mjs';

const collections=['parts','wires','mechanicalModels','mechanicalMates'];
const properties=['boardMount','catMounts','fixedBodies'];
const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
const assemblyFor=project=>({parts:project.parts,wires:project.wires,boardMount:project.boardMount,catMounts:project.catMounts,
  mechanicalModels:project.mechanical?.models,mechanicalMates:project.mechanical?.mates,fixedBodies:project.mechanical?.ground});
const snapshot=project=>structuredClone(Object.fromEntries(Object.entries(assemblyFor(project)).filter(([,value])=>value!==undefined)));
const target=project=>({board:project.board,breadboard:project.breadboard??'mini',scenario:project.scenario,id:project.id??null});
const indexById=(items=[])=>new Map(items.map((value,index)=>[value.id,{value,index}]));

export function assemblyPatch(before,after) {
  return collections.flatMap(collection=>{
    const old=indexById(before[collection]),next=indexById(after[collection]);
    return [...new Set([...old.keys(),...next.keys()])].flatMap(id=>{
      const from=old.get(id)??null,to=next.get(id)??null;
      return same(from,to)?[]:[{collection,id,from,to}];
    });
  });
}

export function applyAssemblyPatch(state,patch,{reverse=false}={}) {
  if(!Array.isArray(patch)||patch.some(change=>!change||!collections.includes(change.collection)||
    typeof change.id!=='string'||(!change.from&&!change.to)))throw new Error('装配命令格式无效。');
  const result={};
  for(const name of collections) {
    const changes=patch.filter(change=>change.collection===name);
    const checked=indexById(state[name]);
    const ids=new Set(changes.map(change=>change.id));
    if(ids.size!==changes.length)throw new Error('装配命令包含重复对象。');
    const fromKey=reverse?'to':'from',toKey=reverse?'from':'to';
    for(const change of changes) {
      if(!same(checked.get(change.id)??null,change[fromKey]))throw new Error('装配端点或参数发生冲突 '+change.id+'。');
      const next=change[toKey];
      if(next!==null&&(!next||!Number.isInteger(next.index)||next.index<0||next.value?.id!==change.id))
        throw new Error('装配对象位置无效 '+change.id+'。');
    }
    const next=(state[name]??[]).filter(item=>!ids.has(item.id));
    const additions=changes.map(change=>change[toKey]).filter(Boolean).sort((a,b)=>a.index-b.index);
    const positions=new Set();
    for(const entry of additions) {
      if(entry.index>next.length||positions.has(entry.index))throw new Error('装配顺序无效。');
      positions.add(entry.index);
      next.splice(entry.index,0,structuredClone(entry.value));
    }
    if(name==='parts'||name==='wires'||next.length)result[name]=next;
  }
  return result;
}

export function createAssemblyJournal(project) {
  const initial=snapshot(project);
  const journal={version:1,target:target(project),initial,steps:[]};
  let previous=initial;
  return {record(project,command) {
    const current=snapshot(project);
    const patch=assemblyPatch(previous,current);
    const changed=properties.filter(key=>!same(previous[key],current[key]));
    if(patch.length||changed.length)journal.steps.push({command,patch,
      ...Object.fromEntries(changed.map(key=>[key,current[key]??null]))});
    previous=current;
  },get length(){return journal.steps.length;},export(){return structuredClone(journal);}};
}

export function replayAssemblyJournal(input,journal) {
  const project=parseProject(input);
  if(journal?.version!==1||!Object.entries(target(project)).every(([key,value])=>journal.target?.[key]===value)||
    !Array.isArray(journal.steps))
    throw new Error('装配日志与工程目标不匹配。');
  function validated(assembly) {
    const {parts,wires}=assembly??{};
    if(!Array.isArray(parts)||!Array.isArray(wires))throw new Error('装配快照格式无效。');
    const ids=new Set(parts.map(part=>part?.id));
    const overrides=Object.fromEntries(Object.entries(project.environment.overrides).filter(([id])=>ids.has(id)));
    const {boardMount,catMounts,mechanicalModels=[],mechanicalMates=[],fixedBodies}=assembly;
    const mechanical=mechanicalModels.length||mechanicalMates.length||fixedBodies?.length?
      {models:mechanicalModels,mates:mechanicalMates,ground:fixedBodies??[]}:undefined;
    const next=parseProject({...project,parts,wires,boardMount:boardMount??undefined,catMounts:catMounts??undefined,mechanical,
      environment:{...project.environment,overrides}});
    const conflict=findSupplyConflict(next.wires,next.scenario,next.parts,circuitBoard(next));
    if(conflict)throw new Error(conflict);
    return next;
  }
  let state=validated(journal.initial);
  for(const step of journal.steps) {
    const current=assemblyFor(state);
    const poses=Object.fromEntries(properties.map(key=>[key,Object.hasOwn(step,key)?step[key]:current[key]]));
    state=validated({...applyAssemblyPatch(current,step?.patch),...poses});
  }
  return state;
}
