import { circuitBoard } from './circuit.mjs';
import { Uno } from './uno.mjs';
import { PicoRuntime } from './pico-runtime.mjs';

export function createRuntime({board,boardPack,breadboard,boardMount,hex,elf,wires,scenario,parts,environment}) {
  const model=circuitBoard({board,boardPack,breadboard,boardMount,parts});
  if (model.engine==='avr8js@0.21.0') return new Uno(hex,wires,scenario,parts,environment,model);
  if(model.pico)return new PicoRuntime({board:model,elf,wires,scenario,parts,environment});
  throw new Error(model.name+' 暂无可用的本地执行器。');
}
