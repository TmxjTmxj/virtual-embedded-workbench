import { createIcons, Activity, Box, CircleDot, Columns2, Cpu, Crosshair, Download, Eye, FileCode2, FolderOpen, Table2,
  Focus, Hammer, HardDrive, Layers3, Lightbulb, Maximize, MousePointer2, Pause, Play, Plus, RectangleHorizontal,
  RotateCcw, Scan, ScanLine, SlidersHorizontal, Terminal, Thermometer, Trash2, Undo2, Redo2, Waypoints } from 'lucide';
import './style.css';
import buttonSource from '../firmware/button/button.ino';
import thermalSource from '../firmware/thermal/thermal.ino';
import loggerSource from '../firmware/i2cLogger/i2cLogger.ino';
import displaySource from '../firmware/i2cDisplay/i2cDisplay.ino';
import spiSource from '../firmware/spiStorage/spiStorage.ino';
import servoSource from '../firmware/servoPosition/servoPosition.ino';
import buttonHex from '../firmware/button/button.hex';
import thermalHex from '../firmware/thermal/thermal.hex';
import loggerHex from '../firmware/i2cLogger/i2cLogger.hex';
import displayHex from '../firmware/i2cDisplay/i2cDisplay.hex';
import spiHex from '../firmware/spiStorage/spiStorage.hex';
import servoHex from '../firmware/servoPosition/servoPosition.hex';
import dualBusSource from '../firmware/dualBusLogger/dualBusLogger.ino';
import dualBusHex from '../firmware/dualBusLogger/dualBusLogger.hex';
import precisionSource from '../firmware/precisionLogger/precisionLogger.ino';
import precisionHex from '../firmware/precisionLogger/precisionLogger.hex';
import proMiniSource from '../firmware/proMiniTiming/proMiniTiming.ino';
import proMiniHex from '../firmware/proMiniTiming/proMiniTiming.hex';
import nanoSource from '../firmware/nanoDivider/nanoDivider.ino';
import nanoHex from '../firmware/nanoDivider/nanoDivider.hex';
import discoveryStarter from '../firmware/f407-button/button.c';
import nucleoStarter from '../firmware/nucleo-f401re/button.c';
import bluePillStarter from '../firmware/blue-pill/button.c';
import picoStarter from '../firmware/pico/button.c';
import { anchorsFor,breadboards,catalog,circuitBoard,endpointName,occupiedHoles,
  partFootprint,scenarios,topology,validateWires,findSupplyConflict,wiresWithEdits } from './circuit.mjs';
import { readHex } from './intel-hex.mjs';
import { setupScene } from './scene.mjs';
import { drawScope, buildVcd } from './scope.mjs';
import { assemblyManifest,electricalNetlist,largeAssemblyProject,parseProject as validProject,projectFromScenario } from './project-file.mjs';
import { setupEnvironment } from './environment-ui.mjs';
import { isTemperatureSensor,normalizeEnvironment } from './environment.mjs';
import { verificationLabel } from './verification.mjs';
import { boards,decodeBoardPack,defaultBoardId,getBoard,projectBoard } from './boards.mjs';
import { decodePartPack,isLED,partModel,supportsPart } from './parts.mjs';
import { captureFrames,captureInput,createRunRecord,saveRun,saveProject,readProject,readProjects,saveModelPack,readModelPacks } from './run-archive.mjs';
import { setupResults } from './results-ui.mjs';
import { revisionOf } from './project-proposal.mjs';
import { outputRepairTarget } from './output-repair.mjs';
import { setupWorkbench } from './workbench-shell.mjs';
import { physicalTerminal } from './schematic-wiring.mjs';
import { canRunStm32Interactively } from './f407-suite.mjs';
import { connectF407Live } from './f407-live-client.mjs';
import { createAssemblyJournal } from './assembly-journal.mjs';
import {decodeAssemblyPack,exportAssemblyPack,mergeAssemblyPack} from './assembly-pack.mjs';
import { buttonAssembly,supportsButtonAssembly } from './project-templates.mjs';
import {mapKicadBoard,readKicadBoard,suggestPadMap} from './kicad-board.mjs';
import catCarrier from '../examples/custom-models/cat-deskpet-v11.board.json' with {type:'json'};
import {makeCatProject} from './cat-project.mjs';
import {setupCatPanel} from './cat-panel.mjs';
import {paintOled} from './oled-frame.mjs';
import {catFixtures,catHarness,catSwitch} from './cat-carrier.mjs';
import {catFlashHex} from './cat-hex.mjs';
import {normalizeCatMounts} from './cat-motion.mjs';
import {defaultMount,freeLayoutId,freeLayoutLabel,makeFreePart,mountPose,nextPartMount,partTerminalPattern} from './free-assembly.mjs';
import {assemblyBoard,isStandardMate,normalizeMechanical,removeMechanicalBody} from './mechanical-assembly.mjs';
import {setupMechanicalPanel} from './mechanical-panel.mjs';

const $ = id=>document.getElementById(id);
const icons = { Activity, Box, CircleDot, Columns2, Cpu, Crosshair, Download, Eye, FileCode2, FolderOpen, Table2,
  Focus, Hammer, HardDrive, Layers3, Lightbulb, Maximize, MousePointer2, Pause, Play, Plus, RectangleHorizontal,
  RotateCcw, Scan, ScanLine, SlidersHorizontal, Terminal, Thermometer, Trash2, Undo2, Redo2, Waypoints };
const decorate = () => createIcons({icons});
const sources = {button:buttonSource,thermal:thermalSource,i2cLogger:loggerSource,i2cDisplay:displaySource,
  spiStorage:spiSource,servoPosition:servoSource,nanoDivider:nanoSource,proMiniTiming:proMiniSource,precisionLogger:precisionSource,dualBusLogger:dualBusSource,blank:'void setup() {\n}\n\nvoid loop() {\n}\n'};
const examples = {button:buttonHex,thermal:thermalHex,i2cLogger:loggerHex,i2cDisplay:displayHex,spiStorage:spiHex,servoPosition:servoHex,nanoDivider:nanoHex,proMiniTiming:proMiniHex,precisionLogger:precisionHex,dualBusLogger:dualBusHex};
const armStarters={'st:stm32f407g-disc1':discoveryStarter,'st:nucleo-f401re':nucleoStarter,
  'st:stm32f103c8-blue-pill':bluePillStarter,'raspberrypi:pico-rp2040':picoStarter};
const storage = 'embedded-workbench/project-v2';
const projectIndex = 'embedded-workbench/projects-v1';
const activeKey = 'embedded-workbench/active-project';
const environmentDraftKey = 'embedded-workbench/environment-draft';
let project;
let undo = [];
let redo = [];
let draft;
let pickTarget = 'a';
let scene;
let running = false;
let paused = false;
let stepping;
let compiling = false;
let runId = 0;
let edges = [];
let busEvents=[];
let busEventCount=0;
let spiEvents=[];
let scopeTime=0;
let editPartId=null;
let probePick=false;
let cameraView='orbit';
let environment;
let serial = '';
let buildLog = '';
let activeTab = 'editor';
let lastReading;
let liveJob;
let lastCheckpoint=0;
let archiveWrites=Promise.resolve();
let projectWrites=Promise.resolve();
let preparingRun=false;
let f407Stimulus;
let renodeSession;
let renodeClosing=Promise.resolve();
let repairRequest;
let repairReport;
let pickingReport;
let netlist;
let visibleNetworkList;
let inspectedNet;
let benchmarkReport;
let benchmarkAbort;
let workbench;
let catPanel;
let mechanicalPanel;
let spatialMode='select',spatialSpace='world',spatialSnap=false,spatialGrid=false,spatialBody;
let results;
let historical;
let projectedSelection;
let assemblyJournal;
const importedBoards=new Map([[catCarrier.id,decodeBoardPack(catCarrier)]]),importedParts=new Map();
const worker = new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
const traceIds=['trace-1','trace-2','trace-3'];
const tracePins=()=>traceIds.map(id=>$(id).value);

function renderTrace() {
  drawScope($('scope'),edges,tracePins(),scopeTime,Number($('trace-span').value));
}

function download(content,type,name) {
  const href=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');
  link.href=href;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}

function updateNotice(message='') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
  workbench?.syncStatus();
}

function makeExample(scenario, name=scenarios[scenario].name, board=scenarios[scenario].board??defaultBoardId) {
  return {...projectFromScenario(scenario,getBoard(board).renode?'':sources[scenario],null,board),id:crypto.randomUUID(),name};
}

function persist({environmentEdit=false}={}) {
  if(historical)return Promise.resolve();
  // Queue snapshots in edit order so a slower earlier transaction cannot replace a newer one.
  const snapshot=structuredClone(project);
  let draftMarker;
  try {
    if(environmentEdit) {
      draftMarker=JSON.stringify({id:snapshot.id,token:crypto.randomUUID(),environment:snapshot.environment});
      sessionStorage.setItem(environmentDraftKey,draftMarker);
    } else {
      const existing=sessionStorage.getItem(environmentDraftKey);
      const draft=JSON.parse(existing);
      if(draft?.id===snapshot.id&&JSON.stringify(draft.environment)===JSON.stringify(snapshot.environment))draftMarker=existing;
    }
  } catch {}
  projectWrites=projectWrites.catch(()=>{}).then(async()=>{
    await saveProject(snapshot);
    try {
      if(draftMarker&&sessionStorage.getItem(environmentDraftKey)===draftMarker)sessionStorage.removeItem(environmentDraftKey);
    } catch {}
    if(project.id===snapshot.id)localStorage.setItem(activeKey,snapshot.id);
  });
  projectWrites.catch(()=>updateNotice('浏览器无法自动保存。可用顶部“导出”保存工程。'));
  return projectWrites;
}

async function savedProjects() {
  const projects=await readProjects();
  const known=new Set(projects.map(saved=>saved.id));
  let entries=[];
  try { entries=JSON.parse(localStorage.getItem(projectIndex))??[]; } catch {}
  for(const entry of Array.isArray(entries)?entries:[]) {
    if(known.has(entry?.id)) continue;
    try {
      const former=validProject(JSON.parse(localStorage.getItem(projectIndex+'/'+entry.id)));
      await saveProject(former);
      known.add(former.id);
      projects.push(former);
    } catch {}
  }
  for(const scenario of Object.keys(sources)) {
    const id='legacy-'+scenario;
    if(known.has(id))continue;
    try {
      const former=validProject(JSON.parse(localStorage.getItem(storage+'/'+scenario)));
      if(projects.some(snapshot=>snapshot.scenario===scenario&&snapshot.source===former.source&&
        JSON.stringify(snapshot.wires)===JSON.stringify(former.wires)&&
        JSON.stringify(snapshot.parts)===JSON.stringify(former.parts)&&
        JSON.stringify(snapshot.environment)===JSON.stringify(former.environment))) continue;
      former.id=id;
      former.name??=scenarios[scenario].name+' · 迁移';
      await saveProject(former);
      projects.push(former);
    } catch {}
  }
  return projects;
}

async function resumeProject() {
  try {
    const id=localStorage.getItem(activeKey);
    if(id) {
      const saved=validProject(await readProject(id));
      try {
        const draft=JSON.parse(sessionStorage.getItem(environmentDraftKey));
        if(draft?.id===saved.id)saved.environment=normalizeEnvironment(draft.environment,saved.parts);
      } catch {}
      return saved;
    }
  } catch {}
  try {return validProject(JSON.parse(localStorage.getItem(storage)));}
  catch {return validProject({version:6,board:defaultBoardId,breadboard:freeLayoutId,name:'新建装配',
    scenario:'blank',source:sources.blank,firmware:null,parts:[],wires:[]});}
}

function activeFirmware() {
  if(project.firmware?.source===project.source)return project.firmware;
  if(project.board===(scenarios[project.scenario].board??defaultBoardId)&&project.source===sources[project.scenario]&&examples[project.scenario])
    return {hex:examples[project.scenario],source:project.source,origin:'builtin'};
  return null;
}

function archiveCurrent() {
  if(!liveJob) return archiveWrites;
  const checkpoint=structuredClone(liveJob);
  lastCheckpoint=performance.now();
  const pending=archiveWrites.catch(()=>{}).then(()=>saveRun(checkpoint));
  archiveWrites=pending;
  pending.catch(error=>updateNotice('无法保存仿真作业：'+error.message));
  return pending;
}

function finishJob(state) {
  if(!liveJob)return;
  liveJob.state=state;
  const pending=archiveCurrent();
  liveJob=undefined;
  pending.then(()=>workbench?.archived()).catch(()=>{});
}

