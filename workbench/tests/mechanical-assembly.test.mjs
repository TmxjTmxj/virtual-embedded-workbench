import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {BufferAttribute,BufferGeometry,BoxGeometry,Quaternion,Vector3} from 'three';
import {assemblyBoard,decodeMesh,emptyMechanical,normalizeMechanical,originDatum,removeMechanicalBody,
  bodyManipulator,measuredJointDrive,solveMechanical,worldDatum} from '../src/mechanical-assembly.mjs';
import {importMesh,newShape} from '../src/mechanical-import.mjs';
import {circuitBoard} from '../src/circuit.mjs';
import {assemblyManifest,electricalNetlist,parseProject} from '../src/project-file.mjs';
import {createAssemblyJournal,replayAssemblyJournal} from '../src/assembly-journal.mjs';
import {exportAssemblyPack,mergeAssemblyPack} from '../src/assembly-pack.mjs';
import {defaultMount,makeFreePart,nextPartMount} from '../src/free-assembly.mjs';
import {Uno} from '../src/uno.mjs';
import {defaultBoardId} from '../src/boards.mjs';
import {describeMateSurface} from '../src/mate-geometry.mjs';

const mount=(x,y,z)=>({x,y,z,orientation:[0,0,0,1]});
const datum=(point,normal)=>({point,normal});
const model=(id,position)=>({id,name:id,vertices:newShape('block',[12,4,8]),mount:position});
const mate=(id,type,parent,child,fields={})=>({id,type,parent,child,a:originDatum,b:originDatum,offset:0,twist:0,flip:false,
  suppressed:false,...(type==='rigid'?{}:{min:-90,max:90,drive:0}),...fields});
const blank={version:6,board:defaultBoardId,breadboard:'free',scenario:'blank',source:'',parts:[],wires:[]};
const near=(actual,expected)=>assert.ok(actual.every((n,i)=>Math.abs(n-expected[i])<1e-6),JSON.stringify(actual));

test('manual surface mates position a rigid board, rotate one child and preserve topology through project/log round trips',()=>{
  const led=makeFreePart('diode','led',{x:40,y:0,z:8,rotation:0});
  const parts=[led],wires=[{id:'input',a:'D9',b:led.pins[0],color:'#005522',lift:10}];
  const initial=parseProject({...blank,parts,wires});
  const plate=model('plate',mount(8,5,11)),latch=model('latch',mount(85,8,17));
  const boardMate=mate('board-mate','rigid','plate',assemblyBoard,{a:datum([4,4,3],[0,1,0]),offset:2});
  const hinge=mate('latch-mate','hinge','plate','latch',{a:datum([5,4,3],[0,0,1]),
    b:datum([2,0,1],[0,1,0]),offset:2,drive:45});
  const leads=mate('led-mate','slider','latch',led.id,{drive:12,min:0,max:20});
  const project=parseProject({...initial,mechanical:{models:[plate,latch],mates:[boardMate,hinge,leads],ground:['plate']}});
  const layout=circuitBoard(project);
  const pivot=worldDatum(hinge.b,layout.poses.get('latch'));
  near(pivot.point,[13,9,16]);
  near(pivot.normal,[0,0,1]);
  near([layout.mount.x,layout.mount.y,layout.mount.z],[12,11,14]);
  assert.notDeepEqual(layout.breadboard.anchors[led.pins[0]],circuitBoard(initial).breadboard.anchors[led.pins[0]]);
  assert.deepEqual(electricalNetlist(project),electricalNetlist(initial));
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))),project);
  const journal=createAssemblyJournal(initial);
  journal.record(project,'用户配合');
  assert.deepEqual(replayAssemblyJournal(initial,journal.export()),project);
  const adjusted=parseProject({...project,mechanical:{...project.mechanical,
    mates:project.mechanical.mates.map(link=>link.id===hinge.id?{...link,drive:27}:link)}});
  journal.record(adjusted,'修改铰链试动');
  assert.ok(!JSON.stringify(journal.export().steps[1]).includes(plate.vertices));
  assert.deepEqual(replayAssemblyJournal(initial,journal.export()),adjusted);
  assert.equal(assemblyManifest(project).mechanical.models.length,2);
  assert.equal(assemblyManifest(project).mechanical.models[0].vertices,undefined);
  assert.throws(()=>exportAssemblyPack(project),/完整工程/);
});

