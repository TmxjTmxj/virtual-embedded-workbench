import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAssemblyPatch,createAssemblyJournal,replayAssemblyJournal } from '../src/assembly-journal.mjs';
import { electricalNetlist,projectFromScenario } from '../src/project-file.mjs';

test('a 50-step assembly journal replays and reverses the same netlist',()=>{
  const project=projectFromScenario('blank','');
  project.id='journal-test';
  project.parts=[{id:'load',kind:'resistor',pins:['BB:A1','BB:A4'],value:330}];
  const workspace=structuredClone(project);
  const log=createAssemblyJournal(workspace);
  let seed=137;
  for(let step=0;step<50;step++) {
    seed=(seed*16807)%2147483647;
    workspace.parts[0].value=400+step+50*(seed%9);
    if(step%5===0)workspace.wires=workspace.wires.length?[]:[{id:'driver',a:'D9',b:'BB:B1',color:'#1d5fa8',lift:9}];
    log.record(workspace,'编辑');
  }
  const journal=log.export();
  assert.equal(journal.steps.length,50);
  const replayed=replayAssemblyJournal(project,journal);
  assert.deepEqual(electricalNetlist(replayed),electricalNetlist(workspace));
  assert.deepEqual(replayed.parts,workspace.parts);
  let assembly={parts:replayed.parts,wires:replayed.wires};
  for(const {patch} of journal.steps.toReversed())assembly=applyAssemblyPatch(assembly,patch,{reverse:true});
  assert.deepEqual(assembly,journal.initial);
  assert.throws(()=>replayAssemblyJournal({...project,id:'another'},journal),/不匹配/);
});
