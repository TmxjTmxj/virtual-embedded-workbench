import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import {solveStandardMates} from './standard-mates.mjs';

export const assemblyBoard='@board';
export const originDatum={point:[0,0,0],normal:[0,1,0]};
export const mateTypes={plane:'重合',distance:'距离',parallel:'平行',concentric:'同心',rigid:'刚性',hinge:'铰链',slider:'滑动'};
export const isStandardMate=type=>['plane','distance','parallel','concentric'].includes(type);
export const mateHasTravel=type=>type==='hinge'||type==='slider';
export const maxModelTriangles=24000;
const maxAssemblyTriangles=42000;
const identifier=/^[\w-]{1,64}$/;
const validNumber=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const vector=(value,min,max)=>Array.isArray(value)&&value.length===3&&value.every(n=>validNumber(n,min,max));
const deg=Math.PI/180;
const axisY=new Vector3(0,1,0);
const knownMeshes=new WeakMap();

export function poseOrientation(pose) {
  return pose.orientation?new Quaternion(...pose.orientation):
    new Quaternion().setFromAxisAngle(axisY,pose.rotation*deg);
}

export function eulerOrientation(x,y,z) {
  return new Quaternion().setFromEuler(new Euler(x*deg,y*deg,z*deg,'XYZ')).toArray();
}

export function poseAngles(pose) {
  if(pose.euler)return pose.euler;
  if(!pose.orientation)return [0,pose.rotation??0,0];
  const angles=new Euler().setFromQuaternion(poseOrientation(pose),'XYZ');
  return [angles.x,angles.y,angles.z].map(angle=>Math.round(angle/deg*10000)/10000);
}

export function applyPose(object,pose) {
  object.position.set(pose.x,pose.y,pose.z);
  object.quaternion.copy(poseOrientation(pose));
}

export function mechanicalPose(value) {
  if(!value||!vector([value.x,value.y,value.z],-400,400)||
      !Array.isArray(value.orientation)||value.orientation.length!==4||
      !value.orientation.every(n=>validNumber(n,-1,1))||
      Math.abs(Math.hypot(...value.orientation)-1)>.000001)throw new Error('机械零件位置须在 ±400 mm 内，且旋转有效。');
  if(value.euler!==undefined&&!vector(value.euler,-360,360))throw new Error('绕各轴旋转须在 ±360° 内。');
  const orientation=value.euler?eulerOrientation(...value.euler):value.orientation;
  return {x:value.x,y:value.y,z:value.z,orientation,...(value.euler?{euler:[...value.euler]}:{})};
}

export function decodeMesh(model) {
  if(knownMeshes.has(model))return knownMeshes.get(model);
  const data=model?.vertices;
  if(typeof data!=='string'||!data.length||data.length>maxModelTriangles*48||
    data.length%48!==0||!/^[A-Za-z0-9+/]+$/.test(data))throw new Error('机械模型的三角网格无效或超出容量。');
  const binary=atob(data),bytes=new Uint8Array(binary.length);
  for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);
  const reader=new DataView(bytes.buffer),positions=new Float32Array(bytes.length/4);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let index=0;index<positions.length;index++) {
    const n=reader.getFloat32(index*4,true),axis=index%3;
    if(!validNumber(n,-5000,5000))throw new Error('网格坐标超出 ±5000 mm 或包含无效数据。');
    min[axis]=Math.min(min[axis],n);
    max[axis]=Math.max(max[axis],n);
    positions[index]=n;
  }
  if(max.filter((n,index)=>n>min[index]).length<2)throw new Error('网格没有可用的表面。');
  const mesh={positions,min,max};
  knownMeshes.set(model,mesh);
  return mesh;
}

