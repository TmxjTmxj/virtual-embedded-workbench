import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, hole, normalizeParts, partFootprint, validateWires } from '../src/circuit.mjs';
import { solveNetwork, MAX_ANALOG_STEP_US } from '../src/passive-network.mjs';
import { buildVcd } from '../src/scope.mjs';
import { Uno } from '../src/uno.mjs';

const source=new Map([['vcc',5],['gnd',0]]);
const res=(id,a,b,ohms)=>({id,type:'resistor',a,b,ohms});
const diode=(id,a,b,forward)=>({id,type:'diode',a,b,forward});
const near=(actual,expected,tol=1e-6)=>assert.ok(Math.abs(actual-expected)<=tol,actual+' != '+expected);
const artifact=name=>readFileSync(new URL('../firmware/'+name+'/'+name+'.hex',import.meta.url),'utf8');
const part=(id,kind,start,value=catalog[kind].value)=>({id,kind,pins:partFootprint(kind,hole(start),1),value});
const wire=(id,a,b)=>({id,a,b:hole(b),lift:10,color:'#234567'});

test('two resistors solve as a true divider without assigning voltage to a floating island',()=>{
  const result=solveNetwork(source,[res('r1','vcc','mid',10000),res('r2','mid','gnd',10000),
    res('r3','floatA','floatB',100)]);
  near(result.voltages.get('mid'),2.5);
  near(result.currents.r1,.00025);
  assert.equal(result.voltages.has('floatA'),false);
});

test('parallel LED branches have separate currents; reversing one opens its branch',()=>{
  const elements=[res('r1','vcc','redA',330),res('r2','vcc','greenA',680),diode('red','redA','gnd',2)];
  const forward=solveNetwork(source,[...elements,diode('green','greenA','gnd',2)]);
  near(forward.currents.red,3/331);
  near(forward.currents.green,3/681);
  const reverse=solveNetwork(source,[...elements,diode('green','gnd','greenA',2)]);
  assert.equal(reverse.currents.green,0);
  near(reverse.currents.red,forward.currents.red);
});

test('RC charge and discharge follow the independent analytical time constant',()=>{
  const memory=new Map();
  const links=[res('r','vcc','out',10000),{type:'capacitor',id:'c',a:'out',b:'gnd',farads:1e-6}];
  const dt=MAX_ANALOG_STEP_US/1e6;
  let result;
  for(let i=0;i<200;i++) result=solveNetwork(source,links,memory,dt);
  near(result.voltages.get('out'),5*(1-Math.exp(-1)),.006);
  const before=result.voltages.get('out');
  const off=new Map([['vcc',0],['gnd',0]]);
  for(let i=0;i<200;i++) result=solveNetwork(off,links,memory,dt);
  near(result.voltages.get('out'),before*Math.exp(-1),.006);
});

test('potentiometer drives AVR ADC through the actual breadboard connections',()=>{
  const wires=[wire('a','5V','C3'),wire('b','A0','C4'),wire('c','GND1','C5')];
  const uno=new Uno(artifact('thermal'),wires,'blank',[part('p','pot','A3',50)]);
  uno.advance(150);
  let frame=uno.frame();
  near(frame.voltage,2.5);
  assert.match(frame.serial,/ADC=512(?:\D|$)/);
  uno.setPartValue('p',25);
  uno.advance(150);
  frame=uno.frame();
  near(frame.voltage,3.75);
  assert.match(frame.serial,/ADC=768(?:\D|$)/);
});

test('probe snapshots integrate RC through the displayed AVR time',()=>{
  const parts=[part('r','resistor','A1',10000),part('cap','capacitor','B4',1),part('b','button','E8')];
  const wires=[wire('d9','D9','C1'),wire('a0','A0','D4'),wire('gnd1','GND1','C5'),
    wire('d2','D2','C8'),wire('gnd2','GND2','H10')];
  function resetAndPress() {
    const uno=new Uno(artifact('button'),wires,'blank',parts);
    uno.advance(40);
    uno.pulseButton();
    return uno;
  }
  const first=resetAndPress();
  first.advance(40);
  const time=first.frame().edges.find(edge=>edge.pin==='D9'&&edge.value===1).ms;
  const second=resetAndPress();
  second.advance(time+10-second.ms);
  near(second.frame().voltage,5*(1-Math.exp(-1)),.006);
});

test('button instances are independently pressed and released in virtual time',()=>{
  const wires=[wire('d2','D2','C8'),wire('gnd1','GND1','H10'),wire('d3','D3','C13'),
    wire('gnd2','GND2','H15')];
  const uno=new Uno(artifact('button'),wires,'blank',[part('one','button','E8'),part('two','button','E13')]);
  uno.advance(30);
  uno.pulseButton(80,'two');
  uno.advance(40);
  let frame=uno.frame();
  assert.deepEqual(frame.pressedIds,['two']);
  assert.equal(frame.signals.D2,1);
  assert.notEqual(frame.signals.D9,1);
  uno.pulseButton(80,'one');
  uno.advance(40);
  frame=uno.frame();
  assert.equal(frame.signals.D2,0);
  assert.equal(frame.signals.D9,1);
});

test('legacy parts retain IDs and values; new instances reject overlap and invalid values',()=>{
  const parts=normalizeParts({resistor:[hole('A1'),hole('A4')]});
  assert.equal(parts[0].id,'resistor');
  assert.equal(parts[0].value,330);
  assert.doesNotThrow(()=>validateWires([],'blank',[...parts,part('second','resistor','B4',10000)]));
  assert.throws(()=>validateWires([],'blank',[...parts,part('second','resistor','A1',1000)]),/同一个孔/);
  assert.throws(()=>validateWires([],'blank',[part('r','resistor','A1',0)]),/数值/);
});

test('edge export preserves nanosecond time and unknown logic values',()=>{
  const vcd=buildVcd(['D9','D2','D9'],[{pin:'D9',ms:0,value:null},{pin:'D9',ms:.0000625,value:1}]);
  assert.match(vcd,/\$timescale 1ns/);
  assert.match(vcd,/x!\n#63\n1!/);
  assert.equal((vcd.match(/ D9 /g)??[]).length,1);
});
