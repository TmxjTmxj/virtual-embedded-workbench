import './workbench-shell.css';
import {mateTypes} from './mechanical-assembly.mjs';
import { createElement as icon,Activity,Box,ChartNoAxesColumnIncreasing,CircuitBoard,ClipboardCheck,Cpu,FileCode,Folder,
  ListChecks,Network,SlidersHorizontal,Table2,Waypoints,Zap } from 'lucide';
import { circuitBoard,endpointName } from './circuit.mjs';
import { partModel } from './parts.mjs';
import { verificationLabel,verificationOf } from './verification.mjs';
import { readRuns } from './run-archive.mjs';
import { connectedNets,designators,netLabel,renderSchematic,renderPinout } from './engineering-views.mjs';
import { buildDiagnostics,setupSourceEditor } from './source-editor.mjs';
import { setupInstruments } from './instruments.mjs';

const $=id=>document.getElementById(id);
const query=selector=>document.querySelector(selector);
const node=(tag,className,value)=>{
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(value!==undefined)element.textContent=value;
  return element;
};
const modeViews={hardware:'assembly',wiring:'schematic',pins:'pinout',firmware:'code',environment:'environment',
  jobs:'jobs',visualization:'assembly',physical:'physical'};
const contours=['#2431d9','#1561ef','#199fe6','#16cabe','#1bb778','#57bc44','#adc92a','#e4bd1d','#eb740e','#d82b25'];
const dateFormat=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const verdict=run=>run.state==='fault'?'中止':verificationLabel(run.verification??verificationOf(run.checks??[]));
const fileName=(project,board)=>board.firmwareFormat==='hex'?(project.scenario==='blank'?'main':project.scenario)+'.ino':
  project.scenario==='f407Environment'?'environment.c':project.scenario==='f407Button'?'button.c':'main.c';
const treeIcons={'▱':Folder,'▣':Cpu,'▦':Table2,'⚙':CircuitBoard,'⌘':Network,'⌁':Activity,'⇥':Zap,'◇':Box,
  '⤳':Waypoints,'▤':FileCode,'▧':FileCode,'↳':SlidersHorizontal,'✓':ClipboardCheck,'∿':ChartNoAxesColumnIncreasing,
  '━':Waypoints};
function glyph(mark,style='node-glyph') {
  const element=node('span',style);
  element.setAttribute('aria-hidden','true');
  if(mark.startsWith('job-'))element.classList.add('job-dot',mark);
  else element.append(icon(treeIcons[mark]??ListChecks,{width:13,height:13,'stroke-width':1.5}));
  return element;
}

function readSetting(key,fallback) {
  try { return JSON.parse(localStorage.getItem('wb.shell.'+key))??fallback; } catch { return fallback; }
}
function saveSetting(key,value) {
  try {localStorage.setItem('wb.shell.'+key,JSON.stringify(value));} catch {}
}

function tab(id,label,group,key,hidden=false) {
  return '<button type="button" id="'+id+'" role="tab" data-'+group+'="'+key+'"'+(hidden?' hidden':'')+'>'+label+'</button>';
}

