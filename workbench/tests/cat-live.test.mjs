import test from 'node:test';
import assert from 'node:assert/strict';
import {compile} from '../scripts/compiler.mjs';
import {startF407Live} from '../scripts/f407-live.mjs';
import {assemblyManifest,electricalNetlist,parseProject} from '../src/project-file.mjs';
import {makeCatProject} from '../src/cat-project.mjs';
import {carrierReference,catFixtures,catHarness,catMounts,catPad,catSwitch,nativeCatSupply} from '../src/cat-carrier.mjs';
import {readFile} from 'node:fs/promises';
const housing=await readFile(new URL('../assets/cat-body.json',import.meta.url),'utf8').then(JSON.parse,error=>{
  if(error.code==='ENOENT')return null;
  throw error;
});
import {catFlashHex} from '../src/cat-hex.mjs';
import {circuitBoard,topology} from '../src/circuit.mjs';
import {inspectElf} from '../scripts/stm32.mjs';
import {createCatAcceptance} from '../src/cat-acceptance.mjs';
import {makeFreePart} from '../src/free-assembly.mjs';

test('CAT native preset uses PCB socket pads, an independent battery path, and four matching mounting drills',()=>{
  const project=makeCatProject();
  const manifest=assemblyManifest(project);
  const netlist=electricalNetlist(project);
  const board=circuitBoard(project);
  const connect=wires=>topology(wires,false,project.scenario,project.parts,board);
  const node=connect(project.wires);
  assert.equal(project.breadboard,'carrier');
  assert.equal(manifest.devices.length,11);
  assert.equal(project.wires.length,34);
  assert.ok(project.wires.every(wire=>wire.a.startsWith('PCB:')&&!wire.b.startsWith('BB:')));
  assert.deepEqual(catMounts.map(item=>item.at),[[3,3],[3,51],[75,3],[75,51]]);
  assert.ok(catMounts.every(item=>item.drill===1.8));
  for(const {at:[x,z],drill} of housing?catMounts:[]) {
    let cylinderVertices=0;
    for(const {position} of housing.meshes)for(let index=0;index<position.length;index+=3) {
      const radius=Math.hypot(position[index]-x-carrierReference[0],position[index+2]-z-carrierReference[1]);
      if(Math.abs(radius-drill/2)<.04)cylinderVertices++;
    }
    assert.ok(cylinderVertices>=24,'The STEP bore must align with the PCB drill.');
  }
  assert.equal(node(catPad('H11',3)),node('PB11'));
  assert.equal(node(catPad('H11',4)),node('PB10'));
  assert.equal(node(catPad('U8',5)),node('PA10'));
  assert.notEqual(node(catPad('U8',14)),node('PA10'));
  assert.equal(node(catPad('H18',2)),node('PA10'));
  assert.notEqual(node(catPad('U6',1)),node('GND1'));
  assert.equal(node(catPad('U8',8)),node(catPad('MIC',1)));
  assert.equal(node(catPad('U8',18)),node(catPad('SPK',2)));
  assert.deepEqual(nativeCatSupply(node),{battery:true,switched:true,powered:true});
  assert.equal(nativeCatSupply(connect(project.wires.filter(wire=>wire.id!==catSwitch.id))).powered,false);
  assert.equal(nativeCatSupply(connect(project.wires.filter(wire=>wire.id!=='cat-battery-1'))).powered,false);
  assert.equal(manifest.bom.find(item=>item.kind==='rcServo').quantity,5);
  for(const name of ['PA0','PA1','PA2','PA3','PA6','PB8','PB9','PB11']) {
    assert.ok(netlist.nets.some(net=>net.endpoints.includes(name)&&net.terminals.some(item=>item.id)),name);
  }
  const supply=netlist.nets.find(net=>net.endpoints.includes('5V'));
  assert.ok(supply.terminals.some(item=>item.id==='cat-voice'));
  assert.equal(supply.terminals.filter(item=>item.id?.startsWith('cat-servo')).length,5);
  assert.notEqual(node(catFixtures['cat-voice'].pins[2]),node('PA10'));
  const jump=connect([...project.wires.filter(wire=>!wire.id.startsWith('cat-voice-')),...catHarness('cat-voice','jumper')]);
  assert.equal(jump(catFixtures['cat-voice'].pins[2]),jump('PA10'));
});