function tickUI() {
  const interactive=canRunStm32Interactively(project);
  const target=projectBoard(project);
  const renode=Boolean(target.renode);
  $('sim-status').textContent = running ? '运行中' : paused ? '已暂停' : '就绪';
  $('sim-status').dataset.running = String(running);
  $('run').innerHTML = running
    ? '<i data-lucide="pause"></i> 暂停'
    : '<i data-lucide="play"></i> ' + (paused ? '继续' : '运行仿真');
  $('run').disabled=preparingRun || Boolean(stepping) || compiling || Boolean(repairRequest) || (!activeFirmware() && !running);
  $('step-simulation').hidden=!paused||Boolean(historical);
  $('step-simulation').disabled=!paused||Boolean(stepping);
  $('step-simulation').title='推进 '+(target.cat?20:renode?5:4)+' ms 虚拟时间';
  $('run-batch').hidden=!interactive||target.cat;
  $('run-batch').disabled=preparingRun||running||paused||!activeFirmware()||Boolean(historical);
  for(const button of $('controls-buttons').querySelectorAll('button')) {
    const batch=renode&&!interactive;
    button.textContent=(batch?'安排按钮脉冲 ':'按下按钮 ')+button.dataset.location;
    button.disabled=batch?preparingRun:!running;
  }
  environment.sync();
  $('compile').disabled=compiling||Boolean(repairRequest)||Boolean(historical)||(!target.cat&&!project.source.trim());
  catPanel?.sync(project,Boolean(running&&renodeSession&&!historical),compiling,Boolean(historical),
    Boolean(paused&&renodeSession&&!historical));
  const origin=activeFirmware()?.origin;
  $('image-state').textContent=compiling?'正在编译':({builtin:'示例固件',elf:'导入 ELF',hex:'导入 HEX',compiler:'已编译'})[origin]
    ??(target.firmwareFormat==='elf'?'等待编译或导入 ELF':'待编译');
  $('repair-thermal').hidden=Boolean(repairRequest)||!(outputRepairTarget(project)&&activeFirmware());
  $('cancel-repair').hidden=!repairRequest;
  $('export-repair').hidden=repairReport?.repaired?.id!==project.id;
  decorate();
  workbench?.syncStatus();
}

function renderDock(tab) {
  activeTab=tab;
  if (tab==='scope') renderTrace();
  if (tab==='bus') renderBus();
  if (tab==='spi') renderSpi();
  if (tab==='build') $('build-pane').textContent=buildLog || '编译日志将在这里显示。';
  if (tab==='serial') showSerial();
}

function showSerial() {
  $('serial-pane').textContent=serial || '等待固件发送 UART 字节…';
  if (activeTab==='serial') $('serial-pane').scrollTop=$('serial-pane').scrollHeight;
}

const hexLabel=value=>value===undefined?'—':'0x'+value.toString(16).toUpperCase().padStart(2,'0');
function renderBus() {
  const anomalies=event=>!!event.reason || event.ack===false && event.type!=='READ';
  const list=$('bus-errors').checked?busEvents.filter(anomalies):busEvents;
  const body=$('bus-log');
  body.replaceChildren();
  for (const event of list.slice(-80)) {
    const row=document.createElement('tr');
    row.classList.toggle('bus-anomaly',anomalies(event));
    const summary=event.type==='ADDRESS'
      ? (event.writing?'写':'读')+' · '+(event.ack?'ACK':'NACK')
      : typeof event.ack==='boolean'?(event.ack?'ACK':'NACK'):'—';
    for (const value of [
      event.earliest===undefined?event.ms.toFixed(3):event.earliest+'–'+event.ms,event.type,hexLabel(event.address),
      event.data?event.data.map(hexLabel).join(' '):hexLabel(event.value),summary,
      event.reason || event.devices?.join(' / ') || '—',
    ]) {
      const cell=document.createElement('td');
      cell.textContent=value;
      row.append(cell);
    }
    body.append(row);
  }
  $('bus-summary').textContent=list.length
    ? '已记录 '+busEventCount+' 项 · 显示最近 '+Math.min(80,list.length)+' 项 · '+
      (Number.isFinite(busEvents.at(-1).sclHz)?(busEvents.at(-1).sclHz/1000).toFixed(1)+' kHz':
        busEvents.at(-1).instance??'采样窗口')
    : $('bus-errors').checked && busEvents.length ? '当前记录无异常' : '等待固件通过 Wire 或 AVR TWI 发起事务。';
  $('bus-download').disabled=!busEvents.length;
}

function renderSpi() {
  const bytes=values=>values.map(value=>value.toString(16).padStart(2,'0').toUpperCase()).join(' ');
  const issues={'no-power':'供电无效','hold-not-high':'HOLD 未拉高','spi-wiring':'MOSI 或 SCK 接线不完整','miso-open':'MISO 断开',
    'chip-select-contention':'同时片选多个器件','spi-mode':'SPI 配置超出模型范围'};
  $('spi-summary').textContent=spiEvents.length?'保留 '+spiEvents.length+' 段片选事务 · 显示最近 '+Math.min(80,spiEvents.length)+' 段':
    '等待 UNO 硬件 SPI 和有效片选信号。';
  $('spi-log').replaceChildren(...spiEvents.slice(-80).reverse().map(event=>{
    const row=document.createElement('tr');
    for(const value of [event.endMs.toFixed(3),event.partId,bytes(event.tx),bytes(event.rx),issues[event.reason]??'—'])
      row.insertCell().textContent=value;
    return row;
  }));
  $('spi-download').disabled=!spiEvents.length;
}

function readings(frame) {
  lastReading=frame;
  $('clock').textContent=(frame.ms/1000).toFixed(3)+' s';
  const state=frame.signals[$('reading-pin').value];
  $('reading-level').textContent=state===undefined?'—':state===null?'X':state?'HIGH':'LOW';
  const branch=frame.currents?.[$('reading-branch').value];
  $('reading-current').textContent=Number.isFinite(branch)?(branch*1000).toFixed(2)+' mA':'—';
  $('current').textContent=frame.current>0 ? (frame.current*1000).toFixed(1)+' mA' : frame.ms>0 ? '0.0 mA' : '—';
  $('current').classList.toggle('live',frame.current>0);
  if(frame.probe===$('probe').value) $('probe-voltage').textContent=Number.isFinite(frame.voltage)?frame.voltage.toFixed(3)+' V':'悬空 / 不确定';
  $('sim-warning').textContent=(frame.warnings??[]).join(' · ');
  $('sim-warning').hidden=!frame.warnings?.length;
  for(const output of $('servo-readings').querySelectorAll('output')) {
    const value=frame.actuators?.find(item=>item.id===output.dataset.partId);
    const text=value?.status==='tracking'?value.pulseUs.toFixed(0)+' µs · '+value.commandPercent.toFixed(1)+'% 指令':
      ({'no-power':'供电无效','no-valid-signal':'无有效位置脉冲'})[value?.status]??'—';
    if(output.value!==text)output.value=text;
  }
  for(const display of frame.displays??[])paintOled(document.getElementById('oled-'+display.id),display);
  if(frame.cat)catPanel?.read(frame);
  mechanicalPanel?.read(frame);
  scene?.state(frame);
  workbench?.reading(frame);
}

function stop() {
  closeRenode();
  finishJob('stopped');
  worker.postMessage({type:'pause',runId});
  runId++;
  running=false;
  paused=false;
  stepping=undefined;
  edges=[];
  busEvents=[];
  busEventCount=0;
  spiEvents=[];
  scopeTime=0;
  serial='';
  environment.reset();
  for(const canvas of $('oled-displays').querySelectorAll('canvas')) {
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    delete canvas.dataset.digest;
  }
  catPanel?.reset();
  readings({ms:0,signals:{},current:0,pressed:false});
  $('probe-voltage').textContent='—';
  showSerial();
  tickUI();
  $('export-vcd').disabled=true;
  if (activeTab==='scope') renderTrace();
  if (activeTab==='bus') renderBus();
  if (activeTab==='spi') renderSpi();
  $('bus-download').disabled=true;
}

function closeRenode() {
  if(!renodeSession)return;
  const session=renodeSession;
  renodeSession=undefined;
  renodeClosing=session.close().catch(()=>{});
}
window.addEventListener('pagehide',closeRenode);

function onButton(partId,durationMs=80) {
  if(renodeSession&&running) {
    renodeSession.pulse(partId,durationMs);
  } else if(projectBoard(project).renode&&!canRunStm32Interactively(project)) {
    f407Stimulus={type:'button',partId,atMs:5,durationMs:Math.min(100,durationMs)};
    updateNotice('运行时将在 5 ms 对所选按钮施加 '+f407Stimulus.durationMs+' ms 脉冲。');
  } else if (running) worker.postMessage({type:'button',runId,partId,durationMs});
  else updateNotice('运行仿真后可按下虚拟按钮。');
}

function renderScenario() {
  const board=circuitBoard(project);
  $('net-search').value='';
  setWorkspaceView(false);
  $('scenario').value='';
  $('model-pin-info').textContent='GPIO 最高 '+board.gpioVoltage+' V。X 表示电平未定义或该引脚没有测量结果。';
  $('import-firmware').textContent=board.firmwareFormat==='elf'?'载入 Arm ELF':'载入 INO / HEX';
  $('firmware-file').accept=board.firmwareFormat==='elf'?'.elf':'.ino,.hex';
  $('firmware-language').textContent=board.firmwareFormat==='elf'?'C / Arm ELF':'Arduino C++';
  $('source-code').value=project.source;
  $('scenario-detail').textContent=scenarios[project.scenario].detail;
  renderParts();
  pickingReport=undefined;
  $('export-picking').hidden=true;
  $('picking-details').hidden=true;
  $('picking-summary').textContent='';
  $('run-scale-bench').hidden=!(scene&&project.breadboard==='full'&&project.parts.length===100&&project.wires.length===200);
  $('reading-pin').replaceChildren(...board.pins.map(pin=>new Option(pin,pin)));
  $('reading-pin').value=board.defaultTraces[1];
  traceIds.forEach((id,index)=>{
    $(id).replaceChildren(...board.pins.map(pin=>new Option(pin,pin)));
    $(id).value=board.defaultTraces[index];
  });
  $('probe').replaceChildren(...Object.keys(anchorsFor(board)).map(pickerOption));
  $('probe').value=board.defaultProbe;
  selectProbe();
  scene?.setBoard(board);
  scene?.resetDisplay();
  updateWires();
  workbench?.updateBuild(project.source,buildLog);
}

function renderParts() {
  environment.changed();
  $('servo-readings').replaceChildren(...project.parts.filter(part=>part.kind==='rcServo').map(part=>{
    const reading=document.createElement('div');
    reading.className='measure';
    const title=document.createElement('span');
    title.textContent='舵机 '+endpointName(part.pins[2]);
    const output=document.createElement('output');
    output.dataset.partId=part.id;
    output.value='—';
    reading.append(title,output);
    return reading;
  }));
  $('oled-displays').replaceChildren(...project.parts.filter(part=>['ssd1306','sh1106'].includes(part.kind)).map(part=>{
    const figure=document.createElement('figure');
    const caption=document.createElement('figcaption');
    caption.textContent='OLED · '+endpointName(part.pins[0]);
    const canvas=document.createElement('canvas');
    canvas.id='oled-'+part.id; canvas.width=128; canvas.height=part.kind==='sh1106'?64:32;
    canvas.setAttribute('aria-label','SSD1306 '+part.id+' 显示内容');
    figure.append(caption,canvas);
    return figure;
  }));
  $('quick-temperature').hidden=!project.parts.some(isTemperatureSensor);
  const branch=$('reading-branch');
  const previousBranch=branch.value;
  branch.replaceChildren(new Option('选择 LED',''),...project.parts.filter(part=>isLED(part.kind))
    .map(part=>new Option(partModel(part).label+' · '+endpointName(part.pins[0]),part.id)));
  if(previousBranch && [...branch.options].some(option=>option.value===previousBranch)) branch.value=previousBranch;
  else if(branch.options.length===2) branch.selectedIndex=1;
  $('controls-pots').replaceChildren();
  $('controls-buttons').replaceChildren();
  for(const {id,kind,pins,value} of project.parts) {
    if(kind==='button') {
      const control=document.createElement('button');
      control.className='stimulus';
      control.dataset.location=endpointName(pins[0]);
      control.textContent='按下按钮 '+control.dataset.location;
      control.disabled=!running;
      const duration=document.createElement('input');
      duration.type='number';duration.min='1';duration.max=projectBoard(project).renode?'100':'1000';duration.step='1';duration.value='80';duration.required=true;
      duration.setAttribute('aria-label','按钮 '+endpointName(pins[0])+' 脉冲时长（ms）');
      const row=document.createElement('div');
      row.className='button-stimulus';
      const units=document.createElement('small');
      units.textContent='ms';
      control.onclick=()=>{if(duration.reportValidity()) onButton(id,duration.valueAsNumber);};
      row.append(control,duration,units);
      $('controls-buttons').append(row);
    }
    if(kind==='pot') {
      const control=document.createElement('div');
      control.className='pot-control';
      const positionLabel=document.createElement('label');
      positionLabel.textContent='电位器 '+endpointName(pins[1])+' / %';
      const positionField=document.createElement('input');
      positionField.type='number';positionField.min='0';positionField.max='100';positionField.step='any';positionField.value=value;
      positionField.required=true;
      positionField.id='pot-'+id;
      positionLabel.htmlFor=positionField.id;
      const slide=document.createElement('input');
      slide.type='range';slide.min='0';slide.max='100';slide.step='.1';slide.value=value;
      slide.setAttribute('aria-label','调节电位器 '+endpointName(pins[1]));
      const applyPosition=position=>{
        const part=project.parts.find(part=>part.id===id);
        if(!part) return;
        part.value=position;
        slide.value=position;
        positionField.value=position;
        assemblyJournal?.record(project,'电位器调整');
        if(running||paused) worker.postMessage({type:'pot',runId,partId:id,value:position});
        persist();
      };
      slide.oninput=()=>applyPosition(slide.valueAsNumber);
      positionField.onkeydown=event=>{if(event.key==='Enter') positionField.blur();};
      positionField.onchange=()=>{
        if(positionField.reportValidity()) applyPosition(positionField.valueAsNumber);
        else positionField.value=project.parts.find(part=>part.id===id).value;
      };
      control.append(positionLabel,positionField,slide);
      $('controls-pots').append(control);
    }
  }
}

