import {Quaternion,Vector3} from 'three';

const vector=(x,y,z)=>new Vector3(x,y,z);
const rotationScale=24;
const stepSize=.0005;
const tolerance=.005;
const solverPrecision=1e-7;
const max=(list)=>Math.max(...list.map(Math.abs));
const cost=(list)=>list.reduce((sum,n)=>sum+n*n,0);

function residual(constraints,pose) {
  return constraints.flatMap(({type,point,normal,local,offset})=>{
    const axis=vector(...local.normal).applyQuaternion(pose.rotation);
    const direction=axis.sub(normal).multiplyScalar(rotationScale).toArray();
    if(type==='parallel')return direction;
    const delta=vector(...local.point).applyQuaternion(pose.rotation).add(pose.position).sub(point);
    const axial=delta.dot(normal);
    return direction.concat(type==='concentric'?delta.addScaledVector(normal,-axial).toArray():axial-offset);
  });
}

function perturb(pose,centroid,step) {
  const move=vector(...step.slice(0,3)),axis=vector(...step.slice(3));
  const angle=axis.length()/rotationScale;
  const center=centroid.clone().applyQuaternion(pose.rotation).add(pose.position);
  const rotation=pose.rotation.clone();
  if(angle>1e-13)rotation.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(),angle)).normalize();
  return {rotation,position:center.add(move).sub(centroid.clone().applyQuaternion(rotation))};
}

function derivatives(constraints,pose,centroid) {
  return Array.from({length:6},(_,index)=>{
    const step=Array(6).fill(0);
    step[index]=stepSize;
    const above=residual(constraints,perturb(pose,centroid,step));
    step[index]=-stepSize;
    const below=residual(constraints,perturb(pose,centroid,step));
    return above.map((value,row)=>(value-below[row])/(2*stepSize));
  });
}

const dot=(a,b)=>a.reduce((sum,n,index)=>sum+n*b[index],0);

function stepFor(columns,residue,damping) {
  const system=columns.map((col,i)=>columns.map((other,j)=>dot(col,other)+(i===j?damping:0)).concat(-dot(col,residue)));
  for(let i=0;i<6;i++) {
    const pivot=system[i][i];
    for(let j=i;j<=6;j++)system[i][j]/=pivot;
    for(let row=0;row<6;row++) {
      if(row===i)continue;
      const ratio=system[row][i];
      for(let j=i;j<=6;j++)system[row][j]-=ratio*system[i][j];
    }
  }
  return system.map(row=>row[6]);
}

function rank(columns) {
  const basis=[];
  for(const column of columns) {
    let next=column.slice();
    for(const unit of basis) {
      const projection=dot(next,unit);
      next=next.map((value,row)=>value-unit[row]*projection);
    }
    const length=Math.sqrt(dot(next,next));
    if(length>1e-4)basis.push(next.map(value=>value/length));
  }
  return basis.length;
}

export function solveStandardMates(constraints,seed) {
  const first=constraints[0],local=vector(...first.local.point);
  const centroid=constraints.reduce((sum,mate)=>sum.add(vector(...mate.local.point)),new Vector3())
    .multiplyScalar(1/constraints.length);
  const point=local.clone().applyQuaternion(seed.rotation).add(seed.position);
  const from=vector(...first.local.normal).applyQuaternion(seed.rotation);
  const rotation=new Quaternion().setFromUnitVectors(from,first.normal).multiply(seed.rotation).normalize();
  const position=point.clone().sub(local.clone().applyQuaternion(rotation));
  const delta=point.sub(first.point);
  const axial=delta.dot(first.normal);
  if(first.type==='concentric')position.sub(delta.addScaledVector(first.normal,-axial));
  else if(first.type!=='parallel')position.addScaledVector(first.normal,first.offset-axial);
  let pose={position,rotation},values=residual(constraints,pose),damping=.0005;
  for(let iteration=0;iteration<48&&max(values)>solverPrecision;iteration++) {
    const columns=derivatives(constraints,pose,centroid);
    const step=stepFor(columns,values,damping);
    const candidate=perturb(pose,centroid,step),next=residual(constraints,candidate);
    if(cost(next)<cost(values)&&step.every(Number.isFinite)) {
      pose=candidate;values=next;damping=Math.max(1e-8,damping/3);
    } else damping*=8;
    if(damping>1e8)break;
  }
  if(max(values)>tolerance||!values.every(Number.isFinite)) {
    const failed=constraints.filter(constraint=>max(residual([constraint],pose))>tolerance).map(mate=>mate.label);
    throw new Error('配合冲突：'+[...new Set(failed)].join('、')+' 无法同时满足。检查方向和尺寸，或停用其中一条。');
  }
  return {...pose,dof:6-rank(derivatives(constraints,pose,centroid))};
}