test('constraints reject conflicts and portable packs remap joint peers and retain mesh geometry',async()=>{
  const file=new File(['v 0 0 0\nv 2 0 0\nv 0 1 0\nf 1 2 3\n'],'manual.obj');
  const vertices=await importMesh(file,10,'z');
  near(decodeMesh({vertices}).min,[0,0,-10]);
  near(decodeMesh({vertices}).max,[20,0,0]);
  const root={id:'base',name:'手动底座',mount:mount(2,3,4),vertices};
  const child=model('arm',mount(31,2,8));
  const link=mate('joint','hinge','base','arm');
  const state={models:[root,child],mates:[link],ground:['base']};
  assert.throws(()=>normalizeMechanical({...state,ground:['arm']},[]),/已固定/);
  assert.throws(()=>normalizeMechanical({...state,mates:[link,mate('extra','rigid',assemblyBoard,'arm')]},[]),/已有生效配合/);
  assert.throws(()=>normalizeMechanical({...state,ground:[],mates:[link,mate('loop','rigid','arm','base')]},[]),/闭环/);
  assert.throws(()=>normalizeMechanical({...state,mates:[{...link,drive:91}]},[]),/行程/);
  const undoable=removeMechanicalBody(state,'base');
  assert.deepEqual(undoable.mates,[]);
  assert.deepEqual(undoable.ground,[]);
  const project=parseProject({...blank,mechanical:state});
  const pack=exportAssemblyPack(project);
  let counter=0;
  const imported=mergeAssemblyPack(parseProject(blank),pack,{offset:10,newId:()=>String(++counter)});
  const [a,b]=imported.mechanical.models;
  assert.equal(a.vertices,root.vertices);
  assert.deepEqual(imported.mechanical.ground,[a.id]);
  assert.deepEqual([imported.mechanical.mates[0].parent,imported.mechanical.mates[0].child],[a.id,b.id]);
  assert.equal(a.mount.x,12);
});

test('a wired RC servo driven by the actual AVR firmware moves the bound mechanical hinge',async()=>{
  const servo=makeFreePart('servo','rcServo',{x:35,y:0,z:15,rotation:0});
  const arm=model('arm',mount(50,5,15));
  const hinge=mate('horn','hinge',servo.id,'arm',{servo:servo.id,min:-45,max:45});
  const state=normalizeMechanical({...emptyMechanical,models:[arm],mates:[hinge]},[servo]);
  const hex=await readFile(new URL('../firmware/servoPosition/servoPosition.hex',import.meta.url),'utf8');
  const board=circuitBoard({...blank,parts:[servo]});
  const wires=['GND2','5V','D9'].map((a,i)=>({id:'line-'+i,a,b:servo.pins[i],color:'#449977',lift:10}));
  const runtime=new Uno(hex,wires,'blank',[servo],undefined,board);
  const initial=solveMechanical(state,defaultMount,[servo]).get('arm');
  runtime.advance(180);
  const frame=runtime.frame();
  assert.equal(frame.actuators[0].status,'tracking');
  assert.equal(frame.actuators[0].id,servo.id);
  const next=solveMechanical(state,defaultMount,[servo],frame.actuators).get('arm');
  assert.notDeepEqual(next.orientation,initial.orientation);
  near([measuredJointDrive({...hinge,servoReverse:true},frame.actuators)],[-measuredJointDrive(hinge,frame.actuators)]);
  near([next.x,next.y,next.z],[35,0,15]);
});

test('viewport edits lift along Y, rotate around a visible center, and carry wired and mated children',()=>{
  const plate=model('base',mount(8,9,10));
  const lamp=makeFreePart('light','led',{x:2,y:0,z:5,rotation:0});
  const link=mate('lamp-mate','rigid','base',lamp.id,{a:datum([5,16,1],[0,1,0])});
  const mechanical=normalizeMechanical({models:[plate],mates:[link],ground:[]},[lamp]);
  const pose=solveMechanical(mechanical,defaultMount,[lamp]).get(plate.id);
  const control=bodyManipulator(plate.id,pose,[0,0,5]);
  const rotation=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2);
  const lifted=control.position.clone().add(new Vector3(0,30,0));
  const edit=control.edit(lifted,rotation);
  const preview=solveMechanical(mechanical,defaultMount,[lamp],[],edit);
  near([preview.get(lamp.id).x,preview.get(lamp.id).y,preview.get(lamp.id).z],[13,43,31]);
  const saved=parseProject({...blank,parts:[lamp],mechanical:{...mechanical,models:[{...plate,mount:edit.pose}]}});
  const board=circuitBoard(saved);
  near(board.breadboard.anchors[lamp.pins[0]],[13,43,37.1]);
  near(worldDatum(originDatum,board.poses.get(lamp.id)).normal,[0,0,1]);
  const slots=[];
  for(let i=0;i<8;i++)slots.push({mount:nextPartMount(board,slots)});
  assert.ok(new Set(slots.map(slot=>slot.mount.y)).size>1);
});

