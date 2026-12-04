import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { VRMLLoader } from 'three/addons/loaders/VRMLLoader.js';
import cad from '../assets/uno-r3/placements.json' with { type: 'json' };
import ledModel from '../assets/kicad/LED_D5.0mm.wrl';
import resistorModel from '../assets/kicad/R_Axial_DIN0207.wrl';
import diodeModel from '../assets/kicad/D_DO-35_P7.62.wrl';
import capacitorModel from '../assets/kicad/C_Disc_P2.50.wrl';
import potModel from '../assets/kicad/Potentiometer_Bourns_3296W.wrl';
import dip8Model from '../assets/kicad/DIP-8_W7.62mm.wrl';
import { anchorsFor,boardAnchors,breadboards,endpointName,hole,occupiedHoles } from './circuit.mjs';
import { catalog, isLED } from './parts.mjs';
import {catFixtures,catHeaders} from './cat-carrier.mjs';
import { getBoard } from './boards.mjs';
import {paintOled} from './oled-frame.mjs';
import {applyPose,assemblyBoard,bodyManipulator,decodeMesh,emptyMechanical,isStandardMate,measuredJointDrive,
  poseAngles,solveMechanical,placeMechanicalPoint,poseOrientation} from './mechanical-assembly.mjs';
import {describeMateSurface} from './mate-geometry.mjs';

const Z = 53.34;
const xyz = a => new T.Vector3(...a);
const material = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: 0.63, ...options });

function block(parent, size, position, color, options = {}) {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), material(color, options));
  mesh.position.fromArray(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, radius, length, a, b, color) {
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, length, 16), material(color, { metalness: .35 }));
  const start = xyz(a), end = xyz(b);
  mesh.position.copy(start).lerp(end, .5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), end.sub(start).normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function silk(parent, label, x, y, z, width, height, color = '#d5e8e3', weight = 600) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(96, Math.round(width * 24));
  canvas.height = Math.max(40, Math.round(height * 24));
  const context = canvas.getContext('2d');
  context.font = weight + ' ' + (canvas.height * .68) + 'px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(label, canvas.width / 2, canvas.height / 2, canvas.width - 6);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function boardModel(parent) {
  const outline = new T.Shape();
  const edges = [...cad.outline];
  const first = edges.shift();
  outline.moveTo(first[0], first[1]);
  let next = first.slice(2);
  outline.lineTo(next[0], next[1]);
  while (edges.length) {
    const index = edges.findIndex(([x,y]) => x === next[0] && y === next[1]);
    if (index < 0) break;
    next = edges.splice(index,1)[0].slice(2);
    outline.lineTo(next[0], next[1]);
  }
  for (const [x,y,diameter] of cad.mounts) {
    const hole = new T.Path();
    hole.absarc(x,y,diameter / 2,0,Math.PI * 2,true);
    outline.holes.push(hole);
  }
  const board = new T.Mesh(new T.ExtrudeGeometry(outline, { depth: 1.6, bevelEnabled: false }), material('#086463'));
  board.rotation.x = -Math.PI / 2;
  board.position.set(0,1.2,Z);
  board.receiveShadow = true;
  board.castShadow = true;
  parent.add(board);
  const points = cad.traces.flatMap(([x,y,a,b]) => [x,2.83,Z-y,a,2.83,Z-b]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  parent.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: '#329188', transparent: true, opacity: .54 })));
  for (const [pin, [x,,z]] of Object.entries(boardAnchors)) {
    block(parent, [2.46,4.45,2.52], [x,5.06,z], '#182427');
    block(parent, [1.28,.06,1.28], [x,7.32,z], '#080c0e');
    silk(parent, pin.replace('GND-D','GND').replace(/^GND\d$/,'GND'), x,2.91,z < 10 ? z+3.65 : z-3.28,2.42,1.75);
  }
  const place = (id, size, height, color, options) => {
    const [x,y] = cad.elements[id];
    return block(parent, size, [x,height,Z-y], color, options);
  };
  place('X2',[15,10.5,12],8.05,'#bac6c7',{ metalness: .76, roughness: .27 });
  block(parent,[.16,5.6,8.2],[-3.73,8.25,Z-38.1],'#263235');
  block(parent,[1.8,2.6,6.9],[-3.9,8.1,Z-38.1],'#ecdfbf');
  place('X1',[12.1,10.2,9],7.85,'#252c2d');
  const [,jackY] = cad.elements.X1;
  cylinder(parent,2.32,.5,[-.87,7.7,Z-jackY],[-.37,7.7,Z-jackY],'#080d11');
  const dip = cad.elements.ZU4;
  block(parent,[35.1,3.2,7.25],[dip[0],5.3,Z-dip[1]],'#233032');
  for (let pin = 0; pin < 14; pin++) {
    for (const offset of [-4.27,4.27]) block(parent,[.54,.55,1.8],[dip[0]+(pin-6.5)*2.54,3.51,Z-dip[1]+offset],'#9da6a6',{metalness:.6});
  }
  silk(parent,'ATMEGA328P',dip[0],7.01,Z-dip[1],24,2.4,'#9eabb0',500);
  silk(parent,'UNO  R3',43,2.91,15.6,26,6);
  silk(parent,'DIGITAL  I/O',53,2.91,8.4,18,2.45);
  silk(parent,'POWER',36,2.91,43.3,15,2.4);
  silk(parent,'ANALOG IN',56,2.91,43.3,17,2.4);
  place('U3',[5.1,.9,5.1],3.25,'#253138');
  const reset = cad.elements.RESET;
  if (reset) {
    place('RESET',[5.7,1.8,5.9],3.72,'#a7afb0',{metalness:.5});
    cylinder(parent,1.7,1.5,[reset[0],4.62,Z-reset[1]],[reset[0],6.12,Z-reset[1]],'#7a9868');
  }
  cad.mounts.forEach(([x,y,d]) => {
    const ring = new T.Mesh(new T.RingGeometry(d/2,d/2+.68,24), material('#b5cbb5',{metalness:.6,side:T.DoubleSide}));
    ring.rotation.x = -Math.PI/2;
    ring.position.set(x,2.88,Z-y);
    parent.add(ring);
  });
}

function breadModel(parent,layout) {
  const { x,z,length,width,height,rows,anchors:breadAnchors } = layout;
  block(parent,[length,height,width],[x+length/2,height/2,z+width/2],'#eae4d7');
  block(parent,[length-1.1,.55,width-.8],[x+length/2,height+.08,z+width/2],'#f8f2e8');
  block(parent,[length-1,.43,1.22],[x+length/2,height+.34,breadAnchors[hole('E1')][2]+2.54],'#bebaae');
  const holes = new T.InstancedMesh(new T.BoxGeometry(.87,.085,.87),material('#4e5759'),Object.keys(breadAnchors).length);
  const mx = new T.Matrix4();
  Object.values(breadAnchors).forEach(([hx,,hz],index)=>holes.setMatrixAt(index,mx.makeTranslation(hx,height+.39,hz)));
  parent.add(holes);
  const numbered=[1,...Array.from({length:Math.floor((rows-1)/5)},(_,i)=>(i+1)*5),rows];
  for (const n of numbered) {
    const [hx,,hz] = breadAnchors[hole('A'+n)];
    silk(parent,String(n),hx,height+.39,hz-2.85,2.7,2.1,'#5d6866');
  }
  for (const name of 'ABCDEFGHIJ') {
    const [hx,,hz] = breadAnchors[hole(name+'1')];
    silk(parent,name,hx-1.91,height+.39,hz,1.5,1.7,'#6d736c');
  }
}

function installModel(group, source, position, { yaw = 0, scaleX = 1, visit } = {}) {
  const model = new VRMLLoader().parse(source,'');
  const [x,y,z] = position;
  model.scale.setScalar(2.54);
  model.scale.x*=scaleX;
  model.rotation.x = -Math.PI / 2;
  if (yaw) model.rotateOnWorldAxis(new T.Vector3(0,1,0),yaw);
  model.position.set(x,y + .26,z);
  model.traverse(node=>{
    if (!node.isMesh) return;
    node.castShadow = true;
    visit?.(node.material);
  });
  group.add(model);
}

