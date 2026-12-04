const kelvin=temperature=>temperature+273.15;

export default [
  {
    id:'ldrGl5528',manifestVersion:1,modelVersion:1,label:'GL5528 光敏电阻',
    offsets:[0,1],pins:['1','2'],render:'disc',protocol:'模拟',keywords:'ADC 光照 照度 分压 LDR',
    unit:'lx',min:10,max:100,value:10,parameter:'照度',
    fidelity:'10–100 lx 稳态，10 lx 标称 15 kΩ，γ = 0.6',
    source:'https://www.nysenba.com/cds/5mm.html',
    engine:'avr8js@0.21.0',
    resistance:lux=>15000*(10/lux)**.6,
  },
  {
    id:'ntc10k',manifestVersion:1,modelVersion:1,label:'NTCLE100E3 10 kΩ 热敏电阻',
    offsets:[0,1],pins:['1','2'],render:'disc',protocol:'模拟',keywords:'ADC 温度 NTC 分压',
    unit:'Ω',min:10000,max:10000,value:10000,parameter:'25 °C 标称阻值',
    fidelity:'β = 3977 K，25–85 °C 标称曲线，区间外为外推',
    source:'https://www.vishay.com/docs/29049/ntcle100.pdf',
    engine:'avr8js@0.21.0',
    resistance:(r25,temperature)=>r25*Math.exp(3977*(1/kelvin(temperature)-1/kelvin(25))),
  },
];
