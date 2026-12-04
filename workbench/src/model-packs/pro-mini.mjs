const headers=[
  ['TX','RX','RESET1','GND1','D2','D3','D4','D5','D6','D7','D8','D9'],
  ['RAW','GND2','RESET2','VCC','A3','A2','A1','A0','D13','D12','D11','D10'],
];
const anchors=Object.fromEntries(headers.flatMap((row,index)=>
  row.map((pin,pos)=>[pin,[2+2.54*pos,7.7,2+15.24*index]])));
Object.assign(anchors,{A4:[13,7.7,13],A5:[15.54,7.7,13],A6:[21,7.7,7.08],A7:[23.54,7.7,7.08]});

export default {
  id:'arduino:avr:pro-mini-3v3',name:'Arduino Pro Mini 3.3 V',shortName:'Pro Mini',revision:'ATmega328P / 8 MHz',
  mcu:'ATmega328P',engine:'avr8js@0.21.0',firmwareFormat:'hex',compileTarget:'arduino:avr:pro:cpu=8MHzatmega328',
  manifestVersion:1,modelVersion:1,render:{kind:'headers',width:33,depth:19,color:'#246950',legend:'PRO MINI',chip:7},
  clockHz:8_000_000,gpioVoltage:3.3,logicSupply:'VCC',ground:'GND1',supplies:{VCC:3.3,GND1:0},
  pins:['RX','TX',...Array.from({length:12},(_,i)=>'D'+(i+2)),...Array.from({length:6},(_,i)=>'A'+i)],
  adcPins:Array.from({length:8},(_,i)=>'A'+i),gpioMap:{RX:0,TX:1},
  anchors,internalNets:[['GND1','GND2'],['RESET1','RESET2']],defaultProbe:'A0',defaultTraces:['D2','D9','D6'],
  i2c:{instance:'TWI0',sda:'A4',scl:'A5'},spi:{instance:'SPI0',mosi:'D11',miso:'D12',sck:'D13'},
  source:'https://docs.arduino.cc/retired/boards/arduino-pro-mini/',
  capabilities:[
    {instance:'ADC',mode:'A0 具有 3.3 V 参考，10 位',status:'verified',fixture:'examples/pro-mini/acceptance.json'},
    {instance:'Timer0 / USART0',mode:'8 MHz 虚拟时钟、固件延时及串口发送',status:'verified',fixture:'examples/pro-mini/acceptance.json'},
    {instance:'GPIO',mode:'D9 驱动外部负载',status:'verified',fixture:'examples/pro-mini/acceptance.json'},
    {instance:'TWI0 / SPI0',mode:'共用 AVR 适配器，板级总线组合待验证',status:'experimental'},
  ],
};
