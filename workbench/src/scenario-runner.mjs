import {caseVerdict} from './verification.mjs';
import { anchorsFor,circuitBoard,wiresWithEdits } from './circuit.mjs';
import { createRuntime } from './runtime.mjs';
import { parseProject } from './project-file.mjs';
import { isLED } from './parts.mjs';
import { isTemperatureSensor, normalizeEnvironment, validTemperature } from './environment.mjs';

const isTime=(value,limit)=>Number.isFinite(value)&&value>=0&&value<=limit;
const isByte=value=>Number.isInteger(value)&&value>=0&&value<=255;
const maxEvents=30000;

function parseCase(value,project) {
  const board=circuitBoard(project);
  const anchors=anchorsFor(board);
  const {id,durationMs,actions=[],checks,removeWires=[],rewire=[]}=value??{};
  if(typeof id!=='string'||!id.trim()||id.length>100||!isTime(durationMs,60000)||durationMs<1 ||
      !Array.isArray(actions)||actions.length>100||!Array.isArray(checks)||checks.length<1||checks.length>100||
      !Array.isArray(removeWires)||new Set(removeWires).size!==removeWires.length||
      !removeWires.every(id=>project.wires.some(wire=>wire.id===id)) ||
      !Array.isArray(rewire)||rewire.length>20||new Set(rewire.map(item=>item?.id)).size!==rewire.length||
      !rewire.every(item=>item&&project.wires.some(wire=>wire.id===item.id)&&!removeWires.includes(item.id)&&
        (item.a!==undefined||item.b!==undefined)&&[item.a,item.b].every(end=>end===undefined||Object.hasOwn(anchors,end)))) {
    throw new Error('验收场景格式无效。');
  }
  for(const action of actions) {
    if(!isTime(action?.atMs,durationMs)) throw new Error(id+' 的输入时刻无效。');
    const part=project.parts.find(part=>part.id===action.partId);
    const valid=action.type==='temperature' && validTemperature(action.value) ||
      action.type==='sensor-temperature' && part && isTemperatureSensor(part) && (action.value===null || validTemperature(action.value)) ||
      action.type==='button' && part?.kind==='button' && isTime(action.durationMs,1000)&&action.durationMs>0 ||
      action.type==='pot' && part?.kind==='pot' && isTime(action.value,100);
    if(!valid) throw new Error(id+' 包含不支持或不匹配的输入。');
  }
  for(const check of checks) {
    if(!isTime(check?.atMs,durationMs)) throw new Error(id+' 的断言时刻无效。');
    const valid=check.type==='serial'&&typeof check.includes==='string'&&check.includes.length>0&&check.includes.length<=500 ||
      check.type==='eeprom'&&project.parts.some(part=>part.id===check.partId&&part.kind==='eeprom24lc256')&&
        Number.isInteger(check.address)&&check.address>=0&&check.address<32768&&isByte(check.value) ||
      check.type==='spiMemory'&&project.parts.some(part=>part.id===check.partId&&part.kind==='eeprom25lc256')&&
        Number.isInteger(check.address)&&check.address>=0&&check.address<32768&&isByte(check.value) ||
      check.type==='spiTransaction'&&project.parts.some(part=>part.id===check.partId&&['eeprom25lc256','mcp3008'].includes(part.kind))&&
        isByte(check.command)&&[null,'no-power','hold-not-high','reference-invalid','spi-wiring','miso-open','chip-select-contention','spi-mode'].includes(check.reason) ||
      check.type==='servoPosition'&&project.parts.some(part=>part.id===check.partId&&part.kind==='rcServo')&&
        (check.status==='tracking'&&isTime(check.value,100)&&isTime(check.tolerance,100)||
          ['no-power','no-valid-signal'].includes(check.status)) ||
      check.type==='i2cAddress'&&Number.isInteger(check.address)&&check.address>=0&&check.address<=127&&
        typeof check.ack==='boolean'&&(check.reason===undefined||typeof check.reason==='string'&&check.reason.length<=100) ||
      check.type==='gpio'&&board.pins.includes(check.pin)&&[null,0,1].includes(check.value) ||
      check.type==='branchCurrent' && check.unit==='mA' &&
        project.parts.some(part=>part.id===check.partId&&isLED(part.kind)) &&
        isTime(check.value,10000)&&isTime(check.tolerance,10000) ||
      check.type==='serialTemperature' && validTemperature(check.value)&&isTime(check.tolerance,180) ||
      check.type==='oledDigest' && project.parts.some(part=>part.id===check.partId&&part.kind==='ssd1306') &&
        typeof check.value==='string' && /^[0-9a-f]{8}$/.test(check.value) ||
      check.type==='temperature' && (check.partId===undefined ||
        project.parts.some(part=>part.id===check.partId&&isTemperatureSensor(part))) &&
        validTemperature(check.value)&&isTime(check.tolerance,180) ||
      check.type==='voltage'&&Object.hasOwn(anchors,check.pin)&&Number.isFinite(check.value)&&isTime(check.tolerance,20);
    if(!valid) throw new Error(id+' 包含不支持或不匹配的断言。');
    if(check.sinceMs!==undefined && (!isTime(check.sinceMs,check.atMs)||check.type!=='i2cAddress')) {
      throw new Error(id+' 的时间筛选无效。');
    }
  }
  const environment=value.environment===undefined?project.environment:normalizeEnvironment(value.environment,project.parts);
  return {id,durationMs,actions,checks,removeWires,rewire,environment};
}