export function encodeMesh(positions) {
  if(!positions.length||positions.length%9!==0||positions.length>maxModelTriangles*9) {
    throw new Error('每个机械模型最多支持 '+maxModelTriangles+' 个三角面。');
  }
  const bytes=new Uint8Array(positions.length*4),view=new DataView(bytes.buffer);
  positions.forEach((coordinate,index)=>view.setFloat32(index*4,coordinate,true));
  let binary='';
  for(let start=0;start<bytes.length;start+=8192)binary+=String.fromCharCode(...bytes.subarray(start,start+8192));
  return btoa(binary);
}

export const emptyMechanical={models:[],mates:[],ground:[]};

function normalizedDatum(datum) {
  if(!vector(datum?.point,-5000,5000)||!vector(datum.normal,-1,1)||Math.hypot(...datum.normal)<.01) {
    throw new Error('配合基准需包含有效的局部 XYZ 点和轴向。');
  }
  const n=new Vector3(...datum.normal).normalize();
  const feature=datum.feature;
  if(feature!==undefined&&!['plane','axis'].includes(feature))throw new Error('配合基准的几何类型无效。');
  return {point:[...datum.point],normal:Math.abs(Math.hypot(...datum.normal)-1)<1e-10?[...datum.normal]:n.toArray(),
    ...(feature?{feature}:{}),...(feature==='axis'&&validNumber(datum.radius,.001,5000)?{radius:datum.radius}:{})};
}

function normalizedMate(mate,valid) {
  if(!mate||!identifier.test(mate.id??'')||!Object.hasOwn(mateTypes,mate.type)||
    !valid.has(mate.parent)||!valid.has(mate.child)||mate.parent===mate.child||
    !validNumber(mate.offset,-400,400)||!validNumber(mate.twist,-180,180)||
    typeof mate.flip!=='boolean'||typeof mate.suppressed!=='boolean')throw new Error('配合参数无效。请选两个不同的零件并检查偏移。');
  const limit=mate.type==='hinge'?360:400;
  const range=mateHasTravel(mate.type);
  if(range&&(!validNumber(mate.min,-limit,limit)||!validNumber(mate.max,-limit,limit)||
    mate.min>mate.max||!validNumber(mate.drive,mate.min,mate.max)))throw new Error('行程上下限无效，当前位置须位于行程内。');
  const {id,type,parent,child,offset,twist,flip,suppressed,min,max,drive}=mate;
  const linkage=mate.servo!==undefined;
  if(linkage&&(type!=='hinge'||typeof mate.servo!=='string'||!valid.has(mate.servo)))throw new Error('舵机驱动须绑定到有效的铰链。');
  if(mate.servoReverse!==undefined&&(!linkage||typeof mate.servoReverse!=='boolean'))throw new Error('舵机方向无效。');
  const a=normalizedDatum(mate.a),b=normalizedDatum(mate.b);
  if(type==='concentric'&&(a.feature==='plane'||b.feature==='plane'))throw new Error('同心配合需要两条轴。请选择圆柱面或输入局部轴线。');
  if(['plane','distance','parallel'].includes(type)&&(a.feature==='axis'||b.feature==='axis'))throw new Error('该配合需要两个平面。请改选平面或切换配合类型。');
  return {id,type,parent,child,offset,twist,flip,suppressed,a,b,
    ...(range?{min,max,drive}:{}),...(linkage?{servo:mate.servo,...(mate.servoReverse?{servoReverse:true}:{})}:{})};
}

