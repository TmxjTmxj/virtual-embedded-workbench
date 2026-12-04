import {Vector3} from 'three';

const meshes=new WeakMap();
const precision=.0001;
const pointKey=point=>point.toArray().map(value=>Math.round(value/precision)).join('/');
const edgeKey=(a,b)=>a<b?a+'/'+b:b+'/'+a;

function meshTopology(geometry) {
  if(meshes.has(geometry))return meshes.get(geometry);
  const attribute=geometry.getAttribute('position'),index=geometry.index;
  const vertices=[],byPosition=new Map(),edges=new Map(),triangles=[];
  const count=(index?.count??attribute.count)/3;
  for(let i=0;i<count;i++) {
    const points=[0,1,2].map(offset=>{
      const vertex=i*3+offset,point=new Vector3().fromBufferAttribute(attribute,index?.getX(vertex)??vertex),key=pointKey(point);
      if(!byPosition.has(key)){byPosition.set(key,vertices.length);vertices.push(point);}
      return byPosition.get(key);
    });
    const [a,b,c]=points.map(id=>vertices[id]);
    const normal=new Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).normalize();
    const face={id:i,points,normal,neighbors:[]};
    triangles.push(face);
    for(const edge of [edgeKey(points[0],points[1]),edgeKey(points[1],points[2]),edgeKey(points[2],points[0])]) {
      const shared=edges.get(edge)??[];
      for(const other of shared){face.neighbors.push(other);other.neighbors.push(face);}
      shared.push(face);
      edges.set(edge,shared);
    }
  }
  const mesh={vertices,triangles,planes:new Map(),cylinders:new Map()};
  meshes.set(geometry,mesh);
  return mesh;
}

function regionFrom(seed,allows) {
  const checked=new Set([seed]),included=[];
  for(const face of checked) {
    if(!allows(face))continue;
    included.push(face);
    for(const neighbor of face.neighbors)checked.add(neighbor);
  }
  return included;
}

function planarRegion(mesh,face) {
  const anchor=mesh.vertices[face.points[0]],normal=face.normal;
  const faces=regionFrom(face,other=>normal.dot(other.normal)>.999999&&
    Math.abs(normal.dot(mesh.vertices[other.points[0]].clone().sub(anchor)))<.002);
  const entity={feature:'plane',normal,faces};
  for(const row of faces)mesh.planes.set(row.id,entity);
  return entity;
}

function circumcircle(points) {
  const a=points[0],b=points.reduce((longest,p)=>p.distanceToSquared(a)>longest.distanceToSquared(a)?p:longest,a);
  const ab=b.clone().sub(a);
  const spread=p=>new Vector3().crossVectors(ab,p.clone().sub(a)).lengthSq();
  const c=points.reduce((best,p)=>spread(p)>spread(best)?p:best,a);
  const ac=c.clone().sub(a),n=new Vector3().crossVectors(ab,ac),denominator=2*n.lengthSq();
  if(denominator<1e-10)return;
  const center=a.clone().addScaledVector(new Vector3().crossVectors(ac,n),ab.lengthSq()/denominator)
    .addScaledVector(new Vector3().crossVectors(n,ab),ac.lengthSq()/denominator);
  return {center,radius:center.distanceTo(a)};
}

function cylindricalRegion(mesh,face) {
  for(const neighbor of face.neighbors) {
    const slope=neighbor.normal.dot(face.normal);
    if(slope<.70||slope>.99998)continue;
    const axis=new Vector3().crossVectors(face.normal,neighbor.normal).normalize();
    const faces=regionFrom(face,row=>Math.abs(row.normal.dot(axis))<.012);
    if(faces.length<10||!faces.some(row=>row.normal.dot(face.normal)<.60))continue;
    const points=[...new Set(faces.flatMap(row=>row.points))].map(id=>mesh.vertices[id]);
    const height=points.map(point=>point.dot(axis));
    if(Math.max(...height)-Math.min(...height)<.05)continue;
    const projected=points.map((point,index)=>point.clone().addScaledVector(axis,-height[index]));
    const circle=circumcircle(projected);
    if(!circle||circle.radius<.025||circle.radius>5000||projected.some(point=>
      Math.abs(point.distanceTo(circle.center)-circle.radius)>Math.max(.01,circle.radius*.007)))continue;
    // Mesh winding decides outward normals, not the reference axis direction.
    const largest=['x','y','z'].reduce((best,key)=>Math.abs(axis[key])>Math.abs(axis[best])?key:best,'x');
    if(axis[largest]<0)axis.negate();
    const entity={feature:'axis',normal:axis,center:circle.center,radius:circle.radius,faces};
    for(const row of faces)mesh.cylinders.set(row.id,entity);
    return entity;
  }
}

export function describeMateSurface(geometry,faceIndex,preferAxis=false) {
  const mesh=meshTopology(geometry),face=mesh.triangles[faceIndex];
  if(!face||face.normal.lengthSq()<.5)return;
  if(preferAxis&&!mesh.cylinders.has(faceIndex))mesh.cylinders.set(faceIndex,cylindricalRegion(mesh,face)??null);
  const entity=preferAxis?mesh.cylinders.get(faceIndex):mesh.planes.get(faceIndex)??planarRegion(mesh,face);
  if(!entity)return;
  entity.vertices??=Float32Array.from(entity.faces.flatMap(row=>row.points.flatMap(id=>mesh.vertices[id].toArray())));
  return entity;
}
