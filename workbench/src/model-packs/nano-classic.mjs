const headers = [
  ['D13','3V3','AREF','A0','A1','A2','A3','A4','A5','A6','A7','5V','RESET-A','GND1','VIN'],
  ['D12','D11','D10','D9','D8','D7','D6','D5','D4','D3','D2','GND2','RESET-B','D0','D1'],
];
const anchors=Object.fromEntries(headers.flatMap((row,index)=>
  row.map((pin,position)=>[pin,[4.7+2.54*position,7.7,2.1+15.24*index]])));
const adcPins=['A0','A1','A2','A3','A4','A5','A6','A7'];
const digitalPins=Array.from({length:14},(_,index)=>'D'+index);

export default {
  id:'arduino:avr:nano',name:'Arduino Nano Classic',shortName:'Nano',revision:'A000005 / ATmega328P',
  mcu:'ATmega328P',engine:'avr8js@0.21.0',firmwareFormat:'hex',compileTarget:'arduino:avr:nano:cpu=atmega328',
  modelVersion:1,manifestVersion:1,render:{kind:'headers',width:45,depth:18,color:'#246478',legend:'NANO',chip:7},
  clockHz:16_000_000,gpioVoltage:5,ground:'GND1',supplies:{'5V':5,'3V3':3.3,GND1:0},
  anchors,pins:[...digitalPins,...adcPins.slice(0,6)],adcPins,
  internalNets:[['GND1','GND2'],['RESET-A','RESET-B']],defaultProbe:'A6',defaultTraces:['D2','D9','D6'],
  i2c:{instance:'TWI0',sda:'A4',scl:'A5'},spi:{instance:'SPI0',mosi:'D11',miso:'D12',sck:'D13'},
  capabilities:[
    {instance:'ADC',mode:'A6/A7 仅模拟输入，10 位、5 V 参考',status:'verified',fixture:'examples/nano-divider/acceptance.json'},
    {instance:'USART0',mode:'串口发送',status:'verified',fixture:'examples/nano-divider/acceptance.json'},
    {instance:'GPIO',mode:'D9 推挽输出与板外 LED 回路',status:'verified',fixture:'examples/nano-divider/acceptance.json'},
    {instance:'TWI0 / SPI0',mode:'共用 AVR 适配器，Nano 板级组合待验证',status:'experimental'},
  ],
};
