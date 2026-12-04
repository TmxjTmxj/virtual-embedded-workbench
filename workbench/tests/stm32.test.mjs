import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectElf, checkFlashRange, parseProbes, parseTarget } from '../scripts/stm32.mjs';

const serial='002300263038511234333935';
const output='ST-LINK SN : '+serial+'\nDevice ID : 0x413\nDevice name : STM32F40x/F41x\nVoltage : 3.31V\nFlash size : 1 MBytes';
test('reports the actual no-probe state, and parses only explicit probe serials',()=>{
  assert.deepEqual(parseProbes('===== STLink Interface =====\nNo ST-Link detected!'),[]);
  assert.deepEqual(parseProbes('ST-LINK SN : '+serial+'\n'),[{serial}]);
  assert.throws(()=>parseProbes('unknown output'),{code:'PROBE_OUTPUT'});
});
test('target read couples serial with hardware ID and flash size; missing target is not success',()=>{
  const device=parseTarget(output,serial);
  assert.equal(device.deviceId,'0x413');
  assert.equal(device.flashBytes,1048576);
  assert.equal(device.voltage,'3.31V');
  assert.throws(()=>parseTarget(output,'DEADBEEF'),{code:'NO_TARGET'});
  assert.throws(()=>parseTarget(output+'\nError: No STM32 target found',serial),{code:'NO_TARGET'});
});
test('protects probe programming from wrong ELF architecture, bad segments and out-of-range flash',()=>{
  const elf=Buffer.alloc(100);
  elf.writeUInt32BE(0x7f454c46);
  elf[4]=elf[5]=1;
  elf.writeUInt16LE(2,16);
  elf.writeUInt16LE(40,18);
  elf.writeUInt32LE(52,28);
  elf.writeUInt16LE(32,42);
  elf.writeUInt16LE(1,44);
  elf.writeUInt32LE(1,52);
  elf.writeUInt32LE(84,56);
  elf.writeUInt32LE(0x08002000,64);
  elf.writeUInt32LE(12,68);
  elf.writeUInt32LE(12,72);
  const valid=inspectElf(elf);
  assert.deepEqual(valid,[{start:0x08002000,end:0x0800200c}]);
  assert.doesNotThrow(()=>checkFlashRange(valid,16384));
  assert.throws(()=>checkFlashRange(valid,8192),{code:'FLASH_RANGE'});
  elf.writeUInt32LE(99,56);
  assert.throws(()=>inspectElf(elf),{code:'INVALID_ELF'});
  elf.writeUInt16LE(83,18);
  assert.throws(()=>inspectElf(elf),{code:'INVALID_ELF'});
});
