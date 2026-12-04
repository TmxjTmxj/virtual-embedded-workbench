import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {compile} from './compiler.mjs';
import {thermalAlarmSuite} from '../src/alarm-suite.mjs';
import {outputRepairTarget,repairTargets} from '../src/output-repair.mjs';
import {parseProject,projectFromScenario} from '../src/project-file.mjs';
import {revisionOf,applyProposal} from '../src/project-proposal.mjs';
import {runScenarioSuite} from '../src/scenario-runner.mjs';

const exec=promisify(execFile);
const tooling=fileURLToPath(new URL('../.tooling/repair-model/',import.meta.url));
const path=(name)=>fileURLToPath(new URL(name,new URL('../.tooling/repair-model/',import.meta.url)));
const grammar=String.raw`root ::= "{" space "\"pin\"" space ":" space ([2-9] | "10") space "}"
space ::= [ \t\n]*`;

const checksum=hex=>createHash('sha256').update(hex).digest('hex');

function repairChange({wire,pin,old}) {
  const line=old.replace(/\d+;$/,pin.slice(1)+';');
  return {command:{type:'firmware.replace',from:old,to:line},permissions:{
    lockedWires:[wire],allowed:['firmware.replace'],sourceChange:command=>command.from===old&&command.to===line,
  }};
}

async function repairSuite(project,pin) {
  if(project.scenario==='thermal')return thermalAlarmSuite(pin);
  return JSON.parse(await readFile(new URL('../examples/'+project.scenario+'/acceptance.json',import.meta.url),'utf8'));
}

async function suggestPin(context) {
  const executable=process.env.WORKBENCH_LLAMA??path('llama-b12843/llama-completion.exe');
  const model=process.env.WORKBENCH_REPAIR_MODEL??path('qwen2.5-coder-0.5b-instruct-q2_k.gguf');
  const prompt='<|im_start|>system\nSet the firmware pin from the locked wire endpoint. Extract the integer after D and return JSON only.<|im_end|>\n'+
    '<|im_start|>user\nLocked LED wire: D4. Which pin should the program use?<|im_end|>\n'+
    '<|im_start|>assistant\n{"pin":4}<|im_end|>\n'+
    '<|im_start|>user\nLocked LED wire: D7. Which pin should the program use?<|im_end|>\n'+
    '<|im_start|>assistant\n{"pin":7}<|im_end|>\n'+
    '<|im_start|>user\nLocked wire for '+context.symbol+': '+context.pin+'. Which pin should the program use?'+
    (context.previous?' The previous answer '+context.previous+' does not match the label.':'')+
    '<|im_end|>\n<|im_start|>assistant\n';
  try {
    const {stdout}=await exec(executable,['-m',model,'--no-conversation','--no-display-prompt','-c','1024','-n','24',
      '--temp',context.attempt===1?'0':'0.2','--seed',String(41+context.attempt),
      '--grammar',grammar,'-p',prompt],{cwd:tooling,windowsHide:true,timeout:60_000,maxBuffer:1_000_000,
      signal:context.signal});
    const match=stdout.match(/\{\s*"pin"\s*:\s*([2-9]|10)\s*\}/);
    if(!match)throw new Error('模型没有返回一个有效的引脚提案。');
    return {pin:'D'+match[1],model:model.split(/[\\/]/).at(-1),output:match[0]};
  } catch(error) {
    if(error.code==='ENOENT') throw new Error('本机模型或 llama-completion 未配置。请设置 WORKBENCH_LLAMA 和 WORKBENCH_REPAIR_MODEL。');
    throw new Error('本地模型调用失败：'+(error.stderr?.slice(-500)??error.message));
  }
}

