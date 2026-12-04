import {readFile} from 'node:fs/promises';
import {f407EnvironmentExample} from '../../scripts/f407-environment.mjs';
import {breadboards,hole,partFootprint} from '../../src/circuit.mjs';
import {parseProject} from '../../src/project-file.mjs';

export async function mixedProject() {
  const environment=await f407EnvironmentExample();
  const elf=(await readFile(new URL('../../firmware/f407-environment/mixed.elf',import.meta.url))).toString('base64');
  const board=environment.board;
  const footprint=(kind,start)=>partFootprint(kind,hole(start),1,breadboards.full);
  const wires=[
    ['button-in','PB1','C34'],['button-vcc','F6','H36'],
    ['led-feed','PE7','C26'],['led-ground','GND2','C30'],
    ['display2-power','H6','G21'],['display2-ground','F5','G20'],
    ['display2-scl','F7','G22'],['display2-sda','F8','G23'],['display2-sa0','I6','G24'],
  ].map(([id,a,b])=>({id,a:/^[A-J]\d+$/.test(a)?hole(a):a,b:hole(b),color:'#47827d',lift:10}));
  return parseProject({...environment,board,scenario:'blank',name:'F407 GPIO / I²C 并行',
    breadboard:'full',testPlan:mixedPlan(),firmware:{elf,source:environment.source,origin:'elf'},
    wires:[...environment.wires,...wires],parts:[...environment.parts,
      {id:'button',kind:'button',pins:footprint('button','E34')},
      {id:'led',kind:'led',pins:footprint('led','B29')},
      {id:'led-resistor',kind:'resistor',pins:footprint('resistor','A26'),value:330},
      {id:'display2',kind:'ssd1306',pins:footprint('ssd1306','J20')},
    ]});
}

export function mixedPlan(sensorConnected=true) {
  const button={type:'button',partId:'button',atMs:30,durationMs:80};
  return {version:1,cases:[{id:'mixed-gpio-i2c',durationMs:450,actions:[button],checks:[
    {type:'gpio',pin:'PE7',atMs:80,value:1},
    {type:'branchCurrent',partId:'led',atMs:80,unit:'mA',value:3.93,tolerance:.25},
    {type:'serial',atMs:450,includes:sensorConnected?'TEMP_CENTI=':'ERR:BME280'},
    ...[0x3c,0x3d,0x76].map(address=>({type:'i2cAddress',address,atMs:450,ack:address!==0x76||sensorConnected})),
  ]}]};
}
