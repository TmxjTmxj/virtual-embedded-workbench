import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchors, hole, partFootprint, scenarios, topology, validateWires } from '../src/circuit.mjs';
import { Uno } from '../src/uno.mjs';

const artifact = name => readFileSync(new URL('../firmware/' + name + '/' + name + '.hex', import.meta.url), 'utf8');
const circuit = (name, wires = scenarios[name].wires, hex = artifact(name)) => new Uno(hex, wires, name);

test('breadboard rows join five sockets and isolate the center trench', () => {
  const getNet = topology([], false, 'thermal');
  assert.equal(getNet(hole('A4')), getNet(hole('E4')));
  assert.notEqual(getNet(hole('E4')), getNet(hole('F4')));
  assert.notEqual(getNet(hole('A4')), getNet(hole('A5')));
});

test('UNO and breadboard endpoints with matching labels remain distinct', () => {
  const getNet = topology(scenarios.button.wires, false, 'button');
  assert.notEqual(getNet('D9'), getNet(hole('D9')));
  assert.notDeepEqual(anchors.D9, anchors[hole('D9')]);
  assert.equal(getNet('D9'), getNet(hole('C4')));
  assert.notEqual(getNet('A4'), getNet(hole('A4')));
});

test('ATmega328P debounces an external press, drives the branch and emits UART', () => {
  const uno = circuit('button');
  uno.advance(50);
  for (const pressed of [true, false, true, false, true]) {
    uno.setButton(pressed);
    uno.advance(1);
  }
  uno.advance(30);
  let frame = uno.frame();
  assert.equal(frame.signals.D2, 0);
  assert.equal(frame.signals.D9, 1);
  assert.ok(frame.current > 0);
  assert.match(frame.serial, /READY button[\s\S]*LED ON/);
  uno.setButton(false);
  uno.advance(33);
  uno.pulseButton();
  uno.advance(80);
  frame = uno.frame();
  assert.equal(frame.signals.D9, 0);
  assert.match(frame.serial, /LED OFF/);
});

test('opening the LED return leaves the MCU high and extinguishes the LED', () => {
  const results = Array.from({ length: 3 }, () => {
    const uno = circuit('button', scenarios.button.wires.filter(wire => wire.id !== 'led-ground'));
    uno.advance(40);
    uno.pulseButton();
    uno.advance(40);
    return uno.frame();
  });
  assert.equal(results[0].signals.D9, 1);
  assert.equal(results[0].current, 0);
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[1], results[2]);
});

test('LM35 drives the ADC; firmware preserves hysteresis and transitions at the threshold samples', () => {
  const uno = circuit('thermal');
  for (const [temperature, expected] of [[25,0],[32,1],[29,1],[26,0],[30,1],[28,0]]) {
    uno.setTemperature(temperature);
    uno.advance(200);
    const frame = uno.frame();
    assert.equal(frame.sensorPowered, true);
    assert.equal(frame.signals.D9, expected);
    assert.equal(Number(frame.current > 0), expected);
    const text = frame.serial.match(/(\d+\.\d) C {2}ADC=/);
    assert.ok(text && Math.abs(Number(text[1]) - temperature) <= 1);
  }
});

test('moving the feed from D9 to D6 exposes the old firmware mismatch', () => {
  const rewired = scenarios.thermal.wires.map(wire => wire.id === 'led-feed' ? { ...wire, a: 'D6' } : wire);
  const uno = circuit('thermal', rewired);
  uno.setTemperature(32);
  uno.advance(200);
  const frame = uno.frame();
  assert.equal(frame.signals.D9, 1);
  assert.equal(frame.current, 0);
});

test('rejects invalid firmware, occupied holes and shorted supplies', () => {
  assert.throws(() => circuit('button', [], ':00000001FE'), /校验失败/);
  const wire = { id: 'extra', a: '5V', b: 'GND1', color: '#123456', lift: 8 };
  assert.throws(() => circuit('button', [wire]), /短接/);
  assert.throws(() => validateWires([{ ...wire, b: hole('A4') }], 'button'), /已占用/);
});

test('a project built from an empty circuit uses user-placed holes for real AVR output',()=>{
  const parts={
    resistor:partFootprint('resistor',hole('A1'),1),
    led:partFootprint('led',hole('B4'),1),
    button:partFootprint('button',hole('E8'),1),
  };
  const make=(id,a,b)=>({id,a,b:hole(b),color:'#123456',lift:8});
  const wires=[make('1','D9','C1'),make('2','GND2','C5'),make('3','D2','C8'),make('4','GND1','H10')];
  const uno=new Uno(artifact('button'),wires,'blank',parts);
  uno.advance(40);
  uno.pulseButton();
  uno.advance(40);
  assert.ok(Math.abs(uno.frame().current-3/331)<1e-9);
  assert.throws(()=>validateWires(wires,'blank',{...parts,led:partFootprint('led',hole('C1'),1)}),/已占用/);
  assert.throws(()=>partFootprint('resistor',hole('A16'),1),/边界/);
});
