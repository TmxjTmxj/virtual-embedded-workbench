import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {getBoard} from '../src/boards.mjs';
import {executeRenode} from './f407-simulation.mjs';
import {checkFlashRange,inspectElf} from './stm32.mjs';

const outputs={PA0:0x40000034,PA1:0x40000038,PA2:0x4000003c,PA3:0x40000040,PA6:0x40000434};
const timers=[0x40000028,0x4000002c,0x40000428,0x4000042c];
const phases=[
  {id:'rest',ms:500,want:[722,2277,2277,722,1500]},
  {id:'unknown-byte',ms:160,rx:['usart1',0x00],want:[722,2277,2277,722,1500]},
  {id:'stand',ms:240,rx:['usart1',0x31],want:[1500,1500,1500,1500,1500]},
  {id:'sit',ms:240,rx:['usart3',0x30],want:[1500,1500,722,2277,1500]},
];

async function checkCatFirmware(elf) {
  const pack=JSON.parse(await readFile(new URL('../examples/custom-models/cat-deskpet-v11.board.json',import.meta.url),'utf8'));
  const board=getBoard(pack.id,pack);
  checkFlashRange(inspectElf(elf),board.renode.flashBytes);
  const read=[...timers,...Object.values(outputs)].map(address=>'sysbus ReadDoubleWord 0x'+address.toString(16));
  const commands=['logLevel 3 dma1'];
  for(const {id,ms,rx} of phases) {
    if(rx)commands.push('sysbus.'+rx[0]+' WriteChar '+rx[1]);
    commands.push('emulation RunFor "'+(ms/1000).toFixed(3)+'"','echo "CAT_'+id+'"',...read);
  }
  const {text}=await executeRenode(elf,commands,{systickHz:board.clockHz,memory:board.renode,timeout:45_000});
  const lines=text.split('\n');
  const cases=phases.map(({id,rx,want})=>{
    const mark=lines.indexOf('CAT_'+id);
    const words=lines.slice(mark+1,mark+1+read.length);
    if(mark===-1||words.length!==read.length||words.some(word=>!/^0x[\da-f]+$/i.test(word))) {
      throw new Error('未取得 CAT '+id+' 的定时器寄存器。');
    }
    const [prescale2,period2,prescale3,period3,...compare]=words.map(Number);
    const tickUs=[prescale2,prescale3].map(prescale=>(prescale+1)*1e6/board.renode.timerHz);
    const pwmPeriodUs=[(period2+1)*tickUs[0],(period3+1)*tickUs[1]];
    const pulseUs=Object.fromEntries(Object.keys(outputs).map((pin,i)=>[pin,compare[i]*tickUs[Number(pin==='PA6')]]));
    return {id,...(rx?{input:{port:rx[0],byte:rx[1]}}:{}),pwmPeriodUs,pulseUs,
      passed:pwmPeriodUs.every(period=>period===20_000)&&Object.values(pulseUs).every((value,i)=>Math.abs(value-want[i])<=1)};
  });
  return {board:board.id,firmwareSha256:createHash('sha256').update(elf).digest('hex'),
    measurement:'TIM2/TIM3 prescaler, period and compare registers',cases,passed:cases.every(item=>item.passed)};
}

try {
  if(process.argv.length!==3)throw new Error('用法：node scripts/check-cat-firmware.mjs <DeskPet.elf>');
  const report=await checkCatFirmware(await readFile(process.argv[2]));
  console.log(JSON.stringify(report,null,2));
  if(!report.passed)process.exitCode=1;
} catch(error) {
  console.error(error.message);
  process.exitCode=2;
}
