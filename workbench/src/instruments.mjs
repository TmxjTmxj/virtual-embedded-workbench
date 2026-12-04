const formatTime=ms=>Math.abs(ms)>=1000?(ms/1000).toFixed(3)+' s':ms.toFixed(1)+' ms';
function tickSpacing(span,width) {
  const ideal=span/Math.max(2,Math.floor(width/75));
  const power=10**Math.floor(Math.log10(ideal));
  return ([1,2,5,10].find(factor=>factor*power>=ideal)??10)*power;
}
const number=(value,places,unit)=>Number.isFinite(value)?value.toFixed(places)+(unit?' '+unit:''):'—';
const before=(items,ms)=>{
  let lo=0,hi=items.length;
  while(lo<hi) {
    const mid=(lo+hi)>>>1;
    if(items[mid].ms<=ms)lo=mid+1;
    else hi=mid;
  }
  return lo;
};
const series=(items,get)=>items.flatMap(item=>{
  const value=get(item);
  return value===undefined?[]:[{ms:item.ms,value}];
});

function tracksFor(run,{pin,part,ref,probe}) {
  const samples=run?.samples??[];
  const edges=run?.gpio?.filter(edge=>edge.pin===pin)??[];
  const analog=series(samples,item=>item.probe===probe?item.voltage:undefined);
  return [
    {name:'温度',unit:'°C',hint:'环境',color:'#7b5ac9',range:[-55,125],items:series(samples,item=>item.ambient),places:1},
    {name:probe||'电压',unit:'V',hint:'节点电压',color:'#1d5fa8',range:[0,5],items:analog,places:3},
    {name:pin||'GPIO',unit:'',hint:'数字 0/1/X',color:'#cc8b00',range:[0,1],step:true,
      items:edges.length?edges:series(samples,item=>item.signals?.[pin]),places:0},
    {name:part?'I('+(ref||part)+')':'LED 支路',unit:'mA',hint:'支路电流',color:'#2e8540',range:[0,20],
      items:series(samples,item=>Number.isFinite(item.currents?.[part])?item.currents[part]*1000:undefined),places:2},
    {name:'UART',hint:'串口',color:'#346dae',events:run?.uart??[],label:event=>event.text.trim().replace(/\s+/g,' ')},
    {name:'I²C / SPI',hint:'事务',color:'#7152a5',
      events:[...(run?.bus??[]).map(event=>({...event,ms:event.ms??event.atMs,label:'I²C '+(event.address==null?(event.type??''):'0x'+event.address.toString(16).toUpperCase())})),
        ...(run?.spi??[]).map(event=>({...event,ms:event.ms??event.endMs,label:'SPI '+(event.partId??'')}))].sort((a,b)=>a.ms-b.ms),
      label:event=>event.label},
    {name:'断言',hint:'验收事件',color:'#2e8540',events:(run?.checks??[])
      .map(check=>({...check,ms:check.atMs??check.ms??0})).sort((a,b)=>a.ms-b.ms),
      label:event=>(event.passed?'✓ ':'× ')+(event.description??event.id??event.pin??event.partId??'断言')},
  ];
}

