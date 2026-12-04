import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { anchorsFor,circuitBoard,findSupplyConflict } from '../src/circuit.mjs';
import { parseProject } from '../src/project-file.mjs';
import { canRunStm32Interactively } from '../src/f407-suite.mjs';
import { isLED } from '../src/parts.mjs';
import { inspectElf,checkFlashRange } from './stm32.mjs';
import { packageCircuit,renodeSetup,renodeUart,withRenodeWorkspace } from './f407-simulation.mjs';
import { startRenodeMonitor } from './renode-monitor.mjs';
import {stm32f1Bridge} from './stm32f1-gpio.mjs';
import {stm32f4Bridge} from './stm32f4-gpio.mjs';
import {catLiveModel} from './cat-live.mjs';

async function withGpioSession(project,board,firmware,run) {
  const f4=Boolean(board.gpio);
  const bridge=f4?stm32f4Bridge(board):stm32f1Bridge(board);
  const cat=board.cat?catLiveModel(project,board):null;
  return withRenodeWorkspace(firmware,{systickHz:board.clockHz,memory:board.renode},async(runtime,root)=>{
    const serialHook=`${renodeUart(board.renode)} AddLineHook "" "print 'WB_SERIAL ' + str(line)"`;
    await cat?.stage(root);
    await writeFile(join(root,'run.resc'),[...(cat?.prefix??[]),...renodeSetup.slice(0,-1),serialHook,
      ...(cat?.setup??[]),'echo "WB_LIVE_READY"'].join('\n'));
    const monitor=startRenodeMonitor(runtime,root);
    try {
      const greeting=await monitor.exchange('WB_LIVE_READY');
      if(!greeting.includes('Renode, version 1.17.1')||/There was an error|No such/i.test(greeting))
        throw new Error('Renode 未初始化实时会话。\n'+greeting.slice(-2000));
      let ms=0,sequence=0,previous={};
      const solve=(pressed,model)=>packageCircuit(project,pressed,model.outputs,board,model.pulls);
      async function advance(step,pressed,probe,uartInput) {
        const before=solve(pressed,f4?bridge.circuit():{outputs:[]});
        const commands=bridge.inject(f4?before:before.node);
        const stimulus=cat?.inject(uartInput);
        if(stimulus)commands.push(...stimulus.commands);
        if(step>0)commands.push('emulation RunFor "'+(step/1000).toFixed(9)+'"');
        commands.push(bridge.readCommand);
        if(cat)commands.push(...cat.scans);
        const result=await monitor.exchange('WB_LIVE_'+(++sequence),commands);
        const hexWords=result.match(/^WB_GPIO ([\da-f ]+)$/im)?.[1].split(' ')??[];
        const registers=hexWords.map(word=>Number.parseInt(word,16));
        if(registers.length!==bridge.registerCount||/There was an error|Invalid access/i.test(result)) {
          const detail=result.split('\n').filter(line=>/WB_GPIO|There was an error|Invalid access/i.test(line)).slice(-8);
          throw new Error('Renode 未返回有效 GPIO 采样。\n'+detail.join('\n').slice(-1600));
        }
        ms+=step;
        const observed=bridge.read(registers);
        const sample=solve(pressed,f4?bridge.circuit():observed);
        const signals=f4?bridge.signals(sample):observed.signals;
        const edges=Object.entries(signals).filter(([pin,value])=>value!==(previous[pin]??null))
          .map(([pin,value])=>({pin,value,ms}));
        previous=signals;
        const serial=[...result.matchAll(/^WB_SERIAL (.*)$/gm)].map(match=>match[1]+'\n').join('');
        const wireVoltages=Object.fromEntries(project.wires.map(wire=>[wire.id,sample.voltages.get(sample.node(wire.a))??null]));
        const current=project.parts.filter(part=>isLED(part.kind)).reduce((total,part)=>total+(sample.currents[part.id]??0),0);
        return {ms,probe,signals,edges,current,currents:sample.currents,wireVoltages,
          voltage:sample.voltages.get(sample.node(probe))??null,ambient:project.environment.temperature,
          serial,pressedIds:[...pressed],i2c:[],spi:[],sensors:[],warnings:[],
          ...cat?.read(result,ms),
          ...(stimulus?.event?{uartInput:{...stimulus.event,atMs:ms-step}}:{})};
      }
      return await run(advance);
    } finally {await monitor.close();}
  });
}

