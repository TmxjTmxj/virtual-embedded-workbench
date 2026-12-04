const offsets=[0x00,0x04,0x0c,0x10,0x14]; // MODER, OTYPER, PUPDR, IDR, ODR
const pair=(word,bit)=>(word>>>(bit*2))&3;
const flag=(word,bit)=>(word>>>bit)&1;
const hex=value=>'0x'+value.toString(16);
const pullOhms=40_000;

export function stm32f4Bridge(board) {
  const ports=new Map();
  for(const [endpoint,mcu] of Object.entries(board.gpio)) {
    const port=mcu[1],bit=Number(mcu.slice(2));
    if(!ports.has(port))ports.set(port,new Map());
    const pins=ports.get(port);
    if(!pins.has(bit))pins.set(bit,{endpoints:[],mode:0,drain:false,pull:0,input:0,output:0});
    pins.get(bit).endpoints.push(endpoint);
  }
  const registers=[...ports.keys()].flatMap(port=>{
    const base=0x40020000+(port.charCodeAt(0)-65)*0x400;
    return offsets.map(offset=>hex(base+offset));
  });
  const readCommand='python "bus = monitor.Machine[\'sysbus\']; print \'WB_GPIO \' + '+
    '\' \'.join(\'%08x\' % bus.ReadDoubleWord(address) for address in ['+registers.join(', ')+'])"';
  const level=voltage=>voltage==null?null:voltage<=board.gpioVoltage*.3?0:voltage>=board.gpioVoltage*.7?1:null;
  function circuit() {
    const outputs=[],pulls=[];
    for(const pins of ports.values())for(const pin of pins.values()) {
      const [endpoint]=pin.endpoints;
      if(pin.mode===1&&(!pin.drain||!pin.output))outputs.push([endpoint,pin.output*board.gpioVoltage]);
      if((pin.mode===0||pin.mode===1)&&[1,2].includes(pin.pull)) {
        pulls.push([endpoint,pin.pull===1?board.gpioVoltage:0,pullOhms]);
      }
    }
    return {outputs,pulls};
  }
  function inject({node,voltages}) {
    const commands=[];
    for(const [port,pins] of ports)for(const [bit,pin] of pins) {
      if(pin.mode!==0)continue;
      const state=level(voltages.get(node(pin.endpoints[0])))===1;
      if(state===Boolean(pin.input))continue;
      commands.push('sysbus.gpioPort'+port+' OnGPIO '+bit+' '+state);
    }
    return commands;
  }
  function read(registers) {
    let cursor=0;
    for(const pins of ports.values()) {
      const [mode,outputType,pull,input,output]=registers.slice(cursor,cursor+offsets.length);
      cursor+=offsets.length;
      for(const [bit,pin] of pins) {
        pin.mode=pair(mode,bit);
        pin.drain=Boolean(flag(outputType,bit));
        pin.pull=pair(pull,bit);
        pin.input=flag(input,bit);
        pin.output=flag(output,bit);
      }
    }
  }
  function signals({node,voltages}) {
    const values={};
    for(const pins of ports.values())for(const pin of pins.values()) {
      const sampledLevel=level(voltages.get(node(pin.endpoints[0])));
      let value=null;
      if(pin.mode===0&&sampledLevel!==null)value=pin.input;
      if(pin.mode===1)value=pin.drain&&pin.output?sampledLevel:pin.output;
      for(const endpoint of pin.endpoints)values[endpoint]=value;
    }
    return values;
  }
  return {readCommand,registerCount:registers.length,circuit,inject,read,signals};
}