function catBoardComponents(root) {
  for(const [ref,pins] of Object.entries(catHeaders)) {
    if(ref==='U1')continue;
    const positions=Object.values(pins).map(pad=>pad.at);
    const xs=positions.map(([x])=>x),zs=positions.map(([,z])=>z);
    const [x,z]=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2];
    const width=Math.max(...xs)-Math.min(...xs)+2.3;
    const height=Math.max(...zs)-Math.min(...zs)+2.3;
    if(ref==='U8') {
      for(const row of [Math.min(...xs),Math.max(...xs)])block(root,[2.2,2,height],[row,7.05,z],'#23343c');
    } else {
      block(root,[width,1.85,height],[x,6.95,z],ref==='U6'?'#315767':'#23343c');
    }
    for(const [px,pz] of positions) {
      block(root,[1.16,.14,1.16],[px,8,pz],'#bfa774',{metalness:.42});
      block(root,[.55,.10,.55],[px,8.10,pz],'#17242a');
    }
    if(ref!=='H14'&&ref!=='H17')silk(root,ref,x,6.04,z-height/2-1.7,9,1.2,'#e0ece7');
  }
  const core=Object.values(catHeaders.U1).map(pad=>pad.at);
  const xs=core.map(([x])=>x),zs=core.map(([,z])=>z);
  const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
  block(root,[Math.max(...xs)-Math.min(...xs)+3,1.55,Math.max(...zs)-Math.min(...zs)+3],[x,9.3,z],'#275a86');
  block(root,[7,1.1,7],[x,10.64,z],'#232c34').rotation.y=Math.PI/4;
  block(root,[8,2.7,5.7],[x,11.3,Math.min(...zs)+1],'#a5adb4',{metalness:.60});
  silk(root,'STM32F103C8T6',x,10.13,z+12,21,1.7,'#e4ecf1');
}

function nativeCatParts(root,placements,layout) {
  const servos=[];
  for(const {id,kind,pins} of placements) {
    const fixture=catFixtures[id];
    const group=new T.Group();
    group.userData.partId=id;
    root.add(group);
    if(kind==='catVoice'||kind==='catRadio') {
      const header=Object.values(catHeaders[kind==='catVoice'?'U8':'H11']).map(pad=>pad.at);
      const xs=header.map(([x])=>x),zs=header.map(([,z])=>z);
      const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
      const voice=kind==='catVoice';
      block(group,[voice?18:10,1.5,voice?20:23],[x,9.3,voice?z:z-8],voice?'#25616b':'#3b6964');
      block(group,[5,1,5],[x,10.5,z-(voice?0:6)],'#202d33');
      silk(group,voice?'SU-03T1':'BT',x,10.12,z-4,12,1.3,'#e5eeee');
      continue;
    }
    const [x,y,z]=fixture.position??layout.anchors[pins[0]];
    if(kind==='rcServo') {
      block(group,[22.8,12,22.5],[x,y-3,z],'#246181');
      block(group,[32,1.8,12],[x,y+2,z],'#2b7294');
      const rotor=new T.Group();
      rotor.position.set(x-6,y+3.2,z);
      group.add(rotor);
      block(rotor,[18,1.5,4],[6,.8,0],'#d8dfdb');
      servos.push({id,rotor});
    } else if(kind==='sh1106') {
      block(group,[10,1.6,29],[x,y-2,z],'#286064');
      block(group,[8,1.1,25],[x,y-.65,z],'#173239');
    } else if(kind==='catBattery') {
      block(group,[41,6,23],[x,y-4,z],'#b8bbbe',{metalness:.28});
      silk(group,'3.7 V',x,y-.9,z,18,2,'#384953');
    } else {
      const radius=kind==='catSpeaker'?9:3;
      group.add(new T.Mesh(new T.CylinderGeometry(radius,radius,4,28),material('#35434c')));
      group.children[0].position.set(x,y-2,z);
    }
  }
  return {leds:[],buttons:[],servos,screens:[]};
}

