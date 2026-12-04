import test from 'node:test';
import assert from 'node:assert/strict';
import { f407Example } from '../scripts/f407-simulation.mjs';
import { startF407Live } from '../scripts/f407-live.mjs';
import { canRunStm32Interactively } from '../src/f407-suite.mjs';

test('a fixed F407 validation plan stays in batch execution',async()=>{
  const project=await f407Example();
  assert.equal(canRunStm32Interactively(project),true);
  assert.equal(canRunStm32Interactively({...project,testPlan:{}}),false);
  assert.equal(canRunStm32Interactively({...project,scenario:'f407Environment'}),false);
});

test('resident F407 GPIO, UART and current respond to pulses in the next virtual step',{
  skip:!process.env.WORKBENCH_TEST_RENODE,timeout:45000,
},async()=>{
  const session=await startF407Live(await f407Example());
  try {
    const idle=await session.step({});
    assert.equal(idle.frame.ms,5);
    assert.equal(idle.frame.signals.PE7,0);
    const on=await session.step({buttons:[{partId:'button',durationMs:2}]});
    assert.equal(on.frame.ms,7);
    assert.deepEqual(on.inputs,[{type:'button',atMs:5,partId:'button',durationMs:2}]);
    assert.equal(on.frame.signals.PE7,1);
    assert.ok(on.frame.currents.led>.003);
    const released=await session.step({});
    assert.equal(released.frame.ms,12);
    assert.equal(released.frame.signals.PB1,0);
    const off=await session.step({buttons:[{partId:'button',durationMs:5}]});
    assert.equal(off.frame.ms,17);
    assert.equal(off.frame.signals.PE7,0);
    assert.equal(off.frame.currents.led,0);
    assert.match(idle.frame.serial+on.frame.serial+released.frame.serial+off.frame.serial,/F407 READY[\s\S]*EXTI1 LED ON[\s\S]*EXTI1 LED OFF/);
  } finally {await session.close();}
});
