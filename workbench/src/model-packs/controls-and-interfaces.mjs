const dip16=[0,1,2,3,4,5,6,7,7,6,5,4,3,2,1,0];
const model=(id,info)=>({id,manifestVersion:1,modelVersion:1,...info});

export default [
  model('switchSpdt',{
    label:'SPDT 单刀双掷开关',protocol:'GPIO',keywords:'滑动开关 选择 跳闸',mark:'SPDT',
    pins:['1','COM','2'],offsets:[0,1,2],render:'header-block',unit:'档',min:1,max:2,value:1,step:1,parameter:'接通端',
    fidelity:'稳定在 1 或 2 档，理想触点。',connections:value=>[[1,value===1?0:2]],
  }),
  model('switchDip4',{
    label:'四位拨码开关',protocol:'GPIO',keywords:'DIP 地址 选择',mark:'DIP 4',layout:'dip8',
    pins:['1A','2A','3A','4A','4B','3B','2B','1B'],offsets:[0,1,2,3,3,2,1,0],
    render:'header-block',unit:'位掩码',min:0,max:15,value:0,step:1,parameter:'接通掩码',
    fidelity:'位 0–3 对应开关 1–4，1 表示接通。',
    connections:value=>[0,1,2,3].filter(bit=>value&(1<<bit)).map(bit=>[bit,7-bit]),
  }),
  model('mcp3008',{
    label:'MCP3008 · 8 通道 SPI ADC',protocol:'SPI',keywords:'模数转换 10 位 多通道',mark:'MCP3008',
    pins:['CH0','CH1','CH2','CH3','CH4','CH5','CH6','CH7','DGND','CS','DIN','DOUT','CLK','AGND','VREF','VDD'],
    offsets:dip16,layout:'dip16',render:'header-block',minSupply:2.7,engine:'avr8js@0.21.0',
    fidelity:'单端模式，10 位。使用 VREF；浮空输入近似为 0；SPI 模式 0/3，1 MHz。',
    source:'https://www.microchip.com/en-us/product/MCP3008',
  }),
  model('ds3231',{
    label:'DS3231 · I²C 实时时钟',protocol:'I²C',keywords:'I2C RTC 时间 日期 时钟 日历',mark:'DS3231',
    pins:['GND','VCC','SDA','SCL'],offsets:[0,1,2,3],render:'header-block',minSupply:2.3,engine:'avr8js@0.21.0',
    fidelity:'0x68，虚拟秒和 24 小时日历，2000–2099；电源断开时停用并重置。',
    source:'https://www.analog.com/en/products/ds3231.html',
  }),
];
