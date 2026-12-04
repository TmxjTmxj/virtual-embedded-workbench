import {decodeBoardPack,getBoard} from './boards.mjs';
import {outlineArea,pointInOutline} from './model-pack-file.mjs';

function parseBoard(text) {
  if(typeof text!=='string'||text.length>2_000_000)throw new Error('KiCad 板文件须小于 2 MB。');
  const tokens=/\s*("(?:\\[\s\S]|[^"\\])*"|[()]|[^\s()"]+)/gy;
  const root=[];
  const stack=[root];
  let cursor=0;
  for(let token; (token=tokens.exec(text));) {
    cursor=tokens.lastIndex;
    const value=token[1],parent=stack.at(-1);
    if(value==='(') {
      if(stack.length>=64)throw new Error('KiCad 文件的嵌套过深。');
      const list=[];
      parent.push(list);
      stack.push(list);
    } else if(value===')') {
      if(stack.length<=1)throw new Error('KiCad 文件的括号未配对。');
      stack.pop();
    } else parent.push(value.startsWith('"')?value.slice(1,-1).replace(/\\(["\\])/g,'$1'):value);
  }
  if(stack.length!==1||root.length!==1||root[0]?.[0]!=='kicad_pcb'||text.slice(cursor).trim()) {
    throw new Error('文件需要是完整的 KiCad .kicad_pcb。');
  }
  return root[0];
}

const elements=(node,token)=>node.filter(item=>Array.isArray(item)&&item[0]===token);
const field=(node,token)=>elements(node,token)[0];
const point=item=>{
  const coordinates=item?.slice(1,3).map(Number)??[];
  if(coordinates.length!==2||!coordinates.every(Number.isFinite))throw new Error('KiCad 板件坐标无效。');
  return coordinates;
};
const key=point=>point.map(value=>Math.round(value*100_000)).join(',');

function arcPoints(start,mid,end) {
  const [ox,oy]=start,[ax,ay]=[mid[0]-ox,mid[1]-oy],[bx,by]=[end[0]-ox,end[1]-oy];
  const divisor=2*(ax*by-ay*bx);
  if(Math.abs(divisor)<1e-7)throw new Error('KiCad 外框的圆弧控制点无效。');
  const a=ax*ax+ay*ay,b=bx*bx+by*by;
  const cx=ox+(by*a-ay*b)/divisor,cy=oy+(ax*b-bx*a)/divisor;
  const angle=([x,y])=>Math.atan2(y-cy,x-cx);
  const wrap=value=>(value+2*Math.PI)%(2*Math.PI);
  const from=angle(start),span=wrap(angle(end)-from);
  const delta=wrap(angle(mid)-from)<span?span:span-2*Math.PI;
  const radius=Math.hypot(ox-cx,oy-cy),steps=Math.max(2,Math.ceil(Math.abs(delta)/(Math.PI/18)));
  const along=Array.from({length:steps-1},(_,index)=>{
    const radians=from+delta*(index+1)/steps;
    return [cx+radius*Math.cos(radians),cy+radius*Math.sin(radians)];
  });
  return [start,...along,end];
}

function outlineOf(board) {
  const edgeShapes=board.filter(node=>Array.isArray(node)&&node[0].startsWith('gr_')&&field(node,'layer')?.[1]==='Edge.Cuts');
  const edges=[];
  const addLoop=points=>points.forEach((start,index)=>edges.push([start,points[(index+1)%points.length]]));
  for(const shape of edgeShapes) {
    if(shape[0]==='gr_line') edges.push([point(field(shape,'start')),point(field(shape,'end'))]);
    else if(shape[0]==='gr_rect') {
      const [x1,y1]=point(field(shape,'start')),[x2,y2]=point(field(shape,'end'));
      addLoop([[x1,y1],[x2,y1],[x2,y2],[x1,y2]]);
    } else if(shape[0]==='gr_poly')addLoop(elements(field(shape,'pts')??[],'xy').map(point));
    else if(shape[0]==='gr_arc') {
      const points=arcPoints(...['start','mid','end'].map(name=>point(field(shape,name))));
      points.slice(1).forEach((end,index)=>edges.push([points[index],end]));
    } else if(shape[0]==='gr_circle') {
      const [x,y]=point(field(shape,'center')),[endX,endY]=point(field(shape,'end'));
      const r=Math.hypot(endX-x,endY-y);
      addLoop(Array.from({length:36},(_,i)=>[x+r*Math.cos(i*Math.PI/18),y+r*Math.sin(i*Math.PI/18)]));
    } else throw new Error('此 KiCad 板框含尚未支持的 Edge.Cuts 图元：'+shape[0]+'。');
  }
  if(edges.length<3||edges.length>800)throw new Error('请在 Edge.Cuts 上提供闭合轮廓，转换后最多 800 条边。');
  const byVertex=new Map();
  edges.forEach((edge,index)=>edge.forEach(endpoint=>{
    const name=key(endpoint);
    if(!byVertex.has(name))byVertex.set(name,[]);
    byVertex.get(name).push(index);
  }));
  if([...byVertex.values()].some(indices=>indices.length!==2))throw new Error('KiCad 外框有断口或分岔。');
  const used=new Set(),loops=[];
  for(let seed=0;seed<edges.length;seed++) {
    if(used.has(seed))continue;
    used.add(seed);
    const [start,second]=edges[seed],loop=[start];
    let end=second;
    while(key(end)!==key(start)) {
      loop.push(end);
      const index=byVertex.get(key(end))?.find(item=>!used.has(item));
      if(index===undefined)throw new Error('KiCad 板框没有闭合。');
      used.add(index);
      const [a,b]=edges[index];
      end=key(a)===key(end)?b:a;
    }
    if(loop.length<3||Math.abs(outlineArea(loop))<.01)throw new Error('KiCad 轮廓面积无效。');
    loops.push(loop);
  }
  loops.sort((a,b)=>Math.abs(outlineArea(b))-Math.abs(outlineArea(a)));
  const [outline,...holes]=loops;
  if(holes.some(loop=>!loop.every(point=>pointInOutline(point,outline))))throw new Error('请选择只有一个外框的 KiCad 板。');
  return {outline,holes};
}

export function readKicadBoard(text) {
  const board=parseBoard(text);
  const {outline:rawOutline,holes:rawHoles}=outlineOf(board);
  const x=Math.min(...rawOutline.map(point=>point[0])),y=Math.min(...rawOutline.map(point=>point[1]));
  const normalize=([px,py])=>[Number((px-x).toFixed(5)),Number((py-y).toFixed(5))];
  const outline=rawOutline.map(normalize);
  const holes=rawHoles.map(loop=>loop.map(normalize));
  const width=Math.max(...outline.map(point=>point[0])),depth=Math.max(...outline.map(point=>point[1]));
  const nets=new Map(elements(board,'net').map(([,number,name])=>[number,name]));
  const pads=[];
  for(const footprint of elements(board,'footprint')) {
    const ref=elements(footprint,'property').find(item=>item[1]==='Reference')?.[2]??
      elements(footprint,'fp_text').find(item=>item[1]==='reference')?.[2];
    if(!ref)continue;
    const at=field(footprint,'at');
    const [fx,fy]=point(at);
    const angle=Number(at[3]??0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
    if(!Number.isFinite(angle))throw new Error('KiCad 封装旋转角度无效。');
    for(const pad of elements(footprint,'pad')) {
      if(!pad[1]||pad[2]==='np_thru_hole')continue;
      const [px,py]=point(field(pad,'at'));
      const coordinate=normalize([fx+px*cos+py*sin,fy-px*sin+py*cos]);
      if(!pointInOutline(coordinate,outline)||holes.some(loop=>pointInOutline(coordinate,loop)))continue;
      const net=field(pad,'net');
      const name=net?.[2]??nets.get(net?.[1])??(net?.[1]&&!/^\d+$/.test(net[1])?net[1]:'');
      pads.push({key:ref+'.'+pad[1],net:name,point:coordinate});
    }
  }
  if(!pads.length)throw new Error('KiCad 板框内没有可映射的封装焊盘。');
  return {width,depth,outline,holes,pads};
}

export function suggestPadMap(geometry,baseId) {
  const board=getBoard(baseId);
  const names=new Set();
  const counts=new Map();
  for(const {key} of geometry.pads)counts.set(key,(counts.get(key)??0)+1);
  return geometry.pads.flatMap(pad=>{
    const raw=pad.net.split('/').at(-1).replace(/^\+/,'').toUpperCase();
    const name=raw==='GND'?board.ground:raw;
    if(!Object.hasOwn(board.anchors,name)||names.has(name)||counts.get(pad.key)!==1)return [];
    names.add(name);
    return [name+'='+pad.key];
  }).join('\n');
}

export function mapKicadBoard(geometry,{id,name,revision,base,color='#267060',mapping,connectCopper=true}) {
  const mapped=new Map(),physicalKeys=new Set(),copper=new Map();
  const byPad=new Map();
  for(const pad of geometry.pads) {
    if(!byPad.has(pad.key))byPad.set(pad.key,[]);
    byPad.get(pad.key).push(pad);
  }
  for(const entry of mapping.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)) {
    const [pin,reference,extra]=entry.split('=').map(value=>value.trim());
    const candidates=byPad.get(reference);
    if(extra!==undefined||!pin||candidates?.length!==1||mapped.has(pin)||physicalKeys.has(reference)) {
      throw new Error('焊盘映射有未知或重复项：'+entry+'。请使用 D2=J1.2 格式。');
    }
    mapped.set(pin,candidates[0].point);
    physicalKeys.add(reference);
    const net=candidates[0].net;
    if(net) {
      if(!copper.has(net))copper.set(net,[]);
      copper.get(net).push(pin);
    }
  }
  const connections=connectCopper?[...copper.values()].filter(group=>group.length>1):[];
  return decodeBoardPack({format:'workbench-board',version:1,id,name,revision,base,color,
    width:geometry.width,depth:geometry.depth,outline:geometry.outline,holes:geometry.holes,pads:Object.fromEntries(mapped),connections});
}
