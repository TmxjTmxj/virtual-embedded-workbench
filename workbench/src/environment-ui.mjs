import { ambientAt, isTemperatureSensor, maxProfileMs, maxProfilePoints, normalizeEnvironment,
  parseProfileCsv, profileCsv, validTemperature } from './environment.mjs';
import { endpointName } from './circuit.mjs';

const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('en',{maximumFractionDigits:6,useGrouping:false}).format;
const sensorName = part => (part.kind==='lm35'?'LM35':'LM75B')+' · '+endpointName(part.pins[0]);

function numberInput(label, value, min, max, step='any') {
  const field=document.createElement('input');
  field.type='number';
  field.inputMode='decimal';
  field.setAttribute('aria-label',label);
  field.min=min;
  field.max=max;
  field.step=step;
  field.required=true;
  field.value=value;
  field.onkeydown=event=>{if(event.key==='Enter') field.blur();};
  return field;
}

function drawChart(canvas, samples, sensor, environment) {
  const {width,height}=canvas.getBoundingClientRect();
  if(!width||!height) return;
  const dpr=Math.min(window.devicePixelRatio,2);
  canvas.width=Math.round(width*dpr);
  canvas.height=Math.round(height*dpr);
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  ctx.font='10px Consolas, monospace';
  const now=samples.at(-1)?.ms??0;
  const preview=!samples.length && environment.mode!=='manual';
  const begin=preview?0:Math.max(0,now-5000);
  const end=preview?Math.max(100,environment.points.at(-1).ms):Math.max(1000,now);
  const visible=samples.filter(frame=>frame.ms>=begin);
  const points=preview?environment.points:visible;
  const ambient=points.map(point=>[point.ms,preview?point.temperature:point.ambient]);
  const data=visible.map(point=>[point.ms,point.sensors.find(item=>item.id===sensor?.id)]);
  const input=data.map(([ms,value])=>[ms,value?.input]);
  const output=data.map(([ms,value])=>[ms,sensor?.kind==='lm35' && Number.isFinite(value?.volts)?value.volts*100:value?.temperature]);
  const temperatures=[...ambient,...input,...output].map(pair=>pair[1]).filter(Number.isFinite);
  const lo=Math.floor((Math.min(...temperatures,temperatures.length?Infinity:environment.temperature)-2)/5)*5;
  const hi=Math.ceil((Math.max(...temperatures,temperatures.length?-Infinity:environment.temperature)+2)/5)*5;
  const left=39,right=width-20,top=9,bottom=height-21;
  const x=ms=>left+(ms-begin)/(end-begin)*(right-left);
  const y=temperature=>bottom-(temperature-lo)/(hi-lo)*(bottom-top);
  ctx.strokeStyle='#dbe3e5';
  ctx.fillStyle='#51636c';
  ctx.textAlign='right';
  for(let i=0;i<=3;i++) {
    const temp=lo+(hi-lo)*i/3;
    ctx.beginPath();
    ctx.moveTo(left,y(temp));
    ctx.lineTo(right,y(temp));
    ctx.stroke();
    ctx.fillText(temp.toFixed(i===0||i===3?0:1)+'°',left-5,y(temp)+3);
  }
  ctx.textAlign='left';
  ctx.fillText((begin/1000).toFixed(2)+' s',left,height-5);
  ctx.textAlign='right';
  ctx.fillText((end/1000).toFixed(2)+' s',right,height-5);
  const stepped=environment.mode!=='linear';
  for(const [series,color,dashes,step] of [[ambient,'#225875',[],stepped],
    [input,'#865518',[5,3],stepped],[output,'#177258',[2,3],true]]) {
    ctx.beginPath();
    ctx.strokeStyle=color;
    ctx.fillStyle=color;
    ctx.lineWidth=1.6;
    ctx.setLineDash(dashes);
    let previous=null;
    for(const [ms,value] of series) {
      if(!Number.isFinite(value)) {previous=null;continue;}
      if(!previous) {
        ctx.moveTo(x(ms),y(value));
        ctx.fillRect(x(ms)-1.5,y(value)-1.5,3,3);
      } else {
        if(step) ctx.lineTo(x(ms),y(previous[1]));
        ctx.lineTo(x(ms),y(value));
      }
      previous=[ms,value];
    }
    if(preview && previous) ctx.lineTo(x(end),y(previous[1]));
    ctx.stroke();
  }
}

