import {execFile} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,isAbsolute,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {inspectElf,checkFlashRange} from './stm32.mjs';
import {parseProject} from '../src/project-file.mjs';
import {catalog,isLED} from '../src/parts.mjs';
import {circuitBoard,findSupplyConflict,topology} from '../src/circuit.mjs';
import {bindF407I2c,i2cSetup,i2cTemperature,i2cTrace} from './f407-i2c.mjs';
import {caseVerdict} from '../src/verification.mjs';
import {solveNetwork} from '../src/passive-network.mjs';

const exec=promisify(execFile);
const runtimeRoot=fileURLToPath(new URL('../.tooling/renode-1.17.1/renode_1.17.1-portable/',import.meta.url));
const mask=(value,bit)=>(value>>>bit)&1;

export async function f407Example() {
  const {projectFromScenario}=await import('../src/project-file.mjs');
  const directory=new URL('../firmware/f407-button/',import.meta.url);
  const [source,binary]=await Promise.all([readFile(new URL('button.c',directory),'utf8'),readFile(new URL('button.elf',directory))]);
  return projectFromScenario('f407Button',source,{source,elf:binary.toString('base64'),origin:'builtin'});
}

export async function withRenodeWorkspace(artifact,{systickHz,memory},run) {
  const root=await mkdtemp(join(tmpdir(),'workbench-f407-'));
  const runtime=resolve(process.env.WORKBENCH_RENODE??join(runtimeRoot,'renode.exe'));
  try {
    const platformFile=memory?.platform==='f103'?'stm32f103.repl':'stm32f4.repl';
    const source=await readFile(join(dirname(runtime),'platforms','cpus',platformFile),'utf8')
      .catch(()=>{throw new Error('找不到 Renode 1.17.1。请先运行 setup-renode.ps1。');});
    // The optional SVD name map is unnecessary for execution and normally downloads a remote file.
    let platform=source.replace(/^\s*ApplySVD\s+@https?:[^\r\n]*\r?\n/gm,'');
    if(memory?.platform==='f103') {
      platform=platform.replace('flash: Memory.MappedMemory @ sysbus 0x00000000',
        'flash: Memory.MappedMemory @ sysbus 0x08000000')
        .replace(/\r?\nsysbus:\r?\n +init:\r?\n +Tag <0x40021000[^\r\n]*\r?\n?$/,'\n');
      platform+='\n'+await readFile(new URL('./stm32f103-clock.repl',import.meta.url),'utf8');
      if(memory.timerHz)platform=platform.replace(/(timer[23]: Timers\.STM32_Timer[^]*?frequency: )\d+/g,
        (_,prefix)=>prefix+memory.timerHz);
    }
    if(systickHz) platform=platform.replace(/systickFrequency: \d+/,'systickFrequency: '+systickHz);
    if(memory?.sramBytes) {
      for(const [name,size] of [['sram',memory.sramBytes],['flash',memory.flashBytes]]) {
        platform=platform.replace(new RegExp('('+name+': Memory.MappedMemory[^\\n]*\\n +size: )0x[\\da-fA-F]+'),
          (_,prefix)=>prefix+'0x'+size.toString(16));
      }
    }
    await Promise.all([
      writeFile(join(root,'platform.repl'),platform),writeFile(join(root,'firmware.elf'),artifact),
    ]);
    return await run(runtime,root);
  } finally {
    const temporary=resolve(tmpdir());
    if(isAbsolute(root)&&dirname(resolve(root))===temporary&&resolve(root).startsWith(temporary+sep+'workbench-f407-')) {
      await rm(root,{recursive:true,force:true,maxRetries:2});
    }
  }
}

export const renodeSetup=['mach create','machine LoadPlatformDescription $ORIGIN/platform.repl',
  'sysbus LoadELF $ORIGIN/firmware.elf','sysbus.usart2 CreateFileBackend $ORIGIN/uart.txt'];
export const renodeUart=profile=>profile?.platform==='f103'?'sysbus.usart1':'sysbus.usart2';

