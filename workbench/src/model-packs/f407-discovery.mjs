import { f407Headers } from './stm32-f4-headers.mjs';

export default {
    id:'st:stm32f407g-disc1',name:'STM32F407G-DISC1',shortName:'F407',revision:'MB997 D-01',mcu:'STM32F407VGT6',
    engine:'renode@1.17.1',firmwareFormat:'elf',compileTarget:'arm-none-eabi / cortex-m4',
    modelVersion:2, manifestVersion:1,
    render:{kind:'headers',width:66,depth:97,color:'#203e65',legend:'STM32F407',chip:17},
    clockHz:16_000_000,gpioVoltage:3.3,ground:'GND1',logicSupply:'3V3',supplies:{'3V3':3.3,'5V':5,GND1:0},
    ...f407Headers,
    defaultProbe:'PE7',defaultTraces:['PB1','PE7','PA2'],
    i2c:{instance:'I2C1',sda:'PB7',scl:'PB6'},
    renode:{flashBytes:1024*1024,
      input:{pin:'PB1',peripheral:'gpioPortB',bit:1,register:'0x40020410'},
      output:{pin:'PE7',bit:7,register:'0x40021014'}},
    supportedParts:['resistor','led','greenLed','blueLed','diode','schottky1n5819','button','ssd1306','bme280','switchSpdt','switchDip4'],
    source:'https://www.st.com/resource/en/user_manual/um1472-discovery-kit-with-stm32f407vg-mcu-stmicroelectronics.pdf',
    capabilities:[
      {instance:'P1 / P2 GPIO',mode:'按排针位置接线，数字输入、推挽和开漏输出。板载音频、USB 和调试电路未参与外接网络求解。',status:'experimental'},
      {instance:'GPIOB.1 / EXTI1',mode:'外部按钮、上升沿中断',status:'verified',fixture:'firmware/f407-button'},
      {instance:'GPIOE.7',mode:'3.3 V 推挽、有限步进板级联动',status:'verified',fixture:'firmware/f407-button'},
      {instance:'USART2',mode:'固件发送文本',status:'verified',fixture:'firmware/f407-button'},
      {instance:'I²C1',mode:'3.3 V、BME280 温度和 SSD1306 维持事务级运行',status:'verified',fixture:'firmware/f407-environment'},
      {instance:'I²C1',mode:'位级信号和运行中热拔插',status:'unsupported'},
    ],
  };
