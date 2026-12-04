import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {projectFromScenario} from '../src/project-file.mjs';
import {runScenarioSuite} from '../src/scenario-runner.mjs';
import {Eeprom25LC256} from '../src/spi-bus.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('25LC256 requires WREN, reports busy and applies block protection',()=>{
  const device=new Eeprom25LC256();
  const transaction=(bytes,ms)=>{
    device.select();
    const result=bytes.map(byte=>device.transfer(byte,ms));
    device.release(ms,true);
    return result.at(-1);
  };
  transaction([2,0,0,123],0);
  assert.equal(device.peek(0,5),255);
  transaction([6],6);
  assert.equal(transaction([5,0],6),2);
  transaction([2,0,0,123],7);
  assert.equal(transaction([5,0],8),1);
  assert.equal(device.peek(0,11.9),255);
  assert.equal(device.peek(0,12),123);
  transaction([6],13);
  transaction([1,0x0c],13);
  assert.equal(transaction([5,0],18),0x0c);
  transaction([6],19);
  transaction([2,0,0,222],19);
  assert.equal(device.peek(0,25),123);
});

for(const [name,caseCount] of [['spiStorage',5],['servoPosition',3]]) {
  test('real '+name+' firmware reproduces normal and disconnected acceptance cases',()=>{
    const source=read('firmware/'+name+'/'+name+'.ino');
    const hex=read('firmware/'+name+'/'+name+'.hex');
    const project=projectFromScenario(name,source,{source,hex,origin:'builtin'});
    const results=runScenarioSuite(project,JSON.parse(read('examples/'+name+'/acceptance.json')));
    assert.equal(results.length,caseCount);
    for(const result of results) assert.equal(result.passed,true,JSON.stringify(result.checks));
  });
}
