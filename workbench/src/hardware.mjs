import { Box,Cpu,FolderOpen,Hammer,Plus,RefreshCw,Terminal,Upload,Usb,Waypoints,createIcons } from 'lucide';
import './style.css';
import './hardware.css';

if(new URLSearchParams(location.search).get('workbench')==='1') document.body.classList.add('hardware-embedded');

createIcons({icons:{Box,Cpu,FolderOpen,Hammer,Plus,RefreshCw,Terminal,Upload,Usb,Waypoints}});
const $=id=>document.getElementById(id);
let project;
let source;
let targets=[];
let scanned=false;
let target;
let artifacts=[];
let confirmation;
let pending=false;
let toolLog='';
let serialLog='';
let serialPort;
let serialReader;
let serialTask;
let wires;

const defaultWires=[
  {signal:'SWDIO',terminal:'',note:'调试数据'},
  {signal:'SWCLK',terminal:'',note:'调试时钟'},
  {signal:'GND',terminal:'',note:'探针与目标板共地'},
  {signal:'VTref',terminal:'',note:'按探针手册连接目标电压参考'},
  {signal:'NRST',terminal:'',note:'可选复位信号'},
];

async function api(route,data={}) {
  const response=await fetch('./api/stm32/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok) throw Object.assign(new Error(result.error),{code:result.code,log:result.log});
  return result;
}

function notice(text='',error=false) {
  const box=$('active-message');
  box.hidden=!text;
  box.textContent=text;
  box.dataset.error=String(error);
}

function renderLog() {
  const uart=$('log-kind').value==='serial';
  $('serial-controls').hidden=!uart;
  $('hardware-log').textContent=uart ? serialLog||'选择已连接的 USB 串口，查看目标板实际输出。' :
    toolLog||'等待执行。工具输出来自本机进程。';
  $('hardware-log').scrollTop=$('hardware-log').scrollHeight;
}
function showToolLog(text) {
  toolLog=text;
  $('log-kind').value='tools';
  renderLog();
}
function isDirty() { return Boolean(source && $('source').value!==source.original); }
function activeArtifact() { return artifacts.find(image=>image.id===$('artifact').value); }

function render() {
  for(const id of ['open-project','scan','select-elf','tool-status']) $(id).disabled=pending;
  $('open-clion').disabled=pending||!project;
  $('open-cubemx').disabled=pending||!project;
  $('sources').disabled=pending||!project?.sources.length;
  $('preset').disabled=pending||!project;
  $('source').disabled=pending||!source;
  $('save-source').disabled=pending||!isDirty();
  $('build-project').disabled=pending||!project||isDirty();
  $('probe').disabled=pending||!targets.length;
  $('frequency').disabled=pending;
  $('inspect').disabled=pending||!$('probe').value;
  $('artifact').disabled=pending||!artifacts.length;
  $('prepare-flash').disabled=pending||!target||!activeArtifact();
  $('target-state').textContent=target?'已读取目标':targets.length?'已发现探针':scanned?'未发现探针':'未连接';
  $('device').textContent=target?target.name+' · '+target.deviceId:'—';
  $('voltage').textContent=target?.voltage ?? '—';
  $('flash-size').textContent=target ? (target.flashBytes/1024)+' KiB' : '—';
  const image=activeArtifact();
  $('artifact-details').hidden=!image;
  if(image) $('artifact-details').textContent=image.source+'  '+image.bytes+' B\n'+image.start+' – '+image.endExclusive+'（不含末地址）\nSHA-256 '+image.digest;
  $('source-state').textContent=source?(isDirty()?'有未保存更改':source.name):project?'选择源码文件':'等待打开工程';
}

async function action(status,work) {
  if(pending) return;
  pending=true;
  notice(status);
  render();
  try {
    const message=await work();
    notice(message);
  } catch(error) {
    if(error.log) showToolLog(error.log);
    notice(error.message,true);
  } finally {
    pending=false;
    render();
  }
}

function setOptions(id,list,placeholder,selected) {
  const field=$(id);
  field.replaceChildren(...(placeholder?[new Option(placeholder,'')]:[]),
    ...list.map(item=>new Option(item.label,item.value)));
  if(selected!==undefined) field.value=selected;
}

$('open-project').onclick=()=>{
  if(isDirty()) return notice('请先保存当前源码，或刷新页面放弃未保存的修改。',true);
  action('正在读取工程目录与 CMake 预设…',async()=>{
    const opened=await api('projects/open',{path:$('project-path').value.trim()});
    project=opened;
    source=undefined;
    $('source').value='';
    $('project-path').value=opened.path;
    $('project-state').textContent=opened.sources.length+' 份文件';
    $('project-config').textContent=[opened.metadata.ioc,opened.metadata.chip,opened.metadata.pack].filter(Boolean).join('  ·  ') ||
      '该目录没有可唯一识别的 CubeMX .ioc，CMake 功能仍可使用。';
    setOptions('sources',opened.sources.map(name=>({label:name,value:name})),'选择源码');
    setOptions('preset',opened.presets.map(name=>({label:name,value:name})),null,opened.presets.includes('Debug')?'Debug':opened.presets[0]);
    loadWires();
    return '工程已打开。编辑文件后请先保存再编译。';
  });
};
$('project-path').onkeydown=event=>{if(event.key==='Enter') $('open-project').click();};
$('tool-status').onclick=()=>action('正在检查本机开发环境…',async()=>{
  const {tools}=await api('toolchains');
  showToolLog(tools.map(item=>[item.name,item.available?'已发现':'待配置',item.version,item.path].join('  ')).join('\n'));
  return '检测到 '+tools.filter(item=>item.available).length+' / '+tools.length+' 个开发工具。';
});
for(const [id,tool] of [['open-clion','clion'],['open-cubemx','cubemx']]) $(id).onclick=()=>action('正在启动本机开发工具…',async()=>{
  const result=await api('environment/open',{projectId:project.id,tool});
  return tool==='clion'?'已请求 CLion 打开当前工程。':
    result.ioc?'已启动 CubeMX。可从 CubeMX 打开 '+result.ioc:'已启动 CubeMX。';
});
$('sources').onchange=()=>{
  const name=$('sources').value;
  if(isDirty()) {
    $('sources').value=source.name;
    return notice('请先保存当前文件再切换。',true);
  }
  if(!name) { source=undefined; $('source').value='';render();return; }
  action('正在读取 '+name+'…',async()=>{
    try {
      source=await api('sources/read',{projectId:project.id,name});
      $('source').value=source.text;
      source.original=$('source').value;
    } catch(error) { $('sources').value=source?.name??'';throw error; }
    return '';
  });
};
$('source').oninput=render;
$('save-source').onclick=()=>action('正在保存源码…',async()=>{
  const stored=await api('sources/save',{projectId:project.id,name:source.name,text:$('source').value,revision:source.revision});
  source={...stored,original:$('source').value};
  return '已保存 '+source.name+'。此前生成的 ELF 仍是原构建产物。';
});
function addArtifacts(list) {
  artifacts=[...list,...artifacts].slice(0,8);
  setOptions('artifact',artifacts.map(item=>({value:item.id,label:item.name+' · '+item.digest.slice(0,10)})),null,list[0].id);
}
$('build-project').onclick=()=>action('正在运行本机 CMake 和 Arm 工具链…',async()=>{
  const result=await api('builds',{projectId:project.id,preset:$('preset').value});
  addArtifacts(result.artifacts);
  showToolLog(result.log+'\n\n构建目录 '+result.buildDir);
  return '编译完成，发现 '+result.artifacts.length+' 个 Arm ELF。';
});
$('select-elf').onclick=()=>$('elf-file').click();
$('elf-file').onchange=()=>{
  const file=$('elf-file').files[0];
  $('elf-file').value='';
  if(!file) return;
  action('正在读取 ELF 装载地址…',async()=>{
    if(file.size>16*1024*1024) throw new Error('ELF 超过 16 MiB。');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';
    for(let start=0;start<bytes.length;start+=0x7000) binary+=String.fromCharCode(...bytes.subarray(start,start+0x7000));
    const image=await api('artifacts',{name:file.name,encoded:btoa(binary)});
    addArtifacts([image]);
    return '已导入 '+image.name+'，可检查装载区间与 SHA-256。';
  });
};
$('artifact').onchange=render;
$('scan').onclick=()=>action('正在枚举 ST-LINK…',async()=>{
  target=undefined;
  targets=[];
  scanned=false;
  setOptions('probe',[],'未枚举');
  const result=await api('probes');
  scanned=true;
  targets=result.probes;
  setOptions('probe',targets.map(item=>({label:item.serial,value:item.serial})),targets.length?null:'未发现 ST-LINK');
  showToolLog(result.log);
  return targets.length?'发现 '+targets.length+' 个探针。请选择并读取目标。':'未发现 ST-LINK。连接 USB 探针后可重新扫描。';
});
for(const id of ['probe','frequency']) $(id).onchange=()=>{target=undefined;render();};

const probeSelection=()=>({serial:$('probe').value,frequency:Number($('frequency').value)});
$('inspect').onclick=()=>action('正在读取目标芯片与电压…',async()=>{
  target=undefined;
  const result=await api('targets/inspect',probeSelection());
  target=result.target;
  showToolLog(result.log);
  return '已通过所选 ST-LINK 读取目标。';
});
$('prepare-flash').onclick=()=>action('正在核对 ELF 与目标 Flash…',async()=>{
  confirmation=await api('flash/prepare',{...probeSelection(),artifactId:activeArtifact().id,
    expectedDeviceId:target.deviceId,reset:$('reset-after').checked});
  const {artifact,target:device,reset}=confirmation;
  $('flash-plan').textContent=[
    '探针 '+device.serial,'目标 '+device.name+'  '+device.deviceId+'  '+device.voltage,
    '固件 '+artifact.name,'装载 '+artifact.start+' – '+artifact.endExclusive,
    'SHA-256 '+artifact.digest,reset?'操作 写入、校验并复位':'操作 写入并校验','确认有效期 120 秒',
  ].join('\n');
  $('flash-dialog').returnValue='';
  $('flash-dialog').showModal();
  return '';
});
$('flash-dialog').onclose=()=>{
  const plan=confirmation;
  confirmation=undefined;
  if(!plan||$('flash-dialog').returnValue!=='write') return;
  action('正在写入并校验实体 STM32…',async()=>{
    const result=await api('flash/execute',{ticket:plan.ticket});
    showToolLog(result.log);
    return result.reset==='unknown'?'写入及校验已通过，复位状态待核对。':
      result.reset==='confirmed'?'写入、校验与复位已确认。':'写入及校验通过。';
  });
};

const wireKey=()=> 'embedded-workbench/hardware-wires/'+(project?.path??'unassigned');
function loadWires() {
  try {
    const saved=JSON.parse(localStorage.getItem(wireKey()));
    wires=Array.isArray(saved)&&saved.length>=5&&saved.length<=35&&saved.every(row=>['signal','terminal','note'].every(
      key=>typeof row?.[key]==='string'&&row[key].length<=96)) ? saved : structuredClone(defaultWires);
  } catch { wires=structuredClone(defaultWires); }
  renderWires();
}
function saveWires() {
  try { localStorage.setItem(wireKey(),JSON.stringify(wires)); }
  catch { notice('无法保存本地接线表，可导出 CSV。',true); }
}
function renderWires() {
  $('wiring').replaceChildren();
  wires.forEach((row,i)=>{
    const tr=document.createElement('tr');
    for(const key of ['signal','terminal','note']) {
      const td=document.createElement('td');
      tr.append(td);
      if(i<5&&key!=='terminal') { td.textContent=row[key];continue; }
      const input=document.createElement('input');
      input.value=row[key];input.maxLength=96;
      input.placeholder=key==='terminal'?'填写丝印或脚号':'';
      input.setAttribute('aria-label',(row.signal||'外设线 '+(i-4))+' '+{signal:'信号',terminal:'目标端子',note:'用途'}[key]);
      input.oninput=()=>{ row[key]=input.value;saveWires(); };
      td.append(input);
      if(i>=5&&key==='note') {
        const remove=document.createElement('button');
        remove.textContent='移除';
        remove.onclick=()=>{ wires.splice(i,1);saveWires();renderWires(); };
        td.append(remove);
      }
    }
    $('wiring').append(tr);
  });
  $('add-wiring').disabled=wires.length>=35;
}
$('add-wiring').onclick=()=>{ wires.push({signal:'',terminal:'',note:''});saveWires();renderWires(); };
$('export-wiring').onclick=()=>{
  const quote=value=>'"'+(/^\s*[=@+\-]/.test(value)?"'":'')+value.replaceAll('"','""')+'"';
  const text=['探针信号,目标板端子,用途',...wires.map(row=>[row.signal,row.terminal,row.note].map(quote).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='stm32-wiring.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};

async function pumpSerial(port) {
  const decoder=new TextDecoder();
  try {
    serialReader=port.readable.getReader();
    while(true) {
      const {done,value}=await serialReader.read();
      if(done) break;
      serialLog=(serialLog+decoder.decode(value,{stream:true})).slice(-60000);
      if($('log-kind').value==='serial') renderLog();
    }
  } catch(error) {
    serialLog+= '\n[串口中止] '+error.message+'\n';
  } finally {
    serialReader?.releaseLock();
    serialReader=undefined;
    if($('log-kind').value==='serial') renderLog();
    try { await port.close(); } catch {}
    serialPort=undefined;
    $('open-serial').disabled=false;
    $('close-serial').disabled=true;
  }
}
$('log-kind').onchange=renderLog;
$('open-serial').onclick=async()=>{
  if(!navigator.serial) return notice('当前浏览器不支持 Web Serial。可用 Edge 或 Chrome 打开同一个本机地址。',true);
  if(serialPort) return;
  $('open-serial').disabled=true;
  try {
    const port=await navigator.serial.requestPort();
    await port.open({baudRate:Number($('baud').value)});
    serialPort=port;
    $('close-serial').disabled=false;
    serialTask=pumpSerial(port);
    notice('串口已打开，等待实物输出。');
  } catch(error) {
    $('open-serial').disabled=false;
    notice('串口未打开。'+error.message,true);
  }
};
$('close-serial').onclick=async()=>{
  $('close-serial').disabled=true;
  await serialReader?.cancel().catch(()=>{});
  await serialTask;
  notice('已断开串口。');
};
loadWires();
render();

