import * as T from 'three';
import board from '../examples/custom-models/cat-deskpet-v11.board.json' with {type:'json'};
import {catFixtures,catHeaders,catMounts,carrierReference} from './cat-carrier.mjs';
import {axisVector,catCalibration,headJoint,jointAngle,motionJoints,servoAngle} from './cat-motion.mjs';

const palette={shell:'#c8d0d2',board:'#234e45',steel:'#a6b6bd',plastic:'#203441',
  servo:'#236892',foot:'#293a43',link:'#bdc7c5',battery:'#a2b0b7',gold:'#aa8548',face:'#101a20'};
const radians=T.MathUtils.degToRad;
const metals=new Set(['steel','gold','link','battery']);
const materials=new Map();
function solid(parent,geometry,position,color) {
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({
    color:palette[color],roughness:.58,metalness:metals.has(color)?.28:.03,
  }));
  const item=new T.Mesh(geometry,materials.get(color));
  item.position.fromArray(position);
  parent.add(item);
  return item;
}
const box=(parent,size,position,color)=>solid(parent,new T.BoxGeometry(...size),position,color);
function cylinder(parent,radius,length,position,color,axis='y') {
  const body=solid(parent,new T.CylinderGeometry(radius,radius,length,24),position,color);
  if(axis==='x')body.rotation.z=Math.PI/2;
  if(axis==='z')body.rotation.x=Math.PI/2;
  return body;
}
function carrierMesh(parent) {
  const outline=new T.Shape();
  board.outline.forEach(([x,z],index)=>outline[index?'lineTo':'moveTo'](x,-z));
  outline.closePath();
  for(const {at:[x,z],drill} of catMounts) {
    const hole=new T.Path();
    hole.absarc(x,-z,drill/2,0,Math.PI*2,true);
    outline.holes.push(hole);
  }
  const pcb=solid(parent,new T.ExtrudeGeometry(outline,{depth:1.6,bevelEnabled:false}),[0,0,0],'board');
  pcb.rotation.x=-Math.PI/2;
  for(const [ref,header] of Object.entries(catHeaders)) {
    if(ref==='U1')continue;
    for(const {at:[x,z]} of Object.values(header)) {
      box(parent,[1.85,1.7,1.85],[x,2.45,z],'plastic');
      box(parent,[.72,.28,.72],[x,3.43,z],'gold');
    }
  }
  for(const {at:[x,z]} of catMounts)cylinder(parent,1.6,.7,[x,2,z],'steel');
}
const partDatum=(ref,y)=>{
  const pads=Object.values(catHeaders[ref]).map(pad=>pad.at);
  const center=index=>{
    const values=pads.map(pad=>pad[index]);
    return (Math.min(...values)+Math.max(...values))/2+carrierReference[index];
  };
  return [center(0),y,center(1)];
};

export const assemblyItems=[
  {id:'housing',label:'STEP 底座'},
  {id:'carrier',label:'v1.1 载板'},
  {id:'controller',label:'STM32 核心板'},
  ...['cat-display','cat-servo-pa0','cat-servo-pa1','cat-servo-pa2','cat-servo-pa3','cat-servo-pa6',
    'cat-voice','cat-radio','cat-battery','cat-mic','cat-speaker'].map(id=>({
    id,label:id==='cat-display'?'OLED 头部':catFixtures[id].label,fixture:true,
  })),
];

