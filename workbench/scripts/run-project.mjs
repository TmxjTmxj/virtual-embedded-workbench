import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { projectFromScenario, parseProject } from '../src/project-file.mjs';
import { runScenarioSuite } from '../src/scenario-runner.mjs';
import { projectBoard } from '../src/boards.mjs';
import { thermalAlarmSuite } from '../src/alarm-suite.mjs';
import { f407BoardId } from '../src/boards.mjs';
import { f407Example,runF407Suite } from './f407-simulation.mjs';
import { f407ButtonSuite,usesEnvironmentAcceptance } from '../src/f407-suite.mjs';
import { f407EnvironmentExample,runF407Environment,verifyEnvironmentBreakpoint } from './f407-environment.mjs';
import { nucleoExample } from '../examples/nucleo-f401re/fixture.mjs';
import { mixedProject,mixedPlan } from '../examples/f407-mixed/fixture.mjs';
import { revisionOf } from '../src/project-proposal.mjs';
import { isLED,modelPackageVersions } from '../src/parts.mjs';

const files=process.argv.slice(2);
const hash=value=>createHash('sha256').update(value).digest('hex');
const readJson=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));

try {
  let project;
  let archive;
  let builtinAlarmPin;
  if(files[0]==='--example') {
    files.shift();
    const name=files.shift();
    if(name==='nucleoF401') project=await nucleoExample();
    else if(name==='f407Mixed') project=await mixedProject();
    else if(name==='f407Button'||name==='f407Open') {
      project=await f407Example();
      if(name==='f407Open') project.wires=project.wires.filter(wire=>wire.id!=='led-ground');
    } else if(name==='f407Environment'||name==='f407SensorOpen') {
      project=await f407EnvironmentExample();
      if(name==='f407SensorOpen') project.wires=project.wires.filter(wire=>wire.id!=='sda-temp');
    } else {
    if(!['button','thermal','thermal-open','thermal-d6-old','thermal-d6','i2cLogger','i2cDisplay','spiStorage','servoPosition','nanoDivider','dualBusLogger','proMiniTiming','precisionLogger'].includes(name)) throw new Error('未知内置工程。');
    const scenario=name.startsWith('thermal')?'thermal':name;
    const firmwareName=name==='thermal-d6'?name:scenario;
    const source=await readFile(new URL('../firmware/'+firmwareName+'/'+firmwareName+'.ino',import.meta.url),'utf8');
    const hex=await readFile(new URL('../firmware/'+firmwareName+'/'+firmwareName+'.hex',import.meta.url),'utf8');
    project=projectFromScenario(scenario,source,{source,hex,origin:'compiler'});
    if(scenario==='thermal') {
      builtinAlarmPin=name.startsWith('thermal-d6')?'D6':'D9';
      if(name==='thermal-open') project.wires=project.wires.filter(wire=>wire.id!=='led-ground');
      else if(builtinAlarmPin==='D6') project.wires=project.wires.map(wire=>wire.id==='led-feed'?{...wire,a:'D6'}:wire);
    }
    }
  } else if(files.length) {
    const data=await readJson(resolve(files.shift()));
    if(data?.snapshot && data?.target) archive=data;
    project=parseProject(archive?.snapshot??data);
  }
  if(!project||!files.length||files.length>2) {
    throw new Error('用法：node scripts/run-project.mjs <工程.json | --example 名称> <验收.json | @alarm> [报告.json]');
  }
  const suiteFile=files.shift();
  const board=projectBoard(project);
  const firmwareSha256=hash(project.firmware?.hex??Buffer.from(project.firmware?.elf??'','base64'));
  if(archive && (archive.firmwareSha256!==firmwareSha256||archive.target.engine!==board.engine||
    archive.target.modelVersion!==board.modelVersion||archive.target.revision!==board.revision||
    archive.target.devices&&JSON.stringify(archive.target.devices)!==JSON.stringify(modelPackageVersions(project.parts))||
    archive.projectRevision&&archive.projectRevision!==await revisionOf(project))) {
    throw new Error('作业输入摘要、板卡修订或仿真模型版本无法匹配。');
  }
  let suite;
  if(suiteFile==='@project'&&project.testPlan) suite=project.testPlan;
  else if(suiteFile==='@alarm') suite=thermalAlarmSuite(builtinAlarmPin??project.wires.find(wire=>wire.id==='led-feed')?.a);
  else if(suiteFile==='@mixed'&&board.id===f407BoardId) suite=mixedPlan();
  else if(suiteFile==='@button'&&board.id===f407BoardId) suite=f407ButtonSuite(project);
  else if(['@environment','@environment-fault'].includes(suiteFile)&&board.id===f407BoardId) {
    suite={durationMs:450,expectFault:suiteFile==='@environment-fault'};
  }
  else if(suiteFile==='@environment-breakpoint'&&board.id===f407BoardId) suite={breakpoint:true};
  else if(suiteFile==='@replay'&&archive?.plan) suite=archive.plan;
  else if(suiteFile==='@replay'&&archive) {
    if(archive.discarded?.inputs) throw new Error('作业激励记录已截断，无法完整重放。');
    const sample=archive.samples?.at(-1);
    if(!sample||sample.ms<=0) throw new Error('作业没有可重放的样本。');
    if(board.id===f407BoardId&&usesEnvironmentAcceptance(project)) suite={durationMs:archive.elapsedMs,expectFault:false};
    else {
      const measured=Object.entries(sample.signals).filter(([pin,value])=>board.pins.includes(pin)&&value!==undefined)
        .map(([pin,value])=>({type:'gpio',pin,atMs:sample.ms,value}));
      for(const part of project.parts.filter(part=>isLED(part.kind))) {
        const current=sample.currents?.[part.id];
        if(Number.isFinite(current)) measured.push({type:'branchCurrent',partId:part.id,atMs:sample.ms,
          unit:'mA',value:current*1000,tolerance:.005});
      }
      for(const display of sample.displays??[]) measured.push({type:'oledDigest',partId:display.id,atMs:sample.ms,value:display.digest});
      const checks=archive.checks?.length?archive.checks.map(({passed,observation,...check})=>check):measured;
      suite={version:1,cases:[{id:archive.caseId??'archived-run',durationMs:sample.ms,
        environment:archive.scenarioEnvironment,
        actions:archive.inputs.filter(action=>action.atMs<=sample.ms),checks}]};
    }
  } else suite=await readJson(resolve(suiteFile));
  const results=board.id===f407BoardId&&suite.breakpoint?[await verifyEnvironmentBreakpoint(project)]:
    board.id===f407BoardId&&Object.hasOwn(suite,'expectFault')?[await runF407Environment(project,suite)]:
    board.renode?await runF407Suite(project,suite):runScenarioSuite(project,suite);
  const report={version:1,board:board.id,boardRevision:board.revision,engine:board.engine,modelVersion:board.modelVersion,
    projectSha256:hash(JSON.stringify(project)),firmwareSha256,suiteSha256:hash(JSON.stringify(suite)),
    results,verification:results.some(result=>result.verification==='failed')?'failed':
      results.every(result=>result.verification==='passed')?'passed':'not-assessed',
    passed:results.length>0&&results.every(result=>result.passed===true)};
  if(files[0]) await writeFile(resolve(files[0]),JSON.stringify(report,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  console.log(JSON.stringify({
    passed:report.passed,verification:report.verification,firmwareSha256:report.firmwareSha256,suiteSha256:report.suiteSha256,
    cases:results.map(({id,state,verification,passed,checks})=>({id,state,verification,passed,checks})),
    ...(files[0]?{report:resolve(files[0])}:{}),
  },null,2));
  process.exitCode=report.passed?0:1;
} catch(error) {
  console.error(error.message);
  process.exitCode=2;
}
