import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {assemblyItems,createCatMechanical} from './cat-mechanical.mjs';

export async function showCatAssembly(host,caption,{pick,paint}) {
  const response=await fetch('./assets/cat-body.json');
  if(!response.ok&&response.status!==404)throw new Error('无法读取 CAT 外壳模型。');
  const data=response.ok?await response.json():{meshes:[]};
  const scene=new T.Scene();
  scene.background=new T.Color('#e1e8ec');
  scene.add(new T.HemisphereLight('#ffffff','#6f8795',2.6));
  const sun=new T.DirectionalLight('#fffaed',2.35);
  sun.position.set(-40,85,45);
  scene.add(sun);
  const housing=new T.Group();
  for(const piece of data.meshes) {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(piece.position,3));
    geometry.setIndex(piece.index);
    geometry.computeVertexNormals();
    housing.add(new T.Mesh(geometry,new T.MeshStandardMaterial({
      color:piece.color?new T.Color(...piece.color):'#ccd5d7',roughness:.71,side:T.DoubleSide,
    })));
  }
  const screen=document.createElement('canvas');
  screen.width=128;screen.height=64;
  const texture=new T.CanvasTexture(screen);
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=texture.magFilter=T.NearestFilter;
  const screenMaterial=new T.MeshBasicMaterial({map:texture});
  const mechanism=createCatMechanical(housing,screenMaterial);
  scene.add(mechanism.mounted);
  const size=new T.Box3().setFromObject(housing).getSize(new T.Vector3());
  caption.textContent=data.meshes.length?'STEP 底座 '+[size.x,size.y,size.z].map(n=>n.toFixed(0)).join(' × ')+' mm':
    '当前展示载板和器件。可按手册生成本机 STEP 外壳网格。';

  const camera=new T.PerspectiveCamera(34,1,1,1500);
  const renderer=new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.domElement.setAttribute('aria-label','CAT 机械装配三维视图');
  host.replaceChildren(renderer.domElement);
  const orbit=new OrbitControls(camera,renderer.domElement);
  orbit.minDistance=24;
  orbit.maxDistance=630;
  let scheduled=false;
  function render() {
    scheduled=false;
    const {width,height}=host.getBoundingClientRect();
    if(width===0||height===0)return;
    if(camera.aspect!==width/height||renderer.domElement.style.width!==width+'px') {
      renderer.setSize(width,height);
      camera.aspect=width/height;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene,camera);
  }
  function refresh() {
    if(!scheduled){scheduled=true;requestAnimationFrame(render);}
  }
  orbit.addEventListener('change',refresh);
  new ResizeObserver(refresh).observe(host);

  const direction=new T.Vector3(-1,.54,.95).normalize();
  function centerOn(id,front=false) {
    const bounds=new T.Box3();
    for(const item of assemblyItems) {
      if(id&&item.id!==id)continue;
      const object=mechanism.object(item.id);
      if(object?.visible)bounds.expandByObject(object);
    }
    if(bounds.isEmpty())return;
    const target=bounds.getCenter(new T.Vector3());
    const sight=front?new T.Vector3(-1,.12,.001).normalize():direction;
    const right=new T.Vector3(0,1,0).cross(sight).normalize();
    const up=new T.Vector3().crossVectors(sight,right);
    const vertical=Math.tan(T.MathUtils.degToRad(camera.fov/2));
    const aspect=host.clientWidth&&host.clientHeight?host.clientWidth/host.clientHeight:camera.aspect;
    let distance=38;
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y]) {
      for(const z of [bounds.min.z,bounds.max.z]) {
        const corner=new T.Vector3(x,y,z).sub(target);
        const width=Math.abs(corner.dot(right))/(vertical*aspect);
        const height=Math.abs(corner.dot(up))/vertical;
        distance=Math.max(distance,corner.dot(sight)+1.14*Math.max(width,height));
      }
    }
    orbit.target.copy(target);
    camera.position.copy(target).addScaledVector(sight,distance);
    orbit.update();
    refresh();
  }
  const trace=new T.Raycaster();
  let pointer;
  renderer.domElement.addEventListener('pointerdown',event=>{
    pointer=event.button===0?[event.clientX,event.clientY]:undefined;
  });
  renderer.domElement.addEventListener('pointerup',event=>{
    if(!pointer||Math.hypot(event.clientX-pointer[0],event.clientY-pointer[1])>5)return;
    const box=renderer.domElement.getBoundingClientRect();
    trace.setFromCamera(new T.Vector2(2*(event.clientX-box.left)/box.width-1,1-2*(event.clientY-box.top)/box.height),camera);
    const targets=assemblyItems.map(({id})=>mechanism.object(id)).filter(object=>object?.visible);
    for(const hit of trace.intersectObjects(targets,true)) {
      let object=hit.object;
      while(object&&!object.userData.catPart)object=object.parent;
      if(object){pick(object.userData.catPart);break;}
    }
  });
  function image(display) {
    if(display) {
      if(paint(screen,display))texture.needsUpdate=true;
    } else if(screen.dataset.digest!=='offline') {
      const context=screen.getContext('2d');
      context.fillStyle='#14282c';
      context.fillRect(0,0,screen.width,screen.height);
      screen.dataset.digest='offline';
      texture.needsUpdate=true;
    }
  }
  image();
  return {
    sync(parts){mechanism.sync(parts);refresh();},
    mode(mode,spread){mechanism.mode(mode,spread);refresh();},
    calibrate(mounts){mechanism.calibrate(mounts);refresh();},
    select(id,isolated){mechanism.select(id,isolated);refresh();},
    fit:centerOn,
    angle(id,degrees){mechanism.setAngle(id,degrees);refresh();},
    getAngle:mechanism.getAngle,
    read(frame,following){
      if(following)mechanism.drive(frame);
      image(frame?.displays.find(item=>item.id==='cat-display'));
      refresh();
    },
  };
}
