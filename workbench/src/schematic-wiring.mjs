import { anchorsFor,circuitBoard,endpointName,topology } from './circuit.mjs';

export function physicalTerminal(project,terminal,other,currentWire) {
  const board=circuitBoard(project);
  const wires=project.wires.filter(wire=>wire.id!==currentWire);
  if(board.breadboard.unmounted) {
    if(!Object.hasOwn(anchorsFor(board),terminal))throw new Error('找不到器件端子 '+terminal+'。');
    if(terminal===other)throw new Error('请选择不同的接线端子。');
    const node=topology(wires,false,project.scenario,project.parts,board);
    if(other&&node(terminal)===node(other))throw new Error('两个端点已在同一网络。');
    return terminal;
  }
  const holes=new Set(project.parts.flatMap(part=>part.pins));
  const busy=new Set([...holes,...wires.flatMap(({a,b})=>[a,b])]);
  const socketGroup=board.breadboard.groups.find(group=>group.includes(terminal));
  if(!socketGroup&&!Object.hasOwn(board.anchors,terminal))throw new Error('找不到端点 '+terminal+'。');
  const candidates=holes.has(terminal)?socketGroup:[terminal];
  const free=candidates.find(name=>name!==other&&!busy.has(name));
  if(!free)throw new Error('端点 '+endpointName(terminal)+' 及其可用孔位已占用。');
  if(other) {
    const node=topology(wires,false,project.scenario,project.parts,board);
    if(node(free)===node(other))throw new Error('两个端点已在同一网络。');
  }
  return free;
}