export function setupWorkbench(actions) {
  const body=document.body;
  body.classList.add('engineering-workbench');
  const chrome=node('div','engineering-chrome');
  chrome.innerHTML=`
    <header class="engineering-menu" aria-label="工作台菜单">
      <span class="engineering-mark" title="嵌入式工作台"><i data-lucide="cpu"></i></span>
      <div id="engineering-menus"></div>
      <span class="engineering-title" id="engineering-title">工程</span>
      <button id="return-current" hidden>返回当前工程</button>
    </header>
    <nav class="engineering-context" aria-label="模块与运行控制">
      <label>模块 <select id="module-switch" aria-label="工作模块">
        <option value="hardware">硬件</option><option value="wiring">接线</option><option value="pins">引脚配置</option>
        <option value="firmware">固件</option><option value="environment">工况</option><option value="jobs">作业</option>
        <option value="visualization" selected>可视化</option><option value="physical">实物</option>
      </select></label>
      <span class="context-target">目标 <b id="engineering-board"></b></span>
      <label class="context-job">作业 <select id="engineering-job" aria-label="仪器主作业"></select></label>
      <div id="engineering-actions"></div><div id="engineering-run"></div>
    </nav>
    <div class="engineering-grid">
      <aside class="model-sidebar"><div class="engineering-tabs" role="tablist" aria-label="工程树">
        ${tab('model-tab','模型','tree','model')}${tab('result-tab','结果','tree','result')}
        <span id="tree-revision"></span>
      </div><div id="engineering-tree"></div><div id="engineering-results" hidden></div></aside>
      <div class="panel-grip vertical-grip" id="grip-left" role="separator" tabindex="0" aria-label="模型树宽度" aria-orientation="vertical"></div>
      <section class="engineering-work" aria-label="工程视图">
        <div class="engineering-tabs view-tabs" role="tablist" aria-label="中央视图">
          ${tab('assembly-tab','3D 装配','view','assembly')}${tab('schematic-tab','原理图','view','schematic')}
          ${tab('pinout-tab','引脚图 · U1','view','pinout')}${tab('code-tab','代码','view','code')}
          ${tab('cat-tab','整机联调','view','cat',true)}
          <span class="tab-spacer"></span><button id="split-view" aria-pressed="false" title="并排显示 3D 与原理图">分屏 <i data-lucide="columns-2"></i></button>
        </div>
        <div class="engineering-stage" id="engineering-stage">
          <div class="engineering-view schematic-view" id="schematic-view" aria-label="原理图" hidden></div>
          <div class="engineering-view pinout-view" id="pinout-view" aria-label="引脚图" hidden></div>
          <div class="engineering-view physical-view" id="physical-view" hidden></div>
          <section class="engineering-view cat-view" id="cat-view" aria-label="CAT 整机联调" hidden></section>
        </div>
        <div class="panel-grip dock-grip" id="grip-dock" role="separator" tabindex="0" aria-label="仪器面板高度" aria-orientation="horizontal"></div>
        <section class="engineering-dock" aria-label="仪器与消息">
          <div class="engineering-tabs dock-tabs" role="tablist" aria-label="底部工具">
            ${tab('instrument-tab','仪器','dock','instruments')}${tab('serial-tab','串口','dock','serial')}
            ${tab('problems-tab','问题','dock','problems')}${tab('build-tab','构建','dock','build')}
            ${tab('command-tab','命令行','dock','commands')}${tab('operation-tab','操作日志','dock','operations')}
            <span class="tab-spacer"></span><span id="instrument-job-label"></span>
          </div>
          <div id="engineering-instruments" class="engineering-drawer"></div>
          <div id="engineering-diagnostics" class="engineering-drawer" hidden></div>
          <div id="engineering-command-line" class="engineering-drawer" hidden>
            <form id="command-form"><label>命令 <input id="command-input" list="command-suggestions" autocomplete="off" required></label>
              <datalist id="command-suggestions"></datalist><button type="submit">执行</button></form><output id="command-output"></output>
          </div>
          <div id="engineering-operations" class="engineering-drawer" hidden>
            <button id="export-operations">导出本次操作</button><button id="export-assembly-journal">导出装配回放</button>
            <ol id="engineering-log"></ol>
          </div>
        </section>
      </section>
      <div class="panel-grip vertical-grip" id="grip-right" role="separator" tabindex="0" aria-label="属性宽度" aria-orientation="vertical"></div>
      <aside class="engineering-inspector" aria-label="检查器">
        <div class="engineering-tabs" role="tablist" aria-label="检查器">
          ${tab('properties-tab','属性','inspect','properties')}${tab('mechanical-tab','配合','inspect','mechanical',true)}${tab('library-tab','器件库','inspect','library')}
          ${tab('measure-tab','读数','inspect','measure')}
        </div>
        <div id="selection-inspector"></div>
        <section class="mechanical-panel" id="mechanical-panel" aria-label="机械装配与配合" hidden></section>
      </aside>
    </div>
    <footer class="engineering-status">
      <span id="engineering-hint"></span>
      <label>选择 <select id="engineering-selection-filter" aria-label="3D 选择过滤">
        <option value="all">全部</option><option value="part">器件</option><option value="wire">导线</option>
        <option value="pin">引脚</option><option value="hole">孔位</option>
      </select></label>
      <span id="engineering-state"></span><span id="engineering-time">t 0.000 s</span><span id="engineering-engine"></span><span>mm · V · mA</span>
    </footer>
    <dialog id="command-palette" aria-labelledby="command-title">
      <form method="dialog"><header class="dialog-title"><h2 id="command-title">命令面板</h2><button aria-label="关闭">×</button></header></form>
      <input type="search" id="command-query" placeholder="搜索命令" aria-label="搜索命令">
      <div id="command-matches"></div>
    </dialog>`;
  body.prepend(chrome);
  const stage=$('engineering-stage');
  const work=query('.engineering-work');
  const dock=query('.engineering-dock');
  const inspector=query('.engineering-inspector');
  const context=$('engineering-actions');
  const viewport=$('viewport');
  const properties=$('selection-inspector');
  const resultsDialog=$('results-dialog');
  const placement=$('placement');
  stage.prepend(viewport);
  stage.append($('network-browser'),$('editor-pane'),$('environment-pane'),resultsDialog);
  for(const id of ['serial','scope','bus','spi','build'])dock.append($(id+'-pane'));
  inspector.append(query('.measurements-box'),query('.stimulus-box'),query('.model-info'),query('.wiring-box'),placement);
  viewport.prepend(query('.view-tools'));
  viewport.querySelector('.view-tools').append(
    Object.assign(node('button'),{id:'vis-fit-toggle',title:'透明板件',ariaLabel:'透明板件',innerHTML:'<i data-lucide="eye"></i>'}),
    Object.assign(node('button'),{id:'vis-isolate',title:'隔离所选网络或导线',ariaLabel:'隔离所选网络或导线',innerHTML:'<i data-lucide="scan-line"></i>'}));
  const overlay=node('div','engineering-viewport-overlay');
  overlay.innerHTML=`<div class="voltage-legend" id="voltage-legend" hidden><strong>节点电压 / V</strong><div id="voltage-scale"></div>
    <small>灰色：无采样</small></div>
    <svg class="view-cube" width="72" height="74" viewBox="0 0 72 74" role="group" aria-label="标准视图">
      <g class="cube-top" data-camera="top" role="button" tabindex="0" aria-label="正交俯视" aria-pressed="false">
        <title>正交俯视</title><path d="M36 3L69 20 36 38 3 20Z"/><text x="36" y="20">上</text>
      </g>
      <g class="cube-front" data-camera="front" role="button" tabindex="0" aria-label="正交前视" aria-pressed="false">
        <title>正交前视</title><path d="M3 20L36 38V71L3 53Z"/><text x="19.5" y="45.5">前</text>
      </g>
      <g class="cube-right" data-camera="right" role="button" tabindex="0" aria-label="正交右视" aria-pressed="false">
        <title>正交右视</title><path d="M36 38L69 20V53L36 71Z"/><text x="52.5" y="45.5">右</text>
      </g>
    </svg>
    <svg class="view-axis" width="66" height="62" viewBox="0 0 66 62" aria-label="视口坐标轴">
      <path id="axis-x" stroke="#ed715c" stroke-width="1.6"/><text id="label-x" fill="#a93123">X</text>
      <path id="axis-y" stroke="#8acd71" stroke-width="1.6"/><text id="label-y" fill="#15551e">Y</text>
      <path id="axis-z" stroke="#7fbef3" stroke-width="1.6"/><text id="label-z" fill="#165689">Z</text>
    </svg><div id="viewport-run-label"></div>`;
  viewport.append(overlay);
  $('viewport-run-label').after($('quick-temperature'));
  $('engineering-run').append($('undo'),$('redo'),$('reset'),$('step-simulation'),$('run-batch'),$('run'));
  const modelHost=$('engineering-tree');
  const resultHost=$('engineering-results');
  const editor=setupSourceEditor($('source-code'));
  let layout={},project,board,nets=[],refs=new Map(),projectId,topologyKey,selection,
    selectionNet,selectedRun,records=[],recordRefresh=0,view='assembly',dockView='instruments',
    inspection='properties',treeView='model',module='visualization',split=false,operationLog=[],
    lastFrame,lastBuild,lastDraw=0,contour=false,transparent=false,paletteIndex=-1,archiveMode=false,diagramWiring=false;
  const instruments=setupInstruments($('engineering-instruments'),(run,check)=>actions.inspectCheck(run,check));

  const invoke=id=>$(id)?.click();
  const items=[
    ['文件','工程新建','新建工程',()=>invoke('new-project')],
    ['文件','工程打开','打开工程文件',()=>invoke('import')],
    ['文件','工程本机','本机工程',()=>invoke('open-local-project')],
    ['文件','工程导出','导出工程',()=>invoke('export')],
    ['编辑','编辑撤销','撤销装配修改',()=>invoke('undo')],
    ['编辑','编辑重做','重做装配修改',()=>invoke('redo')],
    ['视图','视图装配','3D 装配',()=>setView('assembly')],
    ['视图','视图原理图','原理图',()=>setView('schematic')],
    ['视图','视图引脚','引脚图',()=>setView('pinout')],
    ['视图','视图适合','适合装配  F',()=>{setView('assembly');requestAnimationFrame(()=>invoke('fit-view'));}],
    ['模型','器件放置','添加器件',()=>invoke('open-parts')],
    ['模型','导线连接','接线  W',()=>invoke('add-wire')],
    ['模型','网络表','电气网络表',()=>setView('networks')],
    ['模型','网表导出','导出网表',()=>invoke('export-netlist')],
    ['模型','装配导出','导出装配清单',()=>invoke('export-assembly')],
    ['模型','装配包导入','导入装配包',()=>invoke('import-assembly-pack')],
    ['模型','装配包导出','导出装配包',()=>invoke('export-assembly-pack')],
    ['仿真','作业运行','运行 / 暂停  F5',()=>invoke('run')],
    ['仿真','作业停止','停止并复位  Shift+F5',()=>invoke('reset')],
    ['仿真','作业管理','作业管理器',()=>invoke('open-results')],
    ['仿真','工况编辑','环境与工况',()=>setView('environment')],
    ['固件','固件编辑','编辑固件',()=>setView('code')],
    ['固件','固件编译','编译固件  Ctrl+B',()=>invoke('compile')],
    ['工具','命令搜索','命令面板  Ctrl+Shift+P',()=>showPalette()],
    ['工具','测点选择','在 3D 中选择电压探针',()=>invoke('pick-probe')],
    ['工具','工具波形','逻辑分析仪与 VCD',()=>setDock('scope')],
    ['工具','工具I2C','I²C 事务表',()=>setDock('bus')],
    ['工具','工具SPI','SPI 事务表',()=>setDock('spi')],
    ['工具','工具模型','仿真模型与拾取检查',()=>{setInspect('measure');query('.model-info').open=true;query('.model-info').scrollIntoView({block:'nearest'});}],
    ['窗口','布局重置','恢复默认布局',()=>{layout={};applyLayout();storeLayout();}],
    ['窗口','主题切换','切换浅色 / 深色',()=>{body.classList.toggle('dark-workbench');saveSetting('dark',body.classList.contains('dark-workbench'));drawInstruments();}],
    ['窗口','实物模块','STM32 实物开发',()=>setModule('physical')],
  ];
  function menuItem([,command,label,run]) {
    const item=node('button','menu-command',label);
    item.onclick=()=>{closeMenus(); run();log(command);};
    return item;
  }
  for(const name of new Set(items.map(item=>item[0]))) {
    const menu=node('details','engineering-menu-group');
    const label=node('summary','',name);
    const panel=node('div','engineering-menu-panel');
    panel.append(...items.filter(item=>item[0]===name).map(menuItem));
    if(name==='文件') {
      const control=node('label','example-picker','从示例开始');
      control.append($('scenario'));
      panel.append(control);
    }
    if(name==='窗口') {
      const preview=node('a','menu-link','组件预览');
      preview.href='/components';
      panel.append(preview);
    }
    menu.append(label,panel);
    $('engineering-menus').append(menu);
    label.onclick=()=>{for(const other of document.querySelectorAll('.engineering-menu-group[open]'))if(other!==menu)other.open=false;};
  }
  const commandMap=new Map(items.map(item=>[item[1],item]));
  $('command-suggestions').replaceChildren(...items.map(item=>new Option(item[1])));
  function closeMenus() {for(const menu of document.querySelectorAll('.engineering-menu-group[open]'))menu.open=false;}
  document.addEventListener('click',event=>{if(!event.target.closest('.engineering-menu-group'))closeMenus();});
  $('scenario').addEventListener('change',closeMenus);
  function log(command,detail='') {
    operationLog.push({at:new Date().toISOString(),command,detail});
    if(operationLog.length>200)operationLog.shift();
    if(dockView==='operations')renderLog();
  }
  function renderLog() {
    $('engineering-log').replaceChildren(...operationLog.slice().reverse().map(entry=>
      node('li','',dateFormat.format(new Date(entry.at))+'  '+entry.command+(entry.detail?'  '+entry.detail:''))));
  }
  $('export-operations').onclick=()=>actions.download(JSON.stringify(operationLog,null,2),'application/json','workbench-operations.json');
  $('export-assembly-journal').onclick=actions.exportAssemblyJournal;
  function closePalette() {if($('command-palette').open)$('command-palette').close();}
  $('command-form').onsubmit=event=>{
    event.preventDefault();
    const key=$('command-input').value.trim();
    const item=commandMap.get(key);
    if(item){item[3]();log(key);}
    $('command-output').textContent=item?'已执行 '+item[2]:'找不到命令 '+key;
  };
  function filterPalette() {
    const key=$('command-query').value.trim().toLowerCase();
    paletteIndex=-1;
    $('command-matches').replaceChildren(...items.filter(item=>item.slice(0,3).some(text=>text.toLowerCase().includes(key)))
      .map(item=>{
        const button=menuItem(item);
        button.addEventListener('click',closePalette,{capture:true});
        return button;
      }));
  }
  function showPalette() {
    $('command-query').value='';
    filterPalette();
    $('command-palette').showModal();
    $('command-query').focus();
  }
  $('command-query').oninput=filterPalette;
  $('command-palette').addEventListener('keydown',event=>{
    const matches=[...$('command-matches').children];
    if(!matches.length)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();
      paletteIndex=(paletteIndex+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
      matches[paletteIndex].focus();
    } else if(event.key==='Enter'&&event.target===$('command-query')) {
      event.preventDefault();matches[Math.max(0,paletteIndex)].click();
    }
  });

  function control(text,click,style='') {
    const button=node('button',style,text);
    button.type='button';
    button.onclick=click;
    return button;
  }
  function renderContext() {
    const commands={
      hardware:[['＋ 添加器件',()=>invoke('open-parts')],['接线',()=>invoke('add-wire')]],
      wiring:[['接线',()=>invoke('add-wire')],['网络表',()=>setView('networks')],['导出网表',()=>invoke('export-netlist')]],
      pins:[['网络表',()=>setView('networks')]],
      firmware:[['编译固件',()=>invoke('compile')],['载入固件',()=>invoke('import-firmware')]],
      environment:[['编辑工况',()=>setView('environment')]],
      jobs:[['作业管理',()=>invoke('open-results')],['结果树',()=>setTree('result')]],
      visualization:[['云图：节点电压',toggleContour],['比较作业',()=>invoke('open-results')],['从断言定位',()=>setTree('result')]],
      physical:[['在独立窗口打开',()=>window.open('./hardware.html','_blank','noopener')]],
    };
    context.replaceChildren(...commands[module].map(([name,run])=>control(name,run)));
    if(module==='visualization') {
      context.firstElementChild.classList.add('voltage-tool');
      context.firstElementChild.setAttribute('aria-pressed',String(contour));
    }
  }
  function setModule(next) {
    module=next;
    $('module-switch').value=next;
    setView(modeViews[next]);
    if(next==='jobs')invoke('open-results');
    if(next==='visualization')setDock('instruments');
    if(next==='environment')setInspect('measure');
    renderContext();
  }
  $('module-switch').onchange=()=>setModule($('module-switch').value);
  function ensurePhysical() {
    if($('physical-view').firstChild)return;
    const frame=node('iframe');
    frame.title='STM32 实物开发';
    frame.src='./hardware.html?workbench=1';
    $('physical-view').append(frame);
  }
  function selectTab(group,name) {
    for(const button of document.querySelectorAll('button[data-'+group+']')) {
      const current=button.dataset[group]===name;
      button.setAttribute('aria-selected',String(current));
      button.tabIndex=current?0:-1;
    }
  }
  function setView(next) {
    if(next!=='assembly'&&inspection==='mechanical')setInspect('properties');
    view=next;
    const nodes={assembly:viewport,schematic:$('schematic-view'),pinout:$('pinout-view'),code:$('editor-pane'),
      networks:$('network-browser'),environment:$('environment-pane'),jobs:resultsDialog,physical:$('physical-view'),cat:$('cat-view')};
    const two=split&&['assembly','schematic'].includes(next);
    const alongside=next==='cat'&&board?.cat&&board.breadboard.unmounted;
    stage.classList.toggle('is-split',two);
    stage.classList.toggle('cat-alongside',Boolean(alongside));
    for(const [name,element] of Object.entries(nodes))element.hidden=next!==name&&!(two&&['assembly','schematic'].includes(name));
    if(alongside)viewport.hidden=false;
    selectTab('view',next);
    if(next==='networks')actions.renderNetwork();
    if(next==='environment')actions.renderEnvironment();
    if(next==='physical')ensurePhysical();
    if(next==='cat')actions.renderCat();
    if(next==='code')editor.sync();
    if(next==='schematic'||next==='pinout'||two)renderDrawings();
  }
  $('split-view').onclick=()=>{
    split=!split;
    $('split-view').setAttribute('aria-pressed',String(split));
    setView(['assembly','schematic'].includes(view)?view:'assembly');
  };
  function setDock(next) {
    dockView=next;
    selectTab('dock',next);
    const panes={instruments:'engineering-instruments',serial:'serial-pane',build:'build-pane',problems:'engineering-diagnostics',
      commands:'engineering-command-line',operations:'engineering-operations',scope:'scope-pane',bus:'bus-pane',spi:'spi-pane'};
    for(const [name,id] of Object.entries(panes))$(id).hidden=next!==name;
    if(next==='operations')renderLog();
    if(next==='instruments')drawInstruments();
    if(next==='commands')$('command-input').focus();
    actions.renderDock(next);
  }
  function setInspect(next) {
    if(next==='mechanical') {
      if(!board?.breadboard.unmounted)return;
      if(view!=='assembly')setView('assembly');
    }
    inspection=next;
    selectTab('inspect',next);
    properties.hidden=next!=='properties';
    $('mechanical-panel').hidden=next!=='mechanical';
    chrome.classList.toggle('mechanical-inspection',next==='mechanical');
    actions.showMechanical(next==='mechanical');
    for(const item of inspector.querySelectorAll('.measurements-box,.stimulus-box,.model-info'))item.hidden=next!=='measure';
    query('.wiring-box').hidden=next!=='properties'||(!actions.wiring()&&selection?.type!=='wire');
    if(next==='library'&&!placement.open) {
      if(archiveMode) { setInspect('properties');return; }
      invoke('open-parts');
    }
    if(next!=='library'&&placement.open)placement.close();
    if(next==='library')placement.hidden=false;
  }
  function setTree(next) {
    treeView=next;
    selectTab('tree',next);
    modelHost.hidden=next!=='model';
    resultHost.hidden=next!=='result';
    if(next==='result')void refreshRuns();
  }
  const selectFromGroup={view:setView,dock:setDock,inspect:setInspect,tree:setTree};
  for(const [group,activate] of Object.entries(selectFromGroup)) {
    const buttons=[...document.querySelectorAll('button[data-'+group+']')];
    buttons.forEach((button,index)=>{
      button.onclick=()=>activate(button.dataset[group]);
      button.onkeydown=event=>{
        const destination=({ArrowLeft:(index-1+buttons.length)%buttons.length,ArrowRight:(index+1)%buttons.length,
          Home:0,End:buttons.length-1})[event.key];
        if(destination===undefined)return;
        event.preventDefault();
        buttons[destination].click();
        buttons[destination].focus();
      };
    });
  }
  resultsDialog.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();resultsDialog.close();
  });
  resultsDialog.addEventListener('close',()=>{if(view==='jobs')setView('assembly');});
  placement.addEventListener('close',()=>{if(inspection==='library')setInspect('properties');});
  $('engineering-selection-filter').onchange=()=>actions.setFilter($('engineering-selection-filter').value);
  for(const face of viewport.querySelectorAll('[data-camera]')) {
    const show=()=>actions.camera(face.dataset.camera);
    face.addEventListener('click',show);
    face.addEventListener('keydown',event=>{
      if(event.key!=='Enter'&&event.key!==' ')return;
      event.preventDefault();
      show();
    });
  }
  $('vis-fit-toggle').onclick=()=>{
    transparent=!transparent;
    $('vis-fit-toggle').setAttribute('aria-pressed',String(transparent));
    actions.transparent(transparent);
  };
  $('vis-isolate').onclick=()=>{
    const applied=actions.isolate(selectionNet,selection);
    $('vis-isolate').setAttribute('aria-pressed',String(applied));
  };
  function toggleContour() {
    contour=!contour;
    $('voltage-legend').hidden=!contour;
    renderContext();
    drawContour();
  }
  function drawContour() {
    if(!project)return;
    const sketch=$('schematic-view');
    const limit=board.gpioVoltage;
    const colorAt=voltage=>Number.isFinite(voltage)?
      contours[Math.max(0,Math.min(contours.length-1,Math.round(voltage/limit*(contours.length-1))))]:'#8795a4';
    const byId=contour?new Map(nets.map(net=>[net.id,net])):null;
    for(const element of sketch.querySelectorAll('.schematic-net')) {
      if(byId)element.style.setProperty('--voltage-color',colorAt(netVoltage(byId.get(element.dataset.net))));
      else element.style.removeProperty('--voltage-color');
    }
    if(!contour)return actions.colorWires(null);
    $('voltage-scale').replaceChildren(...contours.map((color,index)=>{
      const entry=node('div');
      const chip=node('i');chip.style.background=color;
      entry.append(chip,node('span','',(limit*index/(contours.length-1)).toFixed(2)));
      return entry;
    }).reverse());
    const wireColors=new Map();
    for(const net of nets) {
      for(const wire of net.wires) {
        const voltage=lastFrame?.wireVoltages&&Object.hasOwn(lastFrame.wireVoltages,wire)?
          lastFrame.wireVoltages[wire]:probeVoltage(net);
        wireColors.set(wire,colorAt(voltage));
      }
    }
    actions.colorWires(wireColors);
  }
  const probeVoltage=net=>lastFrame&&net?.endpoints.includes(lastFrame.probe)?lastFrame.voltage:undefined;
  function netVoltage(net) {
    const sampled=probeVoltage(net);
    if(sampled!==undefined)return sampled;
    return net?.wires.map(wire=>lastFrame?.wireVoltages?.[wire]).find(Number.isFinite);
  }

  function applyLayout() {
    work.style.setProperty('--dock-size',layout.dock?layout.dock+'px':'');
    chrome.style.setProperty('--left-size',layout.left?layout.left+'px':'');
    chrome.style.setProperty('--right-size',layout.right?layout.right+'px':'');
  }
  function storeLayout() { if(projectId)saveSetting('layout.'+projectId,layout); }
  for(const [name,dimension,direction,min,max] of [['left','width',1,165,365],['right','width',-1,180,390],['dock','height',-1,155,440]]) {
    const grip=$('grip-'+name);
    const container=name==='dock'?dock:query(name==='left'?'.model-sidebar':'.engineering-inspector');
    const clamp=value=>Math.max(min,Math.min(max,value));
    const coordinate=event=>dimension==='width'?event.clientX:event.clientY;
    let pointer,initial,position;
    grip.onpointerdown=event=>{
      if(event.button!==0)return;
      pointer=event.pointerId;initial=coordinate(event);position=container.getBoundingClientRect()[dimension];
      grip.setPointerCapture(pointer);
      event.preventDefault();
    };
    grip.onpointermove=event=>{
      if(event.pointerId!==pointer)return;
      layout[name]=clamp(position+(coordinate(event)-initial)*direction);applyLayout();
    };
    grip.onlostpointercapture=()=>{pointer=undefined;storeLayout();};
    grip.onkeydown=event=>{
      const step=({ArrowRight:12,ArrowLeft:-12,ArrowDown:12,ArrowUp:-12})[event.key];
      if(!step)return;
      event.preventDefault();
      layout[name]=clamp(container.getBoundingClientRect()[dimension]+step*direction);
      applyLayout();storeLayout();
    };
  }

  function selectObject(type,id,{focus=false}={}) {
    if(!project)return;
    selection={type,id};
    selectionNet=type==='net'?nets.find(net=>net.id===id):type==='pin'?topologyKey?.nets.find(net=>net.endpoints.includes(id)):
      type==='wire'?nets.find(net=>net.wires.includes(id)):undefined;
    actions.selected(selection,selectionNet);
    if(type==='mechanical')setInspect('mechanical');
    else if(!['library','mechanical'].includes(inspection))setInspect('properties');
    updateSelection();
    if(focus)actions.focus(selection,selectionNet);
  }
  function updateSelection() {
    const pinSet=new Set(selectionNet?.endpoints??(selection?.type==='part'?project.parts.find(part=>part.id===selection.id)?.pins:[]));
    const relatedNets=selection?.type==='part'?new Set(nets.filter(net=>net.endpoints.some(pin=>pinSet.has(pin))).map(net=>net.id)):new Set();
    for(const root of [modelHost,stage])for(const item of root.querySelectorAll('[data-object],[data-net],[data-part],[data-pin],[data-board]')) {
      const direct=item.dataset.object===selection?.type&&item.dataset.objectId===selection?.id||
        Boolean(selection&&item.dataset[selection.type]===selection.id);
      const related=Boolean(selectionNet&&(item.dataset.net===selectionNet.id||
        item.dataset.object==='net'&&item.dataset.objectId===selectionNet.id||pinSet.has(item.dataset.pin)))||
        relatedNets.has(item.dataset.net);
      item.classList.toggle('selected-object',direct||related);
      if(item.matches('button,[role=button]'))item.setAttribute('aria-pressed',String(direct||related));
    }
    if(selection?.type==='part'||selection?.type==='wire'||selection?.type==='net'||selection?.type==='pin')
      modelHost.querySelector('.selected-object')?.closest('details')?.setAttribute('open','');
    renderProperties();
    drawInstruments();
  }
  function row(label,detail,icon,select,type,id) {
    const button=control('',select,'model-node');
    button.title=[label,detail].filter(Boolean).join(' · ');
    const name=node('span','node-name',label);
    button.append(glyph(icon),name);
    if(detail)button.append(node('span','node-detail',detail));
    if(type) {
      button.dataset.object=type;button.dataset.objectId=id;
      button.ondblclick=()=>actions.focus(selection,selectionNet);
    }
    return button;
  }
  function branch(label,detail,icon,children,key,opened,previous) {
    const group=node('details','model-branch');
    group.dataset.branch=key;
    group.open=previous.get(key)??opened;
    const title=node('summary');
    title.append(glyph(icon),node('span','node-name',label));
    if(detail)title.append(node('span','node-detail',detail));
    group.append(title,...children);
    return group;
  }
  function renderTree() {
    if(!project)return;
    const open=new Map([...modelHost.querySelectorAll('details')].map(group=>[group.dataset.branch,group.open]));
    const branchNode=(label,detail,icon,children,key,opened=true)=>branch(label,detail,icon,children,key,opened,open);
    const partNodes=project.parts.map(part=>{
      const model=partModel(part);
      const spec=model.unit?part.value+' '+model.unit:model.label;
      const position=part.mount?[part.mount.x,part.mount.y,part.mount.z].join(' / ')+' mm':part.pins.map(endpointName).join('–');
      return row(refs.get(part.id),spec+' · '+position,part.kind==='resistor'?'⌁':part.kind.toLowerCase().includes('led')?'⇥':'◇',
        ()=>selectObject('part',part.id),'part',part.id);
    });
    const netNodes=nets.map(net=>row(netLabel(net,board,refs),net.terminals.length+' 端','━',()=>selectObject('net',net.id),'net',net.id));
    const boardRows=[row('U1',board.name,'▣',()=>selectObject('board',board.id),'board',board.id)];
    if(!board.nativeCarrier&&!board.breadboard.unmounted)boardRows.push(
      row('BB1',board.breadboard.label,'▦',()=>selectObject('breadboard',board.breadboard.id),'breadboard',board.breadboard.id));
    const jobs=records.map((run,index)=>row('Job-'+(records.length-index),verdict(run),glyphFor(run),
      ()=>{selectedRun=run.id;renderRunControls();drawInstruments();setTree('result');}));
    const firmwareRow=row(fileName(project,board),'','▧',()=>setModule('firmware'));
    firmwareRow.append(node('span','node-detail',$('image-state').textContent));
    firmwareRow.lastElementChild.id='tree-firmware-state';
    const mechanical=project.mechanical;
    const mechanism=board.breadboard.unmounted?[branchNode('机械装配','','◇',[
      row('配合与零件','','⌘',()=>setInspect('mechanical')),
      ...(mechanical?.models??[]).map(model=>row(model.name,'机械零件','◇',()=>{
        selectObject('mechanical',model.id,{focus:true});
      },'mechanical',model.id)),
      ...(mechanical?.mates??[]).map(mate=>row(mateTypes[mate.type]+'配合',
        mate.suppressed?'停用':'','⤳',()=>{setInspect('mechanical');actions.editMate(mate.id);},'mate',mate.id)),
    ],'mechanical')]:[];
    const projects=branchNode(project.name,archiveMode?'只读':'','▱',[
      branchNode('硬件','','⚙',[...boardRows,branchNode('器件 ('+partNodes.length+')','','⌁',partNodes,'parts')],'hardware'),
      ...mechanism,
      branchNode('网络 ('+netNodes.length+')','','⌘',netNodes,'networks'),
      branchNode('导线 ('+project.wires.length+')','','⤳',project.wires.map(wire=>
        row(connectionName(wire.a)+' → '+connectionName(wire.b),'','━',()=>actions.editWire(wire.id),'wire',wire.id)),'wires',false),
      branchNode('固件','','▤',[firmwareRow,
        row('构建配置',board.compileTarget??board.engine,'⌘',()=>{setModule('firmware');setDock('build');})],'firmware'),
      branchNode('工况','','⌁',[row('环境与激励',project.environment.temperature+' °C','↳',()=>setModule('environment'))],'conditions'),
      branchNode('测试计划','','▣',(project.testPlan?.cases??[]).map(plan=>row(plan.title??plan.name??plan.id,(plan.checks??[]).length+' 项','✓',()=>invoke('open-results'))),'test',
        Boolean(project.testPlan)),
      branchNode('作业 ('+jobs.length+')','','▱',jobs.length?jobs:[row('作业管理器','','↳',()=>invoke('open-results'))],'jobs')
    ],'project');
    modelHost.replaceChildren(projects);
  }
  function connectionName(pin) {
    if(board.breadboard.unmounted&&pin.startsWith('P:')) {
      const [,id,number]=pin.split(':');
      const part=project.parts.find(item=>item.id===id);
      if(part)return refs.get(id)+'.'+partModel(part).pins[Number(number)-1];
    }
    return endpointName(pin);
  }
  function glyphFor(run) {
    return run.state==='fault'||run.passed===false?'job-failed':run.passed===true?'job-passed':
      run.state==='running'?'job-running':'job-neutral';
  }
  function renderDrawings() {
    if(!project)return;
    diagramWiring=actions.wiring()&&!archiveMode;
    const data={project,board,nets,refs,choose:selectObject,wiring:diagramWiring,connect:actions.connectSchematic};
    if(view==='schematic'||split) {
      renderSchematic($('schematic-view'),data);
      if(contour)drawContour();
    }
    if(view==='pinout')renderPinout($('pinout-view'),data);
    updateSelection();
  }
  function renderProperties() {
    if(!project)return;
    const {type,id}=selection??{};
    const part=type==='part'?project.parts.find(part=>part.id===id):null;
    const wire=type==='wire'?project.wires.find(wire=>wire.id===id):null;
    const model=part?partModel(part):null;
    let title='U1  '+board.name,subtitle='控制器 · '+board.mcu,icon='▣';
    let groups=[['板卡',[['处理器',board.mcu],['板卡修订',board.revision],['逻辑电压',board.gpioVoltage+' V'],
      ['执行器',board.engine],['已建模 GPIO',board.gpio?new Set(Object.values(board.gpio)).size:board.pins.length]]],
      ['装配',[[board.nativeCarrier?'载板':'布局',board.breadboard.label],
        ['器件',project.parts.length],[board.nativeCarrier?'插接触点':'导线',project.wires.length]]]];
    if(board.mount)groups[1][1].push(['主板 X / Y / Z',[board.mount.x,board.mount.y,board.mount.z].join(' / ')+' mm']);
    if(part) {
      icon='◇';title=refs.get(id)+'  '+model.label;subtitle='器件 · '+(model.model??part.kind);
      groups=[['参数',model.unit?[['设定值',part.value+' '+model.unit]]:[['型号',model.label]]],
        ['安装',part.mount?[['X / Y / Z',[part.mount.x,part.mount.y,part.mount.z].join(' / ')+' mm'],
          ['旋转',part.mount.rotation+'°']]:part.pins.map((pin,index)=>[model.pins[index],endpointName(pin)])]];
      if(part.kind.toLowerCase().includes('led'))groups.push(['实时读数',[['支路电流','—','selected-current']]]);
    } else if(wire) {
      title='导线 '+connectionName(wire.a)+' → '+connectionName(wire.b);subtitle='装配跳线';icon='⤳';
      groups=[['连接',[['起点',connectionName(wire.a)],['终点',connectionName(wire.b)],['弧高',wire.lift+' mm']]]];
    } else if(type==='pin'||selectionNet) {
      const devicePin=type==='pin'&&board.breadboard.unmounted&&id.startsWith('P:');
      title=type==='pin'?(devicePin?connectionName(id):id+'  '+board.shortName):netLabel(selectionNet,board,refs);
      subtitle=type==='pin'?(devicePin?'器件端子':'板卡端点'):'网络 · '+selectionNet.terminals.length+' 个端点';icon='⌘';
      groups=[];
      if(type==='pin') {
        const connector=board.connectors?.find(group=>group.contacts.some(contact=>contact.endpoint===id));
        const contact=connector?.contacts.find(item=>item.endpoint===id);
        if(contact)groups.push(['排针',[['座号与脚位',connector.name+'.'+contact.number],['MCU 管脚',contact.mcu??'—']]]);
      }
      if(selectionNet)groups.push(['端点',selectionNet.terminals.map(item=>
        [(item.id?refs.get(item.id):'U1')+'.'+item.signal,connectionName(item.endpoint)])]);
      groups.push(['实时读数',[['节点电压','—','selected-voltage']]]);
    } else if(type==='breadboard') {
      title='BB1  '+board.breadboard.label;subtitle='装配基板';icon='▦';
      groups=[['装配',[['器件',project.parts.length],['导线',project.wires.length]]]];
    }
    const head=node('header','selection-heading');
    const identity=node('div');
    identity.append(node('strong','',title),node('small','',subtitle));
    head.append(glyph(icon,'selection-symbol'),identity);
    const fragments=[head];
    for(const [name,fields] of groups) {
      const section=node('section','property-section');
      const list=node('dl');
      for(const [label,value,measurement] of fields) {
        const reading=node('dd','',String(value??'—'));
        if(measurement)reading.id=measurement;
        list.append(node('dt','',label),reading);
      }
      section.append(node('h3','',name),list);fragments.push(section);
    }
    const links=node('div','property-actions');
    if(part&&!archiveMode)links.append(control('编辑器件位置与参数',()=>actions.editPart(part.id)),control('拆下器件',()=>actions.removePart(part.id)));
    if(part||selectionNet||wire)links.append(control('在 3D 中聚焦',()=>{
      setView('assembly');requestAnimationFrame(()=>actions.focus(selection,selectionNet));
    }),control('在原理图中定位',()=>setView('schematic')));
    if(selectionNet||part) links.append(control('在仪器中查看',()=>setDock('instruments')));
    if(type==='board') {
      links.append(control('查看引脚图',()=>setView('pinout')));
      if(board.breadboard.unmounted&&!archiveMode)links.append(control('调整主板位置',actions.editBoardMount));
    }
    fragments.push(links);
    properties.replaceChildren(...fragments);
    query('.wiring-box').hidden=inspection!=='properties'||archiveMode||(!actions.wiring()&&type!=='wire');
    updatePropertyReadings();
  }
  function updatePropertyReadings() {
    const current=$('selected-current');
    if(current) {
      const value=lastFrame?.currents?.[selection?.id];
      current.textContent=Number.isFinite(value)?(value*1000).toFixed(2)+' mA':'—';
    }
    const voltage=$('selected-voltage');
    const value=netVoltage(selectionNet);
    if(voltage)voltage.textContent=Number.isFinite(value)?value.toFixed(3)+' V':value===null?'悬空 / 不确定':'—';
    const currentNets=new Map(nets.map(net=>[net.id,net]));
    for(const element of $('schematic-view').querySelectorAll('[data-net-voltage]')) {
      const reading=netVoltage(currentNets.get(element.dataset.netVoltage));
      element.textContent=Number.isFinite(reading)?reading.toFixed(3)+' V':'';
    }
  }
  function drawInstruments() {
    if(!project||dockView!=='instruments')return;
    const run=actions.live()??records.find(run=>run.id===selectedRun);
    const compare=actions.live()?undefined:records.find(record=>record.id===actions.compareId()&&record.id!==run?.id);
    const observed=run?.samples?.at(-1);
    const currentPin=$('reading-pin').value;
    const pin=run===actions.live()?currentPin:actions.jobPin()||currentPin;
    const part=run===actions.live()?$('reading-branch').value:actions.jobPart()||$('reading-branch').value;
    const probe=observed?.probe??$('probe').value;
    const ref=refs.get(part)??part;
    instruments.update(run,{pin,part,ref,probe},compare,selectionNet?
      (selectionNet.endpoints.includes(pin)?pin:selectionNet.endpoints.includes(probe)?probe:undefined):undefined);
    $('instrument-job-label').textContent=run?(run.state==='running'?'运行中':'主作业 '+labelRun(run))+(compare?' · 对比 '+labelRun(compare):''):'实时观测';
  }
  function labelRun(run) {
    const index=records.findIndex(item=>item.id===run.id);
    return index<0?'当前作业':'Job-'+(records.length-index);
  }
  function renderRunControls() {
    const list=$('engineering-job');
    list.replaceChildren(new Option(records.length?'选择归档':'无归档作业',''),...records.map(run=>new Option(labelRun(run)+' · '+verdict(run),run.id)));
    list.value=selectedRun??'';
    const run=records.find(item=>item.id===selectedRun);
    const contents=run?[row(labelRun(run),verdict(run),glyphFor(run),()=>actions.openResults(run.id)),
      row('查看只读装配',run.projectRevision?.slice(0,8),'▣',()=>actions.inspectCheck(run)),
      row('输出量',run.elapsedMs.toFixed(1)+' ms','∿',()=>setDock('instruments')),
      ...(run.checks??[]).map((check,index)=>row(check.description??check.id??('断言 '+(index+1)),
        check.passed?'通过':'失败',check.passed?'✓':'×',()=>actions.inspectCheck(run,check)))]:
      [node('p','engineering-empty','运行仿真后，作业和验收结果会出现在这里。')];
    resultHost.replaceChildren(control('打开作业管理器',()=>invoke('open-results'),'result-manager-button'),...contents);
  }
  $('engineering-job').onchange=()=>{
    selectedRun=$('engineering-job').value||undefined;
    renderRunControls();drawInstruments();
  };
  async function refreshRuns() {
    if(!project||archiveMode)return;
    const token=++recordRefresh;
    const id=project.id;
    try {
      const archived=await readRuns(id);
      if(token!==recordRefresh||project.id!==id)return;
      records=archived.sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
      if(!records.some(run=>run.id===selectedRun))selectedRun=records[0]?.id;
      renderRunControls();renderTree();updateSelection();
    } catch(error) {
      if(token===recordRefresh)resultHost.replaceChildren(node('p','engineering-empty',error.message));
    }
  }

  body.classList.toggle('dark-workbench',Boolean(readSetting('dark',false)));
  $('return-current').onclick=actions.restoreSnapshot;
  $('engineering-job').replaceChildren(new Option('无归档作业',''));
  setTree('model');setInspect('properties');setView('assembly');setDock('instruments');renderContext();
  document.addEventListener('keydown',event=>{
    const key=event.key.toLowerCase();
    if(event.ctrlKey&&event.shiftKey&&key==='p') {
      event.preventDefault();event.stopImmediatePropagation();
      if(!$('command-palette').open)showPalette();
      return;
    }
    if(document.querySelector('dialog:modal'))return;
    if(key==='escape') {closeMenus();if(!actions.wiring()&&!placement.open&& !archiveMode)selectObject('board',board.id);}
    const editing=event.target.closest('input,textarea,select,[contenteditable]');
    if(!editing&&key==='w'&&!event.ctrlKey&&!event.altKey){event.preventDefault();invoke('add-wire');}
    if(key==='f5'){event.preventDefault();invoke(event.shiftKey?'reset':'run');}
    if(event.ctrlKey&&key==='b'){event.preventDefault();invoke('compile');}
    if(event.altKey&&/^[1-8]$/.test(key)){event.preventDefault();setModule(Object.keys(modeViews)[Number(key)-1]);}
  },{capture:true});

  return {
    sync(next,netlist,{historical=false}={}) {
      if(!netlist)return;
      const fresh=project!==next||archiveMode!==historical;
      project=next;archiveMode=historical;
      if(fresh) {
        projectId=next.id;
        layout=readSetting('layout.'+projectId,{});
        refs=new Map(readSetting('designators.'+projectId,[]));
        applyLayout();
        if(!historical){selectedRun=undefined;records=[];}
        lastFrame=undefined;selection=undefined;selectionNet=undefined;topologyKey=undefined;
        transparent=false;
        $('vis-fit-toggle').setAttribute('aria-pressed','false');
        $('vis-isolate').setAttribute('aria-pressed','false');
      }
      chrome.classList.toggle('archive-mode',historical);
      $('return-current').hidden=!historical;
      if(topologyKey!==netlist) {
        topologyKey=netlist;
        board=circuitBoard(project);
        $('mechanical-tab').hidden=!board.breadboard.unmounted;
        if(!board.breadboard.unmounted&&inspection==='mechanical')setInspect('properties');
        const filter=$('engineering-selection-filter');
        const hole=filter.querySelector('[value=hole]');
        hole.hidden=hole.disabled=Boolean(board.nativeCarrier||board.breadboard.unmounted);
        if(hole.disabled&&filter.value==='hole') {
          filter.value='all';
          actions.setFilter('all');
        }
        if(view==='cat'&&!board.cat)setView('assembly');
        nets=connectedNets(netlist);
        const before=refs.size;
        refs=designators(project.parts,refs);
        if(!historical&&refs.size!==before)saveSetting('designators.'+projectId,[...refs]);
        if(selection?.type==='part'&&!project.parts.some(part=>part.id===selection.id))selection=undefined;
        if(selection?.type==='mechanical'&&!project.mechanical?.models.some(model=>model.id===selection.id))selection=undefined;
        if(selection?.type==='wire'&&!project.wires.some(wire=>wire.id===selection.id))selection=undefined;
        if(selection?.type==='net'&&!nets.some(net=>net.id===selection.id))selection=undefined;
        if(selection?.type==='pin') {
          selectionNet=netlist.nets.find(net=>net.endpoints.includes(selection.id));
          if(!selectionNet)selection=undefined;
        } else if(selection?.type==='net'||selection?.type==='wire') {
          selectionNet=nets.find(net=>net.id===selection.id||net.wires.includes(selection.id));
        }
        if(!selection)selection={type:'board',id:board.id};
        $('engineering-title').textContent=(historical?'历史快照 · ':'工程 ')+project.name+(historical?' · 只读':'');
        $('engineering-board').textContent='U1 '+board.name;
        $('engineering-engine').textContent=board.engine;
        $('code-tab').textContent=fileName(project,board);
        $('tree-revision').textContent=board.revision;
        renderTree();renderDrawings();drawContour();
      } else if(diagramWiring!==(actions.wiring()&&!archiveMode))renderDrawings();
      editor.sync();
      updateStatus();
      if(fresh)void refreshRuns();
    },
    selectObject,setView,setDock,setModule,setInspect,log,
    syncStatus:updateStatus,
    reading(frame) {
      lastFrame=frame;
      $('engineering-time').textContent='t '+(frame.ms/1000).toFixed(3)+' s';
      $('viewport-run-label').textContent=frame.ms>0?'虚拟时间 '+(frame.ms/1000).toFixed(3)+' s':'';
      if(performance.now()-lastDraw<180&&frame.ms!==0)return;
      lastDraw=performance.now();
      if(!properties.hidden)updatePropertyReadings();
      drawInstruments();
      if(contour)drawContour();
    },
    archived:refreshRuns,
    jobSelected(id){selectedRun=id;renderRunControls();drawInstruments();},
    libraryOpened() {setInspect('library');},
    openResults(id) {setView('jobs'); if(id)selectedRun=id;},
    updateBuild(source,logText) {
      editor.sync();
      if(lastBuild===logText)return;
      lastBuild=logText;
      const diagnostics=buildDiagnostics(logText??'');
      editor.setDiagnostics(diagnostics);
      $('problems-tab').textContent='问题'+(diagnostics.length?' '+diagnostics.length:'');
      $('engineering-diagnostics').replaceChildren(...(diagnostics.length?diagnostics.map(item=>{
        const button=control(item.severity+' · '+item.line+':'+item.column+'  '+item.message,()=>{
          if(project.source!==source)return;
          setView('code');editor.goTo(item.line,item.column);
        },'diagnostic-row');
        button.ondblclick=button.onclick;
        return button;
      }):[node('p','engineering-empty','没有编译诊断。')]));
    },
  };

  function updateStatus() {
    const firmwareState=$('tree-firmware-state');
    if(firmwareState)firmwareState.textContent=$('image-state').textContent;
    const text=$('notice').textContent||$('scene-hint').textContent;
    $('engineering-hint').textContent='提示  '+text;
    const status=$('sim-status').textContent;
    $('engineering-state').textContent=status;
    $('engineering-state').dataset.running=$('sim-status').dataset.running;
    if(project&&actions.wiring()) {
      query('.wiring-box').hidden=inspection!=='properties'||archiveMode;
    }
  }
}
