import assert from 'node:assert/strict';
import test from 'node:test';
import {Group,Vector3} from 'three';
import {assemblyItems,createCatMechanical} from '../src/cat-mechanical.mjs';
import {headJoint,motionJoints,normalizeCatMounts,parseCatBytes} from '../src/cat-motion.mjs';
import {makeCatProject} from '../src/cat-project.mjs';
import {createAssemblyJournal,replayAssemblyJournal} from '../src/assembly-journal.mjs';
import {assemblyManifest,parseProject} from '../src/project-file.mjs';
import {createCatAcceptance} from '../src/cat-acceptance.mjs';

test('CAT preview articulates the face on its local pivot without moving the carrier or neighboring parts',()=>{
  const base=new Group();
  const assembly=createCatMechanical(base);
  const {parts}=makeCatProject();
  assembly.sync(parts);
  for(const {id} of assemblyItems)assert.ok(assembly.object(id).visible,id);
  const head=assembly.object(headJoint.id);
  const before=head.position.clone();
  const carrier=assembly.object('carrier').position.clone();
  const leg=assembly.object('cat-servo-pa0').position.clone();
  const movingSurface=head.children.find(child=>child.isGroup);
  assembly.setAngle(headJoint.id,25);
  assert.equal(assembly.getAngle(headJoint.id),25);
  const normal=new Vector3(-1,0,0).applyQuaternion(movingSurface.quaternion);
  assert.ok(normal.y>.4,'The OLED face must pitch upwards.');
  assert.deepEqual(head.position,before);
  assert.deepEqual(assembly.object('carrier').position,carrier);
  assert.deepEqual(assembly.object('cat-servo-pa0').position,leg);
  assembly.setAngle(headJoint.id,90);
  assert.equal(assembly.getAngle(headJoint.id),headJoint.max);

  assembly.mode('exploded',23);
  assert.notDeepEqual(head.position,before);
  assembly.mode('assembled',23);
  assert.deepEqual(head.position,before);
  assembly.sync(parts.filter(part=>part.id!=='cat-display'));
  assert.equal(head.visible,false);
  assembly.sync(parts);
  assert.equal(head.visible,true);
  assembly.select(headJoint.id,true);
  assert.equal(assembly.object('carrier').visible,false);
  assert.equal(head.visible,true);
});

test('live CAT PWM drives only the assigned joint; hex and ASCII input preserve the entered bytes',()=>{
  const assembly=createCatMechanical(new Group());
  assembly.sync(makeCatProject().parts);
  assembly.setAngle(headJoint.id,28);
  const servo=motionJoints[2];
  assembly.drive({actuators:[{id:servo.id,status:'tracking',commandPercent:25}]});
  assert.equal(assembly.getAngle(servo.id),45);
  assert.equal(assembly.getAngle(headJoint.id),28);
  assert.equal(assembly.getAngle(motionJoints[1].id),0);
  assert.deepEqual(parseCatBytes('31, 30，0x44 00','hex'),[0x31,0x30,0x44,0]);
  assert.deepEqual(parseCatBytes('10','ascii'),[0x31,0x30]);
  assert.throws(()=>parseCatBytes('0x300','hex'),/HEX/);
  assert.throws(()=>parseCatBytes('站立','ascii'),/ASCII/);
});

test('CAT offsets, axes, home and limits round-trip and replay without changing the wiring',()=>{
  const fixture='cat-servo-pa0';
  const original=makeCatProject();
  const catMounts={[fixture]:{offset:[2,3,-1],axis:'−Y',min:-20,max:30,zero:7}};
  const saved=parseProject(JSON.parse(JSON.stringify({...original,catMounts})));
  assert.deepEqual(saved.catMounts,catMounts);
  assert.deepEqual(saved.wires,original.wires);
  assert.deepEqual(assemblyManifest(saved).catMounts,catMounts);
  const journal=createAssemblyJournal(original);
  journal.record(saved,'校准');
  assert.deepEqual(replayAssemblyJournal(original,journal.export()).catMounts,catMounts);
  const model=createCatMechanical(new Group());
  model.sync(saved.parts);
  model.calibrate(catMounts);
  assert.deepEqual(model.object(fixture).position.toArray(),[-24,-10,32]);
  const rotor=model.object(fixture).children.find(child=>child.isGroup);
  model.drive({actuators:[{id:fixture,status:'tracking',commandPercent:50}]});
  assert.equal(model.getAngle(fixture),7);
  assert.ok(rotor.quaternion.y<0&&rotor.quaternion.x===0&&rotor.quaternion.z===0);
  model.setAngle(fixture,55);
  assert.equal(model.getAngle(fixture),30);
  assert.throws(()=>normalizeCatMounts({[fixture]:{...catMounts[fixture],min:80}}),/关节限位/);
});

test('CAT acceptance distinguishes blocked input from an acknowledged output failure',()=>{
  const bench=createCatAcceptance(()=>true);
  const empty={cat:{leds:[]},actuators:[],displays:[]};
  bench.start('radio');
  bench.sample({...empty,ms:20});
  bench.sample({...empty,ms:40,uartInput:{port:'radio',byte:0x31,accepted:false,reason:'断线',atMs:20}});
  assert.equal(bench.result().steps[0].state,'blocked');
  assert.equal(bench.result().steps[1].state,'cancelled');
  bench.start('radio');
  bench.sample({...empty,ms:60});
  bench.sample({...empty,ms:80,uartInput:{port:'radio',byte:0x31,accepted:true,atMs:60}});
  bench.sample({...empty,ms:1080});
  assert.equal(bench.result().steps[0].state,'failed');
  assert.equal(bench.result().steps[1].state,'waiting');
});
