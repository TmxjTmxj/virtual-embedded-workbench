const headers=[
  ['VBAT','PC13','PC14','PC15','PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7','PB0','PB1','PB10','PB11','NRST','3V3','GND1','GND2'],
  ['3V3-B','GND3','5V','PB9','PB8','PB7','PB6','PB5','PB4','PB3','PA15','PA12','PA11','PA10','PA9','PA8','PB15','PB14','PB13','PB12'],
];
const anchors=Object.fromEntries(headers.flatMap((row,side)=>row.map((pin,index)=>[pin,[1.9+2.54*index,7.7,side?20.3:1.7]])));
export default {
  id:'st:stm32f103c8-blue-pill',name:'STM32F103C8T6 Blue Pill',shortName:'Blue Pill',revision:'STM32F103C8T6 · 64 KiB',
  mcu:'STM32F103C8T6',engine:'renode@1.17.1',firmwareFormat:'elf',compileTarget:'arm-none-eabi / cortex-m3',
  modelVersion:1,manifestVersion:1,render:{kind:'headers',width:53,depth:23,color:'#225c9a',legend:'BLUE PILL · F103',chip:8,labelStyle:'dense'},
  clockHz:8_000_000,gpioVoltage:3.3,ground:'GND1',logicSupply:'3V3',
  supplies:{'3V3':3.3,GND1:0},anchors,pins:Object.keys(anchors).filter(pin=>/^P[A-C]\d+$/.test(pin)),
  defaultProbe:'PB0',defaultTraces:['PA0','PB0','PA9'],
  internalNets:[['3V3','3V3-B'],['GND1','GND2','GND3']],
  renode:{platform:'f103',uart:'usart1',flashBytes:64*1024,sramBytes:20*1024,
    input:{pin:'PA0',peripheral:'gpioPortA',bit:0,register:'0x40010808'},
    output:{pin:'PB0',bit:0,register:'0x40010C0C'}},
  supportedParts:['resistor','led','greenLed','blueLed','diode','schottky1n5819','button','switchSpdt','switchDip4'],
  source:'https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8',
  capabilities:[
    {instance:'GPIOA/B/C',mode:'公开数字排针、直接供电激励、推挽与低电平开漏；PA0→PB0、PA1→PB1 实测',status:'verified',fixture:'tests/next-expansion.test.mjs'},
    {instance:'USART1',mode:'PA9 固件发送',status:'verified',fixture:'firmware/blue-pill/button.c'},
    {instance:'ADC / 总线',mode:'板级桥接待接入',status:'unsupported'},
  ],
};