export async function executeRenode(artifact,commands,{systickHz,memory,buffer=1024*1024,timeout=15_000}={}) {
  return withRenodeWorkspace(artifact,{systickHz,memory},async(runtime,root)=>{
    await writeFile(join(root,'run.resc'),[...renodeSetup.slice(0,-1),
      renodeUart(memory)+' CreateFileBackend $ORIGIN/uart.txt',...commands,'quit'].join('\n'));
    const {stdout,stderr}=await exec(runtime,['--plain','--disable-xwt','--console','run.resc'],
      {cwd:root,timeout,maxBuffer:buffer,windowsHide:true}).catch(error=>{
        throw new Error('Renode 运行中止。\n'+String(error.stdout||error.stderr||error.message).slice(-2000));
      });
    const text=(stdout+'\n'+stderr).replaceAll('\r','');
    if(!text.includes('Renode, version 1.17.1')||/There was an error|non existing peripheral|Invalid access/i.test(text)) {
      throw new Error('Renode 未完成受支持的板级作业。\n'+text.slice(-2400));
    }
    return {text,uart:await readFile(join(root,'uart.txt'),'utf8')};
  });
}

export function packageCircuit(project,pressed,output,board,pulls=[]) {
  const node=topology(project.wires,pressed,project.scenario,project.parts,board);
  const elements=project.parts.flatMap(({id,kind,pins:[a,b],value})=>{
    if(kind==='resistor') return [{id,type:'resistor',a:node(a),b:node(b),ohms:value}];
    if(catalog[kind].voltage)return [{id,type:'diode',a:node(a),b:node(b),forward:catalog[kind].voltage}];
    return [];
  });
  const driven=new Map();
  const outputs=Array.isArray(output)?output:[[board.renode.output.pin,output?board.gpioVoltage:0]];
  for(const [pin,voltage] of [...Object.entries(board.supplies),...outputs]) {
    const net=node(pin);
    if(driven.has(net)&&driven.get(net)!==voltage) throw new Error(board.shortName+' 输出争用：'+pin+'。');
    driven.set(net,voltage);
  }
  for(const [pin,voltage,ohms] of pulls) {
    const rail='@gpio-pull:'+voltage;
    driven.set(rail,voltage);
    elements.push({id:'@gpio-pull:'+pin,type:'resistor',a:node(pin),b:rail,ohms});
  }
  const {currents,voltages}=solveNetwork(driven,elements);
  for(const [pin] of pulls)delete currents['@gpio-pull:'+pin];
  return {node,currents,voltages};
}

function prepareCase(project,item,board) {
  if(!item||typeof item.id!=='string'||!Number.isFinite(item.durationMs)||item.durationMs<1||item.durationMs>10_000||
    !Array.isArray(item.actions)||item.actions.length>20||!Array.isArray(item.checks)||item.checks.length>100) {
    throw new Error('F407 工况格式无效。');
  }
  const removed=item.removeWires??[];
  if(!Array.isArray(removed)||!removed.every(id=>project.wires.some(wire=>wire.id===id))) throw new Error('F407 工况包含未知导线。');
  const circuit={...project,wires:project.wires.filter(wire=>!removed.includes(wire.id))};
  const conflict=findSupplyConflict(circuit.wires,circuit.scenario,circuit.parts,board);
  if(conflict) throw new Error(conflict);
  const schedule=new Map([[1,[]],[item.durationMs,[]]]);
  const enqueue=(time,change)=>{
    if(!Number.isFinite(time)||time<0||time>item.durationMs) throw new Error('F407 工况时刻超出作业范围。');
    if(!schedule.has(time)) schedule.set(time,[]);
    if(change)schedule.get(time).push(change);
  };
  const intervals=new Map();
  for(const action of item.actions) {
    const {partId,atMs,durationMs}=action??{};
    if(action?.type!=='button'||!project.parts.some(part=>part.id===partId&&part.kind==='button')||
      !Number.isFinite(durationMs)||durationMs<1) throw new Error('F407 当前工况支持有效的外接按钮脉冲。');
    const release=atMs+durationMs;
    if((intervals.get(partId)??[]).some(([begin,end])=>atMs<end&&release>begin)) throw new Error('同一按钮的 F407 脉冲须各自分开。');
    if(!intervals.has(partId)) intervals.set(partId,[]);
    intervals.get(partId).push([atMs,release]);
    enqueue(atMs,{partId,pressed:true});
    enqueue(release,{partId,pressed:false});
  }
  for(const check of item.checks) {
    const known=check?.type==='gpio'&&board.pins.includes(check.pin)&&[0,1,null].includes(check.value) ||
      check?.type==='branchCurrent'&&check.unit==='mA'&&Number.isFinite(check.value)&&
      Number.isFinite(check.tolerance)&&check.tolerance>=0&&typeof check.partId==='string'&&check.partId.length>0 ||
      check?.type==='i2cAddress'&&Number.isInteger(check.address)&&check.address>=0&&check.address<=127&&
      typeof check.ack==='boolean' ||
      check?.type==='serial'&&typeof check.includes==='string'&&check.includes.length>0&&check.atMs===item.durationMs;
    if(!known) throw new Error('F407 工况包含未支持的判据；串口全文仅在作业末尾验收。');
    enqueue(check.atMs);
  }
  return {circuit,times:[...schedule].sort(([a],[b])=>a-b)};
}

