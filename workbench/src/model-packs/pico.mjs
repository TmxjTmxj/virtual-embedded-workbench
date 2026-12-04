const rows=[
  ['GP0','GP1','GND1','GP2','GP3','GP4','GP5','GND2','GP6','GP7','GP8','GP9','GND3','GP10','GP11','GP12','GP13','GND4','GP14','GP15'],
  ['VBUS','VSYS','GND8','3V3_EN','3V3','ADC_VREF','GP28','AGND','GP27','GP26','RUN','GP22','GND7','GP21','GP20','GP19','GP18','GND6','GP17','GP16'],
];
const anchors=Object.fromEntries(rows.flatMap((row,side)=>row.map((pin,i)=>[pin,[1.25+i*2.54,7.7,side?19.5:1.5]])));
export default {
  id:'raspberrypi:pico-rp2040',name:'Raspberry Pi Pico (RP2040)',shortName:'Pico',revision:'Pico Rev3',
  mcu:'RP2040',engine:'rp2040js@1.4.1',firmwareFormat:'elf',compileTarget:'arm-none-eabi / cortex-m0plus',
  modelVersion:1,manifestVersion:1,render:{kind:'headers',width:51.3,depth:21,color:'#267962',legend:'RASPBERRY PI PICO',chip:7,labelStyle:'dense'},
  clockHz:125_000_000,gpioVoltage:3.3,ground:'GND1',logicSupply:'3V3',supplies:{'3V3':3.3,GND1:0},
  pins:Object.keys(anchors).filter(pin=>pin.startsWith('GP')),anchors,adcPins:['GP26','GP27','GP28'],
  defaultProbe:'GP15',defaultTraces:['GP2','GP15','GP0'],internalNets:[Object.keys(anchors).filter(pin=>pin.startsWith('GND')||pin==='AGND')],
  buttonPins:{input:'GP2',output:'GP15'},pico:{flashStart:0x10000000,flashBytes:2*1024*1024,sramBytes:264*1024},
  i2c:{instance:'I2C0',sda:'GP4',scl:'GP5'},
  supportedParts:['resistor','diode','schottky1n5819','led','greenLed','blueLed','button','pot','switchSpdt','switchDip4',
    'ldrGl5528','ntc10k','ds3231','eeprom24lc256','lm75b','ssd1306','ads1115','bh1750'],
  source:'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html',
  capabilities:[
    {instance:'GPIO / UART0',mode:'26 路公开 GPIO，GP2／GP15 外接电路及 UART0 发送实测',status:'verified',fixture:'tests/next-expansion.test.mjs'},
    {instance:'ADC',mode:'GP26–GP28 单端采样，GP26 半量程实测',status:'verified',fixture:'tests/next-expansion.test.mjs'},
    {instance:'I²C0',mode:'GP4／GP5，BH1750 实测，其他已建模器件共享适配',status:'verified',fixture:'tests/next-expansion.test.mjs'},
    {instance:'USB / 双核 / UF2',mode:'暂未接入',status:'unsupported'},
  ],
};
