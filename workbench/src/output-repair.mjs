import {defaultBoardId} from './boards.mjs';

export const repairTargets=Object.freeze({
  thermal:{wire:'led-feed',symbol:'LED_PIN'},
  spiStorage:{wire:'chip-select',symbol:'CHIP_SELECT'},
  servoPosition:{wire:'servo-signal',symbol:'SIGNAL_PIN'},
});

export function outputRepairTarget(project) {
  if(project.board!==defaultBoardId||!Object.hasOwn(repairTargets,project.scenario))return null;
  const {wire,symbol}=repairTargets[project.scenario];
  const endpoint=project.wires.find(item=>item.id===wire)?.a;
  const declared=new RegExp('^constexpr uint8_t '+symbol+' = (\\d+);$','m').exec(project.source);
  if(!/^D(?:[2-9]|10)$/.test(endpoint??'')||!declared||endpoint==='D'+declared[1])return null;
  return {wire,symbol,pin:endpoint,old:declared[0]};
}
