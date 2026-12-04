import {readFile} from 'node:fs/promises';
import {projectFromScenario,parseProject} from '../../src/project-file.mjs';
import {hole,partFootprint} from '../../src/circuit.mjs';

export async function nucleoExample() {
  const dir=new URL('../../firmware/nucleo-f401re/',import.meta.url);
  const source=await readFile(new URL('button.c',dir),'utf8');
  const elf=(await readFile(new URL('button.elf',dir))).toString('base64');
  const base=projectFromScenario('blank',source,{source,elf,origin:'elf'},'st:nucleo-f401re');
  const parts=[
    {id:'button',kind:'button',pins:partFootprint('button',hole('E12'),1)},
    {id:'led',kind:'led',pins:partFootprint('led',hole('B7'),1)},
    {id:'resistor',kind:'resistor',pins:partFootprint('resistor',hole('A4'),1),value:330},
  ];
  const wires=[['led-feed','D13','C4'],['led-return','GND2','C8'],
    ['button-in','D2','C12'],['button-feed','3V3','H14']]
    .map(([id,a,b])=>({id,a,b:hole(b),color:'#3e776a',lift:10}));
  const testPlan={version:1,cases:[{id:'nucleo-d2-d13',durationMs:90,
    actions:[{type:'button',partId:'button',atMs:5,durationMs:60}],
    checks:[{type:'gpio',pin:'D2',atMs:25,value:1},{type:'gpio',pin:'D13',atMs:25,value:1},
      {type:'branchCurrent',partId:'led',atMs:25,unit:'mA',value:3.93,tolerance:0.25},
      {type:'serial',atMs:90,includes:'D2 HIGH; D13 HIGH'}]}]};
  return parseProject({...base,name:'NUCLEO-F401RE · 输入与外部负载',parts,wires,testPlan});
}
