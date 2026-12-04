import { projectBoard } from './boards.mjs';

const interactiveParts=new Set(['resistor','led','greenLed','blueLed','diode','schottky1n5819','button','switchSpdt','switchDip4']);
const catParts=new Set(['rcServo','sh1106','catVoice','catRadio','catBattery','catMic','catSpeaker']);
export function canRunStm32Interactively(project) {
  const board=projectBoard(project);
  return Boolean(board.renode)&&!project.testPlan&&['blank','f407Button'].includes(project.scenario)&&
    project.parts.every(part=>interactiveParts.has(part.kind)||board.cat&&catParts.has(part.kind));
}

const buttonChecks = [
  {type:'gpio',pin:'PE7',atMs:20,value:1},
  {type:'serial',atMs:110,includes:'EXTI1 LED ON'},
  {type:'branchCurrent',partId:'led',atMs:20,unit:'mA',value:3.93,tolerance:.25},
];

export function f407ButtonSuite(project) {
  const knownFirmware=project.scenario==='f407Button'&&project.firmware?.origin==='builtin';
  const button=project.parts.find(part=>part.kind==='button'&&(!knownFirmware||part.id==='button'));
  return {version:1,cases:[{id:knownFirmware?'external-exti1':'f407-observation',durationMs:knownFirmware?110:450,
    actions:button?[{type:'button',partId:button.id,atMs:5,durationMs:80}]:[],
    checks:knownFirmware?structuredClone(buttonChecks):[]}]};
}

export function usesEnvironmentAcceptance(project) {
  return project?.scenario==='f407Environment'&&project.firmware?.origin==='builtin';
}
