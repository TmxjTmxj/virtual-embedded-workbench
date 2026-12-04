import {topology} from '../src/circuit.mjs';
import {Ssd1306,oledDigest} from '../src/ssd1306.mjs';
import {ambientAt} from '../src/environment.mjs';

export function bindF407I2c(project,board) {
  const node=topology(project.wires,false,project.scenario,project.parts,board);
  const supply=node('3V3'),ground=node(board.ground);
  const sda=node(board.i2c.sda),scl=node(board.i2c.scl);
  if(sda===scl||[sda,scl].some(line=>line===supply||line===ground))
    throw new Error('I²C1 的信号线与电源域发生短接。');
  const pulled=net=>project.parts.some(part=>part.kind==='resistor'&&part.value<=10000&&part.value>=1000&&
    part.pins.some(pin=>node(pin)===net)&&part.pins.some(pin=>node(pin)===supply));
  if(!pulled(sda)||!pulled(scl)) return [];
  const targets=new Map();
  for(const part of project.parts) {
    const nets=part.pins.map(node);
    let address;
    if(part.kind==='bme280'&&[supply,ground,scl,sda].every((net,index)=>nets[index]===net)) address=0x76;
    if(part.kind==='ssd1306'&&[ground,supply,scl,sda].every((net,index)=>nets[index]===net)) {
      if(nets[4]===ground) address=0x3c;
      if(nets[4]===supply) address=0x3d;
    }
    if(address===undefined) continue;
    if(targets.has(address)) {
      throw new Error('I²C1 地址 0x'+address.toString(16)+' 冲突：'+targets.get(address).id+'、'+part.id+'。');
    }
    targets.set(address,{id:part.id,kind:part.kind,address,name:'wbI2c'+address});
  }
  return [...targets.values()];
}

export function i2cSetup(targets) {
  const commands=['logLevel -1 sysbus.i2c1'];
  for(const {kind,name,address} of targets) {
    const model=kind==='bme280'?'I2C.BME280':'Mocks.DummyI2CSlave';
    commands.push('machine LoadPlatformDescriptionFromString "'+name+': '+model+' @ i2c1 '+address+'"');
    if(kind==='bme280') commands.push('sysbus.i2c1.'+name+' Humidity 60','sysbus.i2c1.'+name+' Pressure 1000');
  }
  return commands;
}

export function i2cTemperature(targets,environment,ms) {
  return targets.filter(target=>target.kind==='bme280').map(({name,id})=>
    'sysbus.i2c1.'+name+' Temperature '+Number(environment.overrides[id]??ambientAt(environment,ms)).toFixed(6));
}

export function i2cTrace(targets) {
  const displays=new Map(targets.filter(target=>target.kind==='ssd1306').map(target=>[target.address,
    {id:target.id,model:new Ssd1306()}]));
  let sequence=0;
  return (text,ms,earliest)=>{
    const i2c=[];
    for(const match of text.matchAll(/i2c1: (Writing to|Performed read from) 0x([0-9a-f]+): \[([^\]]*)\]|i2c1: Child address changed to 0x([0-9a-f]+), but target is not registered/gi)) {
      if(match[4]) {
        i2c.push({seq:++sequence,ms,earliest,type:'ADDRESS',address:parseInt(match[4],16),ack:false,
          reason:'未注册目标，检查供电和 SDA/SCL',sclHz:100_000});
        continue;
      }
      const address=parseInt(match[2],16);
      const data=[...match[3].matchAll(/0x([0-9a-f]+)/gi)].map(byte=>parseInt(byte[1],16));
      const type=match[1]==='Writing to'?'WRITE':'READ';
      i2c.push({seq:++sequence,ms,earliest,type,address,data,sclHz:100_000});
      const model=displays.get(address)?.model;
      if(model&&type==='WRITE') {
        model.begin();
        for(const byte of data) model.write(byte);
        model.end();
      }
    }
    return {i2c,displays:[...displays.values()].map(({id,model})=>{
      const pixels=model.pixels();
      return {id,powered:true,enabled:model.enabled,digest:oledDigest(pixels),pixels:Array.from(pixels)};
    })};
  };
}
