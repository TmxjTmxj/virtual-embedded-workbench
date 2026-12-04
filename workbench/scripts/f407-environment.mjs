import {readFile} from 'node:fs/promises';
import {executeRenode} from './f407-simulation.mjs';
import {f407BoardId} from '../src/boards.mjs';
import {caseVerdict} from '../src/verification.mjs';
import {ambientAt} from '../src/environment.mjs';
import {projectFromScenario,parseProject} from '../src/project-file.mjs';
import {circuitBoard,findSupplyConflict} from '../src/circuit.mjs';
import {oledDigest} from '../src/ssd1306.mjs';
import {bindF407I2c,i2cSetup,i2cTemperature,i2cTrace} from './f407-i2c.mjs';
import {inspectElf,checkFlashRange} from './stm32.mjs';

export async function f407EnvironmentExample() {
  const directory=new URL('../firmware/f407-environment/',import.meta.url);
  const [source,binary]=await Promise.all([readFile(new URL('environment.c',directory),'utf8'),
    readFile(new URL('environment.elf',directory))]);
  return projectFromScenario('f407Environment',source,{source,elf:binary.toString('base64'),origin:'builtin'});
}

export async function verifyEnvironmentBreakpoint(input) {
  const project=parseProject(input);
  if(project.scenario!=='f407Environment'||!project.firmware?.elf)
    throw new Error('断点验收使用带符号的 F407 环境记录仪 ELF。');
  const bytes=Buffer.from(project.firmware.elf,'base64');
  checkFlashRange(inspectElf(bytes),1048576);
  const {text,uart}=await executeRenode(bytes,[
    'echo "WB_SYMBOL"',
    'sysbus GetSymbolAddress "measure_temperature"',
    'sysbus.cpu AddHook `sysbus GetSymbolAddress "measure_temperature"` "self.IsHalted = True"',
    'emulation RunFor "0.030"',
    'echo "WB_STOPPED"',
    'sysbus.cpu IsHalted',
    'sysbus.cpu PC',
  ],{systickHz:16_000_000});
  const expected=text.match(/WB_SYMBOL\n(0x[\da-f]+)/i)?.[1];
  const observed=text.match(/WB_STOPPED\n(true|false)\n(0x[\da-f]+)/i);
  const passed=Boolean(expected&&observed&&observed[1].toLowerCase()==='true'&&
    (Number(expected)&~1)===(Number(observed[2])&~1));
  return {id:'freertos-acquisition-breakpoint',...caseVerdict([{passed}]),checks:[{
    type:'breakpoint',passed,symbol:'measure_temperature',value:expected??null,observation:observed?.[2]??null,
  }],evidence:{uart,halted:observed?.[1]??null}};
}

