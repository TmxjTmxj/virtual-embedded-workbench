import fabrication from '../examples/custom-models/cat-v11-connectors.json' with {type:'json'};
import {catJoints} from './cat-profile.mjs';

export const catHeaders=fabrication.headers;
export const catMounts=fabrication.mounts;
// X/Z registration of the carrier outline relative to the original 8.9 STEP.
export const carrierReference=[-42.5,-27];
export const catPad=(ref,pin)=>'PCB:'+ref+'.'+pin;
const terminal=(id,index)=>'J:'+id+'.'+(index+1);
const contact=(location,pin)=>catPad(location,pin);
const color={ground:'#374955',power:'#b4493d',servo:'#bc811e',signal:'#377b83',audio:'#785a91'};
const colorsByKind={
  rcServo:['ground','power','servo'],sh1106:['ground','power','signal','signal'],
  catVoice:['ground','power','signal','signal'],catRadio:['ground','power','signal','signal'],
  catBattery:['ground','power'],catMic:['audio','audio'],catSpeaker:['audio','audio'],
};

const servoHeaders=[
  ['H23B',1,'H26',1],['H23A',9,'H25',5],['H23B',3,'H26',2],
  ['H23A',7,'H25',4],['H23B',5,'H26',3],
];
const fixtures=catJoints.map(({pin,label},index)=>{
  const [rail,positive,signal,signalPin]=servoHeaders[index];
  const right=index===1||index===3;
  return {id:'cat-servo-'+pin.toLowerCase(),kind:'rcServo',label:'SG90 '+label,
    pads:[contact(rail,positive+1),contact(rail,positive),contact(signal,signalPin)],
    position:index===4?[88,10,27]:[index<2?13:57,9,right?65:-12]};
});
fixtures.push(
  {id:'cat-display',kind:'sh1106',label:'H10 · OLED 4 芯线',pads:[1,2,3,4].map(pin=>catPad('H10',pin)),position:[-15,12,27]},
  {id:'cat-voice',kind:'catVoice',label:'U8 · SU-03T1',pads:[2,1,14,15].map(pin=>catPad('U8',pin)),integrated:true},
  {id:'cat-radio',kind:'catRadio',label:'H11 · 蓝牙',pads:[2,1,3,4].map(pin=>catPad('H11',pin)),integrated:true},
  {id:'cat-battery',kind:'catBattery',label:'BAT · 3.7 V 锂电池',pads:[1,2].map(pin=>catPad('BAT',pin)),position:[79,10,-12]},
  {id:'cat-mic',kind:'catMic',label:'MIC · 驻极体麦克风',pads:[1,2].map(pin=>catPad('MIC',pin)),position:[-9,10,11]},
  {id:'cat-speaker',kind:'catSpeaker',label:'SPK · 喇叭',pads:[1,2].map(pin=>catPad('SPK',pin)),position:[89,10,48]},
);
export const catFixtures=Object.fromEntries(fixtures.map(fixture=>[
  fixture.id,{...fixture,pins:fixture.pads.map((_,index)=>terminal(fixture.id,index))},
]));

const flatPads=Object.entries(catHeaders).flatMap(([ref,pins])=>Object.entries(pins).map(([pin,pad])=>[
  catPad(ref,pin),pad,
]));
const pcbAnchors=Object.fromEntries(flatPads.map(([id,{at:[x,z]}])=>[id,[x,6.1,z]]));
const moduleAnchors=Object.fromEntries(Object.values(catFixtures).flatMap(({pins,pads,position,integrated})=>
  pins.map((id,index)=>{
    if(integrated) {
      const [x,y,z]=pcbAnchors[pads[index]];
      return [id,[x,y+2.7,z]];
    }
    const [x,y,z]=position;
    return [id,[x+(index-(pins.length-1)/2)*2.54,y,z]];
  })));

export const catCarrierLayout={
  label:'原版 v1.1 专用载板',rows:0,x:0,z:0,length:78,width:54,height:0,maxParts:fixtures.length,
  maxWires:80,anchors:moduleAnchors,groups:[],fixtures:catFixtures,
};
const nets=Map.groupBy(flatPads.filter(([,pad])=>pad.net),([,pad])=>pad.net);

export function nativeCatBoard(board) {
  const groups=[...nets.values()].map(entries=>entries.map(([id])=>id));
  for(const [pin,[x,,z]] of Object.entries(board.anchors)) {
    const physical=flatPads.find(([,pad])=>Math.abs(pad.at[0]-x)<.001&&Math.abs(pad.at[1]-z)<.001);
    if(!physical||!physical[1].net)continue;
    const contactGroup=groups.find(group=>group.includes(physical[0]));
    contactGroup.push(pin);
  }
  return {...board,anchors:{...board.anchors,...pcbAnchors},nativeCarrier:true,breadboard:catCarrierLayout,
    render:{...board.render,holes:catMounts.map(({at:[x,z],drill})=>Array.from({length:16},(_,i)=>{
      const angle=-i*Math.PI/8;
      return [x+drill/2*Math.cos(angle),z+drill/2*Math.sin(angle)];
    }))},
    internalNets:[...board.internalNets,...groups.filter(group=>group.length>1)]};
}

export function catHarness(id,voiceRoute='socket') {
  const fixture=catFixtures[id];
  if(!fixture)return [];
  const pads=[...fixture.pads];
  // The supplied V1.2.1 runtime image transmits on B0 and receives on B1.
  // Its U8.14/15 holes have no USART1 copper on the February 11 carrier.
  if(id==='cat-voice'&&voiceRoute==='jumper') {
    pads[2]=catPad('H18',2);
    pads[3]=catPad('H18',3);
  } else if(id==='cat-voice'&&voiceRoute==='original') {
    pads[2]=catPad('U8',5);
    pads[3]=catPad('U8',6);
  }
  return pads.map((a,index)=>({
    id:id+'-'+(index+1),a,b:fixture.pins[index],lift:fixture.integrated?4:8,
    color:color[colorsByKind[fixture.kind][index]],
  }));
}

export const catSwitch={id:'cat-sw1',a:catPad('SW1',4),b:catPad('SW1',5),lift:4,color:color.power};
export function catVoiceRoute(wires) {
  const tx=wires.find(wire=>wire.id==='cat-voice-3')?.a;
  return tx===catPad('H18',2)?'jumper':tx===catPad('U8',5)?'original':'socket';
}

export function nativeCatSupply(node) {
  const [negative,positive]=catFixtures['cat-battery'].pins;
  const at=(ref,pin)=>node(catPad(ref,pin));
  const battery=node(negative)===at('U6',1)&&node(positive)===at('BAT',2);
  const switched=at('U6',2)===at('BAT',2);
  return {battery,switched,powered:battery&&switched};
}
