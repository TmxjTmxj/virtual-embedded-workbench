import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {boards,getBoard} from '../src/boards.mjs';
import {indexBoards,indexParts} from '../src/model-registry.mjs';
import {catalog} from '../src/parts.mjs';
import {circuitBoard,hole,partFootprint} from '../src/circuit.mjs';
import {projectFromScenario,parseProject} from '../src/project-file.mjs';
import {createRuntime} from '../src/runtime.mjs';
import {runScenarioSuite} from '../src/scenario-runner.mjs';

const fromProject=name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const fixture=async()=>{
  const source=await fromProject('firmware/nanoDivider/nanoDivider.ino');
  const hex=await fromProject('firmware/nanoDivider/nanoDivider.hex');
  return projectFromScenario('nanoDivider',source,{source,hex,origin:'builtin'});
};

test('model packs reject duplicate IDs, unsupported versions and dangling pin mappings',()=>{
  const board=getBoard('arduino:avr:nano');
  assert.throws(()=>indexBoards([board,board]),/ID 重复/);
  assert.throws(()=>indexBoards([{...board,manifestVersion:9}]),/清单版本不受支持/);
  assert.throws(()=>indexBoards([{...board,defaultProbe:'A8'}]),/缺少引脚映射 A8/);
  assert.throws(()=>indexParts([{...catalog.ssd1306,pins:['VCC']}]),/缺少引脚或封装映射/);
  assert.ok(Object.hasOwn(boards,'arduino:avr:mega2560'));
});

test('Nano A6 and A7 are separate ADC-only pads and real Nano firmware responds to a moved trace',async()=>{
  const project=await fixture();
  const saved=parseProject(JSON.parse(JSON.stringify(project)));
  const board=circuitBoard(saved);
  for(const pin of ['A6','A7']) {
    assert.ok(board.adcPins.includes(pin));
    assert.ok(!board.pins.includes(pin));
  }
  const suite=JSON.parse(await fromProject('examples/nano-divider/acceptance.json'));
  for(const result of runScenarioSuite(saved,suite)) {
    assert.ok(result.passed,JSON.stringify(result.checks));
  }
});

test('resistive sensor packs affect the real Nano ADC circuit and respond to wiring failures',async()=>{
  const project=await fixture();
  for(const [kind,value,temperature,expected] of [
    ['ldrGl5528',10,25,2], ['ldrGl5528',100,25,3.63164],
    ['ntc10k',10000,25,2.5], ['ntc10k',10000,85,4.51779],
  ]) {
    const parts=project.parts.map(part=>part.id==='divider-high'?
      {...part,kind,value,pins:partFootprint(kind,hole('A4'),1)}:part);
    const wires=project.wires.map(wire=>wire.id==='divider-supply'?{...wire,b:hole('C4')}:wire);
    const environment={temperature,mode:'manual',points:[],overrides:{}};
    const assemble=connection=>createRuntime({...project,parts,wires:connection,environment,hex:project.firmware.hex});
    const good=assemble(wires);
    assert.ok(Math.abs(good.voltages.get(good.node('A6'))-expected)<.01);
    good.advance(25);
    const expectedAdc=Math.round(expected/5*1024);
    const frame=good.frame();
    if(kind==='ntc10k') {
      const reading=frame.sensors.find(item=>item.id==='divider-high');
      assert.equal(reading.input,temperature);
      assert.ok(Math.abs(reading.resistance-(50000/expected-10000))<5);
    }
    const serial=frame.serial;
    assert.ok(Math.abs(Number(serial.match(/A6=(\d+)/)?.[1])-expectedAdc)<=2,serial);
    const unpowered=assemble(wires.filter(wire=>wire.id!=='divider-supply'));
    assert.equal(unpowered.voltages.get(unpowered.node('A6')),0);
    const disconnected=assemble(wires.filter(wire=>wire.id!=='adc-a6'));
    assert.equal(disconnected.voltages.get(disconnected.node('A6')),undefined);
  }
});

test('mixed AVR example runs I²C with two independently selected SPI targets and replays deterministically',async()=>{
  const source=await fromProject('firmware/dualBusLogger/dualBusLogger.ino');
  const hex=await fromProject('firmware/dualBusLogger/dualBusLogger.hex');
  const project=projectFromScenario('dualBusLogger',source,{hex,source,origin:'builtin'});
  const suite=JSON.parse(await fromProject('examples/dual-bus-logger/acceptance.json'));
  const run=()=>runScenarioSuite(project,suite);
  const baseline=run();
  for(const result of baseline) assert.ok(result.passed,JSON.stringify(result.checks));
  for(let copy=0;copy<2;copy++) assert.deepEqual(run(),baseline);
});