export async function sampleStm32GpioPlan(project,board,firmware,times,probe) {
  return withGpioSession(project,board,firmware,async advance=>{
    const pressed=new Set(),frames=[];
    let time=0,uart='';
    for(const [target,changes] of times) {
      let frame;
      const edges=[];
      const sample=async step=>{
        frame=await advance(step,pressed,probe);
        uart+=frame.serial;
        edges.push(...frame.edges);
      };
      while(target-time>5) {
        await sample(5);
        time+=5;
      }
      if(target>time)await sample(target-time);
      for(const change of changes)if(!change.pressed)pressed.delete(change.partId);
      for(const change of changes)if(change.pressed)pressed.add(change.partId);
      if(!frame||changes.length)await sample(0);
      frames.push({...frame,ms:target,edges,serial:''});
      time=target;
    }
    frames.at(-1).serial=uart;
    return {frames,uart};
  });
}

export async function startF407Live(input) {
  const project=parseProject(input);
  if(!canRunStm32Interactively(project))throw new Error('实时会话目前覆盖 STM32 GPIO 工程。');
  if(!project.firmware?.elf||project.firmware.source!==project.source)throw new Error('需要与工程绑定的 Arm ELF。');
  const board=circuitBoard(project);
  const conflict=findSupplyConflict(project.wires,project.scenario,project.parts,board);
  if(conflict)throw new Error(conflict);
  const firmware=Buffer.from(project.firmware.elf,'base64');
  checkFlashRange(inspectElf(firmware),board.renode.flashBytes);
  const anchors=anchorsFor(board);
  const validButtons=new Set(project.parts.filter(part=>part.kind==='button').map(part=>part.id));
  const ready=Promise.withResolvers();
  const done=Promise.withResolvers();
  let pending;
  let closing=false;
  const lifetime=withGpioSession(project,board,firmware,async sample=>{
      let ms=0;
      const releases=new Map();
      async function advance({probe=board.defaultProbe,buttons=[],catCommand}) {
        if(!Object.hasOwn(anchors,probe)||!Array.isArray(buttons)||buttons.length>20||
          buttons.some(button=>!button||!validButtons.has(button.partId)||!Number.isInteger(button.durationMs)||
            button.durationMs<1||button.durationMs>100))throw new Error('实时采样的探针或按钮参数无效。');
        for(const [id,t] of releases)if(t<=ms)releases.delete(id);
        const inputs=[];
        for(const {partId,durationMs} of buttons) {
          if(releases.has(partId))continue;
          releases.set(partId,ms+durationMs);
          inputs.push({type:'button',partId,durationMs,atMs:ms});
        }
        const pressed=new Set(releases.keys());
        if(catCommand!==undefined&&!board.cat)throw new Error('此会话没有 CAT 串口通道。');
        const step=Math.min(board.cat?20:5,...[...releases.values()].map(end=>end-ms));
        const frame=await sample(step,pressed,probe,catCommand);
        if(frame.uartInput)inputs.push(frame.uartInput);
        ms=frame.ms;
        return {inputs,frame};
      }
      ready.resolve({step(message) {
        if(closing||pending)throw new Error('实时会话正在关闭或步进。');
        pending=advance(message).finally(()=>{pending=undefined;});
        return pending;
      },async close() {
        closing=true;
        await pending?.catch(()=>{});
        done.resolve();
        await lifetime;
      }});
      await done.promise;
  });
  lifetime.catch(ready.reject);
  return ready.promise;
}