function editPart(id=null) {
  if(id&&project.breadboard==='carrier') {workbench?.setView('cat');return;}
  editPartId=id;
  const part=project.parts.find(part=>part.id===id);
  $('part-kind').disabled=Boolean(part);
  $('part-search').disabled=Boolean(part);
  $('import-part').disabled=Boolean(part);
  $('part-protocol').disabled=$('part-compatibility').disabled=Boolean(part);
  if(part) $('part-protocol').value='';
  $('place-part').textContent=part?'保存位置与参数':'添加元件';
  if(!part) { updatePlacement(true);return; }
  populatePartPicker('',part.pack?.id??part.kind);
  if(project.breadboard===freeLayoutId) {
    fillMount('part',part.mount);
    if(partModel(part).unit)$('part-value').value=part.value;
    showPlacement();
    return;
  }
  const {anchors}=circuitBoard(project).breadboard;
  $('part-direction').value=anchors[part.pins[1]][0]>anchors[part.pins[0]][0]?'1':'-1';
  updatePlacement(true);
  $('part-hole').value=part.pins[0];
  describePlacement();
  if(partModel(part).unit) $('part-value').value=part.value;
  showPlacement();
}

function showPlacement() {
  if(!$('placement').open)$('placement').show();
  workbench?.libraryOpened();
}

function fillMount(scope,mount) {
  for(const field of ['x','y','z','rotation'])$(scope+'-'+field).value=mount[field];
}
function readMount(scope,previous) {
  const value=field=>$(scope+'-'+field).valueAsNumber;
  const rotation=Number($(scope+'-rotation').value);
  const pose={x:value('x'),y:value('y'),z:value('z'),rotation};
  return mountPose(previous?.orientation&&previous.rotation===rotation?{...previous,...pose}:pose);
}

function partLibrary() {
  const embedded=new Map(project.parts.filter(part=>part.pack).map(part=>[part.pack.id,part.pack]));
  const active=project.parts.find(part=>part.id===editPartId)?.pack;
  if(active)embedded.set(active.id,active);
  return [...Object.values(catalog).map(model=>({key:model.id,model})),
    ...Array.from(new Map([...importedParts,...embedded]).values(),pack=>
      ({key:pack.id,pack,model:partModel({kind:pack.base,pack})}))];
}

function chosenPart() {
  return partLibrary().find(item=>item.key===$('part-kind').value)??{};
}

function populatePartPicker(query,preferred=$('part-kind').value) {
  const key=query.trim().toLowerCase();
  const protocol=$('part-protocol').value;
  const board=projectBoard(project);
  const parts=partLibrary().filter(({key:id,model})=>(
    (!$('part-compatibility').value||supportsPart(board,model)||editPartId)&&
    (!protocol||protocol===model.protocol)&&
    [id,model.label,model.protocol,model.keywords].join(' ').toLowerCase().includes(key)&&
    (!editPartId||id===preferred)));
  $('part-kind').replaceChildren(...parts.map(({key,model,pack})=>
    new Option(model.label+(pack?' · 导入':'')+(supportsPart(board,model)?'':' · 本板不可用'),key)));
  if(parts.some(item=>item.key===preferred)) $('part-kind').value=preferred;
  else if(!key) {
    const first=parts.find(({model})=>supportsPart(board,model));
    if(first) $('part-kind').value=first.key;
  }
  $('part-match-status').textContent=parts.length+' 个型号 · '+
    parts.filter(({model})=>supportsPart(board,model)).length+' 个可在 '+board.shortName+' 装配';
  updatePlacement(true);
}

function updatePlacement(resetValue=false) {
  const previous=$('part-hole').value;
  const {model,pack}=chosenPart();
  const kind=model?.id;
  const direction=Number($('part-direction').value);
  $('part-error').hidden=true;
  const board=circuitBoard(project);
  const layout=board.breadboard;
  const compatible=model&&supportsPart(board,model);
  const free=Boolean(layout.unmounted);
  $('part-mount').hidden=!free;
  $('breadboard-placement').hidden=free;
  const occupied=new Set([...project.parts.filter(part=>part.id!==editPartId).flatMap(part=>part.pins),
    ...project.wires.flatMap(wire=>[wire.a,wire.b])]);
  const valid=compatible&&!free?Object.keys(layout.anchors).filter(socket=>{
    try { return partFootprint(kind,socket,direction,layout,pack).every(pin=>!occupied.has(pin)); }
    catch { return false; }
  }):[];
  $('place-part').disabled=free?!compatible:!valid.length;
  $('part-hole').disabled=$('part-direction').disabled=!compatible;
  $('part-spec').hidden=$('part-pins').hidden=!model;
  $('export-part-pack').hidden=!pack;
  $('part-selected').textContent=model?.label??'选择器件';
  $('part-pins').textContent=model?'引脚 '+model.pins.join(' · '):'';
  if(model) {
    const supported=Object.values(boards).filter(candidate=>supportsPart(candidate,model)).map(candidate=>candidate.shortName);
    $('part-spec').textContent=[model.protocol,model.layout?.startsWith('dip')?'DIP-'+model.pins.length:model.pins.length+' 脚',
      '可装配 '+supported.join(' / '),model.fidelity].join(' · ');
    $('part-spec').dataset.compatible=String(compatible);
  }
  $('part-hole').replaceChildren(...valid.map(socket=>new Option(endpointName(socket),socket)));
  if(valid.includes(previous)) $('part-hole').value=previous;
  describePlacement();
  if(!compatible) { $('part-value-row').hidden=true; return; }
  $('part-value-row').hidden=!model.unit;
  if(model.unit) {
    $('part-value-label').textContent=(model.parameter??(kind==='pot'?'初始滑端':'标称值'))+' ('+model.unit+')';
    const field=$('part-value');
    field.min=model.min;field.max=model.max;field.step=model.step??'any';
    if(resetValue || !field.value) field.value=model.value;
  }
}

function describePlacement() {
  const {model,pack}=chosenPart();
  const socket=$('part-hole').value;
  const board=circuitBoard(project);
  if(!model) { $('part-help').textContent='没有匹配的型号。请调整关键词或接口筛选。'; return; }
  if(!supportsPart(board,model)) {
    $('part-help').textContent=board.shortName+' 尚未提供此型号的兼容模型。可在新建工程时选择目录列出的板型。';
    return;
  }
  if(board.breadboard.unmounted) {
    $('part-help').textContent='按毫米放置器件。接线时可直接选择 '+model.pins.join('、')+' 端子。';
    return;
  }
  if(!socket) { $('part-help').textContent='当前方向没有足够的连续空孔。请换方向或腾出孔位。'; return; }
  const pins=partFootprint(model.id,socket,Number($('part-direction').value),board.breadboard,pack);
  const ends=new Set([...project.parts.filter(part=>part.id!==editPartId).flatMap(part=>part.pins),
    ...project.wires.flatMap(wire=>[wire.a,wire.b])]);
  const node=topology(project.wires,false,project.scenario,project.parts,board);
  $('part-help').textContent=pins.map((pin,index)=>{
    const connected=Object.keys(board.anchors).filter(end=>node(end)===node(pin));
    const detail=ends.has(pin)?'（被占用）':connected.length?'（'+connected.join(' / ')+'）':'';
    return model.pins[index]+' → '+endpointName(pin)+detail;
  }).join(' · ');
}

function endpointLabel(name) {
  if(name.startsWith('BB:'))return '面包板 '+endpointName(name);
  const terminal=partTerminalPattern.exec(name);
  if(terminal) {
    const index=project.parts.findIndex(part=>part.id===terminal[1]);
    if(index!==-1) {
      const model=partModel(project.parts[index]);
      return (index+1)+' · '+model.label+' '+model.pins[Number(terminal[2])-1];
    }
  }
  return projectBoard(project).shortName+' '+name;
}
const pickerOption = name => new Option(endpointLabel(name),name);

function updateWires() {
  const board=circuitBoard(project);
  if(board.breadboard.unmounted) {
    scene?.setBoard(board);
    const probe=$('probe');
    const selected=probe.value;
    const endpoints=Object.keys(anchorsFor(board));
    if(endpoints.length!==probe.options.length||endpoints.some((pin,index)=>pin!==probe.options[index].value)) {
      probe.replaceChildren(...endpoints.map(pickerOption));
      probe.value=endpoints.includes(selected)?selected:board.defaultProbe;
    }
  }
  if(netlist?.wires!==project.wires||netlist?.parts!==project.parts||netlist?.boardMount!==project.boardMount||
    netlist?.mechanical!==project.mechanical) {
    netlist={wires:project.wires,parts:project.parts,boardMount:project.boardMount,mechanical:project.mechanical,content:electricalNetlist(project)};
    renderNet();
  }
  $('wire-controls').hidden=!draft;
  $('wire-empty').hidden=Boolean(draft);
  $('remove-wire').hidden=!draft?.id;
  $('cancel-wire').hidden=!draft;
  $('undo').disabled=!undo.length;
  $('redo').disabled=!redo.length;
  $('pick-from').setAttribute('aria-pressed',String(pickTarget==='a'));
  $('pick-to').setAttribute('aria-pressed',String(pickTarget==='b'));
  $('pick-probe').setAttribute('aria-pressed',String(probePick));
  $('focus-selection').disabled=!scene || !(draft?.a || draft?.b || editPartId || probePick || projectedSelection);
  $('scene-hint').textContent=probePick?'点选要探测的针脚或孔位 · Esc 取消':draft
    ? (pickTarget==='a' ? '点选起点' : '点选终点')+'，或用右侧端点列表'
    : cameraView!=='orbit'?'拖动平移 · 滚轮缩放':'拖动旋转 · 右键平移 · 滚轮缩放';
  if (draft) {
    const unavailable=new Set(board.breadboard.unmounted?[]:occupiedHoles(project.scenario,project.parts));
    if(!board.breadboard.unmounted)for(const wire of project.wires.filter(wire=>wire.id!==draft.id)) {
      unavailable.add(wire.a); unavailable.add(wire.b);
    }
    for (const [id, end, other] of [['from','a','b'], ['to','b','a']]) {
      const control=$(id);
      control.replaceChildren(new Option('选择端点',''),
        ...Object.keys(anchorsFor(board)).filter(name=>!unavailable.has(name)&&name!==draft[other]).map(pickerOption));
      control.value=draft[end] ?? '';
    }
    $('lift').value=draft.lift;
    $('wire-color').value=draft.color;
    $('apply-wire').disabled=!draft.a||!draft.b;
  }
  const preview=draft?.a&&draft?.b ? [
    ...project.wires.filter(wire=>wire.id!==draft.id),
    {...draft,id:draft.id??'preview'},
  ] : project.wires;
  scene?.update(preview,project.scenario,Boolean(draft)||probePick,
    probePick ? [$('probe').value] : draft ? [draft.a,draft.b] : project.parts.find(part=>part.id===editPartId)?.pins??[],
    draft ? draft.id??'preview' : null,project.parts,probePick);
  if(lastReading)scene?.state(lastReading);
  refreshSpatialTools();
  workbench?.sync(project,netlist.content,{historical:Boolean(historical)});
  mechanicalPanel?.sync(project,board,{historical:Boolean(historical),scene:Boolean(scene)});
  if(workbench&&!draft&&!probePick) markSelection(projectedSelection,
    projectedSelection&&netlist.content.nets.find(net=>net.id===projectedSelection.id||net.endpoints.includes(projectedSelection.id)));
}

function selectWire(id) {
  if(historical)return;
  probePick=false;
  const selected=project.wires.find(wire=>wire.id===id);
  draft=selected ? {...selected} : { a:'',b:'',color:'#db7850',lift:14 };
  pickTarget=selected ? 'b' : 'a';
  updateNotice();
  editPart();
  updateWires();
  if(workbench) {
    if(selected)workbench.selectObject('wire',selected.id);
    else workbench.setInspect('properties');
  }
  if(window.matchMedia('(min-width: 851px)').matches) $('wire-controls').scrollIntoView({block:'nearest'});
}