export function normalizeMechanical(value,parts) {
  if(value===undefined||value===null)return undefined;
  const {models,mates,ground}=value;
  if(!Array.isArray(models)||!Array.isArray(mates)||!Array.isArray(ground)||models.length>24||mates.length>144||
    ground.length>145)throw new Error('机械装配需要有效的零件、配合和固定列表。');
  const ids=new Set([assemblyBoard,...parts.map(part=>part.id)]);
  let triangleCount=0;
  const modelItems=models.map(model=>{
    if(!model||!identifier.test(model.id??'')||ids.has(model.id)||typeof model.name!=='string'||
      !model.name.trim()||model.name.length>80)throw new Error('机械零件名称或编号无效。');
    const mount=mechanicalPose(model.mount),mesh=decodeMesh(model);
    triangleCount+=mesh.positions.length/9;
    if(triangleCount>maxAssemblyTriangles)throw new Error('本工程机械网格合计最多 '+maxAssemblyTriangles+' 个三角面。');
    ids.add(model.id);
    const result={id:model.id,name:model.name.trim(),mount,vertices:model.vertices};
    knownMeshes.set(result,mesh);
    return result;
  });
  const fixed=new Set(ground);
  if(ground.length!==fixed.size||ground.some(id=>!ids.has(id)))throw new Error('固定列表包含无效或重复的零件。');
  const parentage=new Map(),mateIds=new Set(),servoIds=new Set(parts.filter(part=>part.kind==='rcServo').map(part=>part.id));
  const mateItems=mates.map(original=>{
    const mate=normalizedMate(original,ids);
    if(mateIds.has(mate.id))throw new Error('配合编号重复。');
    mateIds.add(mate.id);
    if(mate.servo&&!servoIds.has(mate.servo))throw new Error('绑定对象须是工程中的 RC 舵机。');
    if(mate.suppressed)return mate;
    if(fixed.has(mate.child))throw new Error('从动零件已固定。请先设为浮动。');
    const related=parentage.get(mate.child)??[];
    if(related.length&&(!isStandardMate(mate.type)||related.some(item=>!isStandardMate(item.type))))
      throw new Error('从动零件已有生效配合。多条配合可组合使用标准配合，刚性、铰链与滑动副请单独使用。');
    related.push(mate);
    parentage.set(mate.child,related);
    return mate;
  });
  const checking=new Set(),checked=new Set();
  function visit(id) {
    if(checked.has(id))return;
    if(checking.has(id))throw new Error('这组配合会形成闭环。请调整基准与从动关系。');
    checking.add(id);
    for(const mate of parentage.get(id)??[])visit(mate.parent);
    checking.delete(id);checked.add(id);
  }
  for(const id of parentage.keys())visit(id);
  return models.length||mates.length||ground.length?{models:modelItems,mates:mateItems,ground:[...fixed]}:undefined;
}

export function removeMechanicalBody(state,id) {
  return {...state,ground:state.ground.filter(body=>body!==id),models:state.models.filter(model=>model.id!==id),
    mates:state.mates.filter(mate=>mate.parent!==id&&mate.child!==id).map(mate=>{
      if(mate.servo!==id)return mate;
      const {servo,servoReverse,...unbound}=mate;
      return unbound;
    })};
}

