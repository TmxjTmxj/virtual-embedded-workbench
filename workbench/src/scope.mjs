export function drawScope(canvas, events, pins, now, span) {
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  const ratio = Math.min(window.devicePixelRatio, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio,ratio);
  const left = 43, right = 20, top = 5, bottom = 24;
  const width = w-left-right;
  const lane = (h-top-bottom)/3;
  const end = Math.max(span,now);
  const start = end-span;
  const xx = ms => left+(ms-start)*width/span;
  ctx.font = '11px Consolas, monospace';
  ctx.lineWidth = 1;
  for (let i=0;i<=5;i++) {
    const x=left+i*width/5;
    ctx.strokeStyle='#485c65';
    ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,h-bottom);ctx.stroke();
    ctx.fillStyle='#a9bfc6';ctx.textAlign='center';
    ctx.fillText((start+i*span/5).toFixed(span<20?1:0),x,h-7);
  }
  pins.forEach((pin,index)=>{
    const colors=['#9ecedb','#ffc46b','#abe0ae'];
    const y=top+lane*index;
    const pinY=value=>y+lane*(value===null ? .5 : value ? .27 : .74);
    ctx.fillStyle=colors[index];ctx.textAlign='left';
    ctx.fillText(pin,7,y+lane*.59);
    ctx.strokeStyle='#425660';
    ctx.beginPath();ctx.moveTo(left,y+lane);ctx.lineTo(w-right,y+lane);ctx.stroke();
    ctx.strokeStyle=colors[index];
    ctx.lineWidth=1.65;
    let last=null;
    let cursor=start;
    const segment=(time,value)=>{
      ctx.setLineDash(last===null?[3,3]:[]);
      ctx.beginPath();
      ctx.moveTo(xx(cursor),pinY(last));
      ctx.lineTo(xx(time),pinY(last));
      if(value!==last) ctx.lineTo(xx(time),pinY(value));
      ctx.stroke();
      cursor=time;
      last=value;
    };
    for(const event of events) {
      if(event.pin!==pin) continue;
      if(event.ms<=start) {last=event.value??null;continue;}
      if(event.ms>end) break;
      segment(event.ms,event.value??null);
    }
    if(now>=cursor) segment(now,last);
    ctx.setLineDash([]);
    ctx.lineWidth=1;
  });
}

export function buildVcd(pins,edges) {
  const ids=new Map([...new Set(pins)].map((pin,i)=>[pin,String.fromCharCode(33+i)]));
  const lines=['$version Embedded Workbench AVR cycle trace $end','$timescale 1ns $end','$scope module UNO $end'];
  for(const [pin,id] of ids) lines.push('$var wire 1 '+id+' '+pin+' $end');
  lines.push('$upscope $end','$enddefinitions $end','#0','$dumpvars');
  for(const id of ids.values()) lines.push('x'+id);
  lines.push('$end');
  let previous=0;
  for(const event of edges) {
    if(!ids.has(event.pin)) continue;
    const tick=Math.max(previous,Math.round(event.ms*1e6));
    if(tick!==previous) lines.push('#'+tick);
    lines.push((event.value===null?'x':String(event.value))+ids.get(event.pin));
    previous=tick;
  }
  return lines.join('\n')+'\n';
}
