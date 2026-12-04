import { parseProject } from './project-file.mjs';
import { circuitBoard,findSupplyConflict,partFootprint } from './circuit.mjs';
import {makeFreePart} from './free-assembly.mjs';

export async function revisionOf(project) {
  const normalized=parseProject(project);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(normalized)));
  return Array.from(new Uint8Array(digest),item=>item.toString(16).padStart(2,'0')).join('');
}

export async function applyProposal(input,proposal,permissions={}) {
  const before=parseProject(input);
  if(proposal?.version!==1||proposal.revision!==await revisionOf(before)) throw new Error('提案对应的工程修订已过期。');
  if(!Array.isArray(proposal.commands)||!proposal.commands.length||proposal.commands.length>20)
    throw new Error('提案须包含 1 至 20 条结构化命令。');
  const draft=structuredClone(before);
  const board=circuitBoard(draft);
  const locks=new Set(permissions.lockedWires??[]);
  const allowed=new Set(permissions.allowed??[]);
  for(const command of proposal.commands) {
    if(!allowed.has(command?.type)) throw new Error('工程未授权执行此命令：'+command?.type);
    switch(command.type) {
      case 'part.place': {
        const {id,kind,hole,direction,value,mount}=command;
        const part=board.breadboard.unmounted?makeFreePart(id,kind,mount):
          {id,kind,pins:partFootprint(kind,hole,direction,board.breadboard)};
        draft.parts.push({...part,...(value===undefined?{}:{value})});
        break;
      }
      case 'wire.connect': {
        const {id,a,b}=command;
        if(locks.has(id)) throw new Error('导线 '+id+' 已锁定。');
        draft.wires.push({id,a,b,color:'#528e87',lift:12});
        break;
      }
      case 'wire.reconnect': {
        const {id,a,b}=command;
        if(locks.has(id)) throw new Error('导线 '+id+' 已锁定。');
        const wire=draft.wires.find(item=>item.id===id);
        if(!wire) throw new Error('导线 '+id+' 不存在。');
        Object.assign(wire,{a,b});
        break;
      }
      case 'firmware.replace': {
        const {from,to}=command;
        if(typeof from!=='string'||typeof to!=='string'||!from.length||from.length>1000||to.length>1000||
          draft.source.split(from).length!==2) throw new Error('固件替换必须匹配唯一的源码片段。');
        if(permissions.sourceChange && !permissions.sourceChange(command))
          throw new Error('固件修改超出了授权的源码范围。');
        draft.source=draft.source.replace(from,()=>to);
        draft.firmware=null;
        break;
      }
      default: throw new Error('未知工程命令：'+command.type);
    }
  }
  const project=parseProject(draft);
  const conflict=findSupplyConflict(project.wires,project.scenario,project.parts,circuitBoard(project));
  if(conflict)throw new Error(conflict);
  return {before,project,revision:await revisionOf(project)};
}
