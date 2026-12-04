import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectFromScenario,parseProject} from '../src/project-file.mjs';
import {breadboards,circuitBoard,findSupplyConflict,hole,partFootprint,topology} from '../src/circuit.mjs';
import {runScenarioSuite} from '../src/scenario-runner.mjs';
import {runF407Suite} from '../scripts/f407-simulation.mjs';
import {nucleoExample} from '../examples/nucleo-f401re/fixture.mjs';

const read=relative=>readFile(new URL('../'+relative,import.meta.url),'utf8');

for(const [scenario,suiteFolder] of [['proMiniTiming','pro-mini'],['precisionLogger','precision-logger']]) {
  test(scenario+' executes compiled firmware with an independent acceptance suite',async()=>{
    const dir='firmware/'+scenario+'/'+scenario;
    const [source,hex,raw]=await Promise.all([read(dir+'.ino'),read(dir+'.hex'),
      read('examples/'+suiteFolder+'/acceptance.json')]);
    const project=projectFromScenario(scenario,source,{source,hex,origin:'builtin'});
    const reopened=parseProject(JSON.parse(JSON.stringify(project)));
    const suite=JSON.parse(raw);
    for(const result of runScenarioSuite(reopened,suite)) {
      assert.ok(result.passed,JSON.stringify(result.checks));
    }
  });
}

test('SPDT and four DIP contacts change network connectivity independently',()=>{
  for(const id of ['arduino:avr:uno','st:nucleo-f401re']) {
    const board=circuitBoard({board:id,breadboard:'full'});
    const spdt={id:'sw',kind:'switchSpdt',pins:partFootprint('switchSpdt',hole('A3'),1,breadboards.full),value:1};
    const dip={id:'dip',kind:'switchDip4',pins:partFootprint('switchDip4',hole('F25'),1,breadboards.full),value:5};
    const route=(parts,wires=[])=>topology(wires,false,'blank',parts,board);
    let node=route([spdt,dip]);
    assert.equal(node(spdt.pins[0]),node(spdt.pins[1]));
    assert.notEqual(node(spdt.pins[0]),node(spdt.pins[2]));
    node=route([{...spdt,value:2},dip]);
    assert.equal(node(spdt.pins[1]),node(spdt.pins[2]));
    assert.notEqual(node(spdt.pins[0]),node(spdt.pins[1]));
    for(let bit=0;bit<4;bit++) assert.equal(node(dip.pins[bit])===node(dip.pins[7-bit]),bit%2===0);
    const wires=[{a:Object.keys(board.supplies)[0],b:hole('C3')},{a:'GND1',b:hole('C4')}];
    assert.match(findSupplyConflict(wires,'blank',[spdt],board),/短接/);
    assert.equal(findSupplyConflict(wires,'blank',[{...spdt,value:2}],board),null);
  }
});

test('Renode NUCLEO maps D2 and D13 to a real STM32F401 ELF and fails on removed input',{
  skip:!process.env.WORKBENCH_TEST_RENODE,timeout:60000,
},async()=>{
  const project=await nucleoExample();
  const roundTrip=parseProject(JSON.parse(JSON.stringify(project)));
  const [correct]=await runF407Suite(roundTrip,roundTrip.testPlan);
  assert.ok(correct.passed,JSON.stringify(correct.checks));
  const broken={...roundTrip,wires:roundTrip.wires.filter(wire=>wire.id!=='button-in')};
  const [fault]=await runF407Suite(broken,roundTrip.testPlan);
  assert.equal(fault.verification,'failed');
  assert.equal(fault.checks[0].observation,0);
  assert.equal(fault.checks[2].observation,0);
});
