import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ambientAt, normalizeEnvironment, parseProfileCsv, profileCsv } from '../src/environment.mjs';
import { parseProject, projectFromScenario } from '../src/project-file.mjs';
import { runScenarioSuite } from '../src/scenario-runner.mjs';
import { Uno } from '../src/uno.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const fixture=(name,file)=>read('firmware/'+name+'/'+name+'.'+file);
const example=scenario=>{
  const source=fixture(scenario,'ino');
  return projectFromScenario(scenario,source,{source,hex:fixture(scenario,'hex')});
};

test('profile CSV round-trips, validates order and supports step, ramp and final hold',()=>{
  const points=parseProfileCsv('\uFEFFtime_ms,temperature_c\r\n0,-5.5\r\n250,35\r\n');
  assert.deepEqual(parseProfileCsv(profileCsv(points)),points);
  const base={temperature:25,points,overrides:{}};
  assert.equal(ambientAt(normalizeEnvironment({...base,mode:'step'},[]),249.99),-5.5);
  assert.equal(ambientAt(normalizeEnvironment({...base,mode:'step'},[]),250),35);
  const ramp=normalizeEnvironment({...base,mode:'linear'},[]);
  assert.equal(ambientAt(ramp,125),14.75);
  assert.equal(ambientAt(ramp,4000),35);
  for(const text of ['1,20\n2,21','0,20\n0,25','0,20\n1.5,25','0,200','0,','0,NaN']) {
    assert.throws(()=>parseProfileCsv(text));
  }
});

test('version 4 migrates, version 5 preserves environment and checks sensor identity',()=>{
  const project=example('thermal');
  const restored=parseProject({...project,version:4});
  assert.equal(restored.version,6);
  assert.equal(restored.environment.temperature,25);
  const environment={...restored.environment,temperature:31.625,overrides:{lm35:-2}};
  const portable=parseProject(JSON.parse(JSON.stringify({...restored,environment})));
  assert.deepEqual(portable.environment,environment);
  assert.throws(()=>parseProject({...restored,environment:{...environment,overrides:{bogus:31}}}),/传感器/);
});

test('compiled LM35 alarm follows timed inputs, hysteresis and reattached environment',()=>{
  const project=example('thermal');
  const suite=JSON.parse(read('examples/thermal/environment-acceptance.json'));
  const results=runScenarioSuite(project,suite);
  for(const result of results) assert.equal(result.passed,true,JSON.stringify(result.checks));
  assert.equal(results.reduce((total,result)=>total+result.checks.length,0),22);
  const exported={...project,environment:suite.cases[0].environment};
  const replay={version:1,cases:[{...suite.cases[0],environment:undefined}]};
  assert.equal(runScenarioSuite(JSON.parse(JSON.stringify(exported)),replay)[0].passed,true);
});

test('LM75B virtual conversion samples a ramp at its acquisition time and supports live local inputs',()=>{
  const project=example('i2cLogger');
  const environment={temperature:25,mode:'linear',points:[{ms:0,temperature:20},{ms:500,temperature:45}],overrides:{}};
  const uno=new Uno(project.firmware.hex,project.wires,project.scenario,project.parts,environment);
  uno.advance(150);
  let frame=uno.frame();
  assert.ok(Math.abs(frame.ambient-27.5)<.001);
  assert.equal(frame.sensors[0].temperature,25.5);
  assert.equal(uno.i2c.peek('memory',0x21),164);
  assert.match(frame.serial,/LOG_Q8=164/);
  uno.setSensorTemperature('sensor',-10.125);
  frame=uno.frame();
  assert.equal(frame.sensors[0].input,-10.125);
  assert.equal(frame.sensors[0].temperature,25.5);
  uno.advance(80);
  frame=uno.frame();
  assert.equal(frame.sensors[0].temperature,-10.125);
  assert.ok(Math.abs(frame.ambient-31.5)<.001);
  uno.setSensorTemperature('sensor',null);
  uno.advance(100);
  assert.equal(uno.frame().sensors[0].temperature,35.5);
});

