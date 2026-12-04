const digital=Array.from({length:54},(_,i)=>'D'+i);
const analog=Array.from({length:16},(_,i)=>'A'+i);
const ports=('E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 '+
  'A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0 '+
  'F0 F1 F2 F3 F4 F5 F6 F7 K0 K1 K2 K3 K4 K5 K6 K7').split(' ');
const pins=[...digital,...analog];
const pinMap=Object.fromEntries(pins.map((pin,index)=>[pin,ports[index]]));
const anchors={};
function horizontal(row,x,z) {
  row.forEach((pin,index)=>{anchors[pin]=[x+index*2.54,7.7,z];});
}
horizontal([...digital.slice(0,8),'GAP',...digital.slice(8,14),'GND-D','AREF','SDA','SCL'],18.5,4);
delete anchors.GAP;
horizontal(digital.slice(14,22),69.1,4);
horizontal(['NC','IOREF','RESET','3V3','5V','GND1','GND2','VIN'],22,49.4);
horizontal(analog.slice(0,8),43.6,49.4);
horizontal(analog.slice(8),65.4,49.4);
for(let row=0;row<18;row++) {
  const pair=row===0?['5V-D1','5V-D2']:row===17?['GND-D1','GND-D2']:digital.slice(20+row*2,22+row*2);
  pair.forEach((pin,index)=>{anchors[pin]=[97.5-index*2.54,7.7,5.1+row*2.54];});
}

export default {
  id:'arduino:avr:mega2560',name:'Arduino Mega 2560 Rev3',shortName:'Mega 2560',revision:'A000067 / ATmega2560',
  mcu:'ATmega2560',engine:'avr8js@0.21.0',avrProfile:'atmega2560',
  firmwareFormat:'hex',compileTarget:'arduino:avr:mega:cpu=atmega2560',manifestVersion:1,modelVersion:1,
  render:{kind:'headers',width:101.6,depth:53.34,color:'#196b71',legend:'MEGA 2560',chip:12,labelStyle:'dense'},
  clockHz:16_000_000,flashBytes:262_144,sramBytes:8_192,sramStart:0x200,gpioVoltage:5,ground:'GND1',
  supplies:{'5V':5,'3V3':3.3,GND1:0},pins,adcPins:analog,pinMap,anchors,
  internalNets:[['GND1','GND2','GND-D','GND-D1','GND-D2'],['IOREF','5V','5V-D1','5V-D2'],['D20','SDA'],['D21','SCL']],
  defaultProbe:'A0',defaultTraces:['D2','D9','D22'],
  i2c:{instance:'TWI0',sda:'D20',scl:'D21'},spi:{instance:'SPI0',mosi:'D51',miso:'D50',sck:'D52'},
  source:'https://docs.arduino.cc/hardware/mega-2560/',
  capabilities:[
    {instance:'GPIO / Timer0 / USART0',mode:'外接按键与 LED、固件定时和 UART0 发送',status:'verified',fixture:'tests/expanded-models.test.mjs'},
    {instance:'ADC',mode:'16 路单端 ADC，A12 分压验证',status:'verified',fixture:'tests/expanded-models.test.mjs'},
    {instance:'TWI0 / SPI0',mode:'Mega 专用排针，事务级',status:'experimental'},
    {instance:'USART1–3 / EEPROM',mode:'板级联动待接入',status:'unsupported'},
  ],
};