const running={skip:!process.env.WORKBENCH_TEST_CAT,timeout:195_000};
test('CAT firmware exports identical Flash bytes to HEX and checks actual v1.1 voice, OLED, PWM and power routes',running,async()=>{
  const project=makeCatProject();
  const image=await compile('',project.board,{boardPack:project.boardPack});
  const elf=Buffer.from(image.elf,'base64');
  const hex=catFlashHex(elf);
  const hexBytes=new Map();
  let segment=0;
  for(const line of hex.trim().split(/\r?\n/)) {
    const bytes=Buffer.from(line.slice(1),'hex');
    assert.equal(bytes.reduce((sum,byte)=>sum+byte,0)&255,0);
    if(bytes[3]===4)segment=bytes.readUInt16BE(4)*65536;
    if(bytes[3]!==0)continue;
    for(let index=0;index<bytes[0];index++)hexBytes.set(segment+bytes.readUInt16BE(1)+index,bytes[4+index]);
  }
  const windows=inspectElf(elf);
  assert.equal(hexBytes.size,windows.reduce((size,{start,end})=>size+end-start,0));
  for(let entry=0;entry<elf.readUInt16LE(44);entry++) {
    const row=elf.readUInt32LE(28)+entry*elf.readUInt16LE(42);
    if(elf.readUInt32LE(row)!==1)continue;
    const offset=elf.readUInt32LE(row+4),address=elf.readUInt32LE(row+12),size=elf.readUInt32LE(row+16);
    for(let i=0;i<size;i++)assert.equal(hexBytes.get(address+i),elf[offset+i]);
  }
  project.source=image.source;
  project.firmware={elf:image.elf,source:project.source,origin:'compiler'};
  const unpowered={...project,wires:project.wires.filter(wire=>wire.id!==catSwitch.id)};
  await assert.rejects(startF407Live(unpowered),/SW1/);
  async function advance(session,predicate,steps=30) {
    let frame;
    for(let n=0;n<steps;n++) {
      ({frame}=await session.step({}));
      if(predicate(frame))return frame;
    }
    assert.fail('CAT did not reach requested state: '+JSON.stringify({
      ms:frame?.ms,cat:frame?.cat,actuators:frame?.actuators,
    }));
  }
  const pulses=frame=>frame.actuators.map(item=>item.pulseUs??null);
  const near=(frame,expected)=>pulses(frame).every((value,index)=>value!==null&&Math.abs(value-expected[index])<=1);
  const adapted={...project,wires:[...project.wires.filter(wire=>!wire.id.startsWith('cat-voice-')),
    ...catHarness('cat-voice','jumper')]};
  const session=await startF407Live(adapted);
  try {
    const rest=await advance(session,frame=>frame.cat.ports.voice.ready&&frame.cat.ports.radio.ready&&
      frame.displays[0].enabled&&near(frame,[722,2277,2277,722,1500]));
    assert.ok(rest.displays[0].pixels.some(value=>value!==0));
    assert.equal(rest.cat.supply.powered,true);
    assert.ok(rest.cat.mic&&rest.cat.speaker);
    const standInput=await session.step({catCommand:{port:'voice',byte:0x31}});
    assert.equal(standInput.inputs.at(-1).accepted,true);
    const standing=await advance(session,frame=>near(frame,[1500,1500,1500,1500,1500])&&
      frame.displays[0].digest!==rest.displays[0].digest);
    assert.equal(standing.displays[0].pixels.length,1024);
    const sitInput=await session.step({catCommand:{port:'radio',byte:0x30}});
    assert.equal(sitInput.inputs.at(-1).accepted,true);
    const sitting=await advance(session,frame=>near(frame,[1500,1500,722,2277,1500])&&
      frame.displays[0].digest!==standing.displays[0].digest);
    assert.ok(sitting.actuators.every(item=>item.periodUs===20_000));
    const unknown=await session.step({catCommand:{port:'radio',byte:0}});
    assert.equal(unknown.inputs.at(-1).accepted,true);
    assert.ok(near(await advance(session,frame=>frame.ms>=unknown.frame.ms+100),[1500,1500,722,2277,1500]));
    await session.step({catCommand:{port:'radio',byte:0x44}});
    const lightsOn=await advance(session,frame=>frame.cat.leds.every(item=>item.duty===100));
    assert.deepEqual(lightsOn.cat.leds.map(item=>item.pin),['PB0','PB1']);
    await session.step({catCommand:{port:'radio',byte:0x45}});
    await advance(session,frame=>frame.cat.leds.every(item=>item.duty===0));
    let command;
    const bench=createCatAcceptance((port,[byte])=>{command={port,byte};return true;});
    bench.start('radio');
    for(let attempt=0;attempt<180&&bench.running;attempt++) {
      const input=command;
      command=undefined;
      bench.sample((await session.step({catCommand:input})).frame);
    }
    assert.deepEqual(bench.result().steps.map(step=>step.state),['passed','passed','passed','passed'],
      JSON.stringify(bench.result()));
  } finally {await session.close();}

  const open={...project,wires:project.wires.filter(wire=>!['cat-display-4','cat-servo-pa0-3'].includes(wire.id))};
  const disconnected=await startF407Live(open);
  try {
    const ready=await advance(disconnected,frame=>frame.cat.ports.voice.ready);
    assert.equal(ready.cat.ports.voice.connected,false);
    assert.equal(ready.displays[0].enabled,false);
    assert.equal(ready.actuators[0].status,'no-valid-signal');
    const denied=await disconnected.step({catCommand:{port:'voice',byte:0x31}});
    assert.equal(denied.inputs.at(-1).accepted,false);
    const radio=await disconnected.step({catCommand:{port:'radio',byte:0x31}});
    assert.equal(radio.inputs.at(-1).accepted,true);
    const acted=await advance(disconnected,frame=>pulses(frame).slice(1).every(pulse=>pulse===1500));
    assert.equal(acted.displays[0].enabled,false);
  } finally {await disconnected.close();}

  const source=image.source.replace('BlueTooth_Init();',`BlueTooth_Init();
    USART_SendData(USART1,0x00);
    USART_SendData(USART3,0xA5);`);
  assert.notEqual(source,image.source);
  const instrumented=await compile(source,project.board,{boardPack:project.boardPack});
  const tx=await startF407Live({...adapted,source,firmware:{elf:instrumented.elf,source,origin:'compiler'}});
  try {
    const emitted=await advance(tx,frame=>frame.cat.uartTx.voice.length||frame.cat.uartTx.radio.length);
    assert.deepEqual(emitted.cat.uartTx,{voice:[0],radio:[0xa5],dropped:0});
    assert.deepEqual((await tx.step({})).frame.cat.uartTx,{voice:[],radio:[],dropped:0});
  } finally {await tx.close();}

  const wires=[],parts=[];
  function attach(id,kind,ends) {
    const part=makeFreePart(id,kind,{x:80,y:0,z:parts.length*20,rotation:0});
    parts.push(part);
    ends.forEach((a,index)=>wires.push({id:id+'-'+index,a,b:part.pins[index],lift:8,color:'#546a75'}));
  }
  for(const [index,pin] of ['PA0','PA1','PA2','PA3','PA6'].entries())attach('manual-servo-'+index,'rcServo',['GND1','5V',pin]);
  attach('manual-face','sh1106',['GND1','3V3','PB8','PB9']);
  attach('manual-wireless','catRadio',['GND1','3V3','PB11','PB10']);
  const manual=parseProject({version:6,board:project.board,boardPack:project.boardPack,breadboard:'free',scenario:'blank',
    parts,wires,source:project.source,firmware:project.firmware});
  const handwired=await startF407Live(manual);
  try {
    const ready=await advance(handwired,frame=>frame.cat.ports.radio.ready&&frame.displays[0].enabled);
    assert.equal(ready.displays[0].id,'manual-face');
    assert.equal(ready.actuators.length,5);
    let command;
    const bench=createCatAcceptance((port,[byte])=>{command={port,byte};return true;});
    bench.start('radio');
    for(let attempt=0;attempt<180&&bench.running;attempt++) {
      const input=command;
      command=undefined;
      bench.sample((await handwired.step({catCommand:input})).frame);
    }
    assert.deepEqual(bench.result().steps.map(step=>step.state),['passed','passed','passed','passed'],
      JSON.stringify(bench.result()));
    const send=async byte=>assert.equal((await handwired.step({catCommand:{port:'radio',byte}})).inputs.at(-1)?.accepted,true);
    const neutral=frame=>near(frame,[1500,1500,1500,1500,1500]);
    // Each action is driven by the real firmware and observed over several virtual-time frames.
    await send(0x31);
    await advance(handwired,neutral);
    await send(0x33);
    const strides=new Set();
    await advance(handwired,frame=>{
      const values=pulses(frame);
      assert.ok(Math.abs(values[4]-1500)<=1);
      if(values.slice(0,4).some(pulse=>Math.abs(pulse-1500)>10))strides.add(values.slice(0,4).join('/'));
      return strides.size>=3;
    },100);
    await send(0x31);
    await advance(handwired,neutral);
    await send(0x40);
    await advance(handwired,frame=>pulses(frame).slice(0,4).every(pulse=>Math.abs(pulse-1500)<=1)&&
      Math.abs(pulses(frame)[4]-1500)>100,45);
    await send(0x31);
    // Standing writes the legs only; the stock relaxed pose re-centers the tail.
    await send(0x29);
    await advance(handwired,frame=>Math.abs(pulses(frame)[4]-1500)<=1,60);
    await send(0x31);
    await advance(handwired,neutral);
    await send(0x41);
    await advance(handwired,frame=>pulses(frame).slice(0,4).some(pulse=>Math.abs(pulse-1500)>200),45);
    await advance(handwired,neutral,65);
  } finally {await handwired.close();}
});
