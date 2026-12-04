import { verificationLabel,verificationOf } from './verification.mjs';
import { getBoard,projectBoard } from './boards.mjs';
import { electricalNetlist } from './project-file.mjs';
import { endpointName } from './circuit.mjs';
import { isLED,partModel } from './parts.mjs';
import { readRuns,retainedRanges } from './run-archive.mjs';

function nearest(items,time) {
  return items.findLast(item=>item.ms<=time);
}

function jobLabel(run) {
  const stage={before:'修复前',after:'修复后'}[run.repairStage];
  const verdict=run.state==='fault'?'执行中止':verificationLabel(run.verification??verificationOf(run.checks??[]));
  return [stage,run.caseId,verdict,new Date(run.startedAt).toLocaleTimeString(),run.elapsedMs.toFixed(1)+' ms']
    .filter(Boolean).join(' · ');
}

export function setupResults({getProject,openSnapshot,download,saveCurrent,notice,openPanel,onSelect}) {
  const $=id=>document.getElementById(id);
  const dialog=$('results-dialog');
  let records=[];
  let inspected;
  let tableKey;
  const selected=id=>records.find(run=>run.id===$(id).value);
  const times=()=>[$('cursor-a').valueAsNumber,$('cursor-b').valueAsNumber].map(time=>Math.max(0,time||0));

  function renderTable() {
    const primaryId=$('job-a').value,secondaryId=$('job-b').value;
    const key=JSON.stringify([primaryId,secondaryId,records.map(run=>[run.id,run.state,run.elapsedMs,run.verification])]);
    if(key===tableKey)return;
    tableKey=key;
    const rows=records.map((run,index)=>{
      const row=document.createElement('tr');
      row.dataset.active=String(run.id===primaryId);
      const checks=run.checks??[];
      const cells=['Job-'+(records.length-index),
        ({running:'运行中',paused:'暂停',completed:'完成',stopped:'停止',fault:'中止'})[run.state]??run.state,
        verificationLabel(run.verification??verificationOf(checks))+(checks.length?' '+checks.filter(check=>check.passed).length+'/'+checks.length:''),
        run.elapsedMs.toFixed(1)+' ms',run.projectRevision?.slice(0,8)??'—',run.firmwareSha256?.slice(0,8)??'—'];
      for(const value of cells) {
        const cell=document.createElement('td');
        cell.textContent=value;
        row.append(cell);
      }
      const controls=document.createElement('td');
      const choose=(label,action)=>{
        const button=document.createElement('button');
        button.type='button';
        button.textContent=label;
        button.setAttribute('aria-label',label+' '+cells[0]);
        button.onclick=action;
        return button;
      };
      const primary=choose('选为主作业',()=>{
        $('job-a').value=run.id;
        if($('job-b').value===run.id)$('job-b').value='';
        updateChannels();
        onSelect?.(run.id);
      });
      const secondary=choose('对比',()=>{
        $('job-b').value=secondaryId===run.id?'':run.id;
        render();
        onSelect?.(primaryId);
      });
      secondary.disabled=primaryId===run.id;
      secondary.setAttribute('aria-pressed',String(secondaryId===run.id));
      controls.append(primary,secondary);
      row.append(controls);
      return row;
    });
    if(!rows.length) {
      const row=document.createElement('tr');
      const empty=document.createElement('td');
      empty.colSpan=7;
      empty.textContent='运行仿真后可在这里查看归档作业。';
      row.append(empty);
      rows.push(row);
    }
    $('job-rows').replaceChildren(...rows);
  }

  function plot(runs,pin,part) {
    const canvas=$('result-plot');
    const {width,height}=canvas.getBoundingClientRect();
    if(!width||!height) return;
    const scale=Math.min(devicePixelRatio,2);
    canvas.width=width*scale;
    canvas.height=height*scale;
    const ctx=canvas.getContext('2d');
    ctx.scale(scale,scale);
    const end=Math.max(1,...runs.map(run=>run.elapsedMs));
    const x=ms=>56+Math.min(ms,end)/end*(width-66);
    ctx.font='11px Consolas, monospace';
    ctx.fillStyle='#e2e9e9';
    ctx.fillText(pin||'GPIO',8,24);
    ctx.fillText('mA',8,99);
    ctx.fillText(end.toFixed(1)+' ms',Math.max(56,width-86),height-5);
    const peak=Math.max(1,...runs.flatMap(run=>run.samples.map(sample=>(sample.currents?.[part]??0)*1000)));
    runs.forEach((run,index)=>{
      ctx.strokeStyle=index===0?'#88dcce':'#ffbd6e';
      ctx.setLineDash(index===0?[]:[4,3]);
      const gpio=run.gpio.filter(edge=>edge.pin===pin);
      for(const [points,getValue,floor,amplitude,step] of [
        [gpio.length?gpio:run.samples,item=>(gpio.length?item.value:item.signals[pin]),57,33,true],
        [run.samples,item=>(item.currents?.[part]??NaN)*1000/peak,120,41,false],
      ]) {
        ctx.beginPath();
        let previous;
        for(const item of points) {
          const value=getValue(item);
          if(!Number.isFinite(value)){previous=undefined;continue;}
          const y=floor-value*amplitude;
          if(previous===undefined) ctx.moveTo(x(item.ms),y);
          else {
            if(step) ctx.lineTo(x(item.ms),previous);
            ctx.lineTo(x(item.ms),y);
          }
          previous=y;
        }
        if(step && previous!==undefined) ctx.lineTo(x(run.elapsedMs),previous);
        ctx.stroke();
      }
    });
    ctx.setLineDash([]);
    for(const [index,time] of times().entries()) {
      ctx.strokeStyle=index===0?'#fff':'#e3aec9';
      ctx.beginPath();ctx.moveTo(x(time),8);ctx.lineTo(x(time),126);ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;
      ctx.fillText(index===0?'A':'B',x(time)+3,13);
    }
  }

  function render() {
    renderTable();
    const runs=[selected('job-a'),selected('job-b')].filter(Boolean);
    const [a,b]=times();
    const pin=$('job-pin').value;
    const part=$('job-part').value;
    $('job-note').textContent=runs.length
      ?'游标间隔 '+Math.abs(b-a).toFixed(3)+' ms。主作业为青色实线，对比作业为橙色虚线。'
      :'运行并暂停或复位一次仿真后，这里会显示结果。';
    $('job-summary').replaceChildren(...runs.map(run=>{
      const article=document.createElement('article');
      const title=document.createElement('h3');
      const state={running:'已保存的运行中检查点',paused:'已暂停',stopped:'已结束',fault:'故障',completed:'已完成'}[run.state]??run.state;
      title.textContent=state+' · '+new Date(run.startedAt).toLocaleTimeString();
      const verdict=verificationLabel(run.verification??verificationOf(run.checks));
      const summary=document.createElement('pre');
      const measurements=[a,b].map((time,index)=>{
        const marker=(index?'B':'A')+' '+time+' ms';
        if(time>run.elapsedMs || time<(run.samples[0]?.ms??0)) return marker+' · 记录区间外';
        const sample=nearest(run.samples,time);
        const edge=nearest(run.gpio.filter(event=>event.pin===pin),time);
        const signal=edge?edge.value:sample?.signals[pin];
        const current=sample?.currents?.[part];
        const value=Number.isFinite(current)?(current*1000).toFixed(3)+' mA':'—';
        return marker+' · '+pin+' '+(signal===null?'X':signal??'—')+' · '+value;
      });
      const uart=a<=run.elapsedMs?nearest(run.uart,a):null;
      const bus=a<=run.elapsedMs?nearest(run.bus,a):null;
      const actuators=a<=run.elapsedMs?nearest(run.samples,a)?.actuators??[]:[];
      const retention=retainedRanges(run).samples;
      summary.textContent=[...measurements,
        uart?'UART '+uart.ms.toFixed(3)+' ms  '+uart.text.trim():'UART —',
        bus?'总线 '+bus.ms.toFixed(3)+' ms  '+bus.type+' '+(bus.reason??''):'总线 —',
        ...actuators.map(actuator=>'舵机 '+actuator.id+' · '+(actuator.commandPercent===null?
          { 'no-power':'供电无效','no-valid-signal':'无有效位置脉冲' }[actuator.status]:
          actuator.commandPercent.toFixed(1)+'% 指令 / '+actuator.pulseUs.toFixed(0)+' µs')),
        (run.state==='fault'?'执行中止':verdict)+(run.checks.length?
          ' · 断言 '+run.checks.filter(check=>check.passed).length+'/'+run.checks.length:''),
        '样本范围 '+(retention.firstMs?.toFixed(3)??'—')+' 至 '+(retention.lastMs?.toFixed(3)??'—')+' ms'+
          (retention.discarded?'，已截去 '+retention.discarded+' 个旧样本':''),
        ...(run.evidence?.timing?[run.evidence.timing]:[]),
        ...(run.fault?[run.fault]:[]),
      ].join('\n');
      article.append(title,summary);
      const inspection=document.createElement('details');
      const label=document.createElement('summary');
      label.textContent='UART 与总线事件';
      inspection.append(label);
      const events=[...run.uart.map(event=>({ms:event.ms,text:'UART '+event.text.trim()})),
        ...run.bus.map(event=>({ms:event.ms,text:event.type+' 0x'+(event.address??0).toString(16)+' '+(event.reason??'')})),
        ...(run.spi??[]).map(event=>({ms:event.endMs,text:'SPI '+event.partId+' · '+event.bytes+' B '+(event.reason??'')}))]
        .sort((first,second)=>first.ms-second.ms);
      for(const event of events.filter(event=>event.ms<=Math.min(a,run.elapsedMs)).slice(-12)) {
        const jump=document.createElement('button');
        jump.className='outline result-event';
        jump.textContent=event.ms.toFixed(3)+' ms · '+event.text.slice(0,160);
        jump.onclick=()=>{$('cursor-a').value=event.ms;render();};
        inspection.append(jump);
      }
      if(events.length)article.append(inspection);
      const checkList=document.createElement('details');
      checkList.open=run.checks.some(check=>check.passed===false);
      const checkTitle=document.createElement('summary');
      checkTitle.textContent='验收明细';
      checkList.append(checkTitle);
      for(const check of run.checks) {
        const failure=document.createElement('button');
        failure.className='outline result-fault';
        const reference=check.partId??check.pin??(check.address!==undefined?'I²C 0x'+check.address.toString(16):check.type);
        const when=Number.isFinite(check.atMs)?' · '+check.atMs+' ms':'';
        const expected=check.value??check.includes??(check.ack===undefined?undefined:check.ack?'ACK':'NACK');
        const unit=check.unit?' '+check.unit:'';
        const actual=check.reason==='target-missing'?'目标器件缺失':
          check.observation===null||check.observation===undefined?'无读数':
          typeof check.observation==='object'?JSON.stringify(check.observation):String(check.observation);
        failure.textContent=(check.passed?'通过':'失败')+' · '+reference+when+
          (expected!==undefined?' · 期望 '+expected+unit+' · 实测 '+actual.slice(0,140)+
            (typeof check.observation==='number'?unit:''):' · '+actual.slice(0,140));
        failure.onclick=()=>{
          inspected={runId:run.id,check};
          if(Number.isFinite(check.atMs)) $('cursor-a').value=check.atMs;
          if(check.partId&&[...$('job-part').options].some(option=>option.value===check.partId)) $('job-part').value=check.partId;
          if(check.pin&&[...$('job-pin').options].some(option=>option.value===check.pin)) $('job-pin').value=check.pin;
          render();
        };
        checkList.append(failure);
      }
      if(run.checks.length) article.append(checkList);
      if(inspected?.runId===run.id) {
        const {check}=inspected;
        const device=run.snapshot.parts.find(part=>part.id===check.partId);
        const endpoints=device?.pins??(check.pin?[check.pin]:[]);
        const focus=document.createElement('section');
        focus.className='result-diagnostic';
        if(check.reason==='target-missing') {
          focus.textContent='作业快照缺少目标器件 '+check.partId+'。';
        } else if(endpoints.length) {
          const nets=electricalNetlist(run.snapshot).nets;
          for(const endpoint of endpoints) {
            const net=nets.find(candidate=>candidate.endpoints.includes(endpoint));
            const trace=document.createElement('button');
            trace.className='outline';
            trace.textContent='查看快照 · '+endpointName(endpoint)+' · '+(net?.terminals
              .filter(item=>item.endpoint!==endpoint)
              .map(item=>item.component+' '+item.signal).slice(0,4).join(' / ')||'无其他器件引脚');
            trace.onclick=()=>openRun(run,endpoint);
            focus.append(trace);
          }
        } else if(check.address!==undefined) {
          const port=(run.snapshot?projectBoard(run.snapshot):getBoard(run.target.board)).i2c;
          for(const endpoint of [port?.sda,port?.scl].filter(Boolean)) {
            const trace=document.createElement('button');
            trace.className='outline';
            trace.textContent='查看快照 · '+endpoint;
            trace.onclick=()=>openRun(run,endpoint);
            focus.append(trace);
          }
        }
        if(focus.hasChildNodes()) article.append(focus);
      }
      if(run.checks.some(check=>check.passed===false)) {
        const inspect=document.createElement('button');
        inspect.className='outline result-fault';
        inspect.textContent='打开这次失败的接线副本';
        inspect.onclick=()=>openRun(run);
        article.append(inspect);
      }
      return article;
    }));
    $('job-export').disabled=$('job-open').disabled=!selected('job-a');
    plot(runs,pin,part);
  }

  function updateChannels() {
    const primary=selected('job-a');
    const project=primary?.snapshot??getProject();
    const board=projectBoard(project);
    const oldPin=$('job-pin').value;
    const oldPart=$('job-part').value;
    $('job-pin').replaceChildren(...board.pins.map(pin=>new Option(pin,pin)));
    $('job-pin').value=board.pins.includes(oldPin)?oldPin:board.defaultTraces[1];
    const branches=project.parts.filter(part=>isLED(part.kind));
    $('job-part').replaceChildren(...branches.map(part=>new Option(partModel(part).label+' · '+part.id,part.id)));
    if(branches.some(part=>part.id===oldPart)) $('job-part').value=oldPart;
    render();
  }

  async function open(id) {
    try {
      await saveCurrent();
      const projectId=getProject().id;
      const archived=await readRuns(projectId);
      if(getProject().id!==projectId)return;
      inspected=undefined;
      records=archived.sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
      for(const id of ['job-a','job-b']) {
        $(id).replaceChildren(new Option('选择作业',''),...records.map(run=>new Option(jobLabel(run),run.id)));
      }
      $('job-a').value=records.find(run=>run.id===id)?.id??records[0]?.id??'';
      $('job-b').value=records.find(run=>run.id!==$('job-a').value)?.id??'';
      $('cursor-a').value=Math.min(...records.slice(0,2).map(run=>run.elapsedMs),records[0]?.elapsedMs??0);
      $('cursor-b').value=$('cursor-a').value;
      openPanel($('job-a').value);
      if(!dialog.open)dialog.show();
      updateChannels();
      onSelect?.($('job-a').value);
    } catch(error) { notice('无法读取作业：'+error.message); }
  }
  $('open-results').onclick=()=>open();
  $('job-a').onchange=()=>{updateChannels();onSelect?.($('job-a').value);};
  for(const id of ['job-b','job-pin','job-part','cursor-a','cursor-b']) $(id).oninput=()=>{
    render();
    if(['job-b','job-pin','job-part'].includes(id))onSelect?.($('job-a').value);
  };
  $('seek-trigger').onclick=()=>{
    const run=selected('job-a');
    const trigger=$('job-trigger').value;
    if(!run||trigger==='off') return;
    const edges=run.gpio.filter(edge=>edge.pin===$('job-pin').value);
    const [from]=times();
    const seek=(start)=>edges.find((edge,index)=>edge.ms>=start&&
      edge.value===(trigger==='rise'?1:0)&&edges[index-1]?.value===(trigger==='rise'?0:1));
    const edge=seek(from)||seek(0);
    if(!edge) { $('job-note').textContent='保留区间内没有符合条件的边沿。';return; }
    $('cursor-a').value=edge.ms;
    render();
  };
  $('job-export').onclick=()=>{
    const run=selected('job-a');
    download(JSON.stringify({...run,retained:retainedRanges(run)},null,2),'application/json','run-'+run.id+'.json');
  };
  function openRun(run,endpoint) {
    const {snapshot}=run;
    dialog.close();
    openSnapshot({...structuredClone(snapshot),id:crypto.randomUUID(),name:snapshot.name+' · 作业副本'},endpoint);
  }
  $('job-open').onclick=()=>{const run=selected('job-a');if(run)openRun(run);};
  new ResizeObserver(()=>{if(dialog.open) render();}).observe($('result-plot'));
  return {open};
}
