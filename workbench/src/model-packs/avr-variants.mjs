import uno from './uno-r3.mjs';
import proMini from './pro-mini.mjs';

const fixture='tests/expanded-models.test.mjs';
const capabilities=[
  {instance:'GPIO / Timer0 / USART0',mode:'外接按键与 LED、定时和串口发送',status:'verified',fixture},
  {instance:'ADC / TWI0 / SPI0',mode:'共享 ATmega328P 执行器，板级组合待验收',status:'experimental'},
];

export const proMini5={
  ...proMini,id:'arduino:avr:pro-mini-5v',name:'Arduino Pro Mini 5 V',shortName:'Pro Mini 5 V',
  revision:'ATmega328P / 16 MHz',compileTarget:'arduino:avr:pro:cpu=16MHzatmega328',clockHz:16_000_000,
  gpioVoltage:5,supplies:{VCC:5,GND1:0},render:{...proMini.render,legend:'PRO MINI 5 V'},capabilities,
};

const anchors=Object.fromEntries(Object.entries(uno.anchors).filter(([name])=>!['SDA','SCL','IOREF','NC'].includes(name)));
export const duemilanove={
  ...uno,id:'arduino:avr:duemilanove',name:'Arduino Duemilanove',shortName:'Duemilanove',revision:'2009 / ATmega328P',
  compileTarget:'arduino:avr:diecimila:cpu=atmega328',anchors,
  internalNets:[['GND1','GND2','GND-D']],
  render:{kind:'headers',width:68.6,depth:53.34,color:'#22727a',legend:'DUEMILANOVE',chip:9,labelStyle:'dense'},
  source:'https://docs.arduino.cc/retired/other/arduino-older-boards/',
  capabilities,
};