function datumOrientation({normal}) {
  const y=new Vector3(...normal).normalize();
  const seed=Math.abs(y.x)>.95?new Vector3(0,0,1):new Vector3(1,0,0);
  const z=new Vector3().crossVectors(seed,y).normalize();
  const x=new Vector3().crossVectors(y,z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
}

export function placeMechanicalPoint(point,pose) {
  return new Vector3(...point).applyQuaternion(poseOrientation(pose)).add(new Vector3(pose.x,pose.y,pose.z)).toArray();
}

export function worldDatum(datum,pose) {
  return {point:placeMechanicalPoint(datum.point,pose),
    normal:new Vector3(...datum.normal).applyQuaternion(poseOrientation(pose)).toArray()};
}

export function measuredJointDrive(link,actuators) {
  const signal=link.servo&&actuators?.find(item=>item.id===link.servo&&item.status==='tracking');
  if(!Number.isFinite(signal?.commandPercent))return undefined;
  const percent=Math.min(100,Math.max(0,signal.commandPercent))/100;
  return link.min+(link.max-link.min)*(link.servoReverse?1-percent:percent);
}

export function solveMechanical(state,boardPose,parts,actuators,edit) {
  const poses=new Map([[assemblyBoard,boardPose],...parts.map(part=>[part.id,part.mount]),
    ...state.models.map(model=>[model.id,model.mount])]);
  if(edit?.pose)poses.set(edit.id,edit.pose);
  const links=Map.groupBy(state.mates.filter(mate=>!mate.suppressed),mate=>mate.child);
  const positions=new Map();
  positions.dofs=new Map();
  function resolve(id) {
    if(positions.has(id))return positions.get(id);
    const related=links.get(id),link=related?.[0];
    if(!link) {
      positions.set(id,poses.get(id));
      positions.dofs.set(id,state.ground.includes(id)?0:6);
      return poses.get(id);
    }
    if(isStandardMate(link.type)) {
      const standard=related.map(mate=>{
        const datum=worldDatum(mate.a,resolve(mate.parent)),normal=new Vector3(...datum.normal);
        return {type:mate.type,point:new Vector3(...datum.point),normal:normal.clone().multiplyScalar(mate.flip?-1:1),
          local:mate.b,offset:mate.type==='distance'?mate.offset*(mate.flip?-1:1):0,label:mateTypes[mate.type]};
      });
      const seed=poses.get(id);
      const {position,rotation,dof}=solveStandardMates(standard,
        {position:new Vector3(seed.x,seed.y,seed.z),rotation:poseOrientation(seed)});
      const result={x:position.x,y:position.y,z:position.z,orientation:rotation.toArray()};
      positions.set(id,result);positions.dofs.set(id,dof);
      return result;
    }
    const parent=resolve(link.parent),parentDatum=worldDatum(link.a,parent);
    const orientation=poseOrientation(parent).multiply(datumOrientation(link.a));
    const drive=edit?.id===id&&edit.drive!==undefined?edit.drive:measuredJointDrive(link,actuators)??link.drive;
    const twist=link.twist+(link.type==='hinge'?drive:0);
    const travel=link.offset+(link.type==='slider'?drive:0);
    const target=new Vector3(...parentDatum.point).addScaledVector(new Vector3(...parentDatum.normal),travel);
    orientation.multiply(new Quaternion().setFromAxisAngle(axisY,twist*deg));
    if(link.flip)orientation.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI));
    orientation.multiply(datumOrientation(link.b).invert()).normalize();
    target.sub(new Vector3(...link.b.point).applyQuaternion(orientation));
    const position={x:target.x,y:target.y,z:target.z,orientation:orientation.toArray()};
    positions.set(id,position);
    positions.dofs.set(id,link.type==='rigid'||link.min===link.max?0:1);
    return position;
  }
  for(const id of poses.keys())resolve(id);
  return positions;
}

export function bodyManipulator(id,pose,center,link,parent) {
  if(!link) {
    const orientation=poseOrientation(pose);
    const pivot=new Vector3(...placeMechanicalPoint(center,pose));
    return {position:pivot,orientation, edit(position,quaternion) {
      const origin=position.clone().sub(new Vector3(...center).applyQuaternion(quaternion));
      const [x,y,z]=origin.toArray().map(value=>Math.round(value*10000)/10000);
      return {id,pose:{x,y,z,orientation:quaternion.clone().normalize().toArray()}};
    }};
  }
  const {point,normal}=worldDatum(link.a,parent),axis=new Vector3(...normal).normalize();
  const orientation=poseOrientation(parent).multiply(datumOrientation(link.a));
  const position=new Vector3(...point).addScaledVector(axis,link.offset+(link.type==='slider'?link.drive:0));
  let previousTurn=0;
  return {position,orientation,edit(next,rotation) {
    let delta;
    if(link.type==='slider')delta=next.clone().sub(position).dot(axis);
    else {
      const change=orientation.clone().invert().multiply(rotation);
      const angle=2*Math.atan2(change.y,change.w)/deg;
      delta=angle+Math.round((previousTurn-angle)/360)*360;
      previousTurn=delta;
    }
    const drive=Math.max(link.min,Math.min(link.max,Math.round((link.drive+delta)*1000)/1000));
    return {id,mate:link.id,drive};
  }};
}
