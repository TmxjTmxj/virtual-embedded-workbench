import test from 'node:test';
import assert from 'node:assert/strict';
import { electricalNetlist,projectFromScenario } from '../src/project-file.mjs';
import { physicalTerminal } from '../src/schematic-wiring.mjs';

test('schematic terminal resolves to a free socket and produces the 3D netlist',()=>{
  const project=projectFromScenario('blank','');
  project.parts=[{id:'load',kind:'resistor',pins:['BB:A1','BB:A4'],value:330}];
  const origin=physicalTerminal(project,'D9');
  const destination=physicalTerminal(project,'BB:A1',origin);
  assert.equal(destination,'BB:B1');
  const wire={id:'drive',a:origin,b:destination,color:'#2674c5',lift:12};
  const fromSchematic=electricalNetlist({...project,wires:[wire]});
  const from3D=electricalNetlist({...project,wires:[{...wire,a:'D9',b:'BB:B1'}]});
  assert.deepEqual(fromSchematic,from3D);
  assert.ok(fromSchematic.nets.find(net=>net.id==='D9').terminals.some(terminal=>terminal.id==='load'));
  assert.throws(()=>physicalTerminal({...project,wires:[wire]},'D9'),/已占用/);
  assert.throws(()=>physicalTerminal(project,'BB:A1','BB:B1'),/同一网络/);
});
