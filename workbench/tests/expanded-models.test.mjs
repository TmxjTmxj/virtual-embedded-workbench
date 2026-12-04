import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compile} from '../scripts/compiler.mjs';
import {decodeBoardPack,getBoard} from '../src/boards.mjs';
import {decodePartPack} from '../src/parts.mjs';
import {circuitBoard,hole,partFootprint} from '../src/circuit.mjs';
import {readKicadBoard,suggestPadMap,mapKicadBoard} from '../src/kicad-board.mjs';
import {assemblyManifest,electricalNetlist,parseProject} from '../src/project-file.mjs';
import {buttonAssembly,buttonProject} from '../src/project-templates.mjs';
import {createRunRecord} from '../src/run-archive.mjs';
import {createRuntime} from '../src/runtime.mjs';

const fixture=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const json=async path=>JSON.parse(await fixture('examples/custom-models/'+path));
const source=await fixture('firmware/button/button.ino');
const hex=await fixture('firmware/button/button.hex');
const firmware={source,hex,origin:'builtin'};
const wire=(id,a,b)=>({id,a,b,color:'#345f79',lift:9});
const ledAfterPress=project=>{
  const runner=createRuntime({...project,hex:project.firmware.hex});
  runner.advance(8);
  assert.equal(runner.frame().currents.led,0);
  runner.pulseButton(80,'button');
  runner.advance(55);
  return runner.frame();
};

test('imported board and component travel in a saved project and a real firmware run',async()=>{
  const boardPack=decodeBoardPack(await json('trainer.board.json'));
  const pack=decodePartPack(await json('470-ohm.part.json'));
  const project=buttonAssembly({board:boardPack.id,boardPack},source);
  const parts=project.parts.map(part=>part.kind==='resistor'?{...part,value:pack.value,pack}:part);
  const restored=parseProject(JSON.parse(JSON.stringify({...project,parts,firmware})));
  assert.equal(circuitBoard(restored).anchors.D9[0],28.16);
  assert.equal(assemblyManifest(restored).bom.find(part=>part.kind===pack.id).value,470);
  assert.ok(electricalNetlist(restored).nets.some(net=>net.terminals.some(terminal=>terminal.component===pack.name)));
  const record=await createRunRecord(restored,firmware);
  assert.equal(record.target.devices[pack.id],1);
  assert.equal(record.snapshot.boardPack.id,boardPack.id);
  const frame=ledAfterPress(restored);
  assert.match(frame.serial,/LED ON/);
  assert.ok(Math.abs(frame.currents.led-3/471)<1e-8);
  assert.equal(ledAfterPress({...restored,wires:restored.wires.filter(item=>item.id!=='led-ground')}).currents.led,0);
  assert.throws(()=>parseProject({...restored,boardPack:{...boardPack,pads:{...boardPack.pads,D99:[1,4]}}}),/端点名称/);
  assert.throws(()=>parseProject({...restored,parts:parts.map(part=>part.pack?
    {...part,pack:{...pack,offsets:[0,4]}}:part)}),/引脚布局无效/);
});

test('KiCad outline, rotated pads and named nets produce a portable board package',async()=>{
  const document=await fixture('examples/custom-models/trainer.kicad_pcb');
  const geometry=readKicadBoard(document);
  const base='arduino:avr:uno';
  const mapping=suggestPadMap(geometry,base);
  assert.match(mapping,/D9=J1\.3/);
  const args={id:'custom:kicad-test',name:'KiCad test',revision:'A',base,mapping};
  const pack=mapKicadBoard(geometry,args);
  assert.deepEqual(pack.pads.D9,[23.08,7]);
  assert.ok(pack.outline.some(([x,y])=>x===57&&y===39));
  const assembled=buttonAssembly({board:pack.id,boardPack:pack},source);
  assert.ok(ledAfterPress({...assembled,firmware}).currents.led>.009);
  assert.throws(()=>mapKicadBoard(geometry,{...args,mapping:mapping+'\nD9=J1.2'}),/重复/);
  assert.throws(()=>mapKicadBoard(geometry,{...args,mapping:'D9=J1.3'}),/地端/);
  assert.throws(()=>readKicadBoard(document.replace('(end 162 134)','(end 162 135)')),/断口/);
  const rounded=readKicadBoard(document
    .replace('(gr_line (start 162 134) (end 157 139)', '(gr_arc (start 162 134) (mid 160.5355339 137.5355339) (end 157 139)')
    .replace(/\)\s*$/, '(gr_circle (center 110 110) (end 112 110) (layer "Edge.Cuts")))'));
  assert.ok(rounded.outline.length>geometry.outline.length);
  assert.equal(rounded.holes[0].length,36);
  assert.equal(mapKicadBoard(rounded,args).holes.length,1);
});