async function runCase(project,item,artifact,probe,board) {
  const {circuit,times}=prepareCase(project,item,board);
  const {input,output}=board.renode;
  const hasI2c=board.i2c&&circuit.parts.some(part=>['ssd1306','bme280'].includes(part.kind));
  if(!hasI2c) {
    const {sampleStm32GpioPlan}=await import('./f407-live.mjs');
    const {frames,uart}=await sampleStm32GpioPlan(circuit,board,artifact,times,probe);
    return finishCase(item,circuit,frames,uart,'GPIO 和支路按最多 5 ms 虚拟步进采样，UART 保留完整行。');
  }
  if(!Object.hasOwn(board.anchors,input.pin)||!Object.hasOwn(board.anchors,output.pin)) {
    throw new Error('当前 STM32 混合 I²C 工况需保留 '+input.pin+' 和 '+output.pin+' 映射。');
  }
  const targets=hasI2c?bindF407I2c(circuit,board):[];
  {
    const planned=[];
    const script=hasI2c?[...i2cSetup(targets),...i2cTemperature(targets,circuit.environment,0)]:[];
    let previous=0;
    let high=false;
    const pressed=new Set();
    for(const [ms,changes] of times) {
      if(ms>previous) script.push('emulation RunFor "'+((ms-previous)/1000).toFixed(9)+'"');
      previous=ms;
      script.push(...i2cTemperature(targets,circuit.environment,ms));
      for(const {partId,pressed:closed} of changes) {
        if(closed) pressed.add(partId);else pressed.delete(partId);
      }
      const node=topology(circuit.wires,pressed,circuit.scenario,circuit.parts,board);
      const nextHigh=Object.hasOwn(board.supplies,board.logicSupply)&&node(input.pin)===node(board.logicSupply);
      if(nextHigh!==high) script.push('sysbus.'+input.peripheral+' OnGPIO '+input.bit+' '+nextHigh);
      high=nextHigh;
      script.push('echo "WB_SAMPLE_'+planned.length+'"','sysbus ReadDoubleWord '+output.register,'sysbus ReadDoubleWord '+input.register);
      planned.push({ms,pressed:new Set(pressed)});
    }
    const {text,uart}=await executeRenode(artifact,script,{systickHz:board.clockHz,memory:board.renode,buffer:4*1024*1024});
    const lines=[...text.matchAll(/^WB_SAMPLE_(\d+)\n(0x[\da-f]+)\n(0x[\da-f]+)/gim)];
    if(lines.length!==planned.length) {
      throw new Error('Renode 未完成受支持的板级作业。\n'+text.slice(-2400));
    }
    let previousSignals={};
    let traceStart=0;
    const trace=i2cTrace(targets);
    const frames=lines.map((line,index)=>{
      if(Number(line[1])!==index) throw new Error('Renode 样本序号不连续。');
      const {ms,pressed}=planned[index];
      const signals=Object.fromEntries(board.pins.map(pin=>[pin,null]));
      signals[output.pin]=mask(Number(line[2]),output.bit);
      signals[input.pin]=mask(Number(line[3]),input.bit);
      const {node,currents,voltages}=packageCircuit(circuit,pressed,signals[output.pin],board);
      const edges=Object.entries(signals).filter(([pin,value])=>value!==previousSignals[pin])
        .map(([pin,value])=>({pin,ms,value}));
      previousSignals=signals;
      const bus=trace(text.slice(traceStart,line.index),ms,planned[index-1]?.ms??0);
      traceStart=line.index+line[0].length;
      return {ms,signals,currents,edges,probe,voltage:voltages.get(node(probe))??null,
        wireVoltages:Object.fromEntries(circuit.wires.map(wire=>[wire.id,voltages.get(node(wire.a))??null])),
        current:circuit.parts.filter(part=>isLED(part.kind)).reduce((sum,part)=>sum+(currents[part.id]??0),0),
        ambient:circuit.environment.temperature,sensors:[],...bus,warnings:[],pressedIds:[...pressed],
        serial:index===lines.length-1?uart:''};
    });
    return finishCase(item,circuit,frames,uart,'GPIO 和支路为作业步进快照，I²C 事务标注采样窗口，UART 为作业结束时的完整文本。');
  }
}

