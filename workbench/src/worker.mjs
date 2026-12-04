import { createRuntime } from './runtime.mjs';

let uno;
let timer;
let runId;
function tick(substeps=4) {
  try {
    const frames = [];
    let fault;
    for (let i = 0; i < substeps; i++) {
      uno.advance(4);
      frames.push(uno.frame());
      if (frames.at(-1).conflict) {
        clearInterval(timer);
        fault=frames.at(-1).faultMessage+'。仿真已停止。';
        break;
      }
    }
    self.postMessage({ runId, type: 'frames', frames });
    if(fault)self.postMessage({runId,type:'fault',message:fault});
  } catch (error) {
    clearInterval(timer);
    self.postMessage({ runId, type: 'fault', message: error.message });
  }
}

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'start') {
      clearInterval(timer);
      runId = data.runId;
      uno = createRuntime(data);
      uno.setProbe(data.probe);
      uno.setTracePins(data.pins);
      timer = setInterval(tick, 16);
    } else if (uno && data.runId === runId) {
      if(['button','temperature','sensor-temperature','pot'].includes(data.type)) {
        const {type,value,partId,durationMs}=data;
        self.postMessage({runId,type:'input',input:{atMs:uno.ms,type,value,partId,durationMs}});
      }
      if (data.type === 'button') uno.pulseButton(data.durationMs,data.partId);
      if (['temperature','sensor-temperature','pot'].includes(data.type)) {
        if (data.type === 'temperature') uno.setTemperature(data.value);
        if (data.type === 'sensor-temperature') uno.setSensorTemperature(data.partId,data.value);
        if (data.type === 'pot') uno.setPartValue(data.partId,data.value);
        self.postMessage({runId,type:'frames',frames:[uno.frame()]});
      }
      if (data.type === 'probe') {
        uno.setProbe(data.name);
        self.postMessage({runId,type:'frames',frames:[uno.frame()]});
      }
      if (data.type === 'trace') uno.setTracePins(data.pins);
      if (data.type === 'pause') {clearInterval(timer);timer=undefined;}
      if (data.type === 'step'&&!timer)tick(1);
      if (data.type === 'continue') {
        clearInterval(timer);
        timer = setInterval(tick, 16);
      }
    }
  } catch (error) {
    clearInterval(timer);
    self.postMessage({ runId, type: 'fault', message: error.message });
  }
};