function pick(name,id) {
  if(probePick && name) {
    probePick=false;
    $('probe').value=name;
    selectProbe();
    updateWires();
    return;
  }
  if (!name && id && id!=='preview') return historical?workbench?.selectObject('wire',id):selectWire(id);
  if (!name) return;
  if(workbench&&$('placement').open&&name.startsWith('BB:')) {
    const eligible=[...$('part-hole').options].some(option=>option.value===name);
    if(!eligible)return updateNotice('孔位 '+endpointName(name)+' 不适用于当前器件和方向。');
    $('part-hole').value=name;
    describePlacement();
    return;
  }
  if(!draft)return workbench.selectObject('pin',name);
  const used=project.breadboard!==freeLayoutId&&project.wires.some(wire=>wire.id!==draft.id&&(wire.a===name||wire.b===name));
  if (used) return updateNotice('端点 '+name+' 已被其他跳线占用。');
  if (name===draft[pickTarget==='a'?'b':'a']) return;
  draft[pickTarget]=name;
  if (pickTarget==='a') pickTarget='b';
  updateWires();
}

function connectSchematic(terminal) {
  if(historical||!draft)return;
  const other=draft[pickTarget==='a'?'b':'a'];
  try {
    const physical=physicalTerminal(project,terminal,other,draft.id);
    pick(physical);
    updateNotice(draft.a&&draft.b?'端点 '+endpointName(draft.a)+' → '+endpointName(draft.b)+'，请确认接线。':
      '起点 '+endpointName(physical)+'，请选择终点。');
  } catch(error) {
    updateNotice(error.message);
  }
}

function commit(wires,parts=project.parts,boardMount=project.boardMount,catMounts=project.catMounts,nextMechanical=project.mechanical,placementOnly=false) {
  if(historical)return '历史快照为只读。';
  let mechanical=nextMechanical;
  try {
    if(mechanical!==project.mechanical||parts!==project.parts&&mechanical)mechanical=normalizeMechanical(mechanical,parts);
    const board=circuitBoard({...project,parts,boardMount,mechanical});
    validateWires(wires,project.scenario,parts,board);
    const conflict=findSupplyConflict(wires,project.scenario,parts,board);
    if (conflict) throw new Error(conflict);
  } catch (error) {
    updateNotice(error.message);
    return error.message;
  }
  const wasRunning=running||paused;
  const mechanicalEdit=nextMechanical!==project.mechanical;
  const previewOnly=placementOnly||(catMounts!==project.catMounts||mechanicalEdit)&&wires===project.wires&&parts===project.parts&&boardMount===project.boardMount;
  const sensorIds=new Set(parts.filter(isTemperatureSensor).map(part=>part.id));
  const overrides=Object.entries(project.environment.overrides);
  const removedOverrides=Object.fromEntries(overrides.filter(([id])=>!sensorIds.has(id)));
  redo=[];
  undo.push({wires:project.wires,parts:structuredClone(project.parts),boardMount:project.boardMount,
    catMounts:project.catMounts,mechanical:project.mechanical,overrides:removedOverrides,placementOnly:previewOnly});
  if (undo.length>50) undo.shift();
  project.wires=wires;
  project.parts=parts;
  if(boardMount)project.boardMount=boardMount;
  if(catMounts)project.catMounts=catMounts;
  else delete project.catMounts;
  if(mechanical)project.mechanical=mechanical;
  else delete project.mechanical;
  project.environment.overrides=Object.fromEntries(overrides.filter(([id])=>sensorIds.has(id)));
  assemblyJournal.record(project,placementOnly?'三维位姿或关节':mechanicalEdit?'机械装配编辑':previewOnly?'CAT 装配基准':'装配编辑');
  draft=null;
  if(previewOnly)tickUI();
  else stop();
  persist();
  editPart();
  if(!previewOnly)renderParts();
  updateWires();
  workbench?.log('装配编辑',parts.length+' 件 / '+wires.length+' 根线');
  updateNotice(previewOnly?'装配已保存。':wasRunning?'装配已修改。请重新运行仿真。':'装配已保存。');
}

function changeProject(value,{history=undefined}={}) {
  if($('assembly-pack-dialog').open)$('assembly-pack-dialog').close();
  benchmarkAbort?.abort();
  repairRequest?.abort();
  stop();
  historical=history;
  projectedSelection=undefined;
  spatialBody=undefined;spatialMode='select';
  value.id??=crypto.randomUUID();
  value.name??=scenarios[value.scenario].name;
  project=value;
  assemblyJournal=createAssemblyJournal(project);
  $('source-code').readOnly=Boolean(history);
  $('environment-pane').inert=$('quick-temperature').inert=$('controls-buttons').inert=$('controls-pots').inert=Boolean(history);
  f407Stimulus=undefined;
  draft=null;
  probePick=false;
  undo=[];
  redo=[];
  buildLog='';
  populatePartPicker('');
  editPart();
  updateNotice();
  renderScenario();
  tickUI();
  persist();
}

function markSelection(selection,net) {
  if(!workbench||!scene)return;
  const part=selection?.type==='part'?project.parts.find(part=>part.id===selection.id):undefined;
  const wire=selection?.type==='wire'?project.wires.find(wire=>wire.id===selection.id):undefined;
  const pins=part?.pins??(wire?[wire.a,wire.b]:net?.endpoints??(selection?.type==='pin'?[selection.id]:[]));
  const wireIds=wire?[wire.id]:net?.wires??[];
  scene.mark(pins,wireIds);
}

function chooseObject(selection,net) {
  projectedSelection=selection;
  if(selection.type!=='wire'&&draft?.id) {
    draft=null;
    updateWires();
  }
  if(net) {
    const endpoint=selection.type==='pin'?selection.id:(net.terminals.find(terminal=>!terminal.id)?.endpoint??net.id);
    if($('probe').value!==endpoint) {
      $('probe').value=endpoint;
      selectProbe();
    }
  }
  if(selection.type==='part'&&isLED(project.parts.find(part=>part.id===selection.id)?.kind)) {
    $('reading-branch').value=selection.id;
  }
  $('focus-selection').disabled=!scene||!['part','wire','net','pin','mechanical','board'].includes(selection.type);
  spatialBody=selection.type==='board'?assemblyBoard:['part','mechanical'].includes(selection.type)?selection.id:undefined;
  refreshSpatialTools();
  if(['board','part','mechanical'].includes(selection.type))mechanicalPanel?.chooseBody(selection.type==='board'?assemblyBoard:selection.id);
  markSelection(selection,net);
}

function focusObject(selection,net) {
  if(!selection||!scene)return;
  if(selection.type==='board') {scene.focusBody(assemblyBoard);return;}
  if(selection.type==='mechanical') {scene.focusBody(selection.id);return;}
  const part=project.parts.find(part=>part.id===selection.id);
  const wire=project.wires.find(wire=>wire.id===selection.id);
  const pins=part?.pins??net?.endpoints??(selection.type==='pin'?[selection.id]:[]);
  scene.focus(pins,wire?.id);
}

function inspectSnapshot(run,check) {
  if(!workbench||!run?.snapshot)return;
  const previous=historical?.previous??{project,undo,redo,assemblyJournal};
  const snapshot=structuredClone(run.snapshot);
  changeProject(snapshot,{history:{previous,run}});
  workbench.setView('assembly');
  workbench.setInspect('properties');
  const part=check?.partId&&snapshot.parts.find(part=>part.id===check.partId);
  const endpoint=check?.pin??part?.pins[0]??(check?.address===undefined?undefined:projectBoard(snapshot).i2c?.sda);
  if(part)workbench.selectObject('part',part.id,{focus:true});
  else if(endpoint)workbench.selectObject('pin',endpoint,{focus:true});
  const frame=run.samples?.findLast(sample=>sample.ms<=(check?.atMs??check?.ms??run.elapsedMs));
  if(frame)readings({...frame,current:Object.values(frame.currents??{}).reduce((total,value)=>total+(value??0),0),signals:frame.signals??{}});
  updateNotice(check?.description??'归档作业 · 历史快照');
}

function restoreSnapshot() {
  if(!historical)return;
  const {project:previous,undo:past,redo:future,assemblyJournal:journal}=historical.previous;
  changeProject(previous);
  undo=past;redo=future;
  assemblyJournal=journal;
  updateWires();
}

project=await resumeProject();
project.id??=crypto.randomUUID();
project.name??=scenarios[project.scenario].name;
assemblyJournal=createAssemblyJournal(project);
for(const [id,entry] of Object.entries(scenarios)) {
  if(id!=='blank') $('scenario').add(new Option(entry.name,id));
}
$('scenario').add(new Option('F407 · 按键中断与双 OLED','f407Mixed'));
$('scenario').add(new Option('NUCLEO-F401RE · 输入与外部负载','nucleoF401'));
try {
  for(const entry of await readModelPacks()) {
    const pack=entry.pack;
    if(pack?.format==='workbench-board') importedBoards.set(pack.id,decodeBoardPack(pack));
    else if(pack?.format==='workbench-part')importedParts.set(pack.id,decodePartPack(pack));
  }
} catch(error) { updateNotice('读取本机模型库失败：'+error.message); }
const boardLibrary=()=>{
  const packs=new Map(importedBoards);
  if(project.boardPack&&!packs.has(project.boardPack.id))packs.set(project.boardPack.id,project.boardPack);
  return [...Object.values(boards),...Array.from(packs.values(),pack=>getBoard(pack.id,pack))];
};
const boardPackFor=id=>importedBoards.get(id)??(project.boardPack?.id===id?project.boardPack:undefined);
for(const protocol of new Set(Object.values(catalog).map(part=>part.protocol))) {
  $('part-protocol').add(new Option(protocol,protocol));
}
for(const [id,layout] of Object.entries(breadboards)) $('project-breadboard').add(new Option(layout.label,id));
const freeOption=new Option(freeLayoutLabel,freeLayoutId);
$('project-breadboard').prepend(freeOption);
function showStarterLayout() {
  const layout=$('project-breadboard');
  const template=$('project-template').value;
  freeOption.disabled=template==='button';
  if(template==='button'&&layout.value===freeLayoutId)layout.value='mini';
}
$('project-template').onchange=showStarterLayout;
function showBoardCapabilities() {
  const id=$('project-board').value;
  const pack=boardPackFor(id);
  const board=getBoard(id,pack);
  const starter=$('project-template').querySelector('[value=button]');
  starter.disabled=board.cat||!supportsButtonAssembly(board);
  if(starter.disabled&&$('project-template').value==='button')$('project-template').value='blank';
  showStarterLayout();
  $('board-selected').textContent=board.name;
  $('board-capability').textContent=board.revision+' · '+board.mcu;
  const facts=[['逻辑电压',board.gpioVoltage+' V'],['虚拟时钟',board.clockHz/1e6+' MHz'],
    ['固件格式',board.firmwareFormat.toUpperCase()],
    ['当前可装配',partLibrary().filter(({model})=>supportsPart(board,model)).length+' 项']];
  $('board-facts').replaceChildren(...facts.flatMap(([label,value])=>{
    const term=document.createElement('dt'),detail=document.createElement('dd');
    term.textContent=label;detail.textContent=value;
    return [term,detail];
  }));
  $('board-capabilities').replaceChildren(...board.capabilities.map(item=>{
    const row=document.createElement('li'),label=document.createElement('span'),text=document.createElement('span');
    label.className='range-status';
    label.dataset.status=item.status;
    label.textContent={verified:'已验证',experimental:'实验',unsupported:'暂未接入'}[item.status]??item.status;
    text.textContent=item.instance+' · '+item.mode;
    row.append(label,text);
    return row;
  }));
  $('board-source').hidden=!board.source;
  $('export-board-pack').hidden=!pack;
  if(board.source) $('board-source').href=board.source;
}
function filterBoardChoices(focusSelected=false,preferred=$('project-board').value||project.board) {
  const key=$('board-search').value.trim().toLowerCase();
  const all=boardLibrary();
  $('project-board').replaceChildren(...all.map(board=>new Option(board.name,board.id)));
  $('project-board').value=all.some(board=>board.id===preferred)?preferred:defaultBoardId;
  const list=all.filter(board=>[board.name,board.mcu,board.revision,board.gpioVoltage+' V',board.firmwareFormat,
    ...board.capabilities.map(item=>item.instance+' '+item.mode)].join(' ').toLowerCase().includes(key));
  if(list.length&&!list.some(board=>board.id===$('project-board').value)) $('project-board').value=list[0].id;
  $('board-options').replaceChildren(...list.map(board=>{
    const choice=document.createElement('button'),name=document.createElement('strong'),detail=document.createElement('span');
    choice.className='board-choice';choice.type='button';
    choice.setAttribute('aria-pressed',String(board.id===$('project-board').value));
    name.textContent=board.name;
    detail.textContent=board.mcu+' · '+board.gpioVoltage+' V'+(board.packKey?' · 导入':'');
    choice.append(name,detail);
    choice.onclick=()=>{$('project-board').value=board.id;filterBoardChoices(true);};
    return choice;
  }));
  $('board-count').textContent=list.length?list.length+' 款板卡':'未找到板卡';
  $('create-project').disabled=!list.length;
  showBoardCapabilities();
  if(focusSelected) $('board-options').querySelector('[aria-pressed=true]')?.focus();
}
let pcbGeometry,pcbId;
const readModelJson=async (file,limit=200_000)=>{
  if(file.size>limit)throw new Error('模型 JSON 超过 '+Math.round(limit/1000)+' KB。');
  try { return JSON.parse((await file.text()).replace(/^\uFEFF/,'')); }
  catch { throw new Error('无法读取模型 JSON。请检查文件语法。'); }
};
let assemblyPack;
function previewAssemblyPack() {
  const offset=$('assembly-pack-offset').valueAsNumber;
  const routes=Object.fromEntries(Array.from($('assembly-pack-routes').querySelectorAll('select'),field=>[field.name,field.value]));
  const status=$('assembly-pack-result');
  try {
    const assembly=mergeAssemblyPack(project,assemblyPack,{offset,routes});
    status.dataset.error='false';
    status.textContent='可合并到当前工程。';
    $('assembly-pack-apply').disabled=false;
    return assembly;
  } catch(error) {
    status.dataset.error='true';
    status.textContent=error.message;
    $('assembly-pack-apply').disabled=true;
    return null;
  }
}
$('export-assembly-pack').onclick=()=>{
  try {
    const pack=exportAssemblyPack(project);
    download(JSON.stringify(pack,null,2),'application/json',pack.name+'.assembly.json');
  } catch(error) {updateNotice(error.message);}
};
$('import-assembly-pack').onclick=()=>{
  if(historical) {updateNotice('请先返回当前工程。');return;}
  $('assembly-pack-file').click();
};
$('assembly-pack-file').onchange=async()=>{
  const [file]=$('assembly-pack-file').files;
  $('assembly-pack-file').value='';
  if(!file)return;
  const target=project;
  try {
    const pack=decodeAssemblyPack(await readModelJson(file,2_200_000));
    if(target!==project||historical)return;
    assemblyPack=pack;
    const board=circuitBoard(project);
    $('assembly-pack-summary').textContent=pack.name+' · '+pack.parts.length+' 件器件 · '+pack.wires.length+' 根线'+
      (pack.mechanical?' · '+pack.mechanical.models.length+' 个机械零件 / '+pack.mechanical.mates.length+' 条配合':'')+' → '+board.name;
    $('assembly-pack-offset-label').textContent=pack.layout===freeLayoutId?'X 偏移 (mm)':'面包板行偏移';
    $('assembly-pack-offset').value='0';
    $('assembly-pack-routes').replaceChildren(...pack.ports.map(({pin,voltage})=>{
      const row=document.createElement('label'),field=document.createElement('select');
      row.textContent=pin+(voltage!==undefined?' · '+voltage+' V':'')+' → 目标板端';
      field.name=pin;
      field.append(new Option('请选择板端',''),
        ...Object.keys(board.anchors).map(name=>new Option(name,name)));
      if(Object.hasOwn(board.anchors,pin))field.value=pin;
      row.append(field);
      return row;
    }));
    previewAssemblyPack();
    $('assembly-pack-dialog').showModal();
  } catch(error) {updateNotice(error.message);}
};
$('assembly-pack-cancel').onclick=()=>$('assembly-pack-dialog').close();
$('assembly-pack-form').oninput=previewAssemblyPack;
$('assembly-pack-form').onsubmit=event=>{
  event.preventDefault();
  const plan=previewAssemblyPack();
  if(plan&&!commit(plan.wires,plan.parts,project.boardMount,project.catMounts,plan.mechanical)) {
    $('assembly-pack-dialog').close();
    updateNotice('已导入 '+assemblyPack.name+'。可在装配视图检查或一次撤销。');
    workbench.setView('assembly');
  }
};
async function useBoardPack(pack) {
  await saveModelPack(pack);
  importedBoards.set(pack.id,pack);
  $('board-search').value='';
  $('board-import-status').textContent='已导入 '+pack.name+'，现在可以创建工程。';
  filterBoardChoices(false,pack.id);
  $('board-options').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}