function finishCase(item,circuit,frames,uart,timing) {
    const checks=item.checks.map(check=>{
      const frame=frames.find(candidate=>candidate.ms===check.atMs);
      if(check.type==='branchCurrent') {
        const target=circuit.parts.find(part=>part.id===check.partId&&isLED(part.kind));
        const current=target?frame.currents[target.id]:undefined;
        const observation=Number.isFinite(current)?current*1000:null;
        const passed=observation!==null&&Math.abs(observation-check.value)<=check.tolerance;
        const reason=!target?'target-missing':observation===null?'measurement-unavailable':passed?null:'outside-tolerance';
        return {...check,observation,passed,...(reason?{reason}:{})};
      }
      if(check.type==='i2cAddress') {
        const observation=frames.filter(sample=>sample.ms<=check.atMs).flatMap(sample=>sample.i2c)
          .findLast(event=>event.address===check.address)??null;
        return {...check,observation,passed:observation!==null&&(observation.ack!==false)===check.ack};
      }
      const observation=check.type==='gpio'?frame.signals[check.pin]:uart;
      const passed=check.type==='serial'?uart.includes(check.includes):observation===check.value;
      return {...check,observation,passed};
    });
    return {id:item.id,...caseVerdict(checks),plan:{version:1,cases:[structuredClone(item)]},elapsedMs:item.durationMs,
      actions:item.actions,removedWires:item.removeWires??[],checks,evidence:{uart,frames,timing}};
}

export async function runF407Suite(input,suite,probe) {
  const project=parseProject(input);
  const board=circuitBoard(project);
  if(!board.renode||!project.firmware?.elf||project.firmware.source!==project.source)
    throw new Error('Renode 作业需要与工程绑定的 Arm ELF。');
  if(!suite||suite.version!==1||!Array.isArray(suite.cases)||suite.cases.length<1||suite.cases.length>5)
    throw new Error('F407 作业须包含 1 至 5 个工况。');
  const unsupported=project.parts.filter(part=>!board.supportedParts.includes(part.kind));
  if(unsupported.length) throw new Error('F407 后端尚未验证器件：'+unsupported.map(part=>part.kind).join('、'));
  const artifact=Buffer.from(project.firmware.elf,'base64');
  checkFlashRange(inspectElf(artifact),board.renode.flashBytes);
  const results=[];
  for(const item of suite.cases) results.push(await runCase(project,item,artifact,probe??board.defaultProbe,board));
  return results;
}
