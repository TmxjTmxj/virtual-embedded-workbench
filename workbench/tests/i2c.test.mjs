import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Eeprom24LC256, LM75B } from '../src/i2c-devices.mjs';
import { assemblyManifest, projectFromScenario } from '../src/project-file.mjs';
import { anchors } from '../src/circuit.mjs';
import { runScenarioSuite } from '../src/scenario-runner.mjs';
import { Uno } from '../src/uno.mjs';

const source=readFileSync(new URL('../firmware/i2cLogger/i2cLogger.ino',import.meta.url),'utf8');
const hex=readFileSync(new URL('../firmware/i2cLogger/i2cLogger.hex',import.meta.url),'utf8');
const project=projectFromScenario('i2cLogger',source,{source,hex});
const suite=JSON.parse(readFileSync(new URL('../examples/i2cLogger/acceptance.json',import.meta.url),'utf8'));

test('24LC256 page write wraps within the page and commits after virtual busy time',()=>{
  const device=new Eeprom24LC256();
  assert.equal(device.begin({ms:0,writing:true}),true);
  for(const byte of [0x00,0x3f,0xab,0xcd]) assert.equal(device.write(byte),true);
  device.end({ms:1,writeProtected:false});
  assert.equal(device.begin({ms:5.99,writing:false}),false);
  assert.equal(device.peek(63),0xff);
  assert.equal(device.begin({ms:6,writing:true}),true);
  assert.equal(device.peek(63),0xab);
  assert.equal(device.peek(0),0xcd);
  assert.equal(device.peek(64),0xff);
  for(const byte of [0,0,0x99]) device.write(byte);
  device.end({ms:7,writeProtected:true});
  assert.equal(device.begin({ms:7,writing:false}),true);
  assert.equal(device.peek(0),0xcd);
});

test('LM75B reports signed eighths and keeps last conversion in shutdown',()=>{
  const sensor=new LM75B();
  sensor.begin({ms:10,temperature:-10.125});
  assert.deepEqual([sensor.read({ms:10}),sensor.read({ms:10})],[0xf5,0xe0]);
  sensor.begin({ms:11,temperature:-10.125});
  sensor.write(1,{ms:11});
  sensor.write(1,{ms:11});
  sensor.begin({ms:11,temperature:30});
  sensor.write(0,{ms:11});
  sensor.begin({ms:210,temperature:30});
  assert.deepEqual([sensor.read({ms:210}),sensor.read({ms:210})],[0xf5,0xe0]);
});

test('real Arduino Wire firmware passes normal and disconnected acceptance scenarios',()=>{
  const [connected,disconnected]=runScenarioSuite(project,suite);
  assert.equal(connected.passed,true);
  assert.equal(disconnected.passed,true);
  assert.match(connected.evidence.uart,/LOG_Q8=204/);
  assert.ok(connected.evidence.i2c.some(event=>event.type==='RESTART'));
  assert.ok(connected.evidence.i2c.some(event=>event.type==='READ'&&event.ack===false));
  assert.ok(!disconnected.evidence.uart.includes('LOG_Q8='));
  assert.equal(connected.evidence.i2c.every((event,index,list)=>!index || event.ms>=list[index-1].ms),true);
  const events=connected.evidence.i2c;
  assert.ok(Math.abs(events[1].ms-events[0].ms-.09)<.015);
});

test('measured negative temperature reaches the raw EEPROM memory',()=>{
  const uno=new Uno(hex,project.wires,project.scenario,project.parts);
  uno.setTemperature(-10.125);
  uno.advance(150);
  assert.match(uno.frame().serial,/LOG_Q8=-81/);
  assert.equal(uno.i2c.peek('memory',32),0xff);
  assert.equal(uno.i2c.peek('memory',33),0xaf);
});

test('unpowered devices and weak pull-ups are reported independently of UART output',()=>{
  const noPower=new Uno(hex,project.wires.filter(wire=>wire.id!=='therm-vcc'),project.scenario,project.parts);
  noPower.advance(100);
  assert.ok(noPower.frame().i2c.some(event=>event.type==='ADDRESS'&&event.reason.includes('供电')));
  const weakPull=new Uno(hex,project.wires,project.scenario,project.parts.filter(part=>part.id!=='pull-scl'));
  weakPull.advance(100);
  assert.ok(weakPull.frame().i2c.some(event=>event.type==='ADDRESS'&&event.reason.includes('SCL')&&!event.ack));
});

test('an incorrect independent EEPROM expectation fails and stale firmware is rejected',()=>{
  const [normal]=structuredClone(suite.cases);
  const memoryByte=normal.checks.find(check=>check.type==='eeprom'&&check.address===33);
  memoryByte.value=255;
  assert.equal(runScenarioSuite(project,{version:1,cases:[normal]})[0].passed,false);
  assert.throws(()=>runScenarioSuite({...project,source:'changed'},suite),/匹配/);
  assert.throws(()=>runScenarioSuite(project,{version:1,cases:[{...normal,removeWires:['unknown']}]}),/格式无效/);
});

test('assembly report preserves signal identities, physical DIP pitch and aggregated quantities',()=>{
  const report=assemblyManifest(project);
  const memory=report.devices.find(device=>device.id==='memory');
  assert.equal(memory.pins[4].signal,'SDA');
  assert.equal(memory.pins[7].signal,'VCC');
  assert.ok(Math.abs(anchors[memory.pins[7].endpoint][2]-anchors[memory.pins[0].endpoint][2]-7.62)<1e-8);
  assert.equal(report.bom.find(item=>item.kind==='resistor'&&item.value===4700).quantity,2);
  assert.equal(report.wires.find(wire=>wire.id==='uno-sda').from.label,'A4');
});