$('import-board').onclick=()=>$('board-file').click();
$('export-board-pack').onclick=()=>{
  const pack=boardPackFor($('project-board').value);
  if(pack)download(JSON.stringify(pack,null,2),'application/json',pack.id.slice(7)+'.board.json');
};
$('board-file').onchange=async()=>{
  const [file]=$('board-file').files;
  $('board-file').value='';
  if(!file)return;
  const status=$('board-import-status');
  try {
    if(!file.name.toLowerCase().endsWith('.kicad_pcb')) {
      await useBoardPack(decodeBoardPack(await readModelJson(file)));
      return;
    }
    if(file.size>2_000_000)throw new Error('KiCad 板文件须小于 2 MB。');
    pcbGeometry=readKicadBoard(await file.text());
    const stem=file.name.slice(0,-10);
    pcbId='custom:'+(stem.toLowerCase().replace(/[^a-z0-9_-]/g,'-').replace(/^[^a-z0-9]+/,'').slice(0,34)||'pcb')+
      '-'+crypto.randomUUID().slice(0,8);
    $('pcb-name').value=stem.slice(0,60);
    const current=projectBoard(project);
    const base=boardPackFor(current.id)?.base??current.id;
    $('pcb-base').value=Object.hasOwn(boards,base)?base:defaultBoardId;
    $('pcb-error').hidden=true;
    $('pcb-pad-search').value='';
    syncPcbBase();
    filterPcbPads();
    $('pcb-mapping').showModal();
  } catch(error) { status.textContent=error.message; }
};
for(const candidate of Object.values(boards))
  $('pcb-base').add(new Option(candidate.name,candidate.id));
function syncPcbBase() {
  const base=getBoard($('pcb-base').value);
  $('pcb-pin-map').value=suggestPadMap(pcbGeometry,base.id);
  $('pcb-pin-help').textContent='每行写一个映射，例如 D2=J1.2。至少映射 '+base.ground+' 和一个 GPIO。';
}
function filterPcbPads() {
  const key=$('pcb-pad-search').value.trim().toLowerCase();
  const matched=pcbGeometry.pads.filter(({key:ref,net})=>(ref+' '+net).toLowerCase().includes(key));
  $('pcb-pad-list').replaceChildren(...matched.slice(0,100).map(pad=>{
    const row=document.createElement('li');
    for(const [tag,value] of [['strong',pad.key],['span',pad.net||'—'],['span',pad.point.map(item=>item.toFixed(2)).join(', ')]]) {
      const cell=document.createElement(tag);cell.textContent=value;row.append(cell);
    }
    return row;
  }));
  $('pcb-pad-count').textContent=matched.length+' 个焊盘'+(matched.length>100?'，可继续搜索缩小范围':'');
}
$('pcb-base').onchange=syncPcbBase;
$('pcb-pin-map').oninput=()=>$('pcb-error').hidden=true;
$('pcb-pad-search').oninput=filterPcbPads;
$('pcb-cancel').onclick=()=>$('pcb-mapping').close();
$('pcb-form').onsubmit=async event=>{
  event.preventDefault();
  const submit=$('pcb-accept');
  submit.disabled=true;
  try {
    const pack=mapKicadBoard(pcbGeometry,{id:pcbId,name:$('pcb-name').value,revision:$('pcb-revision').value,
      base:$('pcb-base').value,mapping:$('pcb-pin-map').value,connectCopper:$('pcb-copper').checked});
    await useBoardPack(pack);
    $('pcb-mapping').close();
  } catch(error) { $('pcb-error').textContent=error.message;$('pcb-error').hidden=false; }
  finally { submit.disabled=false; }
};
$('board-search').oninput=()=>filterBoardChoices();
$('new-project').onclick=()=>{
  $('project-name').value='';
  $('project-board').value=project.board;
  $('project-breadboard').value=freeLayoutId;
  $('project-template').value='blank';
  $('board-search').value='';
  $('board-import-status').textContent='';
  filterBoardChoices();
  $('project-dialog').returnValue='';
  $('project-dialog').showModal();
};
$('project-dialog').onclose=()=>{
  if($('project-dialog').returnValue==='create') {
    const name=$('project-name').value.trim()||'未命名工程';
    const board=$('project-board').value;
    const breadboard=$('project-breadboard').value;
    const boardPack=boardPackFor(board);
    const source=armStarters[boardPack?.base??board];
    try {
      const blank={version:6,board,boardPack,breadboard,scenario:'blank',wires:[],parts:[],
        source:source??sources.blank,firmware:null};
      const kind=$('project-template').value;
      const template=kind==='button'?buttonAssembly(blank,source??buttonSource):validProject(blank);
      changeProject({...template,name});
      if(breadboard===freeLayoutId)workbench.setModule('hardware');
    } catch(error) { updateNotice(error.message); }
  }
};
$('open-local-project').onclick=async()=>{
  try {
    await persist();
    const saved=await savedProjects();
    $('saved-projects').replaceChildren(...saved.map(entry=>{
    const button=document.createElement('button');
    button.className='outline';
    button.textContent=entry.name+' · '+projectBoard(entry).shortName;
    button.onclick=async()=>{
      try {
        const restored=validProject(await readProject(entry.id));
        $('workspace-dialog').close();
        changeProject(restored);
      } catch(error) { $('workspace-dialog').close();updateNotice(error.message); }
    };
    return button;
    }));
    if(!$('workspace-dialog').open)$('workspace-dialog').show();
  } catch(error) {updateNotice('无法打开本机工程：'+error.message);}
};
for(const id of ['reading-pin','reading-branch']) $(id).onchange=()=>{if(lastReading) readings(lastReading);};
results=setupResults({getProject:()=>historical?.previous.project??project,openSnapshot:(snapshot,endpoint)=>{
  changeProject(snapshot);
  if(!endpoint) return;
  $('probe').value=endpoint;
  selectProbe();
  const network=$('network-summary').closest('details');
  if(network) network.open=true;
  scene?.focus(inspectedNet?.endpoints);
},download,saveCurrent:archiveCurrent,notice:updateNotice,openPanel:id=>workbench?.openResults(id),
onSelect:id=>workbench?.jobSelected(id)});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&liveJob) archiveCurrent();
});
environment=setupEnvironment({getProject:()=>project,active:()=>running||paused,persist:()=>persist({environmentEdit:true}),download,
  send:(type,data)=>worker.postMessage({type,runId,...data})});
$('open-environment').onclick=()=>{
  workbench.setView('environment');
  $('environment-mode').scrollIntoView({block:'nearest'});
  if(!$('environment-mode').disabled) $('environment-mode').focus({preventScroll:true});
};