export async function runF407Environment(input,{durationMs=450,expectFault=false,acceptance=true}={}) {
  const project=parseProject(input);
  const board=circuitBoard(project);
  if(board.id!==f407BoardId || !project.firmware?.elf || project.firmware.source!==project.source)
    throw new Error('环境记录仪需要与 F407 工程绑定的 Arm ELF。');
  if(!Number.isInteger(durationMs)||durationMs<150||durationMs>1000) throw new Error('环境记录作业长度须为 150–1000 ms。');
  const conflict=findSupplyConflict(project.wires,project.scenario,project.parts,board);
  if(conflict) throw new Error(conflict);
  const targets=bindF407I2c(project,board);
  const sensor=targets.find(target=>target.kind==='bme280');
  const bytes=Buffer.from(project.firmware.elf,'base64');
  checkFlashRange(inspectElf(bytes),1048576);
  const commands=i2cSetup(targets);
  if(acceptance) commands.push(
    'sysbus GetSymbolAddress "measure_temperature"',
    'sysbus GetSymbolAddress "draw_sample"',
    'sysbus.cpu AddHook `sysbus GetSymbolAddress "measure_temperature"` "self.InfoLog(\'WB_BREAK acquire PC={0}\', self.PC)"',
    'sysbus.cpu AddHook `sysbus GetSymbolAddress "draw_sample"` "self.InfoLog(\'WB_BREAK display PC={0}\', self.PC)"',
    'sysbus.cpu AddHookAtInterruptBegin \'self.InfoLog("WB_INTERRUPTS_ENTER")\'',
  );
  const times=[];
  for(let start=0;start<durationMs;start+=50) {
    const end=Math.min(start+50,durationMs);
    const value=project.environment.overrides[sensor?.id]??ambientAt(project.environment,start);
    commands.push(...i2cTemperature(targets,project.environment,start));
    commands.push('emulation RunFor "'+((end-start)/1000).toFixed(3)+'"','echo "WB_ENV_'+end+'"','sysbus ReadDoubleWord 0x40005414');
    times.push({ms:end,temperature:value});
  }
  const {text,uart}=await executeRenode(bytes,commands,{systickHz:16_000_000,buffer:4*1024*1024});
  const registers=[...text.matchAll(/^WB_ENV_(\d+)\n(0x[\da-f]+)$/gim)].map((match)=>({ms:Number(match[1]),sr1:match[2]}));
  if(registers.length!==times.length) throw new Error('F407 环境记录缺少 I²C 寄存器快照。');
  const trace=i2cTrace(targets);
  let firstIndex=0;
  const frames=times.map(({ms,temperature},index)=>{
    const marker=text.indexOf('\nWB_ENV_'+ms+'\n',firstIndex);
    const bus=trace(text.slice(firstIndex,marker),ms,times[index-1]?.ms??0);
    firstIndex=marker+1;
    return {ms,ambient:temperature,signals:{PB1:null,PE7:null,PA2:null},currents:{},
      voltage:null,current:0,sensors:[],edges:[],...bus,serial:index===times.length-1?uart:''};
  });
  const samples=[...uart.matchAll(/TEMP_CENTI=(-?\d+)/g)].map(match=>Number(match[1]));
  const breakpoints=text.split('\n').filter(line=>line.includes('WB_BREAK'));
  const interruptEntries=(text.match(/WB_INTERRUPTS_ENTER/g)??[]).length;
  const busLines=text.split('\n').filter(line=>/Performed read from|Child address changed|i2c1:.*(Stop|Restart|Writing)/i.test(line));
  const last=frames.at(-1).displays.find(display=>display.id==='display');
  const expectedPixels=new Uint8Array(512);
  if(expectFault) expectedPixels.fill(0x80,128,256);
  else if(samples.length) expectedPixels.fill(0xff,0,Math.min(128,Math.max(0,Math.trunc(samples.at(-1)/50))));
  const expectedDigest=oledDigest(expectedPixels);
  const checks=[
    {type:'serial',passed:uart.includes('F407 FreeRTOS READY'),observation:uart},
    {type:'sensor',passed:expectFault?uart.includes('ERR:BME280')&&lastFaultWindow(frames):
      samples.length>0&&Math.abs(samples.at(-1)-frames.at(-1).ambient*100)<=100,observation:samples},
    {type:'oledDigest',passed:Boolean(last?.enabled)&&(expectFault||samples.length>0)&&
      last.pixels.every((byte,index)=>byte===expectedPixels[index]),value:expectedDigest,observation:last?.digest??null},
    {type:'debug',passed:breakpoints.some(line=>line.includes('WB_BREAK acquire'))&&
      breakpoints.some(line=>line.includes('WB_BREAK display'))&&interruptEntries>2,
      observation:{breakpoints:breakpoints.slice(0,12),interruptEntries}},
  ];
  const appliedChecks=acceptance?checks:[];
  return {id:'freertos-environment',...caseVerdict(appliedChecks),elapsedMs:durationMs,actions:[],
    plan:{durationMs,expectFault,acceptance},checks:appliedChecks,
    evidence:{uart,frames,registers,busLines,interruptEntries,framebuffer:last?.digest??null,
      timing:'I²C 事务时间显示所属 50 ms 虚拟采样窗口，UART 时间取作业结束。'}};
}

function lastFaultWindow(frames) {
  return frames.some(frame=>frame.ms<=150&&frame.i2c.some(event=>event.address===0x76&&event.ack===false));
}