export function setupEnvironment({getProject, active, persist, send, download}) {
  const ambientFields=[$('temperature'),$('environment-temperature')];
  let sensors=[];
  let controls=new Map();
  let samples=[];
  let latest;
  let lastPaint=-Infinity;
  let profileMessage='';
  let profileError=false;
  const project=()=>getProject();
  const settings=()=>project().environment;
  const locked=()=>active();
  const status=(message='',isError=false)=>{
    profileMessage=message;
    profileError=isError;
    $('profile-feedback').textContent=profileMessage;
    $('profile-feedback').dataset.error=String(profileError);
  };
  const chart=()=>{
    if(!$('environment-pane').hidden) drawChart($('environment-chart'),samples,
      sensors.find(part=>part.id===$('chart-sensor').value),settings());
  };

  function syncTemperature() {
    const environment=settings();
    const playing=environment.mode!=='manual';
    const hasRun=locked();

    const value=playing&&hasRun?(latest?.ambient??ambientAt(environment,0)):ambientAt(environment,0);
    for(const input of ambientFields) {
      if(playing||document.activeElement!==input) input.value=fmt(value);
    }
    $('temperature-slider').value=value;
    const suffix=sensors.length?' · '+sensors.length+' 个温度器件':' · 无温度器件';
    $('temperature-state').textContent=(playing?(hasRun?'当前工况':'起点温度'):'手动设定')+suffix;
  }

  function sync() {
    const environment=settings();
    const hasRun=locked();
    const playing=environment.mode!=='manual';
    $('environment-mode').value=environment.mode;
    $('environment-mode').disabled=hasRun;
    $('environment-mode-state').textContent=hasRun?'修改时间表前先复位仿真':playing?'从 0 ms 播放，末点保持':'可在运行或暂停时调节';
    for(const input of ambientFields) input.disabled=playing;
    $('temperature-slider').disabled=playing;
    syncTemperature();
    for(const input of $('profile-rows').querySelectorAll('input,button')) input.disabled=hasRun;
    $('profile-add').disabled=hasRun||environment.points.length>=maxProfilePoints;
    $('profile-import').disabled=hasRun;
    $('profile-export').disabled=!environment.points.length;
    $('download-measurements').disabled=!samples.length;
  }

  function replaceSettings(next) {
    project().environment=normalizeEnvironment(next,project().parts);
    persist();
  }

  function renderPoints() {
    const environment=settings();
    const rows=$('profile-rows');
    rows.replaceChildren();
    if(!environment.points.length) {
      const row=rows.insertRow();
      const cell=row.insertCell();
      cell.colSpan=3;
      cell.textContent='添加 0 ms 起点，或导入温度 CSV。';
      return;
    }
    environment.points.forEach((point,index)=>{
      const row=rows.insertRow();
      const ms=numberInput('第 '+(index+1)+' 点时间',point.ms,0,maxProfileMs,'1');
      if(index===0) ms.readOnly=true;
      const value=numberInput('第 '+(index+1)+' 点温度',point.temperature,-55,125);
      const change=()=>{
        const current=settings();
        const points=current.points.slice();
        points[index]={ms:ms.valueAsNumber,temperature:value.valueAsNumber};
        try {
          replaceSettings({...current,points});
          status();
          chart();
          sync();
        } catch(error) {
          ms.value=current.points[index].ms;
          value.value=current.points[index].temperature;
          status(error.message,true);
        }
      };
      ms.onchange=value.onchange=change;
      const remove=document.createElement('button');
      remove.className='outline profile-remove';
      remove.textContent='删除';
      remove.setAttribute('aria-label','删除工况点 '+(index+1));
      remove.onclick=()=>{
        const points=settings().points.filter((_,at)=>at!==index);
        if(index===0 && points[0]) points[0]={...points[0],ms:0};
        replaceSettings({...settings(),points,mode:points.length?settings().mode:'manual'});
        status();
        renderPoints();
        sync();
        chart();
        ($('profile-rows').querySelectorAll('button')[index]??$('profile-add')).focus();
      };
      row.insertCell().append(ms);
      row.insertCell().append(value);
      row.insertCell().append(remove);
    });
  }

  function renderSensors() {
    sensors=project().parts.filter(isTemperatureSensor);
    controls=new Map();
    const panel=$('sensor-controls');
    panel.replaceChildren();
    const selector=$('chart-sensor');
    const previous=selector.value;
    selector.replaceChildren(new Option('仅环境',''),...sensors.map(part=>new Option(sensorName(part),part.id)));
    selector.value=sensors.some(part=>part.id===previous)?previous:sensors[0]?.id??'';
    $('sensor-empty').hidden=Boolean(sensors.length);
    for(const part of sensors) {
      const name=sensorName(part);
      const row=document.createElement('div');
      row.className='sensor-row';
      const label=document.createElement('strong');
      label.textContent=name;
      const mode=document.createElement('select');
      mode.setAttribute('aria-label',name+' 温度来源');
      mode.replaceChildren(new Option('跟随环境','ambient'),new Option('独立输入','override'));
      const hasOverride=Object.hasOwn(settings().overrides,part.id);
      mode.value=hasOverride?'override':'ambient';
      const input=numberInput(name+' 独立温度',hasOverride?settings().overrides[part.id]:ambientAt(settings(),0),-55,125);
      input.disabled=!hasOverride;
      input.title='独立温度 / °C';
      const reading=document.createElement('span');
      reading.className='sensor-reading';
      const change=value=>{
        const overrides={...settings().overrides};
        if(value===null) delete overrides[part.id];
        else overrides[part.id]=value;
        replaceSettings({...settings(),overrides});
        if(locked()) send('sensor-temperature',{partId:part.id,value});
        else updateReadings();
      };
      mode.onchange=()=>{
        input.disabled=mode.value==='ambient';
        if(input.disabled) change(null);
        else {
          const value=latest?.ambient??ambientAt(settings(),0);
          input.value=fmt(value);
          change(value);
          input.focus();
          input.select();
        }
      };
      input.onchange=()=>{
        if(input.reportValidity() && validTemperature(input.valueAsNumber)) change(input.valueAsNumber);
        else input.value=settings().overrides[part.id];
      };
      controls.set(part.id,{part,input,reading});
      row.append(label,mode,input,reading);
      panel.append(row);
    }
    updateReadings();
  }

  function updateReadings() {
    for(const [id,{part,input,reading}] of controls) {
      const measurement=latest?.sensors.find(item=>item.id===id);
      if(input.disabled) input.value=fmt(measurement?.input??ambientAt(settings(),0));
      const value=!measurement?'等待仿真':Number.isFinite(measurement.resistance)?
        fmt(measurement.resistance)+' Ω / 标称阻值':!measurement.powered?'未供电':
        part.kind==='lm35'?(Number.isFinite(measurement.volts)?measurement.volts.toFixed(3)+' V / '+fmt(measurement.volts*100)+' °C 等效':'输出未定义'):
        measurement.temperature===null?'等待转换':fmt(measurement.temperature)+' °C / 温度寄存器';
      if(reading.textContent!==value) reading.textContent=value;
    }
  }

  function applyAmbient(value) {
    if(!validTemperature(value)) return;
    const environment=settings();
    if(environment.mode!=='manual') return;
    environment.temperature=value;
    persist();
    if(locked()) {
      if(latest) latest={...latest,ambient:value};
      send('temperature',{value});
    }
    sync();
    if(!locked()) updateReadings();
    chart();
  }

  function commitTemperature(input) {
    if(input.disabled) return;
    const value=input.valueAsNumber;
    if(validTemperature(value)&&value!==settings().temperature) applyAmbient(value);
    input.value=fmt(settings().temperature);
  }
  for(const input of ambientFields) {
    input.onchange=()=>commitTemperature(input);
    input.onkeydown=event=>{
      if(event.key==='Enter') {
        event.preventDefault();
        commitTemperature(input);
      }
    };
  }
  $('temperature-slider').oninput=event=>applyAmbient(event.target.valueAsNumber);
  $('environment-mode').onchange=event=>{
    const mode=event.target.value;
    const environment=settings();
    const points=environment.points.length || mode==='manual'?environment.points:[{ms:0,temperature:environment.temperature}];
    replaceSettings({...environment,mode,points});
    status();
    renderPoints();
    sync();
    chart();
  };
  $('profile-add').onclick=()=>{
    const environment=settings();
    const last=environment.points.at(-1);
    if(last?.ms===maxProfileMs) return status('末点已达到 3,600,000 ms，请先缩短时间表。',true);
    const point={ms:last?Math.min(last.ms+1000,maxProfileMs):0,temperature:last?.temperature??environment.temperature};
    replaceSettings({...environment,points:[...environment.points,point]});
    status();
    renderPoints();
    sync();
    $('profile-rows').lastChild.cells[last?0:1].firstChild.focus();
    chart();
  };
  $('profile-import').onclick=()=>$('profile-file').click();
  $('profile-file').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file || locked()) return;
    const target=project();
    try {
      if(file.size>32768) throw new Error('工况 CSV 超过 32 KB。');
      const points=parseProfileCsv(await file.text());
      if(target!==project() || locked()) return;
      const env=settings();
      replaceSettings({...env,mode:env.mode==='manual'?'linear':env.mode,points});
      status('已载入 '+points.length+' 个工况点。');
      renderPoints();
      sync();
      chart();
    } catch(error) { if(target===project()) status(error.message,true); }
  };
  $('profile-export').onclick=()=>download(profileCsv(settings().points),'text/csv','uno-temperature-profile.csv');
  $('chart-sensor').onchange=chart;
  $('download-measurements').onclick=()=>{
    if(!samples.length) return;
    const headings=['time_ms','ambient_c','d9','led_total_a','probe','probe_v',
      ...sensors.flatMap(part=>[part.id+'_input_c',part.id+(part.kind==='lm35'?'_output_v':part.kind==='ntc10k'?'_resistance_ohm':'_register_c'),part.id+'_powered'])];
    const escape=value=>'"'+String(value??'').replaceAll('"','""')+'"';
    const rows=samples.map(frame=>[frame.ms.toFixed(5),frame.ambient,frame.signals.D9,frame.current,frame.probe,frame.voltage,
      ...sensors.flatMap(part=>{
        const sensor=frame.sensors.find(value=>value.id===part.id);
        return [sensor?.input,sensor?.resistance??sensor?.volts??sensor?.temperature,sensor?.powered];
      })]);
    download([headings,...rows].map(row=>row.map(escape).join(',')).join('\r\n')+'\r\n','text/csv','uno-environment-measurements.csv');
  };
  new ResizeObserver(chart).observe($('environment-chart'));

  return {
    changed() {
      status();
      renderPoints();
      renderSensors();
      sync();
      chart();
    },
    sync,
    chart,
    reset() {
      samples=[];
      latest=undefined;
      lastPaint=-Infinity;
      sync();
      updateReadings();
      chart();
    },
    frame(frame) {
      const previous=samples.at(-1);
      if(!previous || frame.ms-previous.ms>=15.999) samples.push(frame);
      else if(frame.ms===previous.ms) samples[samples.length-1]=frame;
      if(samples.length>4096) samples.splice(0,samples.length-4096);
      latest=frame;
      if(settings().mode!=='manual') syncTemperature();
      $('download-measurements').disabled=false;
      updateReadings();
      const now=performance.now();
      if(now-lastPaint>=65) {
        chart();
        lastPaint=now;
      }
    },
  };
}

