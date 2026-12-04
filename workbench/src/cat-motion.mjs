import {catJoints} from './cat-profile.mjs';
import {catFixtures} from './cat-carrier.mjs';

export const headJoint={
  id:'cat-display',label:'头部俯仰',pivot:[-59,19,0],axis:[0,0,-1],min:-15,max:35,
};
const legs=[
  {pivot:[-26,-13,33],separate:[0,0,1]},
  {pivot:[-26,-13,-33],separate:[0,0,-1]},
  {pivot:[27,-13,33],separate:[0,0,1]},
  {pivot:[27,-13,-33],separate:[0,0,-1]},
];
export const motionJoints=[
  headJoint,
  ...catJoints.map(({pin,label,direction},index)=>{
    const tail=index===4;
    return {id:'cat-servo-'+pin.toLowerCase(),pin,label,direction,
      ...(tail?{pivot:[49,-7,0],separate:[1,0,0]}:legs[index]),
      axis:tail?[1,0,0]:[0,0,1],min:-90,max:90};
  }),
];
export const catAxes=['X','−X','Y','−Y','Z','−Z'];
export const axisName=axis=>(axis.find(value=>value!==0)<0?'−':'')+'XYZ'[axis.findIndex(value=>value!==0)];
export const axisVector=axis=>Array.from('XYZ',letter=>axis.endsWith(letter)?axis.startsWith('−')?-1:1:0);
const mountIds=new Set(['carrier','controller',...Object.keys(catFixtures)]);

export function catCalibration(id,mounts) {
  const joint=motionJoints.find(item=>item.id===id);
  const defaults={offset:[0,0,0],...(joint?{axis:axisName(joint.axis),min:joint.min,max:joint.max,zero:0}:{})};
  return mounts?.[id]??defaults;
}

export function normalizeCatMounts(value) {
  if(value===undefined)return;
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('CAT 装配基准格式无效。');
  const mounts=[];
  for(const [id,mount] of Object.entries(value)) {
    if(!mountIds.has(id)||!mount||!Array.isArray(mount.offset)||mount.offset.length!==3||
      mount.offset.some(n=>!Number.isFinite(n)||Math.abs(n)>40))throw new Error('安装偏移应在 −40 至 40 mm 内。');
    const {offset,axis,min,max,zero}=mount;
    const joint=motionJoints.find(item=>item.id===id);
    if(joint&&(!catAxes.includes(axis)||![min,max,zero].every(Number.isFinite)||
       min< -180||max>180||min>=max||zero<min||zero>max)) {
      throw new Error('关节限位须位于 −180° 至 180°，零位须在最小和最大角度之间。');
    }
    const entry={offset:[...offset],...(joint?{axis,min,max,zero}:{})};
    if(JSON.stringify(entry)!==JSON.stringify(catCalibration(id)))mounts.push([id,entry]);
  }
  return mounts.length?Object.fromEntries(mounts.sort(([left],[right])=>left.localeCompare(right))):undefined;
}

export function jointAngle(joint,value) {
  const angle=Number.isFinite(value)?value:0;
  return Math.min(joint.max,Math.max(joint.min,angle));
}

export function servoAngle(joint,actuator) {
  return actuator?.status==='tracking'?jointAngle(joint,(actuator.commandPercent-50)*1.8*joint.direction):null;
}

export function parseCatBytes(value,format) {
  if(format==='hex') {
    const tokens=value.trim().split(/[\s,，]+/);
    if(tokens.length>16||tokens.some(token=>!/^(?:0x)?[\da-f]{2}$/i.test(token))) {
      throw new Error('输入 1–16 个两位 HEX 字节，例如 31 30 或 0x44。');
    }
    return tokens.map(token=>parseInt(token,16));
  }
  if(format!=='ascii'||!/^[\x20-\x7e]{1,16}$/.test(value))throw new Error('ASCII 输入允许 1–16 个可打印字符。');
  return Array.from(value,character=>character.charCodeAt(0));
}

export const catHexBytes=bytes=>bytes.map(byte=>byte.toString(16).toUpperCase().padStart(2,'0')).join(' ');
