import {BoxGeometry,CylinderGeometry,LatheGeometry,Vector2,Vector3} from 'three';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {encodeMesh,maxModelTriangles} from './mechanical-assembly.mjs';

function extractMesh(geometry,matrix,out) {
  const points=geometry.getAttribute('position');
  const count=geometry.index?.count??points?.count??0;
  if(out.length+3*count>maxModelTriangles*9)throw new Error('模型超过 '+maxModelTriangles+' 个三角面。');
  const point=new Vector3();
  for(let i=0;i<count;i++) {
    point.fromBufferAttribute(points,geometry.index?.getX(i)??i);
    if(matrix)point.applyMatrix4(matrix);
    out.push(point.x,point.y,point.z);
  }
}

export function newShape(kind,dimensions) {
  if(dimensions.some(n=>!Number.isFinite(n)||n<.5||n>400))throw new Error('零件尺寸须为 0.5 至 400 mm。');
  const [x,y,z]=dimensions;
  if(kind==='sleeve'&&z>=x-.4)throw new Error('套筒内径须小于外径，壁厚至少 0.2 mm。');
  let geometry;
  if(kind==='sleeve')geometry=new LatheGeometry([[z/2,0],[x/2,0],[x/2,y],[z/2,y],[z/2,0]].map(([a,b])=>new Vector2(a,b)),48);
  else if(kind==='shaft')geometry=new CylinderGeometry(x/2,x/2,y,48).translate(0,y/2,0);
  else geometry=new BoxGeometry(x,y,z).translate(x/2,y/2,z/2);
  const positions=[];
  extractMesh(geometry,null,positions);
  geometry.dispose();
  return encodeMesh(positions);
}

function readStep(buffer) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./assets/step/step-import-worker.js',document.baseURI));
    const finish=(error,positions)=>{
      clearTimeout(timeout);
      worker.terminate();
      if(error)reject(new Error(error));
      else resolve(positions);
    };
    const timeout=setTimeout(()=>finish('STEP 转换超时，请按零件导出较小的文件。'),25000);
    worker.onmessage=({data})=>finish(data.error,data.positions);
    worker.onerror=()=>finish('STEP 转换组件无法加载。');
    worker.postMessage(buffer,[buffer]);
  });
}

export async function importMesh(file,scale,up) {
  const extension=file.name.split('.').at(-1).toLowerCase();
  const step=extension==='step'||extension==='stp';
  if(!step&&!['stl','obj'].includes(extension))throw new Error('请选择 STEP、STL 或 OBJ 模型。');
  if(file.size>12_000_000)throw new Error('模型文件须小于 12 MB。');
  if(!Number.isFinite(scale)||scale<=0||scale>1000)throw new Error('缩放系数须大于 0 且不超过 1000。');
  let positions=[];
  if(step)positions=await readStep(await file.arrayBuffer());
  else if(extension==='stl') {
    const geometry=new STLLoader().parse(await file.arrayBuffer());
    try {extractMesh(geometry,null,positions);} finally {geometry.dispose();}
  } else {
    const model=new OBJLoader().parse(await file.text());
    model.updateMatrixWorld(true);
    try {model.traverse(object=>{if(object.isMesh)extractMesh(object.geometry,object.matrixWorld,positions);});}
    finally {
      model.traverse(object=>{
        object.geometry?.dispose();
        for(const material of [object.material].flat())material?.dispose();
      });
    }
  }
  for(let i=0;i<positions.length;i+=3) {
    const [x,y,z]=[positions[i],positions[i+1],positions[i+2]];
    positions[i]=x*scale;
    positions[i+1]=(up==='z'?z:y)*scale;
    positions[i+2]=(up==='z'?-y:z)*scale;
  }
  return encodeMesh(positions);
}