export async function repairOutput(input,{provider=suggestPin,signal}={}) {
  const project=parseProject(input);
  const target=outputRepairTarget(project);
  if(!target)throw new Error('请先在支持的 UNO 实例中改接输出线，再修复与接线不同的固件引脚。');
  const {symbol,pin,old}=target;
  const suite=await repairSuite(project,pin);
  const before=runScenarioSuite(project,suite);
  if(before.every(item=>item.passed))throw new Error('此工程已通过当前接线的验收。');
  const suggestions=[];
  for(let attempt=1;attempt<=3;attempt++) {
    signal?.throwIfAborted();
    const candidate=await provider({pin,symbol,old,attempt,previous:suggestions.at(-1)?.pin,signal});
    suggestions.push(candidate);
    if(candidate.pin===pin)break;
  }
  const suggestion=suggestions.at(-1);
  if(suggestion.pin!==pin)throw new Error('三次模型建议均与锁定的接线不一致：'+suggestions.map(item=>item.pin).join(' / '));
  const {command,permissions}=repairChange(target);
  const proposal={version:1,revision:await revisionOf(project),commands:[command]};
  const transaction=await applyProposal(project,proposal,permissions);
  signal?.throwIfAborted();
  const built=await compile(transaction.project.source,transaction.project.board,{signal});
  const repaired=parseProject({...transaction.project,
    firmware:{hex:built.hex,source:transaction.project.source,origin:'compiler'}});
  const after=runScenarioSuite(repaired,suite);
  return {version:1,passed:after.every(item=>item.passed),suggestion,suggestions,proposal,before,after,
    target,
    original:transaction.before,repaired,
    firmwareSha256:checksum(built.hex)};
}

export async function repairThermal(input,options) {
  if(input?.scenario!=='thermal')throw new Error('此入口仅适用于 UNO 温控项目。');
  return repairOutput(input,options);
}

async function replayRepair(report) {
  const original=parseProject(report.original);
  const target=outputRepairTarget(original);
  if(!target||report.suggestion?.pin!==target.pin||report.proposal?.commands?.length!==1) {
    throw new Error('修复记录与原工程的锁线不匹配。');
  }
  const {permissions}=repairChange(target);
  const {project}=await applyProposal(original,report.proposal,permissions);
  const recorded=parseProject(report.repaired);
  if(!recorded.firmware||checksum(recorded.firmware.hex)!==report.firmwareSha256||
    await revisionOf({...project,firmware:recorded.firmware})!==await revisionOf(recorded)) {
    throw new Error('修复工程或已编译固件的摘要不匹配。');
  }
  const suite=await repairSuite(original,target.pin);
  const before=runScenarioSuite(original,suite);
  const after=runScenarioSuite(recorded,suite);
  return {version:1,passed:before.some(item=>!item.passed)&&after.every(item=>item.passed),
    target,firmwareSha256:report.firmwareSha256,before,after};
}

if(process.argv[1]&&fileURLToPath(import.meta.url).toLowerCase()===process.argv[1].toLowerCase()) {
  try {
    const [input,output]=process.argv.slice(2);
    if(input==='--replay') {
      if(!output)throw new Error('用法：node scripts/repair-thermal.mjs --replay <修复报告.json> [新复演报告.json]');
      const file=JSON.parse((await readFile(output,'utf8')).replace(/^\uFEFF/,''));
      const result=await replayRepair(file);
      if(process.argv[4])await writeFile(process.argv[4],JSON.stringify(result,null,2)+'\n',{encoding:'utf8',flag:'wx'});
      console.log(JSON.stringify({passed:result.passed,pin:result.target.pin,
        before:result.before.filter(item=>item.passed).length,after:result.after.filter(item=>item.passed).length}));
      process.exitCode=result.passed?0:1;
    } else {
      if(!input||!output)throw new Error('用法：node scripts/repair-thermal.mjs <工程.json | --demo | --demo=spiStorage | --demo=servoPosition> <新报告.json>');
      let project;
      if(input==='--demo'||input.startsWith('--demo=')) {
        const scenario=input.split('=')[1]??'thermal';
        if(!Object.hasOwn(repairTargets,scenario))throw new Error('此示例不支持固件引脚修复。');
        const directory=new URL('../firmware/'+scenario+'/',import.meta.url);
        const [source,hex]=await Promise.all([readFile(new URL(scenario+'.ino',directory),'utf8'),readFile(new URL(scenario+'.hex',directory),'utf8')]);
        const pin={thermal:'D6',spiStorage:'D8',servoPosition:'D5'}[scenario];
        project=projectFromScenario(scenario,source,{source,hex,origin:'builtin'});
        project.wires=project.wires.map(wire=>wire.id===repairTargets[scenario].wire?{...wire,a:pin}:wire);
      } else project=JSON.parse((await readFile(input,'utf8')).replace(/^\uFEFF/,''));
      const result=await repairOutput(project);
      await writeFile(output,JSON.stringify(result,null,2)+'\n',{encoding:'utf8',flag:'wx'});
      console.log(JSON.stringify({passed:result.passed,model:result.suggestion.model,pin:result.suggestion.pin,report:output}));
      process.exitCode=result.passed?0:1;
    }
  } catch(error) {
    console.error(error.message);
    process.exitCode=2;
  }
}
