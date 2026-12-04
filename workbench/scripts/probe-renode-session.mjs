import assert from 'node:assert/strict';
import { startRenodeMonitor } from './renode-monitor.mjs';
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { circuitBoard,topology } from '../src/circuit.mjs';
import { captureFrames,captureInput,createRunRecord } from '../src/run-archive.mjs';
import { f407Example,packageCircuit,renodeSetup,withRenodeWorkspace } from './f407-simulation.mjs';

const project=await f407Example();
project.id=crypto.randomUUID();
project.name='F407 Monitor 会话验证';
const board=circuitBoard(project);
const {input,output}=board.renode;
const artifact=Buffer.from(project.firmware.elf,'base64');
const archive=await createRunRecord(project,project.firmware);
const transitions=await withRenodeWorkspace(artifact,{systickHz:board.clockHz,memory:board.renode},async(runtime,root)=>{
  await writeFile(join(root,'run.resc'),[...renodeSetup,'echo "WB_READY"'].join('\n'));
  const session=startRenodeMonitor(runtime,root);
  const samples=[];
  const delays=[];
  const pressed=new Set();
  let finished=false;
  try {
    const greeting=await session.exchange('WB_READY');
    assert.match(greeting,/Renode, version 1\.17\.1/);
    let previous=0;
    let signal=0;
    for(const [index,drive] of [null,true,false,true,false].entries()) {
      const commands=[];
      if(drive!==null) {
        if(drive)pressed.add('button');else pressed.delete('button');
        const node=topology(project.wires,pressed,project.scenario,project.parts,board);
        const high=node(input.pin)===node('3V3');
        commands.push('sysbus.'+input.peripheral+' OnGPIO '+input.bit+' '+high);
        if(drive)captureInput(archive,{type:'button',partId:'button',atMs:previous,durationMs:5});
      }
      commands.push('emulation RunFor "0.005000000"', 'sysbus ReadDoubleWord '+input.register,'sysbus ReadDoubleWord '+output.register);
      const begin=performance.now();
      const result=await session.exchange('WB_SAMPLE_'+index,commands);
      delays.push(Number((performance.now()-begin).toFixed(2)));
      const readings=[...result.matchAll(/^0x([\da-f]+)$/gim)].map(match=>Number.parseInt(match[1],16));
      assert.equal(readings.length,2,result);
      const inputValue=(readings[0]>>>input.bit)&1;
      const outputValue=(readings[1]>>>output.bit)&1;
      const ms=previous+5;
      const circuit=packageCircuit(project,pressed,outputValue,board);
      const signals={[input.pin]:inputValue,[output.pin]:outputValue};
      const edges=signal===outputValue?[]:[{pin:output.pin,value:outputValue,ms}];
      captureFrames(archive,[{ms,signals,currents:circuit.currents,edges,probe:output.pin,
        voltage:circuit.voltages.get(circuit.node(output.pin)),ambient:project.environment.temperature}]);
      samples.push({ms,input:inputValue,output:outputValue,ledMa:Number((circuit.currents.led*1000).toFixed(2))});
      previous=ms;
      signal=outputValue;
    }
    assert.deepEqual(samples.map(item=>item.input),[0,1,0,1,0]);
    assert.deepEqual(samples.map(item=>item.output),[0,1,1,0,0]);
    assert.ok(Math.abs(samples[1].ledMa-3.93)<.05,JSON.stringify(samples[1]));
    assert.equal(samples[3].ledMa,0);
    finished=true;
  } finally {
    const code=await session.close();
    if(finished)assert.equal(code,0);
  }
  const uart=await readFile(join(root,'uart.txt'),'utf8');
  assert.match(uart,/EXTI1 LED ON[\s\S]*EXTI1 LED OFF/);
  archive.state='completed';
  archive.uart.push({ms:archive.elapsedMs,text:uart});
  return {pid:session.pid,samples,stepLatencyMs:delays,uart};
});

const reportPath=process.argv[2];
if(reportPath)await writeFile(reportPath,JSON.stringify(archive,null,2),{flag:'wx'});
console.log(JSON.stringify({transport:'Renode Monitor stdio',...transitions,archive:{
  state:archive.state,elapsedMs:archive.elapsedMs,inputs:archive.inputs,gpio:archive.gpio,
  firmwareSha256:archive.firmwareSha256,projectRevision:archive.projectRevision,
},...(reportPath?{reportPath}:{})},null,2));