traceIds.forEach(id=>{
  $(id).onchange=()=>{
    edges=[];
    $('export-vcd').disabled=true;
    if(running||paused) worker.postMessage({type:'trace',runId,pins:tracePins()});
    renderTrace();
  };
});
function selectProbe() {
  const name=$('probe').value;
  $('probe-node').textContent=endpointLabel(name);
  $('probe-voltage').textContent='—';
  renderNet();
  if(running||paused) worker.postMessage({type:'probe',runId,name});
}
function renderNet() {
  inspectedNet=netlist?.content.nets.find(net=>net.endpoints.includes($('probe').value));
  const terminals=inspectedNet?.terminals??[];
  $('network-summary').textContent=inspectedNet?['网络 '+inspectedNet.id,terminals.length+' 个引脚',inspectedNet.wires.length+' 根跳线','开关释放'].join(' · '):'选择一个测点。';
  $('network-terminals').replaceChildren(...terminals.map(({component,id,signal,endpoint})=>{
    const item=document.createElement('li');
    item.textContent=component+' '+signal+' · '+endpointName(endpoint)+(id?' · '+id:'');
    return item;
  }));
  $('focus-net').disabled=!scene||!inspectedNet;
  renderNetworkBrowser();
}
function renderNetworkBrowser() {
  if($('network-browser').hidden||!netlist) return;
  const search=$('net-search').value.trim().toLowerCase();
  const nets=netlist.content.nets;
  if(visibleNetworkList?.nets!==nets||visibleNetworkList.search!==search) {
    visibleNetworkList={nets,search};
    const rows=nets.filter(net=>(net.terminals.length||net.wires.length)&&
      [net.id,...net.terminals.map(item=>[item.component,item.signal,item.id,item.endpoint,
        (item.id??item.component)+'.'+item.signal].join(' '))]
        .join(' ').toLowerCase().includes(search));
    $('net-search-count').textContent=rows.length+' 个网络';
    $('net-rows').replaceChildren(...rows.map(net=>{
      const row=document.createElement('button');
      row.className='net-row';
      row.dataset.network=net.id;
      const label=document.createElement('strong');
      label.textContent=net.terminals.find(terminal=>!terminal.id)?.signal??endpointName(net.id);
      const description=document.createElement('span');
      description.textContent=net.terminals.map(({component,id,signal,endpoint})=>
        (id??component)+'.'+signal+' / '+endpointName(endpoint)).join(' · ')||net.wires.length+' 根跳线';
      row.append(label,description);
      row.onclick=()=>{
        $('probe').value=net.id;
        selectProbe();
        $('network-summary').closest('details').open=true;
      };
      return row;
    }));
  }
  for(const row of $('net-rows').children)
    row.setAttribute('aria-pressed',String(row.dataset.network===inspectedNet?.id));
}
function setWorkspaceView(networks) {
  workbench.setView(networks?'networks':'assembly');
}
$('net-search').oninput=renderNetworkBrowser;
$('focus-net').onclick=()=>{
  setWorkspaceView(false);
  requestAnimationFrame(()=>scene?.focus(inspectedNet?.endpoints));
};
$('export-netlist').onclick=()=>download(JSON.stringify(netlist.content,null,2),'application/json','assembly-netlist.json');
$('probe').onchange=selectProbe;
$('pick-probe').onclick=()=>{
  setWorkspaceView(false);
  if(!scene) return updateNotice('浏览器未启用 3D，请用电压探针下拉框。');
  probePick=!probePick;
  if(probePick) draft=null;
  updateWires();
};
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&scene?.cancelTransform())return;
  if(event.key==='Escape'&&mechanicalPanel?.cancelPick())return;
  if(event.key==='Escape' && (probePick || draft || editPartId)) {
    probePick=false;
    draft=null;
    editPart();
    updateWires();
    return;
  }
  if(event.repeat||event.altKey||event.target.closest('input,select,textarea,button,a,[contenteditable]')) return;
  if(event.ctrlKey||event.metaKey) {
    if(document.querySelector('dialog[open]')) return;
    const key=event.key.toLowerCase();
    const history=key==='z'?(event.shiftKey?'redo':'undo'):key==='y'?'redo':null;
    if(history) {event.preventDefault();$(history).click();}
    return;
  }
  const action={ '1':'perspective','2':'top',f:'fit-view',z:'focus-selection',w:'spatial-move',e:'spatial-rotate',m:'spatial-mate' }[event.key.toLowerCase()];
  if(['spatial-move','spatial-rotate','spatial-mate'].includes(action)&&($('spatial-tools').hidden||$('viewport').hidden))return;
  if(action) { event.preventDefault();$(action).click(); }
});
$('trace-span').onchange=renderTrace;
$('export-vcd').disabled=true;
$('export-vcd').onclick=()=>download(buildVcd(tracePins(),edges),'text/plain','uno-logic.vcd');
$('bus-errors').onchange=renderBus;
$('bus-download').onclick=()=>download(JSON.stringify({version:1,transport:'avr-twi-transaction',totalEvents:busEventCount,
  events:busEvents},null,2),'application/json','uno-i2c.json');
$('spi-download').onclick=()=>download(JSON.stringify({version:1,transport:'avr-spi-selected-bytes',events:spiEvents},null,2),
  'application/json','uno-spi.json');

workbench=setupWorkbench({
  download,renderNetwork:renderNetworkBrowser,renderEnvironment:()=>environment.chart(),renderDock,
  renderCat:()=>catPanel?.show(),
  showMechanical:visible=>mechanicalPanel?.visibility(visible),
  editMate:id=>mechanicalPanel?.chooseMate(id),
  setFilter:type=>scene?.filter(type),camera:setCameraView,
  transparent:active=>scene?.transparent(active),colorWires:colors=>scene?.colorWires(colors),
  isolate:(net,selection)=>scene?.isolate(net?.wires??(selection?.type==='wire'?[selection.id]:[])),
  selected:chooseObject,focus:focusObject,wiring:()=>Boolean(draft),connectSchematic,editWire:id=>{
    if(historical)workbench.selectObject('wire',id);
    else selectWire(id);
  },editPart:id=>{draft=null;probePick=false;editPart(id);updateWires();},
  removePart:id=>{
    const terminals=new Set(project.parts.find(part=>part.id===id)?.pins);
    const wires=project.breadboard===freeLayoutId||project.breadboard==='carrier'?
      project.wires.filter(wire=>!terminals.has(wire.a)&&!terminals.has(wire.b)):project.wires;
    const mechanical=project.mechanical&&removeMechanicalBody(project.mechanical,id);
    return commit(wires,project.parts.filter(part=>part.id!==id),project.boardMount,project.catMounts,mechanical);
  },
  editBoardMount:()=>{
    if(historical||project.breadboard!==freeLayoutId)return;
    if(project.mechanical?.ground.includes(assemblyBoard)||project.mechanical?.mates.some(mate=>mate.child===assemblyBoard&&!mate.suppressed))
      return updateNotice('主板位置受机械配合控制。先在「配合」中调整关系。');
    fillMount('board',project.boardMount??defaultMount);
    $('board-mount-dialog').returnValue='';
    $('board-mount-dialog').showModal();
  },
  live:()=>liveJob,compareId:()=>$('job-b').value,jobPin:()=>$('job-pin').value,jobPart:()=>$('job-part').value,
  openResults:results.open,inspectCheck:inspectSnapshot,restoreSnapshot,
  exportAssemblyJournal() {
    if(!assemblyJournal.length)return updateNotice('本次工程尚无可回放的装配修改。');
    download(JSON.stringify(assemblyJournal.export(),null,2),'application/json','workbench-assembly-log.json');
  },
});
function applySpatialEdit({id,pose,drive,mate}) {
  if(historical||project.breadboard!==freeLayoutId)return;
  const state=project.mechanical;
  try {
    if(mate) {
      const selected=state?.mates.find(item=>item.id===mate&&item.child===id&&!item.suppressed);
      if(!selected||drive===selected.drive)return;
      return commit(project.wires,project.parts,project.boardMount,project.catMounts,
        {...state,mates:state.mates.map(item=>item===selected?{...item,drive}:item)},true);
    }
    if(state?.ground.includes(id)||state?.mates.some(item=>item.child===id&&!item.suppressed&&!isStandardMate(item.type))||
      circuitBoard(project).poses?.dofs.get(id)===0)
      return '位置受配合控制。请先设为浮动或停用配合。';
    const mount=mountPose(pose);
    const model=state?.models.find(item=>item.id===id);
    if(model)return commit(project.wires,project.parts,project.boardMount,project.catMounts,
      {...state,models:state.models.map(item=>item===model?{...item,mount}:item)},true);
    if(id===assemblyBoard)return commit(project.wires,project.parts,mount,project.catMounts,state,true);
    if(project.parts.some(item=>item.id===id))return commit(project.wires,
      project.parts.map(item=>item.id===id?{...item,mount}:item),project.boardMount,project.catMounts,state,true);
  } catch(error) {return error.message;}
}
function refreshSpatialTools() {
  const available=Boolean(scene&&project?.breadboard===freeLayoutId&&!historical);
  $('spatial-tools').hidden=!available;
  for(const [id,mode] of [['spatial-select','select'],['spatial-move','translate'],['spatial-rotate','rotate']])
    $(id).setAttribute('aria-pressed',String(mode===spatialMode));
  $('spatial-space').textContent=spatialSpace==='local'?'局部轴':'世界轴';
  $('spatial-snap').setAttribute('aria-pressed',String(spatialSnap));
  $('spatial-grid').setAttribute('aria-pressed',String(spatialGrid));
  $('spatial-bottom').setAttribute('aria-pressed',String(cameraView==='bottom'));
  const id=spatialBody??(!projectedSelection?assemblyBoard:undefined);
  scene?.configureTransform(available&&spatialMode!=='select'&&id?{id,mode:spatialMode,space:spatialSpace,snap:spatialSnap}:undefined);
  if(!available||spatialMode==='select')$('spatial-read').hidden=true;
  else if(!id) {
    $('spatial-read').value='点击一个板卡或零件';
    $('spatial-read').hidden=false;
  }
}
function setSpatialMode(mode) {
  if(project.breadboard!==freeLayoutId||historical)return;
  scene?.cancelTransform();
  spatialMode=mode;
  if(mode!=='select'&&(draft||probePick)) {draft=null;probePick=false;updateWires();}
  else refreshSpatialTools();
}
$('spatial-select').onclick=()=>setSpatialMode('select');
$('spatial-move').onclick=()=>setSpatialMode('translate');
$('spatial-rotate').onclick=()=>setSpatialMode('rotate');
$('spatial-mate').onclick=()=>{
  if(project.breadboard!==freeLayoutId||historical)return;
  workbench.setView('assembly');
  workbench.setInspect('mechanical');
  mechanicalPanel.createMate();
};
$('spatial-space').onclick=()=>{spatialSpace=spatialSpace==='world'?'local':'world';refreshSpatialTools();};
$('spatial-snap').onclick=()=>{spatialSnap=!spatialSnap;refreshSpatialTools();};
$('spatial-grid').onclick=()=>{spatialGrid=!spatialGrid;scene?.grid(spatialGrid);refreshSpatialTools();};
$('spatial-bottom').onclick=()=>setCameraView(cameraView==='bottom'?'orbit':'bottom');
mechanicalPanel=setupMechanicalPanel($('mechanical-panel'),{
  commit:mechanical=>commit(project.wires,project.parts,project.boardMount,project.catMounts,mechanical),
  move:(id,pose)=>applySpatialEdit({id,pose}),
  selected:id=>{
    spatialBody=id;
    refreshSpatialTools();
  },
  added:id=>{
    workbench.selectObject('mechanical',id);
    setSpatialMode('translate');
  },
  duplicate(id) {
    const original=project.parts.find(part=>part.id===id);
    if(!original||historical)return;
    const part=makeFreePart(crypto.randomUUID(),original.kind,nextPartMount(circuitBoard(project),project.parts),original.pack);
    if(original.value!==undefined)part.value=original.value;
    if(!commit(project.wires,[...project.parts,part])) {
      workbench.selectObject('part',part.id);
      scene?.fit();
      setSpatialMode('translate');
    }
  },
  pickMode(active) {
    if(active&&(draft||probePick)) {draft=null;probePick=false;updateWires();}
    scene?.setDatumMode(active);
    if(active)updateNotice('在 3D 视图点击零件表面。Esc 取消。');
  },
  preview:(datums,pose)=>scene?.showDatums(datums,pose),focus:id=>scene?.focusBody(id),fit:()=>scene?.fit(),
  isolate:ids=>scene?.isolateBodies(ids),
});
catPanel=setupCatPanel($('cat-view'),{
  build:()=>$('compile').click(),run:()=>$('run').click(),
  step:()=>$('step-simulation').click(),
  send:(port,bytes)=>renodeSession?.submitCat(port,bytes)??false,
  download,
  calibrate:(id,values)=>{
    if(project.breadboard!=='carrier'||historical)return;
    const proposed={...project.catMounts};
    if(values)proposed[id]=values;
    else delete proposed[id];
    const mounts=normalizeCatMounts(proposed);
    if(JSON.stringify(mounts)!==JSON.stringify(project.catMounts))
      commit(project.wires,project.parts,project.boardMount,mounts??null);
  },
  saveFirmware:extension=>{
    const firmware=activeFirmware();
    if(!firmware?.elf)return;
    try {
      const bytes=Uint8Array.from(atob(firmware.elf),char=>char.charCodeAt(0));
      download(extension==='hex'?catFlashHex(bytes):bytes,
        extension==='hex'?'text/plain':'application/octet-stream','CAT-v11.'+extension);
    } catch(error) {updateNotice(error.message);}
  },
  rewire:({id,enabled,voiceRoute,switchOn})=>{
    if(project.breadboard!=='carrier'||historical)return;
    if(switchOn!==undefined) {
      commit([...project.wires.filter(wire=>wire.id!==catSwitch.id),...(switchOn?[catSwitch]:[])]);
      return;
    }
    const fixture=catFixtures[id];
    const parts=project.parts.filter(part=>part.id!==id);
    const wires=project.wires.filter(wire=>!fixture.pins.some(pin=>wire.a===pin||wire.b===pin));
    if(enabled) {
      parts.push({id,kind:fixture.kind,pins:[...fixture.pins]});
      wires.push(...catHarness(id,voiceRoute));
    }
    const order=Object.keys(catFixtures);
    parts.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
    commit(wires,parts);
  },
  upgrade:()=>{
    if(historical)return;
    const rebuilt=makeCatProject(project.name+' · 原版载板');
    changeProject({...rebuilt,source:project.source,firmware:activeFirmware()});
    workbench.setView('cat');
  },
});
const editingControls='#run,#run-batch,#reset,#undo,#redo,#open-parts,#add-wire,#apply-wire,#remove-wire,#place-part,#compile,#import-firmware,#repair-thermal';
document.addEventListener('click',event=>{
  if(!historical||!event.target.closest(editingControls))return;
  event.preventDefault();event.stopImmediatePropagation();
  updateNotice('历史快照为只读。请先返回当前工程。');
},{capture:true});
try { scene=setupScene($('viewport'),pick,{
  onPart:(id,stimulus)=>{
    workbench.selectObject('part',id);
    if(stimulus&&running&&spatialMode==='select')onButton(id);
  },
  onBody:id=>workbench.selectObject(id===assemblyBoard?'board':'mechanical',id===assemblyBoard?project.board:id),
  onDatum:datum=>mechanicalPanel.acceptDatum(datum),
  onTransform:edit=>{const error=applySpatialEdit(edit);if(error)updateNotice(error);},
  onTransformRead:value=>{$('spatial-read').value=value??'';$('spatial-read').hidden=!value;},
  onAxes:points=>points.forEach(([x,y],index)=>{
    const axis=['x','y','z'][index];
    const endX=31+x*24,endY=33-y*24;
    $('axis-'+axis).setAttribute('d','M31 33L'+endX+' '+endY);
    $('label-'+axis).setAttribute('x',endX+Math.sign(x)*3-3);
    $('label-'+axis).setAttribute('y',endY-Math.sign(y)*3+3);
  }),
}); }
catch (error) {
  $('scene-error').hidden=false;
  $('scene-error').textContent='WebGL 无法启动。可以继续通过右侧端点列表接线。';
  $('top').disabled=$('perspective').disabled=$('fit-view').disabled=true;
}
renderScenario();
tickUI();
populatePartPicker('');
persist();
$('open-parts').onclick=()=>{
  editPart();
  if(project.breadboard===freeLayoutId)fillMount('part',nextPartMount(circuitBoard(project),project.parts));
  populatePartPicker($('part-search').value);
  showPlacement();
  if(workbench&&window.matchMedia('(max-width: 850px)').matches)$('placement').scrollIntoView({block:'nearest'});
  $('part-search').focus();
};
$('part-search').oninput=$('part-protocol').onchange=$('part-compatibility').onchange=()=>populatePartPicker($('part-search').value);
$('import-part').onclick=()=>$('part-file').click();
$('export-part-pack').onclick=()=>{
  const {pack}=chosenPart();
  if(pack)download(JSON.stringify(pack,null,2),'application/json',pack.id.slice(7)+'.part.json');
};
$('part-file').onchange=async()=>{
  const [file]=$('part-file').files;
  $('part-file').value='';
  if(!file)return;
  const status=$('part-import-status');
  try {
    const pack=decodePartPack(await readModelJson(file));
    await saveModelPack(pack);
    importedParts.set(pack.id,pack);
    $('part-protocol').value=$('part-compatibility').value='';
    $('part-search').value='';
    populatePartPicker('',pack.id);
    status.textContent='已导入 '+pack.name+(project.breadboard===freeLayoutId?'，请选择安装位置。':'，请选择安装孔位。');
  } catch(error) { status.textContent=error.message; }
};
$('part-kind').onchange=()=>updatePlacement(true);
$('part-direction').onchange=()=>updatePlacement();
$('part-hole').onchange=describePlacement;
$('cancel-part').onclick=()=>$('placement').close();
$('placement').onclose=()=>{editPart();updateWires();};
$('board-mount-dialog').onclose=()=>{
  if($('board-mount-dialog').returnValue!=='save'||historical||project.breadboard!==freeLayoutId)return;
  try {commit(project.wires,project.parts,readMount('board',project.boardMount));}
  catch(error) {updateNotice(error.message);}
};
$('place-part').onclick=()=>{
  const {model,pack}=chosenPart();
  try {
    const kind=model.id;
    const id=editPartId??crypto.randomUUID();
    const locked=project.mechanical?.ground.includes(id)||project.mechanical?.mates.some(mate=>mate.child===id&&!mate.suppressed);
    const previous=project.parts.find(item=>item.id===id)?.mount;
    const part=project.breadboard===freeLayoutId?makeFreePart(id,kind,locked?previous:readMount('part',previous),pack):
      {id,kind,pins:partFootprint(kind,$('part-hole').value,Number($('part-direction').value),circuitBoard(project).breadboard,pack),
        ...(pack?{pack}:{})};
    if(model.unit) part.value=$('part-value').valueAsNumber;
    const parts=editPartId?project.parts.map(current=>current.id===editPartId?part:current):[...project.parts,part];
    const error=commit(project.wires,parts);
    if(error) throw new Error(error);
    $('placement').close();
    workbench?.selectObject('part',part.id);
    if(!previous&&project.breadboard===freeLayoutId) {scene?.fit();setSpatialMode('translate');}
  } catch(error) { $('part-error').textContent=error.message;$('part-error').hidden=false; }
};