function components(root, placements, layout) {
  if(layout.unmounted) {
    const result={leds:[],buttons:[],servos:[],screens:[],bodies:new Map()};
    for(const part of placements) {
      const {local,mount}=layout.fixtures[part.id];
      const group=new T.Group();
      applyPose(group,mount);
      group.userData.bodyId=part.id;
      result.bodies.set(part.id,group);
      root.add(group);
      const geometry=components(group,[part],{anchors:local});
      for(const kind of ['leds','buttons','servos','screens'])result[kind].push(...geometry[kind]);
    }
    return result;
  }
  if(layout.fixtures)return nativeCatParts(root,placements,layout);
  const leds=[];
  const buttons=[];
  const servos=[];
  const screens=[];
  const compactResistors=layout.rows===breadboards.full.rows?placements.filter(part=>part.kind==='resistor'&&!part.pack):[];
  if(compactResistors.length) {
    const body=new T.InstancedMesh(new T.BoxGeometry(4.3,1.45,1.45),material('#c9a67d'),compactResistors.length);
    const bands=new T.InstancedMesh(new T.BoxGeometry(.36,1.48,1.48),material('#594a47'),compactResistors.length*3);
    const leads=new T.InstancedMesh(new T.BoxGeometry(7.62,.24,.24),material('#a1aaad'),compactResistors.length);
    const legs=new T.InstancedMesh(new T.BoxGeometry(.24,1.25,.24),material('#a1aaad'),compactResistors.length*2);
    const mx=new T.Matrix4();
    compactResistors.forEach(({pins},index)=>{
      const [a,b]=pins.map(pin=>layout.anchors[pin]);
      const x=(a[0]+b[0])/2,z=a[2];
      body.setMatrixAt(index,mx.makeTranslation(x,7.18,z));
      leads.setMatrixAt(index,mx.makeTranslation(x,7.18,z));
      for(let i=0;i<3;i++) bands.setMatrixAt(index*3+i,mx.makeTranslation(x+i-1,7.18,z));
      legs.setMatrixAt(index*2,mx.makeTranslation(a[0],6.55,z));
      legs.setMatrixAt(index*2+1,mx.makeTranslation(b[0],6.55,z));
    });
    body.userData.partIds=compactResistors.map(part=>part.id);
    root.add(body,bands,leads,legs);
  }
  for(const {id,kind,pins,pack} of placements) {
    if(kind==='resistor'&&!pack&&compactResistors.length) continue;
    const group=new T.Group();
    group.userData.partId=id;
    root.add(group);
    const contacts=pins.map(pin=>layout.anchors[pin]);
    const [a,b,c,d]=contacts;
    const increasing=a[0]<b[0];
    const lead=(point,height)=>{
      const [x,,z]=point;
      cylinder(group,.22,height-6,[x,6,z],[x,height,z],'#a1aaad');
    };
    if(pack&&!isLED(kind)&&kind!=='button') {
      const xs=contacts.map(point=>point[0]),zs=contacts.map(point=>point[2]);
      const width=Math.max(...xs)-Math.min(...xs)+3,depth=Math.max(4,Math.max(...zs)-Math.min(...zs)+2);
      const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
      contacts.forEach(point=>lead(point,8.1));
      block(group,[width,2,depth],[x,9,z],pack.color);
      silk(group,pack.mark,x,10.05,z,width-1,Math.min(depth-1,2),'#edf1f5');
      continue;
    }
    if(kind==='resistor') installModel(group,resistorModel,a,{
      yaw:increasing?0:Math.PI,
    });
    if(isLED(kind)) {
      const materials=new Set();
      const {tint,light}=catalog[kind];
      if(pack) {
        contacts.forEach(point=>lead(point,8.7));
        const x=(a[0]+b[0])/2;
        const lamp=cylinder(group,1.9,3.5,[x,8.7,a[2]],[x,12.2,a[2]],pack.color);
        leds.push({id,materials:new Set([lamp.material]),tint:pack.color,light});
        continue;
      }
      installModel(group,ledModel,b,{
        yaw:increasing?Math.PI:0,
        visit(mat) {
          if (mat.color.getHexString()!=='b31a0d') return;
          mat.color.set(tint);
          materials.add(mat);
        },
      });
      leds.push({id,materials,tint,light});
    }
    if(kind==='button') {
      const x=(a[0]+d[0])/2,z=(a[2]+d[2])/2;
      contacts.forEach(point=>lead(point,9.6));
      block(group,[6.2,2.75,6.2],[x,9.65,z],'#202b2e');
      block(group,[5.9,.45,5.9],[x,11.2,z],'#899594',{metalness:.5});
      const button=cylinder(group,1.75,2.1,[x,11.4,z],[x,13.5,z],'#25323c');
      button.userData.partId=id;
      button.userData.stimulus=true;
      buttons.push(button);
    }
    if(kind==='lm35') {
      const [x,,z]=b;
      contacts.forEach(point=>lead(point,10.05));
      const shell=new T.Mesh(new T.CylinderGeometry(2.3,2.3,4.4,20,1,false,0,Math.PI),
        material('#253136',{side:T.DoubleSide}));
      shell.position.set(x,11.6,z);
      shell.rotation.y=-Math.PI/2*(increasing?1:-1);
      group.add(shell);
      block(group,[4.6,4.4,.24],[x,11.6,z],'#263239');
      silk(group,'LM35',x,13.84,z+.9,5,1.4,'#c4c9bf');
    }
    if(kind==='pot') installModel(group,potModel,a,{yaw:increasing?Math.PI:0});
    if(kind==='capacitor'||catalog[kind].render==='disc') installModel(group,capacitorModel,a,{yaw:increasing?0:Math.PI,scaleX:2.54/2.50});
    if(kind==='diode'||catalog[kind].render==='axial-diode')installModel(group,diodeModel,b,{yaw:increasing?Math.PI:0});
    if(catalog[kind].render==='electrolytic') {
      const x=(a[0]+b[0])/2,z=a[2];
      contacts.forEach(point=>lead(point,8.3));
      cylinder(group,2.6,5.1,[x,8.3,z],[x,13.4,z],'#283e57');
      cylinder(group,2.35,.26,[x,13.4,z],[x,13.66,z],'#a9afb4');
      silk(group,'−',x,13.83,z,2,1.5,'#18242e');
    }
    if(kind==='eeprom24lc256'||kind==='eeprom25lc256') {
      installModel(group,dip8Model,a,{yaw:increasing?Math.PI/2:-Math.PI/2});
      if(kind==='eeprom25lc256') {
        const [x,,z]=a;
        silk(group,'25LC256',(x+d[0])/2,9.5,(z+contacts[7][2])/2,7,1.4,'#e1e9dc');
      }
    }
    if(catalog[kind].render==='header-block') {
      contacts.forEach(point=>lead(point,8.1));
      const xs=contacts.map(point=>point[0]),zs=contacts.map(point=>point[2]);
      const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
      const width=Math.max(5,Math.max(...xs)-Math.min(...xs)+3);
      const depth=Math.max(4,Math.max(...zs)-Math.min(...zs)+2);
      block(group,[width,2,depth],[x,9,z],catalog[kind].protocol==='GPIO'?'#384d55':'#33424e');
      silk(group,catalog[kind].mark,x,10.05,z,width-1,Math.min(depth-1,1.7),'#e7f4f2');
    }
    if(kind==='bme280') {
      const x=(a[0]+d[0])/2,z=a[2];
      contacts.forEach(point=>lead(point,8.0));
      block(group,[13,1.1,9],[x,8.35,z-2],'#51487d');
      block(group,[3.2,1,3],[x,9.35,z-3],'#a4a5a0');
      silk(group,'BME280',x,9.5,z+.6,9,1.6,'#eee9f5');
    }
    if(kind==='rcServo') {
      const x=b[0],z=b[2];
      contacts.forEach(point=>lead(point,8.5));
      block(group,[13,4.7,9.5],[x,10,z+1.8],'#2b507e');
      block(group,[16,1,9],[x,8.1,z+1.8],'#263747');
      const rotor=new T.Group();
      rotor.position.set(x,12.5,z+2);
      cylinder(rotor,1.5,1.25,[0,0,0],[0,1.25,0],'#dce6e9');
      block(rotor,[8,1,2.45],[1.8,1.25,0],'#dce6e9');
      group.add(rotor);
      servos.push({id,rotor});
    }
    if(kind==='lm75b') {
      const [pin8]=contacts.slice(7);
      const x=(a[0]+d[0])/2,z=(a[2]+pin8[2])/2;
      contacts.forEach(point=>lead(point,7.7));
      block(group,[10.2,1.25,10.1],[x,8.12,z],'#315e4e');
      block(group,[5.15,1.5,4.0],[x,9.45,z],'#252b31');
      block(group,[1.02,.1,1.02],[a[0],8.79,a[2]],'#dacb9f');
      silk(group,'LM75B',x,10.25,z,4.4,1.6,'#dce2d5');
    }
    if(kind==='ssd1306'||kind==='sh1106') {
      const x=(a[0]+contacts.at(-1)[0])/2,z=a[2];
      contacts.forEach(point=>lead(point,8.5));
      block(group,[23,1.2,13],[x,9.05,z+4],'#1b6461');
      block(group,[18,.6,9.4],[x,9.94,z+4],'#0c272c');
      const canvas=document.createElement('canvas');
      canvas.width=128;canvas.height=kind==='sh1106'?64:32;
      const context=canvas.getContext('2d');
      context.fillStyle='#12282b';context.fillRect(0,0,canvas.width,canvas.height);
      const texture=new T.CanvasTexture(canvas);
      texture.colorSpace=T.SRGBColorSpace;
      texture.magFilter=T.NearestFilter;
      const panel=new T.Mesh(new T.PlaneGeometry(16.6,kind==='sh1106'?8.3:4.15),
        new T.MeshBasicMaterial({map:texture,toneMapped:false}));
      panel.rotation.x=-Math.PI/2;
      panel.position.set(x,10.26,z+4);
      group.add(panel);
      screens.push({id,canvas,texture});
    }
    if(kind==='catVoice'||kind==='catRadio') {
      const x=(a[0]+contacts.at(-1)[0])/2,z=a[2],model=catalog[kind];
      contacts.forEach(point=>lead(point,8.5));
      block(group,[16,1.1,11],[x,8.8,z+3],model.color);
      block(group,[5,1.2,4],[x,9.8,z+2],'#27343a');
      silk(group,model.mark,x,9.43,z+6,12,1.4,'#dae9e5');
    }
    if(kind==='catBattery') {
      const x=(a[0]+b[0])/2,z=a[2];
      contacts.forEach(point=>lead(point,8.1));
      block(group,[31,5.5,20],[x,10.8,z+9],'#aab5bd',{metalness:.32});
      block(group,[26,.12,12],[x,13.61,z+8],'#dbe2e6');
      silk(group,'3.7 V',x,13.76,z+8,14,2.3,'#35434c');
    }
    if(kind==='catMic'||kind==='catSpeaker') {
      const microphone=kind==='catMic',radius=microphone?3.1:8,x=(a[0]+b[0])/2,z=a[2]+radius;
      contacts.forEach(point=>lead(point,8.1));
      cylinder(group,radius,3.8,[x,8,z],[x,11.8,z],microphone?'#9cabb8':'#30404a');
      cylinder(group,radius*.70,.26,[x,11.8,z],[x,12.06,z],'#253339');
      cylinder(group,radius*.20,.19,[x,12.06,z],[x,12.25,z],microphone?'#101719':'#516372');
    }
    if(!group.children.length&&contacts.length) {
      const x=(a[0]+contacts.at(-1)[0])/2,z=a[2];
      contacts.forEach(point=>lead(point,8));
      const width=Math.max(5,Math.abs(a[0]-contacts.at(-1)[0])+2.5);
      block(group,[width,1.8,6],[x,8.9,z],'#3b5264');
    }
  }
  return {leds,buttons,servos,screens};
}

