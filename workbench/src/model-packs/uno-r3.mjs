import unoCad from '../../assets/uno-r3/placements.json' with { type: 'json' };

const unoHeaders = {
  IOL: ['D0','D1','D2','D3','D4','D5','D6','D7'],
  IOH: ['D8','D9','D10','D11','D12','D13','GND-D','AREF','SDA','SCL'],
  AD: ['A0','A1','A2','A3','A4','A5'],
  POWER: ['NC','IOREF','RESET','3V3','5V','GND1','GND2','VIN'],
};
const unoAnchors = Object.fromEntries(Object.entries(unoHeaders).flatMap(([header, pins]) =>
  pins.map((pin,index) => {
    const [x,y]=unoCad.headers[header][index+1];
    return [pin,[x,7.7,53.34-y]];
  })));

const unoPins = [...unoHeaders.IOL,...unoHeaders.IOH.slice(0,6),...unoHeaders.AD];

export default {
    id:'arduino:avr:uno', name:'Arduino UNO R3', shortName:'UNO', revision:'Rev3e', mcu:'ATmega328P',
    engine:'avr8js@0.21.0', firmwareFormat:'hex', compileTarget:'arduino:avr:uno',
    modelVersion:1, manifestVersion:1, render:{kind:'uno-r3'}, adcPins:unoPins.filter(pin=>pin.startsWith('A')), clockHz:16_000_000, gpioVoltage:5,
    ground:'GND1', supplies:{'5V':5,'3V3':3.3,GND1:0},
    anchors:unoAnchors, pins:unoPins,
    internalNets:[['GND1','GND2','GND-D'],['A4','SDA'],['A5','SCL'],['5V','IOREF']],
    defaultProbe:'A0', defaultTraces:['D2','D9','D6'],
    i2c:{instance:'TWI0',sda:'A4',scl:'A5'},
    spi:{instance:'SPI0',mosi:'D11',miso:'D12',sck:'D13'},
    capabilities:[
      {instance:'GPIO',mode:'输入、内部上拉、推挽输出',status:'verified',fixture:'tests/uno.test.mjs'},
      {instance:'Timer1',mode:'D9 PWM',status:'verified',fixture:'tests/passives.test.mjs'},
      {instance:'GPIO / 定时',mode:'RC 舵机位置脉宽指令',status:'verified',fixture:'examples/servoPosition/acceptance.json'},
      {instance:'ADC',mode:'A0、10 位、5 V 参考',status:'verified',fixture:'tests/passives.test.mjs'},
      {instance:'USART0',mode:'发送',status:'verified',fixture:'tests/uno.test.mjs'},
      {instance:'TWI0',mode:'7 位主机、事务级',status:'verified',fixture:'examples/i2cLogger/acceptance.json'},
      {instance:'TWI0',mode:'位级时序及多主仲裁',status:'unsupported'},
      {instance:'SPI0',mode:'主机模式 0/3、MSB、片选接线与 25LC256 字节事务',status:'verified',fixture:'tests/spi.test.mjs'},
      {instance:'SPI0',mode:'位级信号、HOLD 帧中暂停',status:'unsupported'},
    ],
  };
