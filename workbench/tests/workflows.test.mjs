import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {anchorsFor,breadAnchors,circuitBoard,hole,partFootprint,validateWires} from '../src/circuit.mjs';
import {getBoard,defaultBoardId,f407BoardId} from '../src/boards.mjs';
import {electricalNetlist,largeAssemblyProject,projectFromScenario,parseProject} from '../src/project-file.mjs';
import {runScenarioSuite} from '../src/scenario-runner.mjs';
import {createRunRecord,captureFrames,retainedRanges} from '../src/run-archive.mjs';
import {revisionOf,applyProposal} from '../src/project-proposal.mjs';
import {buildVcd} from '../src/scope.mjs';

const read=relative=>readFileSync(new URL('../'+relative,import.meta.url),'utf8');
const fixture=(name)=>{
  const source=read('firmware/'+name+'/'+name+'.ino');
  return projectFromScenario(name,source,{source,hex:read('firmware/'+name+'/'+name+'.hex'),origin:'builtin'});
};
const wire=(id,a,b)=>({id,a,b,color:'#607588',lift:10});

test('all legacy project versions migrate to UNO with stable endpoints',()=>{
  const project=fixture('i2cLogger');
  for(const version of [2,3,4,5]) {
    const migrated=parseProject({...project,version,board:undefined});
    assert.equal(migrated.version,6);
    assert.equal(migrated.board,defaultBoardId);
    assert.deepEqual(migrated.wires,project.wires);
    assert.deepEqual(migrated.parts,project.parts);
    assert.equal(migrated.firmware.hex,project.firmware.hex);
  }
  assert.throws(()=>parseProject({...project,board:'unregistered-board'}),/未支持/);
  assert.throws(()=>parseProject({...project,board:f407BoardId}),/不匹配/);
  assert.equal(anchorsFor({...getBoard(),name:'Display title changed'}).D9,getBoard().anchors.D9);
});

test('a second lit LED cannot satisfy the disconnected target LED assertion',()=>{
  const project=fixture('thermal');
  project.parts.push({id:'extra-resistor',kind:'resistor',pins:partFootprint('resistor',hole('G4'),1),value:330},
    {id:'other-led',kind:'greenLed',pins:partFootprint('greenLed',hole('H7'),1)});
  project.wires.push(wire('bridge',hole('D4'),hole('F4')),wire('extra-return','GND-D',hole('F8')));
  const [result]=runScenarioSuite(project,{version:1,cases:[{
    id:'independent-led',durationMs:220,removeWires:['led-ground'],actions:[{type:'temperature',atMs:0,value:32}],
    checks:[{type:'gpio',pin:'D9',atMs:200,value:1},
      ...['led','other-led'].map(partId=>({type:'branchCurrent',partId,unit:'mA',atMs:200,value:9.06,tolerance:.25}))],
  }]});
  assert.deepEqual(result.checks.map(check=>check.passed),[true,false,true]);
  assert.equal(result.checks[1].observation,0);
});

test('structural proposals replay atomically and respect revision and wire locks',async()=>{
  const seed=projectFromScenario('blank','void setup() {}\nvoid loop() {}\n');
  const proposal={version:1,revision:await revisionOf(seed),commands:[
    {type:'part.place',kind:'resistor',id:'series',hole:'BB:A4',direction:1,value:330},
    {type:'part.place',kind:'led',id:'indicator',hole:'BB:B7',direction:1},
    {type:'wire.connect',id:'feed',a:'D9',b:'BB:C4'},
    {type:'wire.connect',id:'return',a:'GND2',b:'BB:C8'},
    {type:'firmware.replace',from:'void setup() {}',to:'void setup() { pinMode(9, OUTPUT); digitalWrite(9, HIGH); }'},
  ]};
  const allowed=['part.place','wire.connect','firmware.replace'];
  const first=await applyProposal(seed,proposal,{allowed});
  const replay=await applyProposal(seed,JSON.parse(JSON.stringify(proposal)),{allowed});
  assert.equal(first.revision,replay.revision);
  assert.deepEqual(first.before,seed);
  assert.equal(first.project.wires.length,2);
  const invalid=structuredClone(proposal);
  invalid.commands[2].a='D99';
  await assert.rejects(applyProposal(seed,invalid,{allowed}),/找不到端点/);
  await assert.rejects(applyProposal(seed,proposal,{allowed,lockedWires:['feed']}),/已锁定/);
  await assert.rejects(applyProposal(first.project,proposal,{allowed}),/修订已过期/);
});

