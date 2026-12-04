import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {exportAssemblyPack,mergeAssemblyPack} from '../src/assembly-pack.mjs';
import {createAssemblyJournal,replayAssemblyJournal} from '../src/assembly-journal.mjs';
import {anchorsFor,circuitBoard,hole,topology} from '../src/circuit.mjs';
import {freeLayoutId,makeFreePart} from '../src/free-assembly.mjs';
import {parseProject} from '../src/project-file.mjs';
import {createRuntime} from '../src/runtime.mjs';
import {physicalTerminal} from '../src/schematic-wiring.mjs';
import {defaultBoardId} from '../src/boards.mjs';

const hex=readFileSync(new URL('../firmware/button/button.hex',import.meta.url),'utf8');
const wire=(id,a,b)=>({id,a,b,lift:14,color:'#387c86'});
const mounted=(id,kind,x,y,z,rotation=0)=>makeFreePart(id,kind,{x,y,z,rotation});
function project(layout,{parts=[],wires=[],boardMount}={}) {
  return parseProject({version:6,id:'free-test',name:'Free assembly',board:defaultBoardId,breadboard:layout,
    boardMount,scenario:'blank',source:'button',firmware:{hex,source:'button',origin:'builtin'},parts,wires});
}
const led=mounted('free-led','led',95,18,17,90);
const load={...mounted('load','resistor',80,8,12),value:330};
const button=mounted('starter','button',68,0,1);
const wires=[
  wire('feed','D9',load.pins[0]),wire('load',load.pins[1],led.pins[0]),wire('led-gnd',led.pins[1],'GND1'),
  wire('switch-in','D2',button.pins[0]),wire('switch-gnd',button.pins[2],'GND1'),
];

test('free assembly wires directly to mounted device terminals, including shared ground, and runs real firmware',()=>{
  const design=project(freeLayoutId,{parts:[led,load,button],wires});
  const board=circuitBoard(design);
  const anchors=anchorsFor(board);
  assert.equal(Object.hasOwn(anchors,hole('A1')),false);
  assert.deepEqual(anchors[led.pins[0]],[95,24.1,17]);
  assert.ok(Math.abs(anchors[led.pins[1]][2]-14.46)<.001);
  assert.equal(physicalTerminal(design,'GND1'), 'GND1');
  assert.equal(physicalTerminal(design,led.pins[0]),led.pins[0]);
  const getNet=topology(design.wires,false,design.scenario,design.parts,board);
  assert.equal(getNet(led.pins[1]),getNet(button.pins[2]));
  assert.throws(()=>project(freeLayoutId,{parts:design.parts,wires:[...wires,wire('duplicate','GND1',led.pins[1])]}),/已有导线/);
  const driver=createRuntime({...design,hex});
  driver.advance(40);
  driver.pulseButton(80,button.id);
  driver.advance(40);
  const frame=driver.frame();
  assert.equal(frame.signals.D9,1);
  assert.ok(frame.currents[led.id]>.008);
  assert.match(frame.serial,/LED ON/);
});

test('moving a controller and device preserves endpoints, replay, and portable component coordinates',()=>{
  const initial=project(freeLayoutId,{parts:[led,load,button],wires});
  const legacy=project(undefined);
  assert.ok(Object.hasOwn(anchorsFor(circuitBoard(legacy)),hole('A1')));
  const moved=project(freeLayoutId,{
    parts:[{...led,mount:{x:28,y:40,z:32,rotation:180}},load,button],wires,
    boardMount:{x:25,y:55,z:7,rotation:90},
  });
  const before=circuitBoard(initial),after=circuitBoard(moved);
  assert.notDeepEqual(before.anchors.D9,after.anchors.D9);
  const newNode=topology(wires,false,'blank',moved.parts,after);
  assert.equal(newNode('D9'),newNode(load.pins[0]));
  const journal=createAssemblyJournal(initial);
  journal.record(moved,'移动');
  assert.deepEqual(replayAssemblyJournal(initial,journal.export()),moved);
  const pack=exportAssemblyPack(moved);
  let index=0;
  const routes=Object.fromEntries(pack.ports.map(({pin})=>[pin,pin]));
  const merged=mergeAssemblyPack(project(freeLayoutId),pack,{offset:10,routes,newId:()=>String(index++)});
  assert.equal(merged.parts[0].mount.x,38);
  assert.equal(merged.parts[0].mount.y,40);
  assert.ok(merged.wires.some(item=>item.a===merged.parts[0].pins[1]&&item.b==='GND1'));
});
