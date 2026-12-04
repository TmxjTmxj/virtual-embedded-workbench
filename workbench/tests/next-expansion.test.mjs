import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compile} from '../scripts/compiler.mjs';
import {startF407Live} from '../scripts/f407-live.mjs';
import {decodeBoardPack,getBoard} from '../src/boards.mjs';
import {exportAssemblyPack,mergeAssemblyPack} from '../src/assembly-pack.mjs';
import {buttonProject} from '../src/project-templates.mjs';
import {circuitBoard,topology} from '../src/circuit.mjs';
import {mapKicadBoard,readKicadBoard,suggestPadMap} from '../src/kicad-board.mjs';
import {parseProject} from '../src/project-file.mjs';
import {createRuntime} from '../src/runtime.mjs';
import {Ads1115} from '../src/ads1115.mjs';
import {Bh1750} from '../src/bh1750.mjs';
import {i2cDevices} from '../src/i2c-devices.mjs';

const pico='raspberrypi:pico-rp2040',bluePill='st:stm32f103c8-blue-pill',uno='arduino:avr:uno';
const fixture=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const wire=(id,a,b)=>({id,a,b,color:'#40657c',lift:8});
const blank=(board,extra={})=>parseProject({version:6,board,scenario:'blank',source:'',wires:[],parts:[],...extra});
const arm={skip:!process.env.WORKBENCH_TEST_ARM,timeout:60_000};
const renode={skip:!process.env.WORKBENCH_TEST_ARM||!process.env.WORKBENCH_TEST_RENODE,timeout:60_000};
const arduino={skip:!process.env.WORKBENCH_TEST_ARDUINO,timeout:60_000};

function command(device,bytes,context) {
  assert.equal(device.begin(context),true);
  for(const byte of bytes)assert.equal(device.write(byte,context),true);
  device.end(context);
}
function readWord(device,context) {
  assert.equal(device.begin(context),true);
  return device.read(context)*256+device.read(context);
}

test('ADS1115 waits for conversion, preserves differential sign and resolves strap addresses',()=>{
  const device=new Ads1115();
  const context={ms:0,supply:3.3,pinVoltage:pin=>pin===6?1:pin===7?1.5:0};
  command(device,[1,0x85,0x83],context);
  assert.equal(readWord(device,context)&0x8000,0);
  assert.equal(readWord(device,{...context,ms:9})&0x8000,0x8000);
  command(device,[0],{...context,ms:9});
  assert.equal(readWord(device,{...context,ms:9}),0xe0c0);
  const model=i2cDevices.ads1115;
  for(const [index,strap] of [1,0,3,2].entries())
    assert.equal(model.addressAt(pin=>pin===4?strap:pin),0x48+index);
  assert.equal(model.addressAt(pin=>pin),undefined);
});

test('BH1750 measures low-resolution one-shot and high-resolution mode 2 using virtual time',()=>{
  const device=new Bh1750();
  const context={ms:0,value:500};
  command(device,[0x23],context);
  assert.equal(readWord(device,{...context,ms:15}),0);
  assert.equal(readWord(device,{...context,ms:16}),600);
  assert.equal(readWord(device,{...context,ms:300,value:1000}),600);
  command(device,[0x11],{...context,ms:300});
  assert.equal(readWord(device,{...context,ms:420}),1200);
});

test('assembly copy changes board endpoints and rows atomically and reports collisions',async()=>{
  const source=await fixture('firmware/button/button.ino');
  const pack=exportAssemblyPack(buttonProject(uno,'mini',source));
  const original=blank(pico);
  const routes={D2:'GP2',D9:'GP15',GND1:'GND1',GND2:'GND2'};
  const plan=mergeAssemblyPack(original,JSON.parse(JSON.stringify(pack)),{offset:2,routes});
  assert.equal(plan.parts.length,3);
  assert.equal(plan.wires.length,4);
  assert.ok(plan.parts.some(part=>part.pins.includes('BB:A6')));
  assert.ok(plan.wires.some(item=>item.a==='GP15'&&item.b==='BB:C6'));
  assert.throws(()=>mergeAssemblyPack(original,pack,{offset:6,routes}),/超出/);
  assert.throws(()=>mergeAssemblyPack({...original,...plan},pack,{offset:2,routes}),/占用/);
  assert.throws(()=>mergeAssemblyPack(original,pack,{routes:{...routes,D9:'MISSING'}}),/D9/);
  assert.deepEqual(original.parts,[]);
});

