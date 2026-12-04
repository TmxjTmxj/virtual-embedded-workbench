import {catVoiceRoute} from './cat-carrier.mjs';
import {assemblyItems} from './cat-mechanical.mjs';
import {catBoardId,catCommands,catPorts} from './cat-profile.mjs';
import {catAxes,catCalibration,catHexBytes,headJoint,jointAngle,motionJoints,parseCatBytes,servoAngle} from './cat-motion.mjs';
import {createCatAcceptance} from './cat-acceptance.mjs';
import {showCatAssembly} from './cat-viewport.mjs';
import {setupCatWorkflow} from './cat-workflow.mjs';
import {paintOled} from './oled-frame.mjs';

export function setupCatPanel(host,{build,run,step,send,saveFirmware,rewire,upgrade,download,calibrate}) {
  host.innerHTML=`
    <div class="cat-toolbar">
      <button type="button" data-build>编译 CAT 固件</button><button type="button" data-run>运行仿真</button>
      <button type="button" data-step hidden>单步 20 ms</button>
      <button type="button" data-switch-view aria-pressed="false">输入输出</button>
      <button type="button" data-hex disabled>下载主控 HEX</button><button type="button" data-elf disabled>下载 ELF</button>
      <output data-state></output>
    </div>
    <div class="cat-work">
      <section class="cat-model">
        <div class="cat-model-head"><h3>机械装配</h3><select aria-label="CAT 机械视图">
          <option value="assembled">整机装配</option><option value="transparent">透视装配</option>
          <option value="exploded">爆炸视图</option><option value="housing">原始外壳</option>
        </select><button type="button" data-fit>适合装配</button></div>
        <div class="cat-mesh">加载 STEP 网格…</div>
        <div class="cat-model-caption"><small data-cad></small>
          <label data-explode hidden>分离距离 <input type="range" aria-label="爆炸分离距离" data-spread min="5" max="45" value="24"></label>
        </div>
      </section>
      <aside class="cat-inspector">
        <section data-joint-panel aria-label="CAT 装配与关节">
          <div class="cat-section-head"><h3>关节与零部件</h3><button type="button" data-lift>抬头试动</button></div>
          <div class="cat-joint-editor">
            <div><strong data-joint-label></strong><output data-angle></output></div>
            <label>关节角度 <input type="range" data-angle-input aria-label="CAT 关节角度" step="1"></label>
            <p data-joint-note></p>
            <div class="cat-inline">
              <label><input type="checkbox" data-follow checked> 腿和尾随固件</label>
              <button type="button" data-center>关节归零</button>
            </div>
          </div>
          <div class="cat-inline cat-inspector-actions">
            <button type="button" data-focus>定位选中件</button>
            <button type="button" data-isolate aria-pressed="false">单独查看</button>
            <button type="button" data-mate>拆下</button>
          </div>
          <div class="cat-part-list" role="group" aria-label="CAT 零部件"></div>
          <details class="cat-mount-editor" data-mount-editor>
            <summary>装配基准</summary>
            <form data-mount-form novalidate>
              <div class="cat-parameter-grid">
                <label>X 偏移 (mm)<input type="number" step="any" data-mount-x></label>
                <label>Y 偏移 (mm)<input type="number" step="any" data-mount-y></label>
                <label>Z 偏移 (mm)<input type="number" step="any" data-mount-z></label>
              </div>
              <div class="cat-parameter-grid" data-joint-parameters>
                <label>局部轴向<select data-mount-axis></select></label>
                <label>零位 (°)<input type="number" step="any" data-mount-zero></label>
                <label>最小角度 (°)<input type="number" step="any" data-mount-min></label>
                <label>最大角度 (°)<input type="number" step="any" data-mount-max></label>
              </div>
              <div class="cat-inline"><button type="submit">保存装配基准</button>
                <button type="button" data-mount-reset>恢复默认基准</button></div>
              <output data-mount-message role="status"></output>
            </form>
          </details>
        </section>
        <section data-io-panel aria-label="CAT 输入输出" hidden>
          <div class="cat-section-head"><h3>串口输入</h3><output data-port-state></output></div>
          <div class="cat-command">
            <label>通道 <select aria-label="CAT 输入通道"></select></label>
            <div class="cat-presets" role="group" aria-label="常用动作"></div>
            <div class="cat-inline cat-action">
              <label>动作 <select aria-label="CAT 动作"></select></label>
              <button type="button" data-send>发送动作</button>
            </div>
            <form class="cat-raw">
              <select aria-label="CAT 输入格式" data-format><option value="hex">HEX</option><option value="ascii">ASCII</option></select>
              <input aria-label="CAT 原始字节" data-bytes placeholder="31 30 或 0x44" autocomplete="off" maxlength="95">
              <button type="submit" data-send-raw>发送字节</button>
            </form>
            <output data-command role="status"></output>
          </div>
          <div class="cat-observation">
            <output data-binding-state></output>
            <output data-motion-state aria-live="polite"></output>
          </div>
          <div class="cat-section-head"><h3>输出监测</h3><button type="button" data-log disabled>导出记录</button></div>
          <div class="cat-output">
            <div class="cat-screen"><canvas width="128" height="64" aria-label="CAT OLED 实时表情"></canvas><output data-display>等待固件</output></div>
            <div class="cat-leds"><output data-led="PB0">PB0 —</output><output data-led="PB1">PB1 —</output></div>
          </div>
          <div class="cat-log" role="region" aria-label="CAT 串口收发记录"><ol></ol></div>
          <div class="cat-section-head cat-validation"><h3>联调验收</h3>
            <button type="button" data-bench-start>运行验收</button>
            <button type="button" data-bench-cancel hidden>停止验收</button></div>
          <output data-bench-state></output>
          <ol class="cat-test-results" data-bench-results></ol>
        </section>
      </aside>
      <section class="cat-joints"><h3>五路舵机输出 <small data-frame-time></small></h3><div class="cat-joint-grid"></div></section>
    </div>
    <section class="cat-kit" aria-label="CAT 装配工序"></section>`;

  const find=selector=>host.querySelector(selector);
  const tab=document.getElementById('cat-tab');
  const mode=find('[aria-label="CAT 机械视图"]');
  const port=find('[aria-label="CAT 输入通道"]');
  const command=find('[aria-label="CAT 动作"]');
  const partList=find('.cat-part-list');
  const portState=find('[data-port-state]');
  const output=find('[data-command]');
  const state=find('[data-state]');
  const canvas=find('.cat-screen canvas');
  const angleInput=find('[data-angle-input]');
  const follow=find('[data-follow]');
  const isolateButton=find('[data-isolate]');
  const mate=find('[data-mate]');
  const logTarget=find('.cat-log ol');
  const acceptance=createCatAcceptance(send);
  for(const axis of catAxes)find('[data-mount-axis]').add(new Option(axis,axis));
  const syncWorkflow=setupCatWorkflow(find('.cat-kit'),{rewire,upgrade});
  const servoJoints=motionJoints.filter(joint=>joint.pin);
  const presets=[0x31,0x30,0x29,0x33,0x34,0x35,0x36,0x40,0x41,0x43,0x44,0x45].map(byte=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=catCommands.find(([value])=>value===byte)[1];
    button.onclick=()=>queue([byte]);
    find('.cat-presets').append(button);
    return button;
  });
  for(const [id,{label}] of Object.entries(catPorts))port.add(new Option(label,id));
  for(const [byte,label] of catCommands)command.add(new Option(label+' · '+catHexBytes([byte]),byte));
  command.value='49';
  const joints=servoJoints.map(joint=>{
    const row=document.createElement('div');
    const name=document.createElement('strong');
    name.textContent=joint.label+' · '+joint.pin;
    const value=document.createElement('output');
    const track=document.createElement('meter');
    track.min=0;track.max=180;track.value=90;
    track.setAttribute('aria-label',joint.label+'角度指令');
    row.append(name,value,track);
    find('.cat-joint-grid').append(row);
    return {joint,value,track};
  });
  const rows=assemblyItems.map(item=>{
    const button=document.createElement('button');
    button.type='button';
    const label=document.createElement('span'),status=document.createElement('small');
    label.textContent=item.label;
    button.append(label,status);
    button.onclick=()=>select(item.id);
    partList.append(button);
    return {item,button,status};
  });

  let project,cad,frame,projectId,parts,mounts,loaded=false,playing=false,locked=false,manualAssembly=false;
  let selected=headJoint.id,isolated=false,queued=0,voiceRoute='socket';
  let manualPort=false,observation,paused=false;
  const pose=new Map();
  const events=[];
  const installed=id=>project?.parts.some(part=>part.id===id);
  const selectedJoint=()=>motionJoints.find(joint=>joint.id===selected);
  function getAngle(joint) {
    const calibration=catCalibration(joint.id,mounts);
    if(joint.pin&&follow.checked)return cad?.getAngle(joint.id)??jointAngle(calibration,
      (servoAngle(joint,frame?.actuators.find(item=>item.id===joint.id))??0)+calibration.zero);
    return jointAngle(calibration,pose.get(joint.id)??calibration.zero);
  }
  function editor() {
    const joint=selectedJoint();
    const item=assemblyItems.find(entry=>entry.id===selected);
    find('[data-joint-label]').textContent=joint?.label??item.label;
    const angle=joint?getAngle(joint):0;
    find('[data-angle]').value=joint?angle.toFixed(0)+'°':'';
    angleInput.disabled=!joint||!installed(selected);
    if(joint) {
      const calibration=catCalibration(joint.id,mounts);
      angleInput.min=calibration.min;
      angleInput.max=calibration.max;
      angleInput.value=Math.round(angle);
    }
    find('[data-joint-note]').textContent=!joint?'固定安装':
      !joint.pin?'俯仰铰链试装，原版主控无头部舵机输出。':
      (follow.checked?'跟随 '+joint.pin+' 的实际 PWM。拖动可切到手动。':'手动预览角度，固件输出仍在下方显示。');
    find('[data-center]').disabled=angleInput.disabled;
    mate.disabled=!item.fixture||project?.breadboard!=='carrier'||locked;
    mate.textContent=item.fixture&&!installed(selected)?'安装并接线':'拆下';
    for(const row of rows) {
      row.button.setAttribute('aria-pressed',String(row.item.id===selected));
      row.status.textContent=row.item.fixture?(installed(row.item.id)?'已装':'未装'):'基准';
    }
  }
  function updatePose() {
    if(!cad)return;
    for(const joint of motionJoints)if(!joint.pin||!follow.checked)cad.angle(joint.id,getAngle(joint));
    cad.read(frame,follow.checked);
  }
  function editMount() {
    const details=find('[data-mount-editor]');
    details.hidden=project?.breadboard!=='carrier'||selected==='housing';
    if(details.hidden)return;
    const joint=selectedJoint(),value=catCalibration(selected,mounts);
    find('[data-joint-parameters]').hidden=!joint;
    for(const [index,key] of ['x','y','z'].entries())find('[data-mount-'+key+']').value=value.offset[index];
    if(joint)for(const key of ['axis','min','max','zero'])find('[data-mount-'+key+']').value=value[key];
    for(const field of details.querySelectorAll('input,select,button'))field.disabled=locked;
    find('[data-mount-message]').value=mounts?.[selected]?'已保存到工程':'使用默认基准';
  }
  function select(id) {
    selected=id;
    if(id!=='housing'&&mode.value==='housing') {
      mode.value='assembled';
      setView();
    }
    cad?.select(id,isolated);
    if(isolated)cad?.fit(id,id===headJoint.id);
    editor();
    editMount();
  }
  function setAngle(value) {
    const joint=selectedJoint();
    if(!joint||!installed(selected))return;
    if(joint.pin&&follow.checked) {
      for(const servo of servoJoints)pose.set(servo.id,getAngle(servo));
      follow.checked=false;
    }
    pose.set(joint.id,jointAngle(catCalibration(joint.id,mounts),value));
    updatePose();
    editor();
  }
  function controls() {
    const channel=frame?.cat.ports[port.value];
    const canSend=(playing||paused)&&channel?.ready&&channel.connected&&queued===0&&!acceptance.running;
    for(const button of [...presets,find('[data-send]'),find('[data-send-raw]')])button.disabled=!canSend;
    find('[data-bench-start]').disabled=!canSend||!playing;
    port.disabled=acceptance.running;
    portState.value=queued?(playing?'队列 ':'待单步发送 ')+queued+' 字节':!playing&&!paused?'仿真未运行':!channel?.ready?'等待主控':
      channel.connected?(paused?'通道接通 · 单步推进':'通道接通'):'线路不通 · 检查供电及 TX/RX 交叉接线';
  }
  function renderAcceptance() {
    const {running,steps}=acceptance.result();
    const status={waiting:'等待',running:'采样',passed:'通过',failed:'失败',blocked:'受阻',cancelled:'未执行'};
    const passed=steps.filter(step=>step.state==='passed').length;
    find('[data-bench-state]').value=steps.length?(running?'进行中 · ':'')+passed+' / '+steps.length+' 项通过':'';
    find('[data-bench-cancel]').hidden=!running;
    find('[data-bench-results]').replaceChildren(...steps.map(step=>{
      const row=document.createElement('li');
      const name=document.createElement('strong');
      name.textContent=step.label+' · '+status[step.state];
      row.append(name,document.createTextNode(' '+(step.detail??step.expect)));
      row.dataset.state=step.state;
      row.title=step.expect;
      return row;
    }));
    if(steps.length)find('[data-log]').disabled=false;
    controls();
  }
  function queue(bytes) {
    if(!send(port.value,bytes)) {
      output.value='仿真未运行或上一批字节仍在发送。';
      return;
    }
    queued=bytes.length;
    output.value='等待注入 '+catHexBytes(bytes);
    controls();
  }
  function record(event,text) {
    events.push(event);
    if(events.length>60)events.shift();
    const li=document.createElement('li');
    li.textContent=text;
    logTarget.prepend(li);
    if(logTarget.children.length>60)logTarget.lastElementChild.remove();
    find('[data-log]').disabled=false;
  }
  function reset() {
    frame=undefined;
    observation=undefined;
    find('[data-motion-state]').value='';
    find('[data-binding-state]').value='';
    queued=0;
    events.length=0;
    logTarget.replaceChildren();
    find('[data-log]').disabled=true;
    acceptance.cancel();
    renderAcceptance();
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    delete canvas.dataset.digest;
    output.value='';
    find('[data-display]').value='等待固件';
    find('[data-frame-time]').textContent='';
    for(const pin of ['PB0','PB1'])find('[data-led="'+pin+'"]').value=pin+' —';
    for(const {value,track} of joints) {
      value.value='—';
      track.value=90;
    }
    updatePose();
    controls();
  }
  function setView() {
    const spread=find('[data-spread]');
    find('[data-explode]').hidden=mode.value!=='exploded';
    cad?.mode(mode.value,spread.valueAsNumber);
  }
  find('[data-build]').onclick=build;
  find('[data-run]').onclick=run;
  find('[data-step]').onclick=step;
  find('[data-elf]').onclick=()=>saveFirmware('elf');
  find('[data-hex]').onclick=()=>saveFirmware('hex');
  find('[data-switch-view]').onclick=event=>{
    const active=find('[data-io-panel]').hidden;
    find('[data-io-panel]').hidden=!active;
    find('[data-joint-panel]').hidden=active;
    event.currentTarget.textContent=active?'返回关节':'输入输出';
    event.currentTarget.setAttribute('aria-pressed',String(active));
  };
  find('[data-lift]').onclick=()=>{
    if(mode.value==='housing') {mode.value='assembled';setView();}
    select(headJoint.id);
    setAngle(25);
  };
  find('[data-focus]').onclick=()=>cad?.fit(selected,selected===headJoint.id);
  find('[data-fit]').onclick=()=>cad?.fit();
  isolateButton.onclick=()=>{
    isolated=!isolated;
    isolateButton.setAttribute('aria-pressed',String(isolated));
    cad?.select(selected,isolated);
    if(isolated)cad?.fit(selected,selected===headJoint.id);
    else cad?.fit();
  };
  mate.onclick=()=>rewire({id:selected,enabled:!installed(selected),voiceRoute});
  angleInput.oninput=()=>setAngle(angleInput.valueAsNumber);
  find('[data-center]').onclick=()=>setAngle(catCalibration(selected,mounts).zero??0);
  find('[data-mount-form]').onsubmit=event=>{
    event.preventDefault();
    try {
      const number=key=>find('[data-mount-'+key+']').valueAsNumber;
      const offset=['x','y','z'].map(number);
      const joint=selectedJoint();
      calibrate(selected,{offset,...(joint?{axis:find('[data-mount-axis]').value,
        min:number('min'),max:number('max'),zero:number('zero')}:{})});
      editMount();
    } catch(error) {find('[data-mount-message]').value=error.message;}
  };
  find('[data-mount-reset]').onclick=()=>{calibrate(selected,null);editMount();};
  follow.onchange=()=>{
    if(!follow.checked)for(const joint of servoJoints)pose.set(joint.id,cad?.getAngle(joint.id)??0);
    updatePose();
    editor();
  };
  mode.onchange=()=>{
    if(mode.value==='housing')select('housing');
    setView();
    cad?.fit();
  };
  find('[data-spread]').oninput=setView;
  port.onchange=controls;
  find('[data-format]').onchange=event=>{
    find('[data-bytes]').placeholder=event.target.value==='ascii'?'1 或 10':'31 30 或 0x44';
  };
  find('[data-send]').onclick=()=>queue([Number(command.value)]);
  port.onchange=()=>{manualPort=true;controls();};
  find('.cat-raw').onsubmit=event=>{
    event.preventDefault();
    try {queue(parseCatBytes(find('[data-bytes]').value,find('[data-format]').value));}
    catch(error){output.value=error.message;}
  };
  find('[data-bench-start]').onclick=()=>{acceptance.start(port.value);renderAcceptance();};
  find('[data-bench-cancel]').onclick=()=>{acceptance.cancel();renderAcceptance();};
  find('[data-log]').onclick=()=>download(JSON.stringify({
    events,acceptance:acceptance.result(),outputs:frame&&{ms:frame.ms,pwm:frame.actuators,leds:frame.cat.leds,oled:frame.displays},
  },null,2),'application/json','CAT-io-log.json');
  return {
    show() {
      if(loaded||manualAssembly)return;
      loaded=true;
      const mesh=find('.cat-mesh');
      void showCatAssembly(mesh,find('[data-cad]'),{pick:select,paint:paintOled}).then(view=>{
        cad=view;
        cad.sync(parts??[]);
        cad.calibrate(mounts);
        setView();
        cad.select(selected,isolated);
        updatePose();
        cad.fit();
      }).catch(error=>{
        mesh.textContent=error.message;
        loaded=false;
      });
    },
    sync(next,active,compiling,readOnly,pausedForStep=false) {
      tab.hidden=next.board!==catBoardId;
      if(tab.hidden)return;
      project=next;
      const manual=next.breadboard==='free';
      if(manualAssembly!==manual) {
        manualAssembly=manual;
        host.classList.toggle('cat-manual-assembly',manual);
        find('.cat-model').hidden=find('.cat-kit').hidden=find('[data-joint-panel]').hidden=find('[data-switch-view]').hidden=manual;
        find('[data-io-panel]').hidden=!manual;
      }
      const previousLocked=locked;
      playing=active;
      paused=pausedForStep;
      locked=readOnly||compiling;
      if(next.id!==projectId) {
        projectId=next.id;
        manualPort=false;
        voiceRoute='socket';
        pose.clear();
        follow.checked=true;
        selected=headJoint.id;
        isolated=false;
        isolateButton.setAttribute('aria-pressed','false');
        cad?.select(selected,false);
        acceptance.clear();
        reset();
      }
      if(mounts!==next.catMounts||previousLocked!==locked) {
        mounts=next.catMounts;
        cad?.calibrate(mounts);
        updatePose();
      }
      if(next.wires.some(wire=>wire.id==='cat-voice-3'))voiceRoute=catVoiceRoute(next.wires);
      if(!manualAssembly)syncWorkflow(next,locked);
      if(parts!==next.parts) {
        parts=next.parts;
        cad?.sync(parts);
        updatePose();
      }
      find('[data-build]').disabled=locked;
      find('[data-elf]').disabled=find('[data-hex]').disabled=compiling||!(next.firmware?.source===next.source&&next.firmware?.elf);
      const runButton=find('[data-run]');
      runButton.disabled=document.getElementById('run').disabled;
      find('[data-step]').hidden=!paused;
      find('[data-step]').disabled=document.getElementById('step-simulation').disabled;
      runButton.textContent=active?'暂停':document.getElementById('run').textContent.trim();
      state.textContent=compiling?'正在构建':active?'仿真运行中':paused?'仿真已暂停':next.firmware?.elf?'固件已就绪':'等待编译固件';
      find('[data-lift]').disabled=!installed(headJoint.id);
      editor();
      if(!find('[data-mount-editor]').matches(':focus-within'))editMount();
      controls();
    },
    reset,
    read(next) {
      const previous=frame;
      frame=next;
      if(!manualPort&&!queued&&!acceptance.running&&!next.cat.ports[port.value]?.connected) {
        const connected=Object.entries(next.cat.ports).find(([,value])=>value.connected&&value.ready);
        if(connected)port.value=connected[0];
      }
      updatePose();
      if(follow.checked&&selectedJoint()?.pin)editor();
      find('[data-frame-time]').textContent=next.ms+' ms';
      const display=next.displays.find(item=>item.id==='cat-display')??next.displays[0];
      paintOled(canvas,display);
      find('[data-display]').value=next.cat.oledConnected?
        (display?.enabled?'SH1106 · '+next.cat.transfers+' 组写入':'等待屏幕初始化'):'OLED 未接通';
      for(const {pin,duty} of next.cat.leds)find('[data-led="'+pin+'"]').value=pin+' '+duty.toFixed(1)+'%';
      for(const {joint,value,track} of joints) {
        const item=next.actuators.find(actuator=>actuator.pin===joint.pin||!actuator.pin&&actuator.id===joint.id);
        const angle=servoAngle(joint,item);
        value.value=angle===null?(item?.status==='no-power'?'供电断开':item?'无 PWM':'未装配'):
          (angle+90).toFixed(0)+'° · '+item.pulseUs.toFixed(0)+' µs';
        track.value=angle===null?90:angle+90;
      }
      const event=next.uartInput;
      if(event) {
        queued=Math.max(0,queued-1);
        output.value=event.accepted?'已注入 0x'+catHexBytes([event.byte]):event.reason;
        record(event,event.atMs+' ms · '+catPorts[event.port].label+' RX '+catHexBytes([event.byte])+
          (event.accepted?' ✓':' · '+event.reason));
        const label=catCommands.find(([byte])=>byte===event.byte)?.[1];
        if(event.accepted&&label&&!acceptance.running) {
          const parameter=event.byte===0x38||event.byte===0x39;
          observation=parameter?undefined:{label,byte:event.byte,start:event.atMs,before:previous??next};
          find('[data-motion-state]').value=label+(parameter?' · 参数字节已送达，可继续运行对应动作':' · 已送达，正在等待输出变化');
        }
      }
      for(const key of Object.keys(catPorts)) {
        const bytes=next.cat.uartTx[key];
        if(bytes.length)record({type:'uart-tx',port:key,bytes,ms:next.ms},
          next.ms+' ms · '+catPorts[key].label+' TX '+catHexBytes(bytes));
      }
      if(next.cat.uartTx.dropped)record({type:'uart-overflow',count:next.cat.uartTx.dropped,ms:next.ms},
        next.ms+' ms · TX 采样缓冲超出 '+next.cat.uartTx.dropped+' 字节');
      if(playing&&acceptance.sample(next))renderAcceptance();
      if(manualAssembly) {
        const active=new Set(next.actuators.filter(item=>item.status==='tracking').map(item=>item.id));
        const linked=(project?.mechanical?.mates??[]).filter(mate=>!mate.suppressed&&active.has(mate.servo)).length;
        const value='有效舵机 '+active.size+' 路 · 受驱动铰链 '+linked+' 个';
        const status=find('[data-binding-state]');
        if(status.value!==value)status.value=value;
      }
      if(observation) {
        const {label,byte,start,before}=observation;
        const tail=byte===0x40;
        const isLight=byte>=0x44&&byte<=0x47;
        const changed=isLight?next.cat.leds.filter(led=>Math.abs(led.duty-(before.cat.leds.find(prev=>prev.pin===led.pin)?.duty??0))>.01):
          next.actuators.filter(item=>item.status==='tracking'&&(!tail||item.pin==='PA6')&&
            Math.abs(item.pulseUs-(before.actuators.find(old=>old.id===item.id)?.pulseUs??item.pulseUs))>=1);
        if(changed.length||next.ms-start>=2000) {
          const result=changed.length?'观测到 '+changed.map(item=>item.pin).join('、')+(isLight?' 占空比变化':' 脉宽变化'):'2 s 虚拟时间内未观测到对应输出变化';
          find('[data-motion-state]').value=label+' · '+result;
          record({type:'cat-output-observation',byte,ms:next.ms,changed:changed.map(item=>item.pin)},next.ms+' ms · '+label+' · '+result);
          observation=undefined;
        }
      }
      controls();
    },
  };
}