function evaluate(uno,check,snapshot,evidence) {
  switch(check.type) {
    case 'serial':
      return {passed:evidence.uart.includes(check.includes),observation:evidence.uart.slice(-500)};
    case 'serialTemperature': {
      const temperatures = [...evidence.uart.slice(-1000).matchAll(/^(-?\d+(?:\.\d+)?) C[ \t]+ADC=\d+[^\n]*\n/gm)];
      const value = Number(temperatures.at(-1)?.[1]);
      return {passed:Number.isFinite(value)&&Math.abs(value-check.value)<=check.tolerance,
        observation:Number.isFinite(value)?value:null};
    }
    case 'branchCurrent': {
      const amps = Object.hasOwn(snapshot.currents,check.partId) ? snapshot.currents[check.partId] : null;
      const value = amps===null ? null : amps*1000;
      return {passed:Number.isFinite(value)&&Math.abs(value-check.value)<=check.tolerance,observation:value};
    }
    case 'oledDigest': {
      const display=snapshot.displays.find(item=>item.id===check.partId);
      return {passed:display?.digest===check.value,observation:display?.digest??null};
    }
    case 'eeprom': {
      const byte=uno.i2c.peek(check.partId,check.address);
      return {passed:byte===check.value,observation:byte??null};
    }
    case 'spiMemory': {
      const byte=uno.spi.peek(check.partId,check.address);
      return {passed:byte===check.value,observation:byte??null};
    }
    case 'spiTransaction': {
      const event=evidence.spi.find(item=>item.partId===check.partId&&item.tx[0]===check.command&&item.reason===check.reason);
      return {passed:Boolean(event),observation:event??null};
    }
    case 'servoPosition': {
      const value=snapshot.actuators.find(actuator=>actuator.id===check.partId);
      return {passed:value?.status===check.status&&(check.status!=='tracking'||Math.abs(value.commandPercent-check.value)<=check.tolerance),
        observation:value??null};
    }
    case 'i2cAddress': {
      const match=evidence.i2c.find(event=>event.type==='ADDRESS'&&event.address===check.address&&event.ack===check.ack&&
        event.ms >= (check.sinceMs??0)&&(check.reason===undefined||event.reason.includes(check.reason)));
      return {passed:Boolean(match),observation:match??null};
    }
    case 'gpio': {
      const value=snapshot.signals[check.pin];
      return {passed:value===check.value,observation:value??null};
    }
    case 'temperature': {
      const value=check.partId===undefined?snapshot.ambient:snapshot.sensors.find(sensor=>sensor.id===check.partId)?.input;
      return {passed:Number.isFinite(value)&&Math.abs(value-check.value)<=check.tolerance,observation:value??null};
    }
    case 'voltage': {
      const value=uno.voltages.get(uno.node(check.pin));
      return {passed:Number.isFinite(value)&&Math.abs(value-check.value)<=check.tolerance,observation:value??null};
    }
    default: throw new Error('Unknown check type');
  }
}