test('a joint manipulator follows a rotated parent axis and saturates at both stops',()=>{
  const fixed=mount(2,6,9);
  const hinge=mate('turn','hinge','base','child',{a:datum([0,3,5],[1,0,0]),min:-20,max:30,drive:10});
  const crank=bodyManipulator('child',fixed,[0,0,0],hinge,fixed);
  const rotate=angle=>crank.orientation.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),angle*Math.PI/180));
  assert.equal(crank.edit(crank.position,rotate(43)).drive,30);
  assert.equal(crank.edit(crank.position,rotate(-83)).drive,-20);
  const slide={...hinge,type:'slider',min:0,max:18,drive:5};
  const block=bodyManipulator('child',fixed,[0,0,0],slide,fixed);
  near(block.position.toArray(),[7,9,14]);
  assert.equal(block.edit(block.position.clone().add(new Vector3(50,70,0)),block.orientation).drive,18);
  assert.equal(block.edit(block.position.clone().add(new Vector3(-50,70,0)),block.orientation).drive,0);
});

test('coincident and concentric mates on one shaft leave only rotation, while either mate can be suppressed',()=>{
  const support=model('support',mount(4,12,6)),shaft=model('shaft',mount(31,42,19));
  const axis={...originDatum,feature:'axis',radius:2.5},plane={...originDatum,feature:'plane'};
  const coaxial=mate('axes','concentric','support','shaft',{a:axis,b:axis});
  const seat=mate('end','plane','support','shaft',{a:{...plane,point:[0,5,0]},b:plane});
  const assembly={models:[support,shaft],mates:[coaxial,seat],ground:['support']};
  const project=parseProject({...blank,mechanical:assembly});
  const poses=circuitBoard(project).poses;
  assert.equal(poses.dofs.get('shaft'),1);
  near([poses.get('shaft').x,poses.get('shaft').y,poses.get('shaft').z],[4,17,6]);
  const angle=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),1).toArray();
  const candidate=solveMechanical(project.mechanical,defaultMount,[],[],{id:'shaft',pose:{x:80,y:71,z:32,orientation:angle}});
  near([candidate.get('shaft').x,candidate.get('shaft').y,candidate.get('shaft').z],[4,17,6]);
  near(candidate.get('shaft').orientation,angle);
  const suppressed=parseProject({...project,mechanical:{...assembly,mates:[coaxial,{...seat,suppressed:true}]}});
  assert.equal(circuitBoard(suppressed).poses.dofs.get('shaft'),2);
  assert.equal(circuitBoard(suppressed).poses.get('shaft').y,42);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))),project);
});

test('independent datum parents fix a component without silently accepting conflicting dimensions',()=>{
  const base=model('base',mount(0,0,0)),wall=model('wall',mount(20,0,0)),part=model('moving',mount(70,26,-9));
  const y=originDatum,x={point:[0,0,0],normal:[1,0,0]},z={point:[0,0,0],normal:[0,0,1]};
  const height=mate('height','distance','base','moving',{a:y,b:y,offset:15});
  const stop=mate('stop','plane','wall','moving',{a:x,b:x});
  const front=mate('front','plane','base','moving',{a:z,b:z});
  const mechanical={models:[base,wall,part],ground:['base','wall'],mates:[height,stop,front]};
  const design=parseProject({...blank,mechanical});
  const pose=circuitBoard(design).poses.get('moving');
  near([pose.x,pose.y,pose.z],[20,15,0]);
  assert.equal(circuitBoard(design).poses.dofs.get('moving'),0);
  assert.throws(()=>parseProject({...blank,mechanical:{...mechanical,mates:[...mechanical.mates,{...height,id:'conflict',offset:60}]}}),/配合冲突/);
  const parallel=mate('parallel','parallel','base','moving',{a:x,b:x,flip:true});
  const floating=parseProject({...blank,mechanical:{...mechanical,mates:[parallel]}});
  assert.equal(circuitBoard(floating).poses.dofs.get('moving'),4);
  near(worldDatum(x,circuitBoard(floating).poses.get('moving')).normal,[-1,0,0]);
});

test('mesh selection highlights a whole flat face and recovers the bore and shaft axes from triangles',()=>{
  const box=new BoxGeometry(10,4,7);
  const face=describeMateSurface(box,0);
  assert.equal(face.feature,'plane');
  assert.equal(face.vertices.length,18);
  assert.equal(describeMateSurface(box,0,true),undefined);
  for(const [kind,dimensions,radii] of [['shaft',[6,20,6],[3]],['sleeve',[20,12,6],[3,10]]]) {
    const mesh=decodeMesh({vertices:newShape(kind,dimensions)});
    const geometry=new BufferGeometry().setAttribute('position',new BufferAttribute(mesh.positions,3));
    const axes=new Set();
    for(let i=0;i<mesh.positions.length/9;i++) {
      const datum=describeMateSurface(geometry,i,true);
      if(datum) {
        near(datum.normal.toArray(),[0,1,0]);
        axes.add(Math.round(datum.radius));
      }
    }
    assert.deepEqual([...axes].sort((a,b)=>a-b),radii);
  }
});
