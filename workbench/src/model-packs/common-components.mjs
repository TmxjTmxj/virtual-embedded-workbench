const model=(id,data)=>({id,manifestVersion:1,modelVersion:1,...data});

export default [
  model('ads1115',{
    label:'ADS1115 · 16 位 I²C ADC',protocol:'I²C',keywords:'I2C 模拟采集 差分 PGA',mark:'ADS1115',
    pins:['VDD','GND','SCL','SDA','ADDR','ALERT','A0','A1','A2','A3'],offsets:[0,1,2,3,4,5,6,7,8,9],
    render:'header-block',minSupply:2,fidelity:'单端／差分、PGA、单次／连续采样。ALERT 端未联动。',
    source:'https://www.ti.com/lit/ds/symlink/ads1115.pdf',
  }),
  model('bh1750',{
    label:'BH1750FVI · I²C 照度',protocol:'I²C',keywords:'I2C 环境光 照度 GY-302',mark:'BH1750',
    pins:['VDD','GND','SCL','SDA','ADDR'],offsets:[0,1,2,3,4],render:'header-block',minSupply:2.4,
    unit:'lx',min:0,max:100000,value:500,parameter:'入射照度',fidelity:'3.3 V、双地址、连续与单次测量，量化和转换时间。',
    source:'https://www.rohm.com/products/sensors-mems/ambient-light-sensor-ics/bh1750fvi-product',
  }),
  model('blueLed',{
    label:'WP7113QBC/D 蓝色 LED',protocol:'GPIO',keywords:'指示灯 5 mm 蓝光 极性',offsets:[0,1],pins:['A','K'],
    voltage:3.3,tint:'#164e97',light:'#5ebfff',fidelity:'3.3 V 恒定正向压降近似。',
    source:'https://www.kingbrightusa.com/images/catalog/spec/wp7113qbc-d.pdf',
  }),
  model('schottky1n5819',{
    label:'1N5819 肖特基二极管',protocol:'无源',keywords:'DO-41 整流 防反接',offsets:[0,3],pins:['A','K'],
    voltage:.4,render:'axial-diode',fidelity:'低电流条件下用 0.4 V 恒定压降近似。',
    source:'https://www.vishay.com/docs/88525/1n5817.pdf',
  }),
  model('electrolytic',{
    label:'径向铝电解电容',protocol:'模拟',keywords:'储能 去耦 滤波 RC 极性',offsets:[0,1],pins:['+','−'],
    min:1,max:2200,value:100,unit:'µF',capacitive:true,render:'electrolytic',
    fidelity:'理想集总电容；不计算 ESR、漏电和反接损伤。',
  }),
  model('sn74hc595',{
    label:'SN74HC595 · 8 位移位寄存器',protocol:'GPIO',keywords:'74HC595 扩展 I/O LED 串入并出',mark:'74HC595',
    pins:['QB','QC','QD','QE','QF','QG','QH','GND','QH′','/SRCLR','SRCLK','RCLK','/OE','SER','QA','VCC'],
    offsets:[0,1,2,3,4,5,6,7,7,6,5,4,3,2,1,0],layout:'dip16',render:'header-block',
    minSupply:2,engine:'avr8js@0.21.0',fidelity:'移位、锁存、清零、三态输出和级联，使用理想逻辑边沿。',
    source:'https://www.ti.com/lit/ds/symlink/sn74hc595.pdf',
  }),
];