export function setupInstruments(host,onCheck) {
  host.innerHTML=`<div class="instrument-scroll">
    <div class="instrument-labels"></div>
    <div class="instrument-chart"><canvas aria-label="虚拟时间轨道"></canvas><p class="instrument-empty">运行仿真或选择归档作业</p></div>
  </div>
  <section class="cursor-panel" aria-label="游标测量">
    <strong>游标测量</strong><div class="cursor-tools">
      <label>A <input type="number" min="0" step="any" value="0" aria-label="游标 A 毫秒"></label>
      <label>B <input type="number" min="0" step="any" value="0" aria-label="游标 B 毫秒"></label>
      <button type="button" title="适合时间范围">适合</button>
    </div>
    <table><thead><tr><th>轨道</th><th>A</th><th>B</th><th>Δ</th></tr></thead><tbody></tbody></table>
  </section>`;
  const chart=host.querySelector('.instrument-chart');
  const labels=host.querySelector('.instrument-labels');
  const canvas=host.querySelector('canvas');
  const empty=host.querySelector('.instrument-empty');
  const inputs=[...host.querySelectorAll('input')];
  const table=host.querySelector('tbody');
  const context=canvas.getContext('2d');
  let run,comparison,tracks=[],other=[],duration=1,start=0,span=1,cursors=[0,0],drag,events=[],selectedTrack,labelKey;
  const row=29,axis=18,height=row*7+axis;
  const getWidth=()=>canvas.clientWidth;
  const bounds=()=> Math.min(duration,Math.max(1,span));
  const map=(ms,width)=> (ms-start)/span*width;
  const timeAt=x=>Math.min(duration,Math.max(0,start+x/Math.max(1,getWidth())*span));
  const fit=()=>{ start=0; span=duration; draw(); };
  const valueAt=(track,ms)=>track.items[before(track.items,ms)-1]?.value;
  const measured=(track,value)=>value===null?'X':number(value,track.places,track.unit);

  host.querySelector('.cursor-tools button').onclick=fit;
  inputs.forEach((input,index)=>input.oninput=()=>{
    const value=input.valueAsNumber;
    if(Number.isFinite(value)) {
      cursors[index]=Math.max(0,Math.min(duration,value));
      draw(false);
    }
  });

  function draw(syncInputs=true) {
    const width=getWidth();
    if(!width||!tracks.length) return;
    const ratio=Math.min(2,window.devicePixelRatio);
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    context.setTransform(ratio,0,0,ratio,0,0);
    const css=getComputedStyle(host);
    const background=css.getPropertyValue('--surface').trim();
    const ink=css.getPropertyValue('--ink').trim();
    const line=css.getPropertyValue('--line').trim();
    context.font='11px Consolas, monospace';
    context.fillStyle=background;
    context.fillRect(0,0,width,height);
    const ticks=Math.max(2,Math.floor(width/85));
    context.strokeStyle=line;
    context.lineWidth=1;
    const spacing=run?tickSpacing(span,width):1/ticks;
    const first=run?Math.ceil(start/spacing):0;
    const last=run?Math.floor((start+span)/spacing+1e-9):ticks;
    for(let index=first;index<=last;index++) {
      const ms=index*spacing;
      const x=Math.round(run?map(ms,width-1):index/ticks*(width-1))+.5;
      context.globalAlpha=.46;
      context.beginPath();context.moveTo(x,0);context.lineTo(x,height);context.stroke();
      context.globalAlpha=1;
      context.fillStyle=ink;
      if(run) {
        const label=span>=1000?(ms/1000).toFixed(spacing>=1000?0:spacing>=100?1:2)+' s':
          ms.toFixed(spacing>=1?0:spacing>=.1?1:2)+' ms';
        context.fillText(label,Math.min(x+4,width-context.measureText(label).width-3),height-5);
      }
    }
    events=[];
    tracks.forEach((track,index)=>{
      const top=index*row;
      if(track.name===selectedTrack) {
        context.fillStyle='#1d5fa820';context.fillRect(0,top,width,row);
      }
      context.strokeStyle=line;
      context.beginPath();context.moveTo(0,top+row+.5);context.lineTo(width,top+row+.5);context.stroke();
      const overlay=other[index];
      if(track.items) {
        let [lo,hi]=track.unit==='°C'?[20,40]:track.range;
        if(!track.step)for(const items of [track.items,overlay?.items??[]]) {
          for(const {value} of items)if(Number.isFinite(value)){lo=Math.min(lo,value);hi=Math.max(hi,value);}
        }
        const y=value=>top+row-5-(value-lo)/Math.max(.001,hi-lo)*(row-10);
        for(const [items,dashed,end] of [[track.items,false,run?.elapsedMs],[overlay?.items,true,comparison?.elapsedMs]]) {
          if(!items?.length)continue;
          context.setLineDash(dashed?[4,3]:[]);
          context.strokeStyle=track.color;
          context.lineWidth=dashed?1:1.4;
          context.beginPath();
          let previous;
          const first=Math.max(0,before(items,start)-1);
          const last=Math.min(items.length,before(items,start+span)+1);
          for(let i=first;i<last;i++) {
            const {ms,value}=items[i];
            const x=Math.max(0,Math.min(width,map(ms,width)));
            if(!Number.isFinite(value)) {
              if(track.step) {
                context.fillStyle='#c62828';
                context.fillText(value===null?'X':'Z',x,top+16);
              }
              previous=undefined;
              continue;
            }
            if(previous===undefined)context.moveTo(x,y(value));
            else {
              if(track.step)context.lineTo(x,previous);
              context.lineTo(x,y(value));
            }
            previous=y(value);
          }
          if(track.step&&previous!==undefined)context.lineTo(Math.min(width,map(end,width)),previous);
          context.stroke();
          context.setLineDash([]);
        }
      } else {
        let next=0;
        for(const event of track.events.slice(before(track.events,start-0.001),before(track.events,start+span))) {
          const x=Math.max(1,map(event.ms,width));
          if(x<next)continue;
          const label=track.label(event).slice(0,28);
          const size=Math.min(width-x,context.measureText(label).width+12);
          if(size<12)continue;
          const color=event.passed===false?'#c62828':track.color;
          context.fillStyle=color+'25';context.fillRect(x,top+6,size,17);
          context.strokeStyle=color;context.lineWidth=.6;context.strokeRect(x+.5,top+6.5,size-1,16);
          context.save();context.beginPath();context.rect(x,top,size,row);context.clip();
          context.fillStyle=ink;context.fillText(label,x+5,top+18);context.restore();
          events.push({x,size,top,event,label,assertion:track.name==='断言'});
          next=x+size+4;
        }
      }
    });
    if(run) cursors.forEach((ms,index)=>{
      const x=Math.round(map(ms,width))+.5;
      if(x<0||x>width)return;
      const color=index?'#a62067':'#1d5fa8';
      context.strokeStyle=color;context.lineWidth=1;context.setLineDash([3,3]);context.beginPath();
      context.moveTo(x,14);context.lineTo(x,height);context.stroke();context.setLineDash([]);
      const badge=Math.max(0,Math.min(width-16,x-8));
      context.fillStyle=color;context.fillRect(badge,0,16,15);
      context.fillStyle='#fff';context.fillText(index?'B':'A',badge+5,11);
    });
    if(syncInputs) inputs.forEach((input,index)=>{
      if(input!==document.activeElement)input.value=Number(cursors[index].toFixed(3));
    });
    const rows=[['时间',...(run?[...cursors.map(formatTime),formatTime(cursors[1]-cursors[0])]:['—','—','—'])],
      ...tracks.filter(track=>track.items).map(track=>{
        const [a,b]=cursors.map(ms=>valueAt(track,ms));
        return [track.name,measured(track,a),measured(track,b),
          measured(track,Number.isFinite(a)&&Number.isFinite(b)?b-a:undefined)];
      })];
    table.replaceChildren(...rows.map(cells=>{
      const tr=document.createElement('tr');
      for(const cell of cells) {const td=document.createElement('td');td.textContent=cell;tr.append(td);}
      return tr;
    }));
  }

  canvas.addEventListener('wheel',event=>{
    if(!run)return;
    event.preventDefault();
    const pivot=timeAt(event.offsetX);
    const fraction=event.offsetX/getWidth();
    span=Math.min(duration,Math.max(Math.min(2,duration),span*Math.exp(event.deltaY*.002)));
    start=Math.max(0,Math.min(duration-span,pivot-fraction*span));draw();
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if(!run||event.button!==0)return;
    const {offsetX:x,offsetY:y}=event;
    const block=events.find(item=>x>=item.x&&x<=item.x+item.size&&y>=item.top+6&&y<=item.top+23);
    if(block?.assertion) {onCheck?.(run,block.event);return;}
    const cursor=event.shiftKey?1:y<15?cursors.reduce((winner,value,index)=>
      Math.abs(map(value,getWidth())-x)<=Math.abs(map(cursors[winner],getWidth())-x)?index:winner,0):null;
    drag={pointer:event.pointerId,x,start,cursor};
    if(cursor!==null) {cursors[cursor]=timeAt(x);draw();}
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag) {
      const block=events.find(item=>event.offsetX>=item.x&&event.offsetX<=item.x+item.size&&
        event.offsetY>=item.top+6&&event.offsetY<=item.top+23);
      canvas.title=block?.label??'滚轮缩放 / 拖动平移 / 拖动 A、B 测量';
      return;
    }
    if(drag.cursor!==null)cursors[drag.cursor]=timeAt(event.offsetX);
    else start=Math.max(0,Math.min(duration-bounds(),drag.start-(event.offsetX-drag.x)*span/getWidth()));
    draw();
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=undefined;});
  new ResizeObserver(()=>draw()).observe(chart);
  return {
    update(next,channels,secondary,highlight) {
      const changed=next?.id!==run?.id;
      const full=start===0&&span===duration;
      run=next;
      comparison=secondary;
      duration=Math.max(1,run?.elapsedMs??0,secondary?.elapsedMs??0);
      if(changed){cursors=[0,run?.elapsedMs??0];}
      else cursors=cursors.map(value=>Math.min(value,duration));
      if(changed||full) {start=0;span=duration;}
      tracks=tracksFor(run,channels);
      other=comparison?tracksFor(comparison,channels):[];
      selectedTrack=highlight;
      const key=JSON.stringify(tracks.map(({name,hint})=>[name,hint]));
      if(key!==labelKey) {
        labelKey=key;
        labels.replaceChildren(...tracks.map(({name,hint,color})=>{
          const rowLabel=document.createElement('div');
          const nameLabel=document.createElement('strong');
          nameLabel.textContent=name;nameLabel.style.borderColor=color;
          const description=document.createElement('small'); description.textContent=hint;
          rowLabel.append(nameLabel,description);return rowLabel;
        }),Object.assign(document.createElement('small'),{textContent:'虚拟时间'}));
      }
      empty.hidden=Boolean(run);
      draw();
    },
  };
}
