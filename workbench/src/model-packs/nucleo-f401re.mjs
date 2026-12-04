import { f401Headers } from './stm32-f4-headers.mjs';

export default {
  id:'st:nucleo-f401re',name:'STM32 NUCLEO-F401RE',shortName:'F401RE',revision:'MB1136 / STM32F401RET6',
  mcu:'STM32F401RET6',engine:'renode@1.17.1',firmwareFormat:'elf',compileTarget:'arm-none-eabi / cortex-m4',
  manifestVersion:1,modelVersion:2,clockHz:16_000_000,gpioVoltage:3.3,ground:'GND1',
  logicSupply:'3V3',supplies:{'3V3':3.3,'5V':5,GND1:0},
  render:{kind:'headers',width:70,depth:87,color:'#e0e4e3',legend:'NUCLEO F401RE',chip:11},
  ...f401Headers,defaultProbe:'D13',defaultTraces:['D2','D13','D1'],
  renode:{flashBytes:512*1024,sramBytes:96*1024,
    input:{pin:'D2',peripheral:'gpioPortA',bit:10,register:'0x40020010'},
    output:{pin:'D13',bit:5,register:'0x40020014'}},
  supportedParts:['resistor','led','greenLed','blueLed','diode','schottky1n5819','button','switchSpdt','switchDip4'],
  source:'https://www.st.com/resource/en/user_manual/um1724-stm32-nucleo64-boards-mb1136-stmicroelectronics.pdf',
  capabilities:[
    {instance:'GPIOA.10 / GPIOA.5',mode:'D2 输入、D13 推挽、采样步进及外部 LED',status:'verified',fixture:'examples/nucleo-f401re/fixture.mjs'},
    {instance:'USART2',mode:'D1 / PA2 串口发送',status:'verified',fixture:'examples/nucleo-f401re/fixture.mjs'},
    {instance:'Arduino / Morpho GPIO',mode:'排针别名共享物理 GPIO。A4/A5 走模拟引脚，D0/D1 以外部串口焊桥配置接出。',status:'experimental'},
    {instance:'板载外设',mode:'ADC、时钟脚、板载调试和总线联动暂未接入',status:'unsupported'},
  ],
};