test('job snapshots record firmware provenance and survive project changes',async()=>{
  const project={...fixture('button'),id:'test-project',name:'Archive test'};
  const run=await createRunRecord(project,project.firmware);
  project.wires.pop();
  assert.equal(run.snapshot.wires.length,4);
  assert.equal(run.snapshot.firmware.origin,'builtin');
  assert.equal(run.projectRevision,await revisionOf(run.snapshot));
  captureFrames(run,Array.from({length:1201},(_,ms)=>({
    ms,signals:{D9:1},currents:{led:.009},displays:[],edges:[],i2c:[],serial:'',
  })));
  assert.equal(run.samples[0].ms,1);
  assert.equal(run.discarded.samples,1);
});

test('spliced VCD retains the original job time origin',()=>{
  const vcd=buildVcd(['D9'],[{pin:'D9',ms:120.001,value:0},{pin:'D9',ms:120.002,value:1}]);
  const times=vcd.split('\n').filter(line=>line.startsWith('#')).map(line=>Number(line.slice(1)));
  assert.deepEqual(times,[0,120001000,120002000]);
});

test('current single-breadboard limits can be reproduced before large-scene timing',()=>{
  const parts=[];
  for(const column of 'ABCDEFGHIJ') {
    for(let row=1;row<=15;row+=2) parts.push({id:'led-'+column+row,kind:'led',pins:partFootprint('led',hole(column+row),1)});
  }
  assert.doesNotThrow(()=>validateWires([],'blank',parts.slice(0,48)));
  assert.throws(()=>validateWires([],'blank',parts.slice(0,49)),/48/);
  const ends=Object.keys(breadAnchors);
  const wires=Array.from({length:71},(_,index)=>wire('test-'+index,ends[index*2],ends[index*2+1]));
  assert.doesNotThrow(()=>validateWires(wires.slice(0,70),'blank',[]));
  assert.throws(()=>validateWires(wires,'blank',[]),/接线数据格式/);
});

test('the long fixture validates, round-trips, generates a stable netlist and runs real UNO firmware',()=>{
  const seed=fixture('button');
  assert.equal(Object.hasOwn(seed,'breadboard'),false);
  const project=largeAssemblyProject(seed.source,seed.firmware);
  const copy=parseProject(JSON.parse(JSON.stringify(project)));
  assert.equal(copy.parts.length,100);
  assert.equal(copy.wires.length,200);
  assert.equal(Object.keys(circuitBoard(copy).breadboard.anchors).length,630);
  assert.deepEqual(electricalNetlist(copy),electricalNetlist(project));
  const feed=electricalNetlist(copy).nets.find(net=>net.endpoints.includes('D9'));
  assert.deepEqual(feed.wires,['led-feed']);
  assert.equal(feed.terminals.some(terminal=>terminal.id==='resistor'),true);
  const [result]=runScenarioSuite(copy,{version:1,cases:[{id:'large-button',durationMs:180,
    actions:[{type:'button',partId:'button',atMs:10,durationMs:85}],checks:[
      {type:'branchCurrent',unit:'mA',partId:'led',value:9.06,tolerance:.25,atMs:90},
      {type:'serial',includes:'LED ON',atMs:130},
    ]}]});
  assert.equal(result.passed,true,JSON.stringify(result.checks));
});

test('retention summary reads prior run records without SPI evidence',()=>{
  const empty={samples:[],gpio:[],uart:[],bus:[],inputs:[],discarded:{}};
  assert.deepEqual(retainedRanges(empty).spi,{count:0,discarded:0,firstMs:null,lastMs:null});
});