worker.onmessage=({data})=>{
  if (data.runId!==runId) return;
  if(data.type==='input' && liveJob) {
    captureInput(liveJob,data.input);
  } else if (data.type==='fault') {
    running=false;
    paused=false;
    if(liveJob) {
      liveJob.fault=data.message;
      finishJob('fault');
    }
    updateNotice(data.message);
    tickUI();
  } else if (data.type==='frames') {
    if(liveJob) {
      captureFrames(liveJob,data.frames);
      if(performance.now()-lastCheckpoint>1000) archiveCurrent();
    }
    const last=data.frames.at(-1);
    const text=data.frames.map(frame=>frame.serial).join('');
    serial=(serial+text).slice(-18000);
    for(const frame of data.frames) edges.push(...frame.edges);
    let sawBus=false;
    for(const frame of data.frames) {
      if(!frame.i2c.length) continue;
      sawBus=true;
      busEventCount+=frame.i2c.length;
      busEvents.push(...frame.i2c);
    }
    if(busEvents.length>4096) busEvents=busEvents.slice(-4096);
    if(sawBus&&activeTab==='bus') renderBus();
    const newSpi=data.frames.flatMap(frame=>frame.spi??[]);
    if(newSpi.length) {
      spiEvents=spiEvents.concat(newSpi).slice(-4096);
      if(activeTab==='spi')renderSpi();
    }
    if(edges.length>16000) edges=edges.slice(-16000);
    scopeTime=last.ms;
    readings(last);
    environment.frame(last);
    if (text && activeTab==='serial') showSerial();
    $('export-vcd').disabled=!edges.length;
    if (activeTab==='scope') renderTrace();
  }
};

$('scenario').onchange=async()=>{
  const next=$('scenario').value;
  if(!next)return;
  persist();
  const targetExample={f407Button:'button',f407Environment:'environment',f407Mixed:'mixed',nucleoF401:'nucleo'}[next];
  if(targetExample) {
    try {
      const response=await fetch('./api/simulation/f407/example?kind='+targetExample);
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      if($('scenario').value===next) changeProject(validProject(data));
    } catch(error) { $('scenario').value='';updateNotice(error.message); }
  } else changeProject(makeExample(next));
};
async function runSimulation(batch=false) {
  workbench?.log(running?'暂停仿真':paused?'继续仿真':'运行仿真');
  if (running) {
    const token=runId;
    if(renodeSession) {
      preparingRun=true;
      tickUI();
      await renodeSession.pause();
      preparingRun=false;
      if(token!==runId||!renodeSession)return tickUI();
    } else worker.postMessage({type:'pause',runId});
    running=false;
    paused=true;
    if(liveJob){liveJob.state='paused';archiveCurrent();}
  } else if (paused) {
    running=true;paused=false;
    if(liveJob)liveJob.state='running';
    if(renodeSession)renodeSession.resume();
    else worker.postMessage({type:'continue',runId});
  } else if (activeFirmware()) {
    const conflict=findSupplyConflict(project.wires,project.scenario,project.parts,circuitBoard(project));
    if (conflict) return updateNotice(conflict);
    stop();
    updateNotice();
    const token=runId;
    const firmware=activeFirmware();
    preparingRun=true;
    tickUI();
    try {
      const archive=await createRunRecord(project,firmware);
      if(runId!==token) return;
      liveJob=archive;
      archiveCurrent();
      const {board,boardPack,breadboard,boardMount,wires,scenario,parts,environment,mechanical,...electrical}=archive.snapshot;
      const simulationProject={...electrical,board,boardPack,breadboard,boardMount,wires,scenario,parts,environment};
      if(projectBoard(archive.snapshot).renode)await renodeClosing;
      if(runId!==token)return;
      if(!batch&&canRunStm32Interactively(archive.snapshot)) {
        const session=await connectF407Live(simulationProject,{
          probe:()=>$('probe').value,
          onSample:({inputs,frame})=>{
            if(runId!==token||!liveJob)return;
            inputs.forEach(input=>captureInput(liveJob,input));
            captureFrames(liveJob,[frame]);
            if(performance.now()-lastCheckpoint>1000)archiveCurrent();
            serial=(serial+frame.serial).slice(-18000);
            if(frame.serial)showSerial();
            scopeTime=frame.ms;
            edges=edges.concat(frame.edges).slice(-16000);
            if(frame.i2c?.length) {
              busEventCount+=frame.i2c.length;
              busEvents=busEvents.concat(frame.i2c).slice(-1500);
              if(activeTab==='bus')renderBus();
            }
            $('export-vcd').disabled=!edges.length;
            readings(frame);
            if(activeTab==='scope')renderTrace();
          },
          onFault:error=>{
            if(runId!==token)return;
            running=false;
            paused=false;
            closeRenode();
            if(liveJob){liveJob.fault=error.message;finishJob('fault');}
            updateNotice(error.message);
            tickUI();
          },
        });
        if(runId!==token){renodeClosing=session.close().catch(()=>{});return;}
        renodeSession=session;
        running=true;
        liveJob.evidence={timing:'Renode 常驻 Monitor 步进。GPIO 与模拟量取步末采样，串口按完整行记录。'};
        session.resume();
      } else if(projectBoard(archive.snapshot).renode) {
        const actions=f407Stimulus?[f407Stimulus]:undefined;
        const response=await fetch('./api/simulation/f407',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({project:simulationProject,probe:$('probe').value,actions})});
        const result=await response.json();
        if(runId!==token)return;
        if(!response.ok)throw new Error(result.error);
        result.actions.forEach(action=>captureInput(liveJob,action));
        liveJob.checks=result.checks;
        liveJob.passed=result.passed;
        liveJob.verification=result.verification;
        liveJob.plan=result.plan;
        liveJob.caseId=result.id;
        const {frames,uart,...evidence}=result.evidence;
        liveJob.evidence=evidence;
        captureFrames(liveJob,result.evidence.frames);
        serial=result.evidence.uart;
        busEvents=result.evidence.frames.flatMap(frame=>frame.i2c);
        busEventCount=busEvents.length;
        showSerial();
        const last=result.evidence.frames.at(-1);
        readings(last);
        scopeTime=last.ms;
        edges=result.evidence.frames.flatMap(frame=>frame.edges);
        $('export-vcd').disabled=!edges.length;
        workbench.setDock('serial');
        updateNotice(projectBoard(archive.snapshot).shortName+' 作业完成 · '+verificationLabel(result.verification)+'。');
        finishJob('completed');
      } else {
        worker.postMessage({type:'start',runId,board,boardPack,breadboard,boardMount,hex:firmware.hex,elf:firmware.elf,scenario,wires,parts,environment,
          probe:$('probe').value,pins:tracePins()});
        running=true;
      }
    } catch(error) {
      if(runId===token) {
        updateNotice(error.message);
        if(liveJob) {liveJob.fault=error.message;finishJob('fault');}
      }
    }
    finally {preparingRun=false; tickUI();}
  }
  tickUI();
}
$('run').onclick=()=>runSimulation();
$('step-simulation').onclick=async()=>{
  if(!paused||historical||stepping)return;
  if(!renodeSession) {worker.postMessage({type:'step',runId});return;}
  const request=renodeSession.step();
  if(!request)return;
  stepping=request;
  tickUI();
  try {await request;} finally {
    if(stepping===request)stepping=undefined;
    tickUI();
  }
};
$('run-batch').onclick=()=>runSimulation(true);
$('reset').onclick=()=>{ stop(); updateNotice(); };
function setCameraView(view) {
  if(!scene) return;
  cameraView=view;
  $('top').setAttribute('aria-pressed',String(view==='top'));
  $('perspective').setAttribute('aria-pressed',String(view==='orbit'));
  for(const face of $('viewport').querySelectorAll('[data-camera]'))
    face.setAttribute('aria-pressed',String(face.dataset.camera===view));
  scene.setView(view);
  updateWires();
}
$('perspective').onclick=()=>setCameraView('orbit');
$('top').onclick=()=>setCameraView('top');
$('fit-view').onclick=()=>scene?.fit();
$('check-picking').onclick=()=>{
  if(!scene) { $('picking-summary').textContent='当前环境未启动 3D。';return; }
  try {
    pickingReport=scene.checkPicking();
    $('picking-summary').textContent='3 个视角共 '+pickingReport.matched+'/'+pickingReport.samples.length+' 命中。';
    $('picking-details').textContent=pickingReport.samples
      .map(sample=>sample.view+' '+sample.expected+' → '+(sample.actual??'未命中')).join('\n');
    $('picking-details').hidden=false;
    $('export-picking').hidden=false;
  } catch(error) { $('picking-summary').textContent=error.message; }
};
$('export-picking').onclick=()=>download(JSON.stringify(pickingReport,null,2),'application/json',
  'picking-'+projectBoard(project).shortName+'.json');