test('KiCad named internal copper persists with exported models and can be excluded',async()=>{
  const doc=await fixture('examples/custom-models/trainer.kicad_pcb');
  const geometry=readKicadBoard(doc.replace('*.Mask") (net 5 "A0")','*.Mask") (net 3 "D9")'));
  const options={id:'custom:copper',name:'Copper',revision:'A',base:uno,
    mapping:suggestPadMap(geometry,uno)+'\nA0=J1.5'};
  const pack=mapKicadBoard(geometry,options);
  assert.deepEqual(pack.connections,[['D9','A0']]);
  const project=blank(pack.id,{boardPack:pack});
  const root=topology([],false,'blank',[],circuitBoard(project));
  assert.equal(root('D9'),root('A0'));
  assert.equal(mapKicadBoard(geometry,{...options,connectCopper:false}).connections,undefined);
});

test('Pico compiles and executes a transferred UNO assembly with measured LED current and UART',arm,async()=>{
  const source=await fixture('firmware/pico/button.c'),original=await fixture('firmware/button/button.ino');
  const {elf}=await compile(source,pico);
  const project=blank(pico,{source});
  const pack=exportAssemblyPack(buttonProject(uno,'mini',original));
  const data=mergeAssemblyPack(project,pack,{routes:{D2:'GP2',D9:'GP15',GND1:'GND1',GND2:'GND2'}});
  const runtime=createRuntime({...project,...data,elf});
  runtime.advance(5);
  assert.match(runtime.frame().serial,/PICO READY/);
  runtime.pulseButton(7,data.parts.find(part=>part.kind==='button').id);
  runtime.advance(4);
  const frame=runtime.frame();
  assert.match(frame.serial,/GP2 LOW LED ON/);
  assert.equal(frame.signals.GP15,1);
  assert.ok(Math.abs(frame.current-.00392749)<1e-7);
  runtime.advance(7);
  assert.equal(runtime.frame().current,0);
});

test('Pico firmware measures a wired divider and BH1750, and reports a disconnected sensor',arm,async()=>{
  const source=await fixture('firmware/pico/i2c-adc.c');
  const {elf}=await compile(source,pico);
  const parts=[
    {id:'light',kind:'bh1750',pins:['BB:A1','BB:A2','BB:A3','BB:A4','BB:A5'],value:500},
    {id:'pull-sda',kind:'resistor',pins:['BB:C1','BB:C4'],value:4700},
    {id:'pull-scl',kind:'resistor',pins:['BB:D3','BB:D6'],value:4700},
    {id:'level',kind:'pot',pins:['BB:F8','BB:F9','BB:F10'],value:50},
  ];
  const wires=[
    wire('power','3V3','BB:B1'),wire('ground','GND1','BB:B2'),wire('sda','GP4','BB:B4'),wire('scl','GP5','BB:B3'),
    wire('addr','BB:C2','BB:B5'),wire('pull-power','BB:E1','BB:C6'),wire('divider-power','BB:D1','BB:G8'),
    wire('divider-ground','GND2','BB:G10'),wire('converter','GP26','BB:G9'),
  ];
  function run(connections) {
    const runtime=createRuntime({...blank(pico,{source,parts,wires:connections}),elf});
    runtime.advance(25);
    return runtime.frame();
  }
  const good=run(wires);
  assert.match(good.serial,/ADC 0800[\s\S]*LUX RAW 0258/);
  assert.ok(good.i2c.some(event=>event.address===0x23&&event.ack));
  const broken=run(wires.filter(item=>item.id!=='ground'));
  assert.match(broken.serial,/I2C NACK 0023/);
  assert.ok(broken.i2c.some(event=>event.address===0x23&&!event.ack));
});