function teardown(group) {
  group.traverse(obj => {
    obj.geometry?.dispose();
    if (obj.material) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
  group.clear();
}

export function setupScene(host,onPick,{onAxes,onPart,onBody,onDatum,onTransform,onTransformRead}) {
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  host.prepend(renderer.domElement);
  const perspective = new T.PerspectiveCamera(37,1,.1,1200);
  const orthographic = new T.OrthographicCamera(-70,70,70,-70,.1,1200);
  let camera = perspective;
  let view = 'orbit';
  const standardViews = {top:new T.Vector3(0,200,.0002),bottom:new T.Vector3(0,-200,.0002),front:new T.Vector3(0,0,200),right:new T.Vector3(200,0,0)};
  const transform=new TransformControls(camera,renderer.domElement);
  transform.setSize(.76);
  transform.enabled=false;
  const handle=new T.Object3D();
  scene.add(transform.getHelper(),handle);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.minDistance = 5;
  orbit.maxDistance = 700;
  orbit.minZoom = .1;
  orbit.maxZoom = 22;
  orbit.maxPolarAngle = Math.PI * .49;
  const defaultDirection = new T.Vector3(.23,1,.64).normalize();
  const hemi = new T.HemisphereLight('#ecf3fb','#5e6a75',1.72);
  const key = new T.DirectionalLight('#f4f7fa',2.65);
  key.position.set(20,120,20);
  key.target.position.set(56,0,20);
  key.castShadow = true;
  Object.assign(key.shadow.camera,{ left:-92,right:92,top:75,bottom:-75,far:260 });
  key.shadow.mapSize.set(1536,1536);
  key.shadow.normalBias = .22;
  scene.add(key,key.target,hemi);
  const ground = new T.Mesh(new T.PlaneGeometry(900,900),new T.ShadowMaterial({opacity:.20}));
  ground.rotation.x = -Math.PI/2;
  ground.position.set(60,-.25,20);
  ground.receiveShadow = true;
  scene.add(ground);
  const grid=new T.GridHelper(320,32,0x9cadbc,0x62758a);
  grid.material.transparent=true;
  grid.material.opacity=.38;
  grid.visible=false;
  scene.add(grid);
  const fixed = new T.Group();
  const boardGroup = new T.Group();
  const breadGroup = new T.Group();
  const pickerGroup = new T.Group();
  const wires = new T.Group();
  const parts = new T.Group();
  const mechanicalGroup=new T.Group();
  const datumGroup=new T.Group();
  const surfaceHighlights=new T.Group(),hoverSurface=new T.Group();
  scene.add(fixed,wires,parts,mechanicalGroup,datumGroup,surfaceHighlights,hoverSurface);
  fixed.add(boardGroup,breadGroup,pickerGroup);
  let board;
  let anchors;
  let pickers;
  let fitPending=true;
  let appliedPoses,wireNormals={},tracking=[],matePreview,isolatedBodies,terminalOwners=new Map();
  let manipulation,gesture,pendingEdit;
  const bodyFor=id=>id===assemblyBoard?boardGroup:assembly?.bodies?.get(id)??mechanicalGroup.children.find(mesh=>mesh.userData.bodyId===id);
  function drawBoard(model) {
    const layout=model.breadboard??breadboards.mini;
    if(!board||(board.breadboard??breadboards.mini)!==layout) {
      teardown(breadGroup);
      if(!model.nativeCarrier&&!layout.unmounted)breadModel(breadGroup,layout);
    }
    renderer.shadowMap.enabled=layout.rows===breadboards.mini.rows;
    ground.visible=!layout.unmounted;
    board=model;
    anchors=anchorsFor(board);
    teardown(boardGroup);
    teardown(pickerGroup);
    const localAnchors=board.localAnchors??board.anchors;
    const mount=board.mount;
    applyPose(boardGroup,mount??{x:0,y:0,z:0,rotation:0});
    boardGroup.userData.bodyId=assemblyBoard;
    if(board.render.kind==='uno-r3') boardModel(boardGroup);
    else if(board.render.kind==='imported') {
      const {width,depth,color,outline,holes=[]}=board.render;
      const boundary=outline??[[0,0],[width,0],[width,depth],[0,depth]];
      const shape=new T.Shape();
      boundary.forEach(([x,z],index)=>shape[index?'lineTo':'moveTo'](x,-z));
      shape.closePath();
      for(const loop of holes) {
        const opening=new T.Path();
        loop.forEach(([x,z],index)=>opening[index?'lineTo':'moveTo'](x,-z));
        opening.closePath();
        shape.holes.push(opening);
      }
      const surface=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:1.6,bevelEnabled:false}),material(color));
      surface.rotation.x=-Math.PI/2;surface.position.y=4.3;surface.receiveShadow=true;surface.castShadow=true;
      boardGroup.add(surface);
      if(model.nativeCarrier)catBoardComponents(boardGroup);
      else for(const [pin,[x,y,z]] of Object.entries(localAnchors)) {
        block(boardGroup,[1.6,.24,1.6],[x,y-.05,z],'#ccaa65',{metalness:.45});
        silk(boardGroup,pin,x,6.04,z+(z<depth/2?2.2:-2.2),3.2,1.2,'#f5f2df');
      }
    }
    else {
      const {width,depth,color,chip,legend,labelStyle}=board.render;
      block(boardGroup,[width,1.65,depth],[width/2,4.9,depth/2],color);
      block(boardGroup,[chip,2,chip],[width/2,6.6,depth/2],'#20272f');
      silk(boardGroup,legend,width/2,7.7,depth/2,24,2.4,'#f5f2df');
      if(board.connectors)for(const {name,columns,contacts} of board.connectors) {
        const [x,y,z]=contacts[0].position;
        const end=contacts.at(-1).position[2];
        const center=x+(columns-1)*1.27;
        block(boardGroup,[columns*2.54,1.35,end-z+2.54],[center,y-.92,(z+end)/2],'#25343c');
        for(const {position:[px,py,pz],endpoint} of contacts) {
          block(boardGroup,[1.34,.34,1.34],[px,py-.15,pz],endpoint?'#bca476':'#697782',{metalness:.45});
          block(boardGroup,[.69,.07,.69],[px,py+.05,pz],'#162127');
        }
        silk(boardGroup,name,center,5.78,z-3.3,8,1.75,color==='#e0e4e3'?'#25343c':'#e5e9e7');
      }
      else for(const [pin,[x,y,z]] of Object.entries(localAnchors)) {
        const compact=depth<25;
        const pad=compact||labelStyle==='dense'?2.15:3;
        block(boardGroup,[pad,2,pad],[x,y-.65,z],'#172530');
        if(compact) silk(boardGroup,pin,x,5.78,z+(z<depth/2?3:-3),2.45,1.15,'#dbe3df');
        else if(labelStyle==='dense')silk(boardGroup,pin,x,5.78,z+(z<depth/2?2:-2),2.45,1.05,'#dbe3df');
        else silk(boardGroup,pin,x+(x<width/2?7:-7),5.78,z,11,2.2,'#dbe3df');
      }
    }
    pickers=Object.entries(anchors).map(([name,position])=>{
      const picker=new T.Mesh(new T.SphereGeometry(1.15,8,6),new T.MeshBasicMaterial({
        color:'#f2b84b',transparent:true,opacity:0,depthWrite:false,
      }));
      picker.position.fromArray(position);
      picker.position.y+=.54;
      picker.userData.name=name;
      pickerGroup.add(picker);
      return picker;
    });
    fitPending=true;
  }
  drawBoard(getBoard());
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  let assembly;
  let hover;
  let selected = [];
  let blocked = new Set();
  let start;
  let activeWire;
  let renderedWires;
  let surfaceMode=false,liveKey;
  let mode = false;
  let partFilter='all', selectedWires=new Set(), wireColors, isolated;
  const axisPoints=[[1,0,0],[0,0,1],[0,1,0]].map(([x,y,z])=>new T.Vector3(x,y,z));
  const axisRotation=new T.Quaternion();
  const axisPoint=new T.Vector3();
  const render = () => {
    if(!host.clientWidth||!host.clientHeight)return;
    renderer.render(scene,camera);
    axisRotation.copy(camera.quaternion).invert();
    onAxes(axisPoints.map(axis=>{
      axisPoint.copy(axis).applyQuaternion(axisRotation);
      return [axisPoint.x,axisPoint.y];
    }));
  };
  const updateAnchors = () => {
    for (const p of pickers) {
      const name = p.userData.name;
      p.material.opacity = selected.includes(name) ? .88 : p === hover ? .70 : mode && !blocked.has(name) ? .24 : 0;
    }
  };
  function anchorHit(view,pixel,targets) {
    ray.setFromCamera(pixel,view);
    return ray.intersectObjects(targets,false)[0]?.object;
  }
  function hit(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    if(surfaceMode) {
      ray.setFromCamera(pointer,camera);
      let first;
      for(const contact of ray.intersectObjects([boardGroup,parts,mechanicalGroup],true)) {
        const {object,point,face,faceIndex}=contact;
        if(!face||object.geometry.type==='PlaneGeometry')continue;
        let body=object;
        while(body?.visible&&!body.userData.bodyId)body=body.parent;
        if(!body?.visible)continue;
        if(first?.id===body.userData.bodyId)continue;
        const entity=describeMateSurface(object.geometry,faceIndex,surfaceMode.axis);
        if(!entity) {
          if(!event.altKey)return {unavailable:true};
          continue;
        }
        const meshToBody=body.matrixWorld.clone().invert().multiply(object.matrixWorld);
        const normal=entity.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(meshToBody));
        const coordinate=entity.feature==='axis'?
          object.worldToLocal(point.clone()).sub(entity.center).projectOnVector(entity.normal).add(entity.center).applyMatrix4(meshToBody):
          body.worldToLocal(point.clone());
        const descriptor={surface:true,id:body.userData.bodyId,point:coordinate.toArray(),normal:normal.toArray(),
          feature:entity.feature,...(entity.radius?{radius:entity.radius}:{}),visual:{entity,matrix:meshToBody,object}};
        if(!event.altKey||first)return descriptor;
        first=descriptor;
      }
      return first;
    }
    const targets = pickers.filter(p=>p.visible&&!blocked.has(p.userData.name)&&(mode||partFilter==='all'||
      partFilter===(p.userData.name.startsWith('BB:')?'hole':'pin')));
    if (!mode&&(partFilter==='all'||partFilter==='wire')) targets.push(...wires.children.filter(mesh=>mesh.visible));
    if(assembly&&!mode&&(partFilter==='all'||partFilter==='part')) {
      targets.push(parts,mechanicalGroup);
      if(board.breadboard.unmounted)targets.push(boardGroup);
    }
    ray.setFromCamera(pointer,camera);
    for(const hit of ray.intersectObjects(targets,true)) {
      const {object}=hit;
      let ancestor=object;
      while(ancestor?.visible)ancestor=ancestor.parent;
      if(ancestor)continue;
      const {name,id,partId,partIds,stimulus}=object.userData;
      const part=partId??partIds?.[hit.instanceId]??object.parent?.userData.partId;
      let body=object;
      while(body&&!body.userData.bodyId)body=body.parent;
      if(name||id||part||body)return {object,name,id,part,stimulus,body:body?.userData.bodyId};
    }
  }
  function markSurface(group,datum,color,opacity) {
    const signature=datum?.visual;
    const previous=group.userData.surface;
    if(signature&&previous?.object===signature.object&&previous?.entity===signature.entity)return;
    teardown(group);
    group.userData.surface=signature;
    if(!signature)return;
    const body=bodyFor(datum.id);
    if(!body?.visible)return;
    body.updateWorldMatrix(true,false);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(signature.entity.vertices,3));
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity,side:T.DoubleSide,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}));
    mesh.matrixAutoUpdate=false;
    mesh.matrix.multiplyMatrices(body.matrixWorld,signature.matrix);
    group.add(mesh);
  }
  const tooltip = host.querySelector('.viewport-tooltip');
  renderer.domElement.addEventListener('pointermove', event => {
    if(transform.dragging||transform.enabled&&transform.axis) {tooltip.hidden=true;return;}
    const target = hit(event);
    if(surfaceMode)markSurface(hoverSurface,target,surfaceMode.side==='a'?0x4ba5ef:0xffb84c,.42);
    hover = target?.name ? target.object : null;
    updateAnchors();
    tooltip.textContent = target?.unavailable?'此处未识别到圆柱轴线':target?.surface?(target.feature==='axis'?
      '圆柱轴线 · Ø'+(target.radius*2).toFixed(2)+' mm':'平面 · 点击选定') :target?.name ? (target.name.startsWith('BB:')?'面包板 ':board.shortName+' ')+endpointName(target.name) :
      target?.id?'导线':target?.part?(target.stimulus?'按钮':'器件'):target?.body?'选择装配零件':'';
    tooltip.hidden = !tooltip.textContent;
    tooltip.style.left = Math.max(2,Math.min(event.offsetX+12,host.clientWidth-tooltip.offsetWidth-6))+'px';
    tooltip.style.top = Math.max(2,event.offsetY-25)+'px';
    renderer.domElement.style.cursor = target ? 'pointer' : 'grab';
    render();
  });
  renderer.domElement.addEventListener('pointerleave', () => { hover=null;tooltip.hidden=true;markSurface(hoverSurface);updateAnchors();render(); });
  renderer.domElement.addEventListener('pointerdown', event => {
    start = !transform.dragging&&event.button===0&&event.isPrimary?[event.clientX,event.clientY]:null;
  });
  renderer.domElement.addEventListener('pointercancel', () => { start=null;cancelTransform(); });
  renderer.domElement.addEventListener('pointerup', event => {
    const origin=start;
    start=null;
    if (event.button!==0 || !origin || transform.dragging || Math.hypot(event.clientX-origin[0],event.clientY-origin[1]) > 4) return;
    const target = hit(event);
    if (target?.surface) onDatum?.(target);
    else if(surfaceMode)return;
    else if (target?.part) onPart(target.part,target.stimulus);
    else if (target?.body) onBody?.(target.body);
    else if (target) onPick(target.name,target.id);
  });
  orbit.addEventListener('change',render);
  let aspect=1;
  let initialized=false;
  let manualCamera=false;
  let framingDirection=defaultDirection;
  orbit.addEventListener('start',()=>{manualCamera=true;});
  function frameBounds(bounds, direction=defaultDirection, groups=[bounds]) {
    const size=bounds.getSize(new T.Vector3());
    const target=bounds.getCenter(new T.Vector3());
    orbit.target.copy(target);
    if(view!=='orbit') {
      const width=view==='right'?size.z:size.x;
      const height=['top','bottom'].includes(view)?size.z:size.y;
      camera.zoom=Math.min(orbit.maxZoom,140/Math.max(8,1.20*height,1.20*width/aspect));
      camera.position.copy(target).add(standardViews[view]);
    } else {
      const radius=Math.max(3,size.length()/2);
      const angle=Math.atan(Math.tan(T.MathUtils.degToRad(perspective.fov/2))*Math.min(1,aspect));
      const fitMargin=aspect>1 ? .92 : 1.12;
      const distance=fitMargin*radius/Math.sin(angle);
      camera.position.copy(target).addScaledVector(direction,distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const corner=new T.Vector3();
      let extentX=0,extentY=0;
      for(const group of groups) {
        if(group.isEmpty())continue;
        for(const x of [group.min.x,group.max.x])for(const y of [group.min.y,group.max.y])for(const z of [group.min.z,group.max.z]) {
          corner.set(x,y,z).project(camera);
          extentX=Math.max(extentX,Math.abs(corner.x));
          extentY=Math.max(extentY,Math.abs(corner.y));
        }
      }
      const scale=Math.max(.58,extentX/(aspect>=1.2?.86:.82),extentY/.81);
      camera.position.copy(target).addScaledVector(direction,distance*scale);
    }
    camera.updateProjectionMatrix();
    orbit.update();
    render();
  }
  function fit(direction=defaultDirection) {
    manualCamera=false;
    framingDirection=direction;
    if(isolatedBodies) {
      const boxes=[...isolatedBodies].map(id=>bodyFor(id)).filter(Boolean).map(body=>new T.Box3().setFromObject(body));
      const bounds=boxes.reduce((box,next)=>box.union(next),new T.Box3());
      if(!bounds.isEmpty()){frameBounds(bounds,direction,boxes);return;}
    }
    const bounds=new T.Box3().setFromObject(fixed);
    if(wires.children.length) bounds.expandByObject(wires);
    if(parts.children.length) bounds.expandByObject(parts);
    if(mechanicalGroup.children.length)bounds.expandByObject(mechanicalGroup);
    const groups=[boardGroup,breadGroup,wires,parts,mechanicalGroup].map(group=>new T.Box3().setFromObject(group));
    frameBounds(bounds,direction,groups);
  }
  function resize() {
    const { clientWidth:w, clientHeight:h } = host;
    if (!w || !h) return;
    aspect=w/h;
    perspective.aspect=aspect;
    orthographic.left=-70*aspect;
    orthographic.right=70*aspect;
    perspective.updateProjectionMatrix();
    orthographic.updateProjectionMatrix();
    renderer.setSize(w,h,false);
    if(!initialized||!manualCamera) {
      initialized=true;
      fit(framingDirection);
    } else render();
  }
  new ResizeObserver(resize).observe(host);
  resize();
  function styleWires() {
    for(const mesh of wires.children) {
      const {id,color}=mesh.userData;
      const focused=selectedWires.has(id)||activeWire===id;
      mesh.visible=(!isolated||isolated.has(id))&&(!isolatedBodies||
        [mesh.userData.a,mesh.userData.b].every(pin=>isolatedBodies.has(terminalOwners.get(pin))));
      mesh.material.color.set(focused?'#ffb020':wireColors?.get(id)??color);
      mesh.material.emissive.set(focused?'#fb8c0c':'#000000');
    }
  }
  function wireShape(a,b,lift,id) {
    const from=xyz(anchors[a]),to=xyz(anchors[b]);
    const aNormal=wireNormals[a]??T.Object3D.DEFAULT_UP,bNormal=wireNormals[b]??T.Object3D.DEFAULT_UP;
    from.addScaledVector(aNormal,.55);to.addScaledVector(bNormal,.55);
    const p1=from.clone().lerp(to,.19).addScaledVector(aNormal,lift);
    const p2=from.clone().lerp(to,.81).addScaledVector(bNormal,lift);
    const compact=board.breadboard===breadboards.full;
    return new T.TubeGeometry(new T.CubicBezierCurve3(from,p1,p2,to),compact?16:35,
      id===activeWire ? .74 : .51,compact?5:8,false);
  }
  function drawMechanical() {
    const wanted=board.mechanical?.models??[];
    const reusable=new Map(mechanicalGroup.children.map(mesh=>[mesh.userData.bodyId,mesh]));
    for(const item of wanted) {
      let mesh=reusable.get(item.id);
      reusable.delete(item.id);
      if(mesh&&mesh.userData.vertices!==item.vertices) {
        mechanicalGroup.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
        mesh=undefined;
      }
      if(!mesh) {
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.BufferAttribute(decodeMesh(item).positions,3));
        geometry.computeVertexNormals();
        mesh=new T.Mesh(geometry,material('#8b9aa8',{metalness:.24,roughness:.64,side:T.DoubleSide}));
        mesh.userData={bodyId:item.id,vertices:item.vertices};
        mechanicalGroup.add(mesh);
      }
      applyPose(mesh,board.poses.get(item.id));
    }
    for(const mesh of reusable.values()) {
      mechanicalGroup.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
    }
  }
  function applySolved(poses) {
    appliedPoses=poses;
    const previous={...anchors},oldNormals=wireNormals;
    wireNormals={};
    function move(object,pose,terminals) {
      applyPose(object,pose);
      const normal=new T.Vector3(0,1,0).applyQuaternion(poseOrientation(pose));
      for(const [pin,datum] of Object.entries(terminals)) {
        anchors[pin]=placeMechanicalPoint(datum,pose);
        wireNormals[pin]=normal;
      }
    }
    move(boardGroup,poses.get(assemblyBoard),board.localAnchors);
    for(const [id,group] of assembly.bodies)move(group,poses.get(id),board.breadboard.fixtures[id].local);
    for(const object of mechanicalGroup.children)applyPose(object,poses.get(object.userData.bodyId));
    for(const picker of pickers) {
      picker.position.fromArray(anchors[picker.userData.name]);
      picker.position.addScaledVector(wireNormals[picker.userData.name],.54);
    }
    const moved=pin=>!oldNormals[pin]||wireNormals[pin].distanceToSquared(oldNormals[pin])>1e-12||
      anchors[pin].some((n,index)=>Math.abs(n-previous[pin][index])>1e-6);
    for(const mesh of wires.children) {
      const {a,b,lift,id}=mesh.userData;
      if(!Object.hasOwn(anchors,a)||!Object.hasOwn(anchors,b)||!moved(a)&&!moved(b))continue;
      mesh.geometry.dispose();mesh.geometry=wireShape(a,b,lift,id);
    }
  }
  function solveForFrame(edit) {
    return solveMechanical(board.mechanical??emptyMechanical,board.baseMount??board.mount,assembly.placements,tracking,edit);
  }
  function drivenPoses(frame) {
    tracking=frame.actuators?.filter(item=>item.status==='tracking')??[];
    const bindings=board.mechanical?.mates.filter(mate=>mate.servo&&!mate.suppressed);
    if(!bindings?.length||gesture||matePreview)return false;
    const key=bindings.map(mate=>measuredJointDrive(mate,tracking)??'—').join('/');
    if(key===liveKey)return false;
    liveKey=key;
    try {applySolved(solveForFrame());}
    catch(error) {onTransformRead?.(error.message);return false;}
    refreshTransform();
    return true;
  }
  function refreshTransform() {
    if(gesture)return;
    const id=manipulation?.id,relation=board.mechanical?.mates.find(mate=>mate.child===id&&!mate.suppressed);
    const link=isStandardMate(relation?.type)?undefined:relation;
    const object=id&&bodyFor(id),pose=appliedPoses?.get(id);
    const fixed=appliedPoses?.dofs.get(id)===0;
    const driven=link&&measuredJointDrive(link,tracking)!==undefined;
    const kind=link?.type==='hinge'?'rotate':link?.type==='slider'?'translate':manipulation?.mode;
    if(!object?.visible||!pose||fixed||driven||surfaceMode||matePreview||mode) {
      transform.detach();transform.enabled=false;
      if(manipulation)onTransformRead?.(fixed?'位置已由配合固定':driven?'关节由固件 PWM 驱动':null);
      return;
    }
    object.updateWorldMatrix(true,true);
    const center=object.worldToLocal(new T.Box3().setFromObject(object).getCenter(new T.Vector3())).toArray();
    const control=bodyManipulator(id,pose,center,link,appliedPoses.get(link?.parent));
    handle.position.copy(control.position);
    handle.quaternion.copy(control.orientation);
    transform.setMode(kind);
    transform.setSpace(link?'local':manipulation.space);
    transform.showX=transform.showZ=!link;
    transform.showY=true;
    transform.setTranslationSnap(manipulation.snap?1:null);
    transform.setRotationSnap(manipulation.snap?Math.PI/12:null);
    transform.attach(handle);
    transform.enabled=true;
    onTransformRead?.(link?(kind==='rotate'?'拖动圆环试转':'沿配合轴试滑'):relation?
      appliedPoses.dofs.get(id)+' 自由度 · 在配合允许的方向拖动':kind==='rotate'?'拖动圆环旋转':'拖动轴或平面移动');
  }
  function cancelTransform() {
    if(!gesture)return false;
    pendingEdit=undefined;
    transform.pointerUp(null);
    return true;
  }
  transform.addEventListener('dragging-changed',({value})=>{
    orbit.enabled=!value;
    if(value) {
      const {id}=manipulation,link=board.mechanical?.mates.find(mate=>mate.child===id&&!mate.suppressed&&!isStandardMate(mate.type));
      const object=bodyFor(id);
      const center=object.worldToLocal(new T.Box3().setFromObject(object).getCenter(new T.Vector3())).toArray();
      gesture=bodyManipulator(id,appliedPoses.get(id),center,link,appliedPoses.get(link?.parent));
      manualCamera=true;
      return;
    }
    const edit=pendingEdit;
    pendingEdit=gesture=undefined;
    if(edit)onTransform?.(edit);
    else if(assembly&&board.breadboard.unmounted)applySolved(solveForFrame());
    refreshTransform();
    render();
  });
  transform.addEventListener('objectChange',()=>{
    if(!gesture)return;
    pendingEdit=gesture.edit(handle.position,handle.quaternion);
    if(pendingEdit.pose)for(const axis of ['x','y','z'])pendingEdit.pose[axis]=T.MathUtils.clamp(pendingEdit.pose[axis],-400,400);
    try {
      const solved=solveForFrame(pendingEdit);
      if(pendingEdit.pose)pendingEdit.pose=solved.get(pendingEdit.id);
      applySolved(solved);
    } catch(error) {pendingEdit=undefined;onTransformRead?.(error.message);return;}
    const {pose,drive}=pendingEdit;
    onTransformRead?.(pose?[pose.x,pose.y,pose.z].map(n=>n.toFixed(1)).join(' / ')+' mm · '+
      poseAngles(pose).map(n=>n.toFixed(0)+'°').join(' / '):drive.toFixed(1));
    render();
  });
  transform.addEventListener('change',render);
  function applyVisibility() {
    if(!assembly?.bodies)return;
    for(const id of [assemblyBoard,...assembly.bodies.keys(),...mechanicalGroup.children.map(mesh=>mesh.userData.bodyId)]) {
      bodyFor(id).visible=!isolatedBodies||isolatedBodies.has(id);
    }
    for(const picker of pickers)picker.visible=!isolatedBodies||isolatedBodies.has(terminalOwners.get(picker.userData.name));
    styleWires();
  }
  return {
    fit,
    configureTransform(next) {
      if(gesture)return;
      manipulation=next;
      refreshTransform();
      render();
    },
    cancelTransform,
    grid(active) {grid.visible=active;render();},
    setDatumMode(active) {surfaceMode=active;markSurface(hoverSurface);refreshTransform();render();},
    showDatums(datums,preview) {
      for(const arrow of [...datumGroup.children]) {datumGroup.remove(arrow);arrow.dispose();}
      teardown(surfaceHighlights);
      if(assembly?.bodies&&(preview||matePreview)) {
        matePreview=preview;
        try {applySolved(preview??solveForFrame());}
        catch(error) {onTransformRead?.(error.message);}
        liveKey=undefined;
      }
      for(const datum of datums) {
        const {point,normal,color}=datum;
        const arrow=new T.ArrowHelper(xyz(normal),xyz(point),9,color,2.6,1.7);
        arrow.line.material.depthTest=arrow.cone.material.depthTest=false;
        arrow.renderOrder=3;
        datumGroup.add(arrow);
        const face=new T.Group();
        surfaceHighlights.add(face);
        markSurface(face,datum,color,.35);
      }
      refreshTransform();
      render();
    },
    isolateBodies(ids) {
      isolatedBodies=ids?.length?new Set(ids):undefined;
      applyVisibility();
      refreshTransform();
      render();
    },
    focusBody(id) {
      const object=bodyFor(id);
      if(!object)return;
      manualCamera=true;
      frameBounds(new T.Box3().setFromObject(object).expandByScalar(4),framingDirection);
    },
    resetDisplay() {
      isolated=undefined;selectedWires.clear();wireColors=undefined;
      isolatedBodies=matePreview=undefined;
      applyVisibility();
      manualCamera=false;fitPending=true;
      this.transparent(false);
    },
    filter(type) {partFilter=type;},
    mark(pins,wireIds=[]) {
      selected=pins;selectedWires=new Set(wireIds);updateAnchors();styleWires();render();
    },
    colorWires(colors) {
      wireColors=colors;styleWires();render();
    },
    isolate(ids) {
      isolated=isolated?undefined:ids?.length?new Set(ids):undefined;
      styleWires();render();return Boolean(isolated);
    },
    transparent(active) {
      for(const group of [boardGroup,breadGroup])group.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
        for(const entry of materials) {
          entry.userData.baseOpacity??=entry.opacity;
          entry.userData.baseTransparent??=entry.transparent;
          entry.opacity=active?entry.userData.baseOpacity*.36:entry.userData.baseOpacity;
          entry.transparent=active||entry.userData.baseTransparent;
          entry.needsUpdate=true;
        }
      });
      render();
    },
    sampleAssembly(durationMs,signal) {
      return new Promise((resolve,reject)=>{
        if(signal.aborted||document.hidden) {reject(new Error('装配采样需要可见画布。'));return;}
        const aim=new T.Vector2(), point=new T.Vector3(), direction=new T.Vector3();
        const original=camera.position.clone();
        const offset=original.clone().sub(orbit.target);
        let started,last,pending,matched=0,nextPick=0,cursor=0,frame;
        const frameMs=[],feedbackMs=[];
        const visibleEnds=pickers.filter(p=>!blocked.has(p.userData.name));
        const percentile=values=>{
          const sorted=values.slice().sort((a,b)=>a-b);
          return sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null;
        };
        const cleanup=()=>{
          cancelAnimationFrame(frame);
          signal.removeEventListener('abort',abort);
          document.removeEventListener('visibilitychange',visibility);
          camera.position.copy(original);
          camera.lookAt(orbit.target);
          hover=null;updateAnchors();render();
        };
        const abort=()=>{cleanup();reject(new Error('装配采样已停止。'));};
        const visibility=()=>{if(document.hidden)abort();};
        const tick=now=>{
          started??=now;
          if(last!==undefined) frameMs.push(now-last);
          if(pending!==undefined) {feedbackMs.push(performance.now()-pending);pending=undefined;}
          last=now;
          const elapsed=now-started;
          if(elapsed>=durationMs) {
            const {width,height}=renderer.domElement;
            cleanup();
            resolve({elapsedMs:elapsed,frameCount:frameMs.length,frameP95Ms:percentile(frameMs),frameWorstMs:Math.max(...frameMs),
              pickCount:feedbackMs.length,picksMatched:matched,pickP95Ms:percentile(feedbackMs),
              pickWorstMs:feedbackMs.length?Math.max(...feedbackMs):null,width,height,pixelRatio:renderer.getPixelRatio()});
            return;
          }
          direction.copy(offset).applyAxisAngle(T.Object3D.DEFAULT_UP,Math.sin(elapsed/1600)*.34);
          camera.position.copy(orbit.target).add(direction);
          camera.lookAt(orbit.target);
          camera.updateMatrixWorld();
          if(elapsed>=nextPick&&visibleEnds.length) {
            nextPick=elapsed+250;
            const target=visibleEnds[cursor++*53%visibleEnds.length];
            point.copy(target.position).project(camera);
            if(Math.abs(point.x)<=1&&Math.abs(point.y)<=1) {
              pending=performance.now();
              aim.set(point.x,point.y);
              hover=anchorHit(camera,aim,visibleEnds);
              if(hover===target) matched++;
              updateAnchors();
            }
          }
          render();
          frame=requestAnimationFrame(tick);
        };
        signal.addEventListener('abort',abort,{once:true});
        document.addEventListener('visibilitychange',visibility);
        frame=requestAnimationFrame(tick);
      });
    },
    checkPicking() {
      const rect=renderer.domElement.getBoundingClientRect();
      if(!rect.width||!rect.height)throw new Error('画布尺寸不可用。');
      const target=new T.Box3().setFromObject(fixed).getCenter(new T.Vector3());
      const views=[
        {name:'前方透视',view:new T.PerspectiveCamera(37,aspect,.1,1200),vector:[.24,1,.53]},
        {name:'反向斜视',view:new T.PerspectiveCamera(37,aspect,.1,1200),vector:[-.6,.95,-.58]},
        {name:'正交俯视',view:new T.OrthographicCamera(-80*aspect,80*aspect,80,-80,.1,1200),vector:[0,1,.0002]},
      ];
      const names=board.breadboard===breadboards.full?['D2','D9','GND1','BB:A5','BB:C14','BB:F25','BB:J31','BB:B47','BB:G55','BB:I63']:
        Object.keys(board.anchors);
      if(board.render.kind!=='uno-r3'&&board.breadboard===breadboards.full)names.splice(0,3,...board.pins.slice(0,3));
      const ends=Array.from({length:10},(_,index)=>
        names.length>=10?names[Math.floor(index*(names.length-1)/9)]:names[index]??'BB:A'+(index+1));
      const samples=[];
      for(const {name,view,vector} of views) {
        const span=(board.breadboard??breadboards.mini).length+79;
        const scale=Math.max(235,span*1.7/aspect);
        if(view.isOrthographicCamera) {
          view.zoom=Math.min(1,160*aspect/(span*1.12));
        }
        view.position.copy(target).addScaledVector(xyz(vector).normalize(),scale);
        view.lookAt(target);
        view.updateProjectionMatrix();
        view.updateMatrixWorld();
        for(const expected of ends) {
          const point=xyz(anchors[expected]);
          point.y+=.54;
          point.project(view);
          const px=Math.round((point.x+1)*rect.width/2);
          const py=Math.round((1-point.y)*rect.height/2);
          const ndc=new T.Vector2(px/rect.width*2-1,1-py/rect.height*2);
          const start=performance.now();
          const actual=anchorHit(view,ndc,pickers)?.userData.name??null;
          samples.push({view:name,expected,actual,px,py,raycastMs:performance.now()-start});
        }
      }
      return {board:board.id,pixelWidth:rect.width,pixelHeight:rect.height,samples,
        matched:samples.filter(sample=>sample.expected===sample.actual).length};
    },
    setBoard(model) {
      if(board.id===model.id&&board.packKey===model.packKey&&board.breadboard===model.breadboard&&
        board.mechanical===model.mechanical&&JSON.stringify(board.mount)===JSON.stringify(model.mount))return;
      cancelTransform();
      hover=null;
      renderedWires=undefined;
      assembly=undefined;
      isolated=undefined;
      selectedWires=new Set();
      drawBoard(model);
      drawMechanical();
      wireNormals={};
      appliedPoses=undefined;
      matePreview=undefined;
      liveKey=undefined;
    },
    focus(pins=[],wireId) {
      const bounds=new T.Box3();
      for(const name of pins) if(anchors[name]) bounds.expandByPoint(xyz(anchors[name]));
      const wire=wires.children.find(mesh=>mesh.userData.id===wireId);
      if(wire) bounds.expandByObject(wire);
      if(!bounds.isEmpty()) {
        manualCamera=true;
        bounds.expandByScalar(4);
        const direction=perspective.position.clone().sub(orbit.target).normalize();
        frameBounds(bounds,direction);
      }
    },
    setView(next) {
      cancelTransform();
      if(view===next) {fit();return;}
      view=next;
      const fixedView=next!=='orbit';
      camera=fixedView?orthographic:perspective;
      transform.camera=camera;
      orbit.object=camera;
      orbit.enableRotate=!fixedView;
      orbit.minPolarAngle=next==='bottom'?Math.PI-.000001:0;
      orbit.maxPolarAngle=next==='top'?.000001:next==='bottom'||!fixedView?Math.PI:Math.PI*.5;
      orbit.mouseButtons.LEFT=fixedView?T.MOUSE.PAN:T.MOUSE.ROTATE;
      orbit.touches.ONE=fixedView?T.TOUCH.PAN:T.TOUCH.ROTATE;
      fit();
    },
    update(wireList, scenario, wiring, highlighted, wireId, placements, probePick=false) {
      mode = wiring;
      selected = highlighted;
      blocked = new Set(probePick||board.breadboard.unmounted?[]:occupiedHoles(scenario,placements));
      if (assembly?.placements !== placements) {
        teardown(parts);
        assembly = { ...components(parts,placements,board.breadboard??breadboards.mini),placements };
        if(board.breadboard.unmounted) {
          terminalOwners=new Map(Object.keys(board.localAnchors).map(pin=>[pin,assemblyBoard]));
          for(const part of placements)for(const pin of part.pins)terminalOwners.set(pin,part.id);
          applySolved(solveForFrame());
        }
      }
      if(renderedWires!==wireList||activeWire!==wireId) {
        activeWire=wireId;
        renderedWires=wireList;
        teardown(wires);
        wireList.forEach(({id,a,b,color,lift}) => {
        if(board.nativeCarrier&&(id==='cat-sw1'||/^(cat-radio-|cat-voice-[12]$)/.test(id)))return;
        const mesh = new T.Mesh(wireShape(a,b,lift,id),material(color,{
          roughness:.48, emissive:id===activeWire?color:'#000000',emissiveIntensity:.16,
        }));
        mesh.userData={id,color,lift,a,b};
        mesh.castShadow = true;
        wires.add(mesh);
        });
      }
      if(board.breadboard.unmounted)applyVisibility();
      else styleWires();
      updateAnchors();
      refreshTransform();
      if(fitPending&&!manualCamera) {fitPending=false;fit();}
      else render();
      fitPending=false;
    },
    state(frame) {
      if(!assembly) return;
      let changed=drivenPoses(frame);
      for(const led of assembly.leds) {
        const intensity=Math.min(1.4,Math.max(0,(frame.currents?.[led.id]??0)*95));
        if(intensity===led.intensity) continue;
        led.intensity=intensity;
        changed=true;
        for(const material of led.materials) {
          material.color.set(intensity>.01?led.light:led.tint);
          material.emissive.set(led.light);
          material.emissiveIntensity=intensity;
        }
      }
      for(const button of assembly.buttons) {
        const target=frame.pressedIds?.includes(button.userData.partId)?11.75:12.45;
        if(target!==button.position.y) {button.position.y=target;changed=true;}
      }
      for(const {id,rotor} of assembly.servos) {
        const command=frame.actuators?.find(item=>item.id===id)?.commandPercent;
        const yaw=command==null?0:(command-50)*Math.PI/100;
        if(rotor.rotation.y!==yaw) {rotor.rotation.y=yaw;changed=true;}
      }
      for(const {id,canvas,texture} of assembly.screens) {
        const display=frame.displays?.find(item=>item.id===id);
        if(paintOled(canvas,display??{digest:'off',width:canvas.width,height:canvas.height,pixels:[]})) {
          texture.needsUpdate=true;
          changed=true;
        }
      }
      if(changed) render();
    },
  };
}
