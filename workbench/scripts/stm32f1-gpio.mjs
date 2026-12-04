const portAddress={A:0x40010800,B:0x40010c00,C:0x40011000};
const hex=value=>'0x'+value.toString(16);

export function stm32f1Bridge(board) {
  const groups=new Map();
  for(const pin of board.pins) {
    const match=/^P([A-C])(\d+)$/.exec(pin);
    if(!match)continue;
    const [,port,index]=match;
    if(!groups.has(port))groups.set(port,[]);
    groups.get(port).push({pin,bit:Number(index)});
  }
  const adcPins=new Set();
  const driving=new Set();
  const injected=new Map();
  const registers=Array.from(groups.keys()).flatMap(port=>[0,4,8,12].map(offset=>hex(portAddress[port]+offset)));
  const readCommand='python "bus=monitor.Machine[\'sysbus\']; print \'WB_GPIO \' + '+
    '\' \'.join(\'%08x\' % bus.ReadDoubleWord(address) for address in ['+registers.join(',')+'])"';
  function inject(node) {
    const supply=Object.hasOwn(board.supplies,board.logicSupply)?node(board.logicSupply):undefined;
    const commands=[];
    for(const [port,pins] of groups)for(const {pin,bit} of pins) {
      if(driving.has(pin)||adcPins.has(pin))continue;
      const state=supply!==undefined&&node(pin)===supply;
      if(state===(injected.get(pin)??false))continue;
      injected.set(pin,state);
      commands.push('sysbus.gpioPort'+port+' OnGPIO '+bit+' '+state);
    }
    return commands;
  }
  function read(registers) {
    const signals={},outputs=[];
    driving.clear();adcPins.clear();
    let cursor=0;
    for(const pins of groups.values()) {
      const [low,high,input,output]=registers.slice(cursor,cursor+=4);
      for(const {pin,bit} of pins) {
        const setting=((bit<8?low:high)>>>((bit%8)*4))&15;
        const mode=setting&3,configuration=setting>>2;
        if(mode===0&&configuration===0) {
          adcPins.add(pin);signals[pin]=null;
        } else if(mode!==0&&configuration<2) {
          const value=(output>>>bit)&1;
          signals[pin]=value;
          if(configuration===0||value===0) {
            driving.add(pin);
            outputs.push([pin,value*board.gpioVoltage]);
          }
        } else signals[pin]=mode===0?(input>>>bit)&1:null;
      }
    }
    return {signals,outputs};
  }
  return {readCommand,registerCount:registers.length,inject,read};
}
