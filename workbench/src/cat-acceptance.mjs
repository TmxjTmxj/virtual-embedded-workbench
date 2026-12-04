import {catHexBytes,motionJoints} from './cat-motion.mjs';

const joints=motionJoints.filter(joint=>joint.pin);
const readings=frame=>joints.map(({id,pin})=>frame.actuators.find(item=>item.status==='tracking'&&(item.pin===pin||!item.pin&&item.id===id))?.pulseUs??null);
const near=(actual,expected)=>actual.every((pulse,index)=>pulse!==null&&Math.abs(pulse-expected[index])<=1);
const show=value=>value===null?'—':Math.round(value);
const lights=frame=>['PB0','PB1'].map(pin=>frame.cat.leds.find(led=>led.pin===pin)?.duty??null);
const oled=frame=>frame.displays.find(display=>display.enabled)?.digest;
const suite=[
  {label:'站立',byte:0x31,expect:'五路 1500 µs，OLED 点亮',read(frame){
    const pwm=readings(frame),digest=oled(frame);
    return {pass:near(pwm,[1500,1500,1500,1500,1500])&&Boolean(digest),
      detail:pwm.map(show).join(' / ')+' µs · OLED '+(digest?'亮':'未就绪'),digest};
  }},
  {label:'坐下',byte:0x30,expect:'后腿约 722/2277 µs，OLED 换帧',read(frame,before){
    const pwm=readings(frame),digest=oled(frame);
    const changed=Boolean(before&&digest&&digest!==before);
    return {pass:near(pwm,[1500,1500,722,2277,1500])&&changed,
      detail:pwm.slice(2,4).map(show).join(' / ')+' µs · '+(changed?'已换帧':'未见表情换帧')};
  }},
  ...[[0x44,'开灯',100],[0x45,'关灯',0]].map(([byte,label,duty])=>({
    label,byte,expect:'PB0/PB1 均为 '+duty+'%',read(frame){
      const values=lights(frame);
      return {pass:values.every(value=>value===duty),detail:values.map(show).join(' / ')+'%'};
    },
  })),
];

export function createCatAcceptance(send) {
  let port,steps=[],running=false,index=0,pending,startDigest;
  function finish(state,detail,ms) {
    steps[index]={...steps[index],state,detail,ms};
    pending=undefined;
    running=++index<steps.length;
  }
  function cancel() {
    if(!running)return false;
    running=false;
    pending=undefined;
    steps=steps.map((step,i)=>i<index?step:{...step,state:'cancelled'});
    return true;
  }
  return {
    get running(){return running;},
    result(){return {port,running,steps:steps.map(step=>({...step}))};},
    start(channel){
      port=channel;
      steps=suite.map(({byte,label,expect})=>({byte,label,expect,state:'waiting'}));
      running=true;
      index=0;
      pending=startDigest=undefined;
    },
    cancel,
    clear(){cancel();steps=[];port=undefined;},
    sample(frame){
      if(!running)return false;
      const test=suite[index];
      if(!pending) {
        if(!send(port,[test.byte]))return false;
        pending={start:frame.ms,accepted:undefined};
        steps[index].state='running';
        return true;
      }
      const event=frame.uartInput;
      if(event?.port===port&&event.byte===test.byte) {
        if(!event.accepted) {
          finish('blocked',event.reason??'串口输入被拒绝',frame.ms);
          cancel();
          return true;
        }
        pending.accepted=event.atMs;
      }
      if(pending.accepted!==undefined&&frame.ms>=pending.accepted+80) {
        const actual=test.read(frame,startDigest);
        if(actual.pass) {
          if(index===0)startDigest=actual.digest;
          finish('passed',actual.detail,frame.ms);
          return true;
        }
        if(frame.ms>=pending.start+1000) {
          finish('failed',actual.detail,frame.ms);
          return true;
        }
      }
      if(pending.accepted===undefined&&frame.ms>=pending.start+1000) {
        finish('blocked','等待 RX '+catHexBytes([test.byte])+' 回执超时',frame.ms);
        cancel();
        return true;
      }
      return false;
    },
  };
}