export function createCatMechanical(housing,screenMaterial) {
  const mounted=new T.Group();
  mounted.add(housing);
  housing.userData.catPart='housing';
  const entries=new Map();
  const joints=new Map();
  const installed=new Set();
  let view='assembled',spread=24,isolate=false,selected=headJoint.id,mounts;
  function component(id,origin,separate) {
    const group=new T.Group();
    group.userData.catPart=id;
    group.position.fromArray(origin);
    mounted.add(group);
    entries.set(id,{group,origin,separate});
    return group;
  }
  function revolute(spec,assembly) {
    const axis=new T.Vector3().fromArray(spec.axis).normalize();
    const rotor=new T.Group();
    assembly.add(rotor);
    joints.set(spec.id,{spec,rotor,axis,value:0});
    return rotor;
  }
  const [x,z]=carrierReference;
  carrierMesh(component('carrier',[x,.25,z],[0,.9,0]));
  const controller=component('controller',partDatum('U1',5.5),[0,1.7,0]);
  box(controller,[21,1.6,53],[0,0,0],'servo');
  box(controller,[7,1,7],[0,1.3,0],'plastic').rotation.y=Math.PI/4;
  box(controller,[8,3,6],[0,1.9,-23],'steel');
  for(const side of [-1,1])for(let pin=0;pin<20;pin++)box(controller,[.65,1.4,.65],[side*9.1,-1.1,(pin-9.5)*2.54],'gold');

  const face=component(headJoint.id,headJoint.pivot,[-1,.28,0]);
  cylinder(face,2.2,22,[0,0,0],'steel','z');
  box(face,[11,3.5,18],[5.4,-.2,0],'shell');
  const mask=revolute(headJoint,face);
  box(mask,[2.4,18,35],[-1.6,3,0],'plastic');
  box(mask,[1.25,16.8,32.8],[-3,3,0],'face');
  if(screenMaterial) {
    const screen=new T.Mesh(new T.PlaneGeometry(30,15),screenMaterial);
    screen.position.set(-3.66,3,0);
    screen.rotation.y=-Math.PI/2;
    mask.add(screen);
  }

  for(const spec of motionJoints.slice(1)) {
    const isTail=spec.pin==='PA6';
    const station=component(spec.id,spec.pivot,spec.separate);
    const link=revolute(spec,station);
    if(isTail) {
      box(station,[12.2,17,22.8],[-7,-3,0],'servo');
      cylinder(station,3.2,3,[.3,0,0],'steel','x');
      box(link,[19,3.6,3.2],[7,6,0],'link').rotation.z=.55;
      box(link,[10,3.3,3.2],[17,11,0],'link').rotation.z=.3;
      continue;
    }
    const side=Math.sign(spec.pivot[2]),front=spec.pivot[0]<0?1:-1;
    box(station,[22.8,19.5,12],[-5*front,1,-side*6],'servo');
    box(station,[29,2.1,12],[-5*front,7,-side*6],'servo');
    cylinder(station,3.2,3.2,[0,0,side*.3],'steel','z');
    cylinder(link,5,2.25,[0,0,side*1.7],'link','z');
    box(link,[5,21,4.5],[1,-10,side*2.2],'link').rotation.z=.12*front;
    box(link,[6,14,5],[3,-24,side*2.2],'foot').rotation.z=-.26*front;
    box(link,[11.5,5.2,7],[1.2,-31,side*2.2],'foot');
  }

  const voice=component('cat-voice',partDatum('U8',5.5),[0,1.44,-.45]);
  box(voice,[19.5,1.5,23],[0,0,0],'board');
  box(voice,[6.2,1.2,6.2],[0,1.25,-3],'plastic');
  for(const side of [-1,1])for(let pin=0;pin<9;pin++)box(voice,[1.3,.25,.75],[side*8.5,.9,(pin-4)*2],'gold');
  const radio=component('cat-radio',partDatum('H11',7),[.7,1,0]);
  box(radio,[11,1.5,23],[0,0,-8],'board');
  box(radio,[6.5,1.4,7],[0,1.4,-5],'plastic');
  for(const offset of [-3,0,3])box(radio,[1.7,.31,4],[offset,.92,-17],'gold');
  const battery=component('cat-battery',[1,-8,0],[0,-1,0]);
  box(battery,[40,6.3,23.5],[0,0,0],'battery');
  box(battery,[37,.35,20.5],[0,3.28,0],'shell');
  const mic=component('cat-mic',[-44,6,-17],[-.85,.25,-.4]);
  cylinder(mic,3.1,3.6,[0,0,0],'steel','x');
  cylinder(mic,2.35,.37,[-1.9,0,0],'plastic','x');
  const speaker=component('cat-speaker',[35,-5,13],[.6,-.64,.85]);
  cylinder(speaker,9.25,4,[0,0,0],'plastic');
  cylinder(speaker,7.2,1.9,[0,-2.4,0],'steel');
  for(const dx of [-4,0,4])for(const dz of [-4,0,4])cylinder(speaker,.5,.28,[dx,-3.47,dz],'plastic');

  const axisGuide=new T.Mesh(new T.CylinderGeometry(.35,.35,32,16),
    new T.MeshBasicMaterial({color:'#dc932e',depthTest:false}));
  axisGuide.renderOrder=9;
  mounted.add(axisGuide);
  const highlight=new T.BoxHelper(new T.Object3D(),'#d0923a');
  highlight.material.depthTest=false;
  highlight.renderOrder=8;
  mounted.add(highlight);

  function angle(id,value) {
    const joint=joints.get(id);
    if(!joint)return;
    joint.value=jointAngle(catCalibration(id,mounts),value);
    joint.rotor.quaternion.setFromAxisAngle(joint.axis,radians(joint.value));
    if(selected===id)select(id);
  }
  function select(id) {
    selected=id;
    const item=entries.get(id);
    const target=id==='housing'?housing:item?.group;
    highlight.visible=Boolean(target?.visible);
    if(highlight.visible)highlight.setFromObject(target);
    const joint=joints.get(id);
    axisGuide.visible=Boolean(joint&&item.group.visible);
    if(axisGuide.visible) {
      axisGuide.position.copy(item.group.position);
      axisGuide.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),joint.axis);
    }
  }
  function update() {
    housing.visible=!isolate||selected==='housing';
    const transparent=view==='transparent';
    housing.traverse(mesh=>{
      if(!mesh.isMesh)return;
      mesh.material.transparent=transparent;
      mesh.material.opacity=transparent?.32:1;
      mesh.material.depthWrite=!transparent;
    });
    for(const {id,fixture} of assemblyItems) {
      if(id==='housing')continue;
      const {group,origin,separate}=entries.get(id);
      group.visible=view!=='housing'&&(!fixture||installed.has(id))&&(!isolate||id===selected);
      group.position.fromArray(origin).add(new T.Vector3().fromArray(catCalibration(id,mounts).offset))
        .addScaledVector(new T.Vector3().fromArray(separate),view==='exploded'?spread:0);
    }
    select(selected);
  }
  return {
    mounted,
    object(id){return id==='housing'?housing:entries.get(id)?.group;},
    sync(parts){
      installed.clear();
      for(const part of parts)installed.add(part.id);
      update();
    },
    mode(value,amount){view=value;spread=amount;update();},
    calibrate(next){
      mounts=next;
      for(const [id,joint] of joints) {
        const {axis}=catCalibration(id,mounts);
        joint.axis.fromArray(axisVector(axis));
        angle(id,joint.value);
      }
      update();
    },
    select(id,isolated=isolate){selected=id;isolate=isolated;update();},
    setAngle:angle,
    getAngle(id){return joints.get(id)?.value;},
    drive(frame){
      for(const joint of motionJoints) {
        if(!joint.pin)continue;
        const measured=servoAngle(joint,frame?.actuators.find(item=>item.id===joint.id));
        const {zero}=catCalibration(joint.id,mounts);
        if(measured!==null)angle(joint.id,measured+zero);
        else if(!frame||!installed.has(joint.id))angle(joint.id,zero);
      }
    },
  };
}