test('common passive models respect polarity and RC timing in an assembled network',()=>{
  const base={version:6,board:'arduino:avr:uno',scenario:'blank',source,firmware};
  const resistor={id:'r',kind:'resistor',value:1000,pins:['BB:B4','BB:B7']};
  const diode={id:'d',kind:'schottky1n5819',pins:['BB:A1','BB:A4']};
  const wires=[wire('power','5V','BB:C1'),wire('return','GND1','BB:C7')];
  const run=input=>createRuntime({...parseProject({...base,...input}),hex});
  const forward=run({wires,parts:[diode,resistor]}).frame();
  assert.ok(Math.abs(forward.currents.d-4.6/1001)<1e-8);
  const reverse=run({wires,parts:[{...diode,pins:[...diode.pins].reverse()},resistor]}).frame();
  assert.equal(reverse.currents.d,0);
  const capacitor={id:'c',kind:'electrolytic',value:100,pins:['BB:B4','BB:B5']};
  const rc=run({wires:[wires[0],wire('ground','GND1','BB:C5')],
    parts:[{...resistor,pins:['BB:A1','BB:A4']},capacitor]});
  rc.setProbe('BB:C4');
  rc.advance(100);
  assert.ok(Math.abs(rc.frame().voltage-5*(1-Math.exp(-1)))<.015);
});

const install={skip:!process.env.WORKBENCH_TEST_ARDUINO,timeout:90000};
test('new AVR board families compile and operate a wired load with board-specific GPIO',install,async()=>{
  for(const id of ['arduino:avr:pro-mini-5v','arduino:avr:duemilanove','arduino:avr:mega2560']) {
    const mega=id.endsWith('mega2560');
    const sketch=mega?source.replace('LED_PIN = 9','LED_PIN = 22'):source;
    const board=getBoard(id);
    const built=await compile(sketch,board.id);
    const project=buttonProject(board.id,'mini',sketch);
    const wires=project.wires.map(item=>mega&&item.id==='led-feed'?{...item,a:'D22'}:item);
    const assembled=parseProject({...project,wires,firmware:{source:sketch,hex:built.hex}});
    const frame=ledAfterPress(assembled);
    assert.equal(frame.signals[mega?'D22':'D9'],1,board.name);
    assert.match(frame.serial,/LED ON/,board.name);
    assert.ok(frame.currents.led>.009,board.name);
  }
});

test('Mega firmware samples ADC A12 through physical divider wires',install,async()=>{
  const board='arduino:avr:mega2560';
  const sketch='void setup(){Serial.begin(115200); delay(5); Serial.println(analogRead(A12));} void loop(){}';
  const built=await compile(sketch,board);
  const parts=[{id:'r1',kind:'resistor',value:1000,pins:['BB:A1','BB:A4']},
    {id:'r2',kind:'resistor',value:1000,pins:['BB:B4','BB:B7']}];
  const wires=[wire('high','5V','BB:C1'),wire('gpio','A12','BB:C4'),wire('low','GND1','BB:C7')];
  const project=parseProject({version:6,board,scenario:'blank',parts,wires,source:sketch});
  const runner=createRuntime({...project,hex:built.hex});
  runner.advance(25);
  assert.match(runner.frame().serial,/512/);
});

test('real AVR firmware drives 74HC595 through the netlist and detects disconnected clock or power',install,async()=>{
  const sketch=[
    'void setup() {',
    ' for (int pin=3; pin<=7; ++pin) pinMode(pin, OUTPUT);',
    ' digitalWrite(7,HIGH);',
    ' delay(2);',
    ' shiftOut(5,3,MSBFIRST,0xA5);',
    ' digitalWrite(4,HIGH);',
    ' delay(40);',
    ' digitalWrite(6,HIGH);',
    '}',
    'void loop() {}',
  ].join('\n');
  const board='arduino:avr:uno';
  const built=await compile(sketch,board);
  const parts=[
    {id:'shift',kind:'sn74hc595',pins:partFootprint('sn74hc595',hole('F1'),1)},
    {id:'resistor',kind:'resistor',value:470,pins:['BB:A9','BB:A12']},
    {id:'led',kind:'blueLed',pins:['BB:B12','BB:B13']},
  ];
  const wires=[
    wire('power','5V','BB:B1'),wire('clock','D3','BB:B6'),wire('latch','D4','BB:B5'),wire('data','D5','BB:B3'),
    wire('oe','D6','BB:B4'),wire('clear','D7','BB:B7'),wire('ground','GND1','BB:G8'),
    wire('qa','BB:C2','BB:C9'),wire('return','GND2','BB:C13'),
  ];
  const project=parseProject({version:6,board,scenario:'blank',parts,wires,source:sketch});
  const drive=items=>{
    const runner=createRuntime({...project,wires:items,hex:built.hex});
    runner.advance(20);
    const on=runner.frame().currents.led;
    runner.advance(40);
    assert.equal(runner.frame().currents.led,0);
    return on;
  };
  assert.ok(Math.abs(drive(wires)-1.7/471)<1e-8);
  for(const id of ['clock','power'])assert.equal(drive(wires.filter(item=>item.id!==id)),0);
});
