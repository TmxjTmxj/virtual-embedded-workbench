import {catFixtures,catVoiceRoute,catPad,catSwitch,nativeCatSupply} from './cat-carrier.mjs';
import {circuitBoard,topology} from './circuit.mjs';

export function setupCatWorkflow(host,{rewire,upgrade}) {
  host.innerHTML=`
    <div data-cat-legacy hidden>当前工程使用早期面包板联调模板。<button type="button" data-upgrade>按 v1.1 载板新建副本</button></div>
    <details data-cat-native hidden>
      <summary>原版焊接、插接与烧录 <output data-power></output></summary>
      <div class="cat-workflow">
        <section aria-label="装配工序">
          <ol>
            <li><strong>焊接载板</strong> 按 2025-02-11 PCB 丝印先焊 0805 阻容、LED，再装 H14/H17 核心板排母、H10/H11/H18、U8、MIC/SPK、U6、SW1 和电池座。断电检查焊桥、极性及电源对地。</li>
            <li><strong>电源验收</strong> BAT 的 3.7 V 经 SW1 进入 U6，U6 输出 5 V 到 H23 舵机排针和 STM32 核心板，核心板稳压出 3.3 V 给 OLED 和蓝牙。先脱开舵机验电，再逐个插入。</li>
            <li><strong>主控烧录</strong> 正常供电，拔下 U8，CH340 用 3.3 V TTL 接 H18.2/3/4（TXD→PA10、RXD→PA9、共地）。BOOT0=1、BOOT1=0 后复位，写入并校验本页 HEX，BOOT0 拨回 0 再复位。</li>
            <li><strong>语音另烧</strong> SU-03T1 脱离载板，CH340 TXD→B6、RXD→B7、共地。厂商更新工具选择 SU-03T1 的串口升级镜像，进入等待后给模块上电。装回前核对运行串口和 MIC/SPK。</li>
            <li><strong>安装与试动</strong> OLED 通过四芯线接 H10，蓝牙插 H11。五个 SG90 先空载到中位，断电后按原作者示范装舵盘和腿，悬空逐路核对方向。起立、蹲下后再落地验证，行走中复位需检查电源压降。</li>
          </ol>
        </section>
        <section aria-label="实物插接">
          <div class="cat-harness-options">
            <label>SW1 <input type="checkbox" data-switch></label>
            <label>SU-03T1 运行串口 <select data-voice-route aria-label="SU-03T1 运行串口">
              <option value="socket">新语音镜像 · 原插座</option>
              <option value="jumper">新语音镜像 · B0/B1 转接</option>
              <option value="original">匹配的旧语音镜像 · B7/B6</option>
            </select></label>
          </div>
          <p data-voice-check></p>
          <table class="cat-harness"><thead><tr><th>器件</th><th>载板端点</th><th>插接</th></tr></thead><tbody></tbody></table>
        </section>
      </div>
    </details>`;
  const native=host.querySelector('[data-cat-native]');
  const legacy=host.querySelector('[data-cat-legacy]');
  const state=host.querySelector('[data-power]');
  const voiceCheck=host.querySelector('[data-voice-check]');
  const switchInput=host.querySelector('[data-switch]');
  const routeInput=host.querySelector('[data-voice-route]');
  const body=host.querySelector('tbody');
  host.querySelector('[data-upgrade]').onclick=upgrade;
  switchInput.onchange=()=>rewire({switchOn:switchInput.checked});
  routeInput.onchange=()=>rewire({id:'cat-voice',enabled:true,voiceRoute:routeInput.value});
  function row(fixture) {
    const item=body.insertRow();
    item.insertCell().textContent=fixture.label;
    const pads=item.insertCell();
    const enabled=document.createElement('input');
    enabled.type='checkbox';
    enabled.setAttribute('aria-label',fixture.label+' 插接');
    enabled.onchange=()=>rewire({id:fixture.id,enabled:enabled.checked,voiceRoute:routeInput.value});
    item.insertCell().append(enabled);
    return {fixture,pads,enabled};
  }
  const rows=Object.values(catFixtures).map(row);
  let previousParts,previousWires,previousLocked;
  return (project,locked)=>{
    const isNative=project.breadboard==='carrier';
    native.hidden=!isNative;
    legacy.hidden=isNative;
    host.querySelector('[data-upgrade]').disabled=locked;
    if(!isNative)return;
    if(previousParts===project.parts&&previousWires===project.wires&&previousLocked===locked)return;
    previousParts=project.parts;
    previousWires=project.wires;
    previousLocked=locked;
    const board=circuitBoard(project);
    const node=topology(project.wires,false,project.scenario,project.parts,board);
    const supply=nativeCatSupply(node);
    state.value=supply.powered?'BAT → SW1 → U6 接通':supply.battery?'SW1 断开':'BAT 未接';
    switchInput.checked=project.wires.some(wire=>wire.id===catSwitch.id);
    switchInput.disabled=routeInput.disabled=locked;
    routeInput.value=catVoiceRoute(project.wires);
    const voice=catFixtures['cat-voice'];
    const routed=node(voice.pins[2])===node(catPad('H18',2))&&node(voice.pins[3])===node(catPad('H18',3));
    voiceCheck.textContent=routed?(routeInput.value==='original'?
      '仅用于已配置 B7 TX、B6 RX 的运行镜像。': 'B0 TX → PA10，B1 RX ← PA9。H18 实物烧录前须断开语音转接。'):
      '新镜像用 B0/B1，旧载板 U8 的串口铜箔接 B7/B6。按原插座插入时，主控收不到语音指令。';
    for(const {fixture,pads,enabled} of rows) {
      enabled.disabled=locked;
      enabled.checked=project.parts.some(part=>part.id===fixture.id);
      const linked=fixture.pins.map((pin,index)=>{
        const wire=project.wires.find(wire=>wire.b===pin||wire.a===pin);
        return !wire?(enabled.checked?'开路':fixture.pads[index]):wire.b===pin?wire.a:wire.b;
      });
      pads.textContent=linked.map(pin=>pin.replace(/^PCB:/,'')).join(' · ');
    }
  };
}
