import {
  ADCMuxInputType,ADCReference,adcConfig,spiConfig,twiConfig,usart0Config,timer0Config,timer1Config,timer2Config,
  portAConfig,portBConfig,portCConfig,portDConfig,portEConfig,portFConfig,portGConfig,portHConfig,
  portJConfig,portKConfig,portLConfig,INT0,PCINT0,PCINT2,
} from 'avr8js';

// AVR instruction addresses are in words. ATmega2560 interrupt slots each use two words.
const vector=index=>index*2;
const ext=index=>({...INT0,index,interrupt:vector(index+1),EICR:index<4?0x69:0x6a,iscOffset:2*(index%4)});
const megaPorts={
  A:portAConfig,B:{...portBConfig,pinChange:{...PCINT0,pinChangeInterrupt:vector(9)}},
  C:{...portCConfig,pinChange:undefined},D:{...portDConfig,pinChange:undefined,externalInterrupts:[0,1,2,3].map(ext)},
  E:{...portEConfig,externalInterrupts:[null,null,null,null,...[4,5,6,7].map(ext)]},F:portFConfig,G:portGConfig,H:portHConfig,
  J:portJConfig,K:{...portKConfig,pinChange:{...PCINT2,pinChangeInterrupt:vector(11)}},L:portLConfig,
};
function timer16(register,index,firstInterrupt,port,pins,externalClockPort=0,externalClockPin=0) {
  return {...timer1Config,
    TCCRA:register,TCCRB:register+1,TCCRC:register+2,TCNT:register+4,ICR:register+6,
    OCRA:register+8,OCRB:register+10,OCRC:register+12,TIFR:0x35+index,TIMSK:0x6e+index,
    captureInterrupt:vector(firstInterrupt),compAInterrupt:vector(firstInterrupt+1),compBInterrupt:vector(firstInterrupt+2),
    compCInterrupt:vector(firstInterrupt+3),ovfInterrupt:vector(firstInterrupt+4),
    compPortA:port.PORT,compPortB:port.PORT,compPortC:port.PORT,compPinA:pins[0],compPinB:pins[1],compPinC:pins[2],
    externalClockPort,externalClockPin,
  };
}
const megaTimers=[
  {...timer0Config,compAInterrupt:vector(21),compBInterrupt:vector(22),ovfInterrupt:vector(23),
    compPortA:portBConfig.PORT,compPinA:7,compPortB:portGConfig.PORT,compPinB:5,externalClockPort:portDConfig.PORT,externalClockPin:7},
  timer16(0x80,1,16,portBConfig,[5,6,7],portDConfig.PORT,6),
  {...timer2Config,compAInterrupt:vector(13),compBInterrupt:vector(14),ovfInterrupt:vector(15),
    compPortA:portBConfig.PORT,compPinA:4,compPortB:portHConfig.PORT,compPinB:6},
  timer16(0x90,3,31,portEConfig,[3,4,5],portEConfig.PORT,6),
  timer16(0xa0,4,41,portHConfig,[3,4,5],portHConfig.PORT,7),
  timer16(0x120,5,46,portLConfig,[3,4,5],portLConfig.PORT,2),
];
const megaAdc={...adcConfig,adcInterrupt:vector(29),numChannels:16,muxInputMask:0x3f,
  muxChannels:Object.fromEntries(Array.from({length:16},(_,channel)=>[
    channel<8?channel:0x20+channel-8,{type:ADCMuxInputType.SingleEnded,channel},
  ])),adcReferences:[ADCReference.AREF,ADCReference.AVCC,ADCReference.Internal1V1,ADCReference.Internal2V56]};
const standard={ports:{B:portBConfig,C:portCConfig,D:portDConfig},timers:[timer0Config,timer1Config,timer2Config],
  uart:usart0Config,adc:adcConfig,twi:twiConfig,spi:spiConfig};
const mega={ports:megaPorts,timers:megaTimers,adc:megaAdc,
  uart:{...usart0Config,rxCompleteInterrupt:vector(25),dataRegisterEmptyInterrupt:vector(26),txCompleteInterrupt:vector(27)},
  twi:{...twiConfig,twiInterrupt:vector(39)},spi:{...spiConfig,spiInterrupt:vector(24)}};

export function avrProfile(board) {return board.avrProfile==='atmega2560'?mega:standard;}

export function avrPin(board,name) {
  const mapped=board.pinMap?.[name];
  if(mapped)return [mapped[0],Number(mapped[1])];
  const index=board.gpioMap?.[name]??Number(name.slice(1));
  return [name[0]==='A'?'C':index<8?'D':'B',index%8];
}
