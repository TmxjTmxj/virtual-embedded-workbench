import test from 'node:test';
import assert from 'node:assert/strict';
import { boards } from '../src/boards.mjs';
import { circuitBoard,topology } from '../src/circuit.mjs';
import { buttonPins,buttonProject } from '../src/project-templates.mjs';

test('button starter resolves all built-in targets on both breadboard sizes',()=>{
  for(const board of Object.values(boards)){
    for(const breadboard of ['mini','full']){
      const project=buttonProject(board.id,breadboard,'source');
      const model=circuitBoard(project);
      const released=topology(project.wires,false,project.scenario,project.parts,model);
      const closed=topology(project.wires,true,project.scenario,project.parts,model);
      const [input,output]=buttonPins(board);
      const reference=board.renode?'3V3':board.ground;
      assert.notEqual(released(input),released(reference),board.id);
      assert.equal(closed(input),closed(reference),board.id);
      const load=project.parts.find(part=>part.kind==='resistor');
      assert.ok(load.pins.some(pin=>released(pin)===released(output)),board.id);
    }
  }
});