export function runScenarioSuite(input,suite) {
  const project=parseProject(input);
  if(!project.firmware || project.firmware.source!==project.source) throw new Error('验收需要与当前源码匹配的已编译固件。');
  if(!suite||suite.version!==1||!Array.isArray(suite.cases)||!suite.cases.length||suite.cases.length>20) {
    throw new Error('验收文件需要版本 1 和 1 至 20 个场景。');
  }
  const all=suite.cases.map(item=>parseCase(item,project));
  if(new Set(all.map(item=>item.id)).size!==all.length) throw new Error('验收场景编号重复。');
  return all.map(item=>{
    const wires=wiresWithEdits(project.wires,{removedWires:item.removeWires,rewired:item.rewire});
    const uno=createRuntime({...project,hex:project.firmware.hex,elf:project.firmware.elf,wires,environment:item.environment});
    const evidence={uart:'',uartEvents:[],i2c:[],spi:[],samples:[],gpio:[]};
    const checks=[];
    const timeline=[
      ...item.actions.map(input=>({time:input.atMs,input})),
      ...item.checks.map(check=>({time:check.atMs,check})),
      {time:item.durationMs},
    ].sort((a,b)=>a.time-b.time);
    let snapshot;
    function record() {
      snapshot=uno.frame();
      if(snapshot.conflict) throw new Error(item.id+' 仿真停止：'+snapshot.faultMessage);
      evidence.uart+=snapshot.serial;
      if(snapshot.serial)evidence.uartEvents.push({ms:snapshot.ms,text:snapshot.serial});
      evidence.i2c.push(...snapshot.i2c);
      evidence.spi.push(...snapshot.spi);
      evidence.gpio.push(...snapshot.edges);
      if(evidence.gpio.length>16000) {
        const discarded=evidence.gpio.length-16000;
        evidence.gpio.splice(0,discarded);
        evidence.discardedGpio=(evidence.discardedGpio??0)+discarded;
      }
      if(evidence.i2c.length+evidence.spi.length>maxEvents||evidence.uart.length>250000) throw new Error(item.id+' 的证据超过验收记录上限。');
    }
    record();
    for(const entry of timeline) {
      while(entry.time-uno.ms >= 1000/uno.clockHz) {
        uno.advance(Math.min(4,entry.time-uno.ms));
        record();
      }
      if(entry.input) {
        const {type,value,partId,durationMs}=entry.input;
        if(type==='temperature') uno.setTemperature(value);
        if(type==='sensor-temperature') uno.setSensorTemperature(partId,value);
        if(type==='pot') uno.setPartValue(partId,value);
        if(type==='button') uno.pulseButton(durationMs,partId);
        record();
      }
      if(entry.check||entry.time===item.durationMs) {
        if(evidence.samples.at(-1)?.ms!==entry.time) evidence.samples.push({
          ms:entry.time,sampleMs:snapshot.ms,signals:snapshot.signals,currents:snapshot.currents,voltage:snapshot.voltage,
          probe:snapshot.probe,ambient:snapshot.ambient,actuators:snapshot.actuators,
        });
        if(entry.check) checks.push({...entry.check,...evaluate(uno,entry.check,snapshot,evidence)});
      }
    }
    return {id:item.id,...caseVerdict(checks),elapsedMs:snapshot.ms,
      removedWires:item.removeWires,rewired:item.rewire,environment:item.environment,actions:item.actions,checks,evidence};
  });
}
