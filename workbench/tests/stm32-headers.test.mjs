import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getBoard } from '../src/boards.mjs';
import { circuitBoard,topology } from '../src/circuit.mjs';
import { parseProject } from '../src/project-file.mjs';
import { buttonProject,supportsButtonAssembly } from '../src/project-templates.mjs';
import { compile } from '../scripts/compiler.mjs';
import { startF407Live } from '../scripts/f407-live.mjs';
import { runF407Suite } from '../scripts/f407-simulation.mjs';

const f407='st:stm32f407g-disc1',nucleo='st:nucleo-f401re';
const testSource=await readFile(new URL('../firmware/stm32-headers/button.c',import.meta.url),'utf8');
const live={skip:!process.env.WORKBENCH_TEST_ARM||!process.env.WORKBENCH_TEST_RENODE,timeout:60_000};
const pins=(board,name)=>new Map(board.connectors.find(item=>item.name===name).contacts
  .map(contact=>[contact.number,contact.endpoint]));
const supplyCurrent=.00393;

test('STM32 connector numbers, physical pads and Arduino aliases follow the declared solder bridge routes',()=>{
  const discovery=getBoard(f407),nucleoBoard=getBoard(nucleo);
  assert.equal(new Set(Object.values(discovery.gpio)).size,78);
  assert.equal(new Set(Object.values(nucleoBoard.gpio)).size,46);
  assert.equal(pins(discovery,'P1').get(25),'PE7');
  assert.equal(pins(discovery,'P1').get(44),'PD12');
  assert.equal(pins(discovery,'P2').get(7),null);
  assert.equal(pins(discovery,'P2').get(30),'PD6');
  assert.equal(pins(nucleoBoard,'CN7').get(36),'PC1');
  assert.equal(pins(nucleoBoard,'CN10').get(25),'PB10');
  assert.equal(pins(nucleoBoard,'CN9').get(7),'D6');
  const node=topology([],false,'blank',[],nucleoBoard);
  assert.equal(node('D6'),node('PB10'));
  assert.equal(node('A4'),node('PC1'));
  assert.notEqual(node('A4'),node('D14'));
  assert.equal(node('GND1'),node('AGND'));
  assert.equal(node('3V3'),node('IOREF'));
});

test('an imported F401RE layout can map unrelated GPIO and a non-canonical supply contact',()=>{
  const pack={format:'workbench-board',version:1,id:'custom:f401-carrier',name:'F401 carrier',revision:'1',
    base:nucleo,width:30,depth:22,color:'#2f6060',pads:{GND1:[3,3],IOREF:[7,3],A0:[12,3],PB10:[16,3],D6:[20,3]}};
  const project=parseProject({version:6,board:pack.id,boardPack:pack,scenario:'blank',parts:[],wires:[],source:testSource});
  const board=circuitBoard(project);
  assert.deepEqual(board.gpio,{D6:'PB10',A0:'PA0',PB10:'PB10'});
  assert.deepEqual(board.supplies,{IOREF:3.3,GND1:0});
  assert.equal(board.logicSupply,'IOREF');
  assert.equal(board.connectors,undefined);
  const node=topology([],false,'blank',[],board);
  assert.equal(node('D6'),node('PB10'));
  assert.equal(supportsButtonAssembly(board),false);
});

test('F407 firmware uses PD6 input with pull-up and PA4 open drain in a real Renode session',live,async()=>{
  const source=testSource;
  const project=buttonProject(f407,'mini',source);
  const terminals={'button-in':'PD6','button-ground':'GND1','led-feed':'3V3','led-ground':'PA4'};
  project.wires=project.wires.map(wire=>({...wire,a:terminals[wire.id]}));
  project.firmware={source,...await compile(source,f407),origin:'compiler'};
  const session=await startF407Live(project);
  try {
    await session.step({});
    const {frame:off}=await session.step({probe:'PA4'});
    assert.equal(off.signals.PD6,1);
    assert.equal(off.voltage,3.3);
    assert.equal(off.currents.led,0);
    const {frame:on}=await session.step({probe:'PA4',buttons:[{partId:'button',durationMs:5}]});
    assert.equal(on.signals.PD6,0);
    assert.equal(on.signals.PA4,0);
    assert.equal(on.voltage,0);
    assert.ok(Math.abs(on.currents.led-supplyCurrent)<.00002);
    assert.match(on.serial,/HEADER LED ON/);
    const {frame:released}=await session.step({probe:'PA4'});
    assert.equal(released.signals.PA4,1);
    assert.equal(released.currents.led,0);
  } finally {await session.close();}
});

test('F401RE real firmware reaches external PB10 through its D6 alias and fails the same checks after disconnect',live,async()=>{
  const source='#define TEST_NUCLEO\n'+testSource;
  const project=buttonProject(nucleo,'mini',source);
  const terminals={'button-in':'A0','button-ground':'3V3','led-feed':'PB10','led-ground':'AGND'};
  project.wires=project.wires.map(wire=>({...wire,a:terminals[wire.id]}));
  project.firmware={source,...await compile(source,nucleo),origin:'compiler'};
  const experiment={id:'arduino-morpho',durationMs:20,actions:[{type:'button',partId:'button',atMs:5,durationMs:10}],
    checks:[{type:'gpio',pin:'A0',atMs:10,value:1},{type:'gpio',pin:'PA0',atMs:10,value:1},
      {type:'gpio',pin:'D6',atMs:10,value:1},{type:'gpio',pin:'PB10',atMs:10,value:1},
      {type:'branchCurrent',partId:'led',atMs:10,unit:'mA',value:supplyCurrent*1000,tolerance:.02},
      {type:'serial',atMs:20,includes:'HEADER LED ON'}]};
  const [connected,disconnected]=await runF407Suite(project,{version:1,cases:[
    experiment,{...experiment,id:'morpho-disconnected',removeWires:['led-feed']},
  ]});
  assert.equal(connected.verification,'passed');
  assert.equal(disconnected.verification,'failed');
  assert.equal(disconnected.checks.find(check=>check.type==='branchCurrent').observation,0);
  assert.ok(disconnected.checks.filter(check=>check.type==='gpio').every(check=>check.passed));
});