$('open-scale-fixture').onclick=()=>changeProject(largeAssemblyProject(buttonSource,{hex:buttonHex,source:buttonSource,origin:'builtin'}));
$('run-scale-bench').onclick=async()=>{
  if(benchmarkAbort) { benchmarkAbort.abort();return; }
  const controller=new AbortController();
  benchmarkAbort=controller;
  const snapshot=project;
  const {parts,wires}=snapshot;
  const durationMs=60000;
  benchmarkReport={version:1,startedAt:new Date().toISOString(),project:snapshot.name,
    board:snapshot.board,parts:snapshot.parts.length,wires:snapshot.wires.length,durationMs,trials:[]};
  $('export-scale-bench').hidden=true;
  $('scale-bench-result').hidden=true;
  $('run-scale-bench').textContent='停止性能测试';
  try {
    stop();
    setCameraView('orbit');
    for(const withSimulation of [false,true]) {
      if(withSimulation) {
        await $('run').onclick();
        if(!running) throw new Error('基准固件未启动。');
      }
      for(let index=1;index<=5;index++) {
        const simAtStart=scopeTime;
        $('scale-bench-status').textContent=(withSimulation?'仿真运行':'无仿真')+' · 第 '+index+' / 5 次 · 每次 60 s';
        const measured=await scene.sampleAssembly(durationMs,controller.signal);
        if(project!==snapshot || project.parts!==parts||project.wires!==wires||running!==withSimulation) {
          throw new Error('基准工程或仿真状态已变化。');
        }
        benchmarkReport.trials.push({withSimulation,index,simulatedMs:scopeTime-simAtStart,...measured});
        $('scale-bench-result').textContent=JSON.stringify(benchmarkReport,null,2);
        $('export-scale-bench').hidden=false;
      }
    }
    $('scale-bench-status').textContent='10 次采样完成。';
  } catch(error) {
    $('scale-bench-status').textContent=controller.signal.aborted?'性能测试已停止。':error.message;
  } finally {
    if(project===snapshot&&running)stop();
    benchmarkAbort=undefined;
    $('run-scale-bench').textContent='测试装配性能';
    $('scale-bench-result').hidden=!benchmarkReport.trials.length;
    scene?.fit();
  }
};
$('export-scale-bench').onclick=()=>download(JSON.stringify(benchmarkReport,null,2),'application/json','assembly-performance.json');
$('focus-selection').onclick=()=>{
  if(workbench&&!draft&&!probePick&&projectedSelection) {
    const net=netlist?.content.nets.find(net=>net.id===projectedSelection.id||net.endpoints.includes(projectedSelection.id));
    return focusObject(projectedSelection,net);
  }
  const pins=probePick?[$('probe').value]:draft?[draft.a,draft.b].filter(Boolean):
    project.parts.find(part=>part.id===editPartId)?.pins;
  scene?.focus(pins,draft?.id);
};
$('add-wire').onclick=()=>selectWire();
$('apply-wire').onclick=()=>{
  if (!draft?.a||!draft?.b) return;
  commit([...project.wires.filter(wire=>wire.id!==draft.id),{...draft,id:draft.id??crypto.randomUUID()}]);
};
$('remove-wire').onclick=()=>commit(project.wires.filter(wire=>wire.id!==draft?.id));
$('cancel-wire').onclick=()=>{ draft=null;updateWires();updateNotice(); };
$('from').onchange=()=>{ draft.a=$('from').value;updateWires(); };
$('to').onchange=()=>{ draft.b=$('to').value;updateWires(); };
$('pick-from').onclick=()=>{ pickTarget='a';updateWires(); };
$('pick-to').onclick=()=>{ pickTarget='b';updateWires(); };
$('lift').oninput=()=>{ draft.lift=Number($('lift').value);updateWires(); };
$('wire-color').oninput=()=>{draft.color=$('wire-color').value;updateWires();};
function restoreAssembly(from,to,action) {
  if (!from.length) return;
  if(from.at(-1).appliedSource!==undefined&&from.at(-1).appliedSource!==project.source)
    return updateNotice('固件在修复后又被编辑。保留当前源码，暂停恢复这项操作。');
  const previous=from.pop();
  const includesSource=previous.appliedSource!==undefined;
  to.push({wires:project.wires,parts:structuredClone(project.parts),boardMount:project.boardMount,catMounts:project.catMounts,mechanical:project.mechanical,
    overrides:{...project.environment.overrides},placementOnly:previous.placementOnly,
    ...(includesSource?{source:project.source,firmware:project.firmware,appliedSource:previous.source}:{})});
  const ids=new Set(previous.parts.filter(isTemperatureSensor).map(part=>part.id));
  project.environment.overrides=Object.fromEntries(Object.entries({...previous.overrides,...project.environment.overrides})
    .filter(([id])=>ids.has(id)));
  project.wires=previous.wires;
  project.parts=previous.parts;
  if(previous.boardMount)project.boardMount=previous.boardMount;
  else delete project.boardMount;
  if(previous.catMounts)project.catMounts=previous.catMounts;
  else delete project.catMounts;
  if(previous.mechanical)project.mechanical=previous.mechanical;
  else delete project.mechanical;
  assemblyJournal.record(project,action);
  if(includesSource) {
    project.source=previous.source;
    project.firmware=previous.firmware;
    $('source-code').value=project.source;
  }
  draft=null;
  if(!previous.placementOnly)stop();
  persist();
  editPart();
  if(!previous.placementOnly)renderParts();
  updateWires();
  updateNotice('已'+action+(includesSource?'装配与固件修改。':'装配修改。'));
  workbench?.log(action);
  tickUI();
}
$('undo').onclick=()=>restoreAssembly(undo,redo,'撤销');
$('redo').onclick=()=>restoreAssembly(redo,undo,'重做');
$('source-code').oninput=()=>{
  if(historical)return;
  project.source=$('source-code').value;
  if (running||paused) stop();
  persist();
  tickUI();
};
$('compile').onclick=async ()=>{
  if (compiling) return;
  stop();
  compiling=true;
  tickUI();
  const target=project;
  const source=project.source;
  const arm=projectBoard(target).firmwareFormat==='elf';
  buildLog=arm?'正在构建 Arm ELF…':'正在调用 Arduino CLI…';
  workbench.setDock('build');
  workbench?.updateBuild(source,buildLog);
  try {
    const result=await fetch('./api/compile',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({source,board:target.board,boardPack:target.boardPack})});
    const data=await result.json();
    if (!result.ok) throw new Error(data.error);
    if (project===target) {
      if(arm) {
        if(project.source!==source)return;
        const compiledSource=data.source??source;
        project.firmware=validProject({...project,source:compiledSource,
          firmware:{elf:data.elf,source:compiledSource,origin:'compiler'}}).firmware;
        if(compiledSource!==source) {
          project.source=compiledSource;
          $('source-code').value=compiledSource;
        }
      } else {
        readHex(data.hex,projectBoard(target).flashBytes);
        project.firmware={hex:data.hex,source,origin:'compiler'};
      }
      buildLog=data.log;
      persist();
    }
  } catch (error) {
    if (project===target) buildLog=error.message;
  } finally {
    compiling=false;
    tickUI();
    if(project===target)workbench?.updateBuild(project.source,buildLog);
    if (project===target&&activeTab==='build') workbench.setDock('build');
  }
};
async function storeRepairRuns(report) {
  for(const [phase,snapshot,results] of [['before',report.original,report.before],['after',report.repaired,report.after]]) {
    for(const result of results) {
      const effective={...snapshot,wires:wiresWithEdits(snapshot.wires,result),environment:result.environment};
      const record=await createRunRecord(effective,snapshot.firmware);
      record.state='completed';
      record.repairStage=phase;
      record.passed=result.passed;
      record.caseId=result.id;
      record.elapsedMs=result.elapsedMs;
      record.inputs=result.actions;
      record.scenarioEnvironment=result.environment;
      record.samples=result.evidence.samples;
      record.gpio=result.evidence.gpio;
      record.bus=result.evidence.i2c.slice(-4096);
      record.spi=result.evidence.spi.slice(-4096);
      if(result.evidence.spi.length>4096)record.discarded.spi=result.evidence.spi.length-4096;
      if(result.evidence.i2c.length>4096)record.discarded.bus=result.evidence.i2c.length-4096;
      record.uart=result.evidence.uartEvents.slice(-3000);
      if(result.evidence.uartEvents.length>3000)record.discarded.uart=result.evidence.uartEvents.length-3000;
      record.checks=result.checks;
      record.discarded.gpio=result.evidence.discardedGpio??0;
      await saveRun(record);
    }
  }
}

$('repair-thermal').onclick=async()=>{
  if(repairRequest)return;
  const target=project;
  const snapshot=structuredClone({...target,firmware:activeFirmware()});
  const cancellation=new AbortController();
  repairRequest=cancellation;
  stop();
  tickUI();
  updateNotice('正在用本地模型生成固件提案并执行独立验收。');
  try {
    const request=await fetch('./api/repair/output',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({project:snapshot}),signal:cancellation.signal});
    const report=await request.json();
    if(!request.ok)throw new Error(report.error);
    await storeRepairRuns(report);
    if(cancellation.signal.aborted||project!==target||
      await revisionOf({...target,firmware:activeFirmware()})!==report.proposal.revision)
      throw new Error('工程在修复期间已变化，已保留人工修改。');
    repairReport=report;
    if(!report.passed)throw new Error('修复仍未通过，已保存修复前后的工况结果。');
    redo=[];
    undo.push({wires:target.wires,parts:target.parts,overrides:{},source:target.source,
      firmware:target.firmware,appliedSource:report.repaired.source});
    target.source=report.repaired.source;
    target.firmware=report.repaired.firmware;
    $('source-code').value=target.source;
    buildLog=report.proposal.commands.map(command=>'− '+command.from+'\n+ '+command.to).join('\n\n')+
      '\n\n独立验收已通过。';
    persist();
    workbench.setDock('build');
    updateWires();
    updateNotice('AI 固件修复已应用。前后结果可在作业结果中查看。');
  } catch(error) {
    if(project===target)updateNotice(cancellation.signal.aborted?'已取消 AI 修复。':error.message);
  } finally {
    if(repairRequest===cancellation)repairRequest=undefined;
    tickUI();
  }
};
$('cancel-repair').onclick=()=>repairRequest?.abort();
$('export-repair').onclick=()=>download(JSON.stringify(repairReport,null,2),'application/json','thermal-repair.json');
new ResizeObserver(()=>{ if (activeTab==='scope') renderTrace(); }).observe($('scope-pane'));
$('export').onclick=()=>{
  const firmware=activeFirmware()??project.firmware;
  download(JSON.stringify({...project,firmware},null,2),'application/json','project-'+project.id+'.json');
};
$('export-assembly').onclick=()=>download(JSON.stringify(assemblyManifest(project),null,2),
  'application/json','uno-'+project.scenario+'-assembly.json');
$('import-firmware').onclick=()=>$('firmware-file').click();
$('firmware-file').onchange=async()=>{
  const input=$('firmware-file');
  const file=input.files[0];
  input.value='';
  if(!file) return;
  const target=project;
  const originalSource=target.source;
  try {
    if(projectBoard(project).firmwareFormat==='elf') {
      if(!/\.elf$/i.test(file.name)||file.size>2_000_000) throw new Error('请选择不超过 2 MB 的 Arm ELF。');
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(project!==target||target.source!==originalSource) return updateNotice('工程在读取期间已变化，请重新载入固件。');
      const chunks=[];
      for(let start=0;start<bytes.length;start+=8192) chunks.push(String.fromCharCode(...bytes.subarray(start,start+8192)));
      const candidate={elf:btoa(chunks.join('')),source:project.source,origin:'elf'};
      project.firmware=validProject({...project,firmware:candidate}).firmware;
      stop();persist();updateNotice('已载入 '+file.name);return;
    }
    const firmwareLimit=Math.max(120_000,(projectBoard(project).flashBytes??32768)*3);
    if(file.size>firmwareLimit)throw new Error('固件文件过大，请检查所选板卡和固件格式。');
    const text=await file.text();
    if(project!==target||target.source!==originalSource) return updateNotice('工程在读取期间已变化，请重新载入固件。');
    if(/\.ino$/i.test(file.name)) {
      if(text.length>50000||!text.trim()) throw new Error('源码为空或超过 50,000 字符。');
      project.source=text;
      project.firmware=null;
      $('source-code').value=text;
    } else if(/\.hex$/i.test(file.name)) {
      readHex(text,projectBoard(project).flashBytes);
      if(text.length>100000) throw new Error('HEX 超出工程支持的大小。');
      project.firmware={hex:text,source:project.source,origin:'hex'};
    } else throw new Error('请选择 Arduino INO 或 Intel HEX 文件。');
    stop();
    persist();
    updateNotice('已载入 '+file.name);
  } catch(error) { updateNotice(error.message); }
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async ()=>{
  const file=$('file').files[0];
  if (!file) return;
  try {
    if (file.size>5_200_000) throw new Error('工程文件过大。');
    changeProject(validProject(JSON.parse(await file.text())));
  } catch (error) { updateNotice(error.message); }
  finally { $('file').value=''; }
};
$('workbench-boot')?.remove();
