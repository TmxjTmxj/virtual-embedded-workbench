const pitch=2.54;

export function stm32Headers(groups,{rails}) {
  const anchors={},gpio={},connectors=[];
  const electrical=new Map(Object.entries(rails).map(([supply,aliases])=>[supply,[supply,...aliases]]));
  for(const {name,x,z,columns=1,contacts} of groups) {
    const entries=contacts.map((contact,index)=>{
      const [endpoint,label,mcu]=Array.isArray(contact)?contact:[contact,contact,contact];
      const position=[x+(index%columns)*pitch,7.7,z+Math.floor(index/columns)*pitch];
      if(endpoint) {
        if(Object.hasOwn(anchors,endpoint))throw new Error(name+' 的端点重复：'+endpoint);
        anchors[endpoint]=position;
        if(/^P[A-I](?:[0-9]|1[0-5])$/.test(mcu)) {
          gpio[endpoint]=mcu;
          if(!electrical.has(mcu))electrical.set(mcu,[]);
          electrical.get(mcu).push(endpoint);
        }
      }
      return {number:index+1,endpoint,label:label??'NC',mcu:gpio[endpoint],position};
    });
    connectors.push({name,columns,contacts:entries});
  }
  return {anchors,gpio,connectors,pins:Object.keys(gpio),
    internalNets:[...electrical.values()].filter(group=>group.length>1)};
}

// UM1472 table 7, MB997 D-01. These are connector pin numbers, not MCU package pins.
export const f407Headers=stm32Headers([
  {name:'P1',x:4,z:30,columns:2,contacts:[
    'GND1','GND2','VDD','VDD2','GND3',[null,'NRST'],'PC1','PC0','PC3','PC2',
    'PA1','PA0','PA3','PA2','PA5','PA4','PA7','PA6','PC5','PC4',
    'PB1','PB0','GND4','PB2','PE7','PE8','PE9','PE10','PE11','PE12',
    'PE13','PE14','PE15','PB10','PB11','PB12','PB13','PB14','PB15','PD8',
    'PD9','PD10','PD11','PD12','PD13','PD14','PD15',null,'GND5','GND6',
  ]},
  {name:'P2',x:58,z:30,columns:2,contacts:[
    'GND7','GND8','5V','5V2','3V3','3V3_2',[null,'PH0 · HSE'],[null,'PH1 · HSE'],'PC14','PC15',
    'PE6','PC13','PE4','PE5','PE2','PE3','PE0','PE1','PB8','PB9',
    [null,'BOOT0'],'VDD3','PB6','PB7','PB4','PB5','PD7','PB3','PD5','PD6',
    'PD3','PD4','PD1','PD2','PC12','PD0','PC10','PC11','PA14','PA15',
    'PA10','PA13','PA8','PA9','PC8','PC9','PC6','PC7','GND9','GND10',
  ]},
],{rails:{
  GND1:['GND2','GND3','GND4','GND5','GND6','GND7','GND8','GND9','GND10'],
  '3V3':['3V3_2','VDD','VDD2','VDD3'],'5V':['5V2'],
}});

const digital=['PA3','PA2','PA10','PB3','PB5','PB4','PB10','PA8','PA9','PC7','PB6','PA7','PA6','PA5','PB9','PB8']
  .map((pin,index)=>['D'+index,'D'+index,pin]);
const analog=['PA0','PA1','PA4','PB0','PC1','PC0'].map((pin,index)=>['A'+index,'A'+index,pin]);

// UM1724 tables 16 and 29. A4/A5 use the analog route. D0/D1 use the external UART route.
export const f401Headers=stm32Headers([
  {name:'CN6',x:18,z:46,contacts:[null,'IOREF',[null,'NRST'],'3V3','5V','GND1','GND2',[null,'VIN']]},
  {name:'CN8',x:18,z:68,contacts:analog},
  {name:'CN9',x:52,z:63,contacts:digital.slice(0,8)},
  {name:'CN5',x:52,z:35,contacts:[...digital.slice(8,14),'GND3','AREF',...digital.slice(14)]},
  {name:'CN7',x:4,z:35,columns:2,contacts:[
    'PC10','PC11','PC12','PD2','VDD',[null,'E5V'],[null,'BOOT0'],'GND4',null,null,
    null,'IOREF2','PA13',[null,'NRST'],'PA14','3V3_2','PA15','5V2','GND5','GND6',
    'PB7','GND7','PC13',[null,'VIN'],[null,'PC14 · LSE'],null,[null,'PC15 · LSE'],'PA0',[null,'PH0 · HSE'],'PA1',
    [null,'PH1 · HSE'],'PA4',[null,'VBAT'],'PB0','PC2','PC1','PC3','PC0',
  ]},
  {name:'CN10',x:60,z:35,columns:2,contacts:[
    'PC9','PC8','PB8','PC6','PB9','PC5','AVDD',[null,'U5V'],'GND8',null,
    'PA5','PA12','PA6','PA11','PA7','PB12','PB6',null,'PC7','GND9',
    'PA9','PB2','PA8','PB1','PB10','PB15','PB4','PB14','PB5','PB13',
    'PB3','AGND','PA10','PC4','PA2',null,'PA3',null,
  ]},
],{rails:{
  GND1:['GND2','GND3','GND4','GND5','GND6','GND7','GND8','GND9','AGND'],
  '3V3':['3V3_2','IOREF','IOREF2','VDD','AREF','AVDD'],'5V':['5V2'],
}});