test('a custom Blue Pill layout inherits the Cortex-M3 build and Renode GPIO execution',renode,async()=>{
  const source=(await fixture('firmware/blue-pill/button.c')).replace('INPUT_PIN 0','INPUT_PIN 1')
    .replace('OUTPUT_PIN 0','OUTPUT_PIN 1').replace('INPUT_NAME "PA0"','INPUT_NAME "PA1"');
  const boardPack=decodeBoardPack({format:'workbench-board',version:1,id:'custom:f103-lab',
    name:'F103 Lab',revision:'A',base:bluePill,width:48,depth:22,color:'#345b87',
    pads:{PA1:[2,5],PB1:[7,5],PA9:[12,5],'3V3':[17,5],GND1:[22,5]}});
  const {elf}=await compile(source,boardPack.id,{boardPack});
  const board=getBoard(boardPack.id,boardPack);
  assert.equal(board.renode.platform,'f103');
  const project=blank(board.id,{boardPack,source,firmware:{elf,source,origin:'compiler'}});
  const original=await fixture('firmware/button/button.ino'),pack=exportAssemblyPack(buttonProject(uno,'mini',original));
  // The STM32 template uses an active-high button. Reuse the same physical assembly with a positive feed.
  const routed={...pack,ports:pack.ports.filter(port=>port.pin!=='GND1')};
  routed.ports.push({pin:'SW_POWER'});
  routed.wires=pack.wires.map(item=>item.a==='GND1'?{...item,a:'SW_POWER'}:item);
  const assembled=mergeAssemblyPack(project,routed,{routes:{D2:'PA1',D9:'PB1',GND2:'GND1',SW_POWER:'3V3'}});
  const session=await startF407Live({...project,...assembled});
  try {
    const ready=await session.step({});
    const on=await session.step({buttons:[{partId:assembled.parts.find(part=>part.kind==='button').id,durationMs:5}]});
    const off=await session.step({});
    assert.match(ready.frame.serial,/BLUE PILL READY/);
    assert.match(on.frame.serial,/PA1 HIGH LED ON/);
    assert.equal(on.frame.signals.PB1,1);
    assert.ok(on.frame.current>.003);
    assert.equal(off.frame.current,0);
  } finally {await session.close();}
});

test('compiled Arduino Wire firmware reads a wired ADS1115 at the selected gain and detects an open ADDR',arduino,async()=>{
  const source=[
    '#include <Wire.h>',
    'void setup(){',
    '  Serial.begin(115200); Wire.begin();',
    '  Wire.beginTransmission(0x48); Wire.write(1); Wire.write(0xC5); Wire.write(0x83);',
    '  if(Wire.endTransmission()){ Serial.println(F("ADC NACK")); return; }',
    '  delay(12);',
    '  Wire.beginTransmission(0x48); Wire.write(0); Wire.endTransmission(false);',
    '  if(Wire.requestFrom(0x48,2)==2){ int code=Wire.read()<<8; code|=Wire.read(); Serial.println(code); }',
    '} void loop(){}',
  ].join('\n');
  const firmware=await compile(source,uno);
  const parts=[
    {id:'ads',kind:'ads1115',pins:Array.from({length:10},(_,i)=>'BB:A'+(i+1))},
    {id:'pull-sda',kind:'resistor',pins:['BB:C1','BB:C4'],value:4700},
    {id:'pull-scl',kind:'resistor',pins:['BB:D3','BB:D6'],value:4700},
    {id:'level',kind:'pot',pins:['BB:F8','BB:F9','BB:F10'],value:25},
  ];
  const wires=[
    wire('power','5V','BB:B1'),wire('ground','GND1','BB:B2'),wire('sda','A4','BB:B4'),wire('scl','A5','BB:B3'),
    wire('addr','BB:C2','BB:B5'),wire('pull-power','BB:E1','BB:C6'),wire('divider-power','BB:D1','BB:G8'),
    wire('divider-ground','GND2','BB:G10'),wire('converter','BB:B7','BB:G9'),
  ];
  function run(connections) {
    const runtime=createRuntime({...blank(uno,{source,parts,wires:connections}),hex:firmware.hex});
    runtime.advance(25);
    return runtime.frame();
  }
  // The pot uses 25% from VDD toward ground: 3.75 V. Reverse the rails for 1.25 V.
  [wires[6].b,wires[7].b]=[wires[7].b,wires[6].b];
  const good=run(wires);
  assert.match(good.serial,/20000/);
  assert.ok(good.i2c.some(event=>event.address===0x48&&event.ack));
  const bad=run(wires.filter(item=>item.id!=='addr'));
  assert.match(bad.serial,/ADC NACK/);
  assert.ok(bad.i2c.some(event=>event.address===0x48&&!event.ack));
});
