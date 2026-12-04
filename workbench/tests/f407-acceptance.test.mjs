import {mixedProject,mixedPlan} from '../examples/f407-mixed/fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {f407Example,runF407Suite} from '../scripts/f407-simulation.mjs';
import {f407ButtonSuite,usesEnvironmentAcceptance} from '../src/f407-suite.mjs';
import {verificationOf} from '../src/verification.mjs';

test('F407 button plan keeps the same original target if the lamp is removed or replaced',async()=>{
  const original=await f407Example();
  const detached={...original,parts:original.parts.filter(part=>part.id!=='led')};
  const spare={...original.parts.find(part=>part.id==='led'),id:'spare'};
  assert.deepEqual(f407ButtonSuite(detached),f407ButtonSuite(original));
  assert.deepEqual(f407ButtonSuite({...detached,parts:[spare,...detached.parts]}),f407ButtonSuite(original));
  assert.equal(verificationOf(f407ButtonSuite({...original,firmware:{...original.firmware,origin:'elf'}}).cases[0].checks),'not-assessed');
});

test('Renode preserves the F407 button acceptance plan across five assembly states', {
  skip:!process.env.WORKBENCH_TEST_RENODE, timeout:120_000,
},async()=>{
  const original=await f407Example();
  const fixed=f407ButtonSuite(original);
  const disconnectedDisplay={...original,parts:[...original.parts,{id:'extra-screen',kind:'ssd1306',
    pins:['BB:J1','BB:J2','BB:J3','BB:J4','BB:J5']}]};
  assert.equal(usesEnvironmentAcceptance(disconnectedDisplay),false);
  const open={...original,wires:original.wires.filter(wire=>wire.id!=='led-ground')};
  const detached={...original,parts:original.parts.filter(part=>part.id!=='led')};
  const otherLamp={...detached,parts:[{...original.parts.find(part=>part.id==='led'),id:'spare'},...detached.parts]};
  const restored={...detached,parts:original.parts};
  for(const [project,expected,reason] of [
    [original,'passed'],[open,'failed'],[detached,'failed','target-missing'],
    [otherLamp,'failed','target-missing'],[restored,'passed'],[disconnectedDisplay,'passed'],
  ]) {
    const [result]=await runF407Suite(project,f407ButtonSuite(project));
    assert.equal(result.state,'completed');
    assert.equal(result.verification,expected);
    assert.deepEqual(result.plan,fixed);
    assert.equal(result.checks.length,3);
    assert.equal(result.checks.at(-1).partId,'led');
    if(reason) assert.equal(result.checks.at(-1).reason,reason);
    if(project===otherLamp) assert.ok(result.evidence.frames.find(frame=>frame.ms===20).currents.spare>0);
  }
  const observed={...original,firmware:{...original.firmware,origin:'elf'}};
  const [result]=await runF407Suite(observed,f407ButtonSuite(observed));
  assert.equal(result.passed,false);
  assert.equal(result.verification,'not-assessed');
});

test('Renode mixed job retains GPIO during an isolated I²C fault and registers two OLED addresses',{
  skip:!process.env.WORKBENCH_TEST_RENODE,timeout:90_000,
},async()=>{
  const project=await mixedProject();
  const [good]=await runF407Suite(project,mixedPlan());
  assert.ok(good.passed,JSON.stringify(good.checks));
  assert.deepEqual(good.evidence.frames.at(-1).displays.map(display=>display.id),['display','display2']);
  const [partial]=await runF407Suite({...project,wires:project.wires.filter(wire=>wire.id!=='sda-temp')},mixedPlan(false));
  assert.ok(partial.passed,JSON.stringify(partial.checks));
  const collision={...project,wires:project.wires.map(wire=>wire.id==='display2-sa0'?{...wire,a:'BB:I5'}:wire)};
  await assert.rejects(runF407Suite(collision,mixedPlan()),/0x3c 冲突：display、display2/);
});
