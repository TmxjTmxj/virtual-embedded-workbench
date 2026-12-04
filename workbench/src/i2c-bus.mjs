import { i2cDevices } from './i2c-devices.mjs';
import { oledDigest } from './ssd1306.mjs';

const BUS_CAPACITANCE_F = 100e-12;
const MAX_RETAINED_EVENTS = 4096;

export class I2cBus {
  constructor(twi, uno) {
    this.twi = twi;
    this.uno = uno;
    this.targets = uno.parts.filter(part => i2cDevices[part.kind]).map(part => ({
      part, model:i2cDevices[part.kind], state:i2cDevices[part.kind].create(), powered:false,
    }));
    this.selected = [];
    this.events = [];
    this.sequence = 0;
    this.sda = uno.node(uno.board.i2c.sda);
    this.scl = uno.node(uno.board.i2c.scl);
    twi.eventHandler = this;
  }

  context(target, writing) {
    const {uno}=this;
    const wp = target.model.wp;
    const pinVoltage = wp===undefined ? 0 : uno.voltages.get(uno.node(target.part.pins[wp]));
    const volts = this.supply(target);
    const ground=uno.voltages.get(uno.node(target.part.pins[target.model.ground]));
    const pinVoltageAt=pin=>{
      const voltage=uno.voltages.get(uno.node(target.part.pins[pin]))-ground;
      return Number.isFinite(voltage)?voltage:undefined;
    };
    return {ms:uno.ms, temperature:uno.temperatureFor(target.part.id),
      temperatureAt:ms=>uno.temperatureFor(target.part.id,ms),writing,
      supply:volts,value:target.part.value,pinVoltage:pinVoltageAt,
      writeProtected:wp!==undefined && !(Number.isFinite(pinVoltage) && pinVoltage<=volts*.3)};
  }

  supply({part,model}) {
    const {node,voltages} = this.uno;
    return voltages.get(node(part.pins[model.power])) - voltages.get(node(part.pins[model.ground]));
  }

  updatePower() {
    for (const target of this.targets) {
      const volts = this.supply(target);
      const powered = volts>=target.model.minVoltage && volts<=target.model.maxVoltage &&
        this.uno.node(target.part.pins[target.model.ground]) === this.uno.node(this.uno.board.ground);
      if (target.powered && !powered) target.state.disconnect(this.context(target));
      target.powered = powered;
    }
  }
  sample() {
    this.updatePower();
    for (const target of this.targets) if (target.powered) {
      target.state.fromEnvironment?.(this.context(target));
    }
  }

  clock(bits, complete) {
    const cycles = Math.max(1, Math.ceil(bits * this.uno.clockHz / this.twi.sclFrequency));
    this.uno.cpu.addClockEvent(complete,cycles);
  }

  event(type, detail={}) {
    this.events.push({seq:++this.sequence,ms:this.uno.ms,type,sclHz:this.twi.sclFrequency,...detail});
    if (this.events.length>MAX_RETAINED_EVENTS) this.events.splice(0,256);
  }

  drain() {
    const output=this.events;
    this.events=[];
    return output;
  }

  start(repeated) {
    this.clock(1,()=>{
      if (!repeated) this.transaction = new Set();
      this.selected = [];
      this.event(repeated?'RESTART':'START');
      this.twi.completeStart();
    });
  }

  stop() {
    this.clock(1,()=>{
      this.updatePower();
      for (const target of this.transaction ?? []) if (target.powered) target.state.end(this.context(target));
      this.selected = [];
      this.transaction = undefined;
      this.event('STOP');
      this.twi.completeStop();
    });
  }

  lineCondition() {
    const {networkState,voltages}=this.uno;
    if(this.twi.pinsReady&&!this.twi.pinsReady())return '固件未将对应排针配置为 I²C';
    if (this.sda===this.scl) return '线路短接';
    if (this.twi.sclFrequency>400000) return '时钟超出 400 kHz';
    for (const [net,label] of [[this.sda,'SDA'],[this.scl,'SCL']]) {
      if (networkState.fixed.has(net)) return label+' 被直接驱动';
      if ((voltages.get(net)??0)<3) return label+' 未达到高电平';
      let conductance=0;
      for (const link of networkState.elements) {
        if (link.type!=='resistor') continue;
        const end=link.a===net?link.b:link.b===net?link.a:undefined;
        if(end!==undefined && (networkState.fixed.get(end)??0)>=3) conductance+=1/link.ohms;
      }
      const riseTime=.8473*BUS_CAPACITANCE_F/conductance;
      const limit=this.twi.sclFrequency>100000?300e-9:1000e-9;
      if(riseTime>limit) return label+' 上拉不足（估算）';
    }
    return '';
  }

  targetAddress(target) {
    const {part,model}=target;
    const volts=this.supply(target);
    if(model.addressAt) {
      const root=pin=>this.uno.node(part.pins[pin]);
      return model.addressAt(root);
    }
    let address=model.base;
    for(const [bit,pin] of model.address.entries()) {
      const value=this.uno.voltages.get(this.uno.node(part.pins[pin]));
      if(!Number.isFinite(value) || value>volts*.3 && value<volts*.7) return undefined;
      if(value>=volts*.7) address|=1<<bit;
    }
    return address;
  }

  connectToSlave(address, writing) {
    this.clock(9,()=>{
      this.updatePower();
      let reason=this.lineCondition();
      let matching=[];
      if (!reason) {
        const linked=this.targets.filter(({part,model}) =>
          this.uno.node(part.pins[model.sda])===this.sda && this.uno.node(part.pins[model.scl])===this.scl);
        const powered=linked.filter(target=>target.powered);
        matching=powered.filter(target=>this.targetAddress(target)===address && this.twi.sclFrequency<=target.model.maxFrequency);
        if(!matching.length) {
          const detached=this.targets.some(target=>target.powered&&!linked.includes(target)&&this.targetAddress(target)===address);
          const unpowered=linked.some(target=>!target.powered&&
            (target.model.addresses?.includes(address)??target.model.base===(address&0x78)));
          reason=detached||!linked.length?'未接到匹配的 SDA/SCL':unpowered?'器件供电或共地不成立':
            '无应答地址或地址脚未定义';
        }
      }
      this.selected=matching.filter(target=>target.state.begin(this.context(target,writing)));
      for (const target of this.selected) this.transaction?.add(target);
      if(!reason && !this.selected.length) reason='器件忙';
      if(this.selected.length>1) reason='同址器件同时应答';
      this.address=address;
      const ack=Boolean(this.selected.length);
      this.event('ADDRESS',{address,writing,ack,reason,devices:this.selected.map(target=>target.part.id)});
      this.twi.completeConnect(ack);
    });
  }

  writeByte(value) {
    this.clock(9,()=>{
      this.updatePower();
      const acknowledgements=this.selected.filter(target=>target.powered).map(target=>target.state.write(value,this.context(target,true)));
      const ack=acknowledgements.some(Boolean);
      this.event('WRITE',{address:this.address,value,ack});
      this.twi.completeWrite(ack);
    });
  }

  readByte(ack) {
    this.clock(9,()=>{
      this.updatePower();
      const value=this.selected.filter(target=>target.powered).reduce(
        (byte,target)=>byte & target.state.read(this.context(target,false)),0xff);
      this.event('READ',{address:this.address,value,ack});
      this.twi.completeRead(value);
    });
  }

  temperatureReading(partId) {
    const target=this.targets.find(target=>target.part.id===partId);
    return {powered:target.powered,temperature:target.powered?target.state.convertedTemperature:null};
  }

  peek(partId,address) {
    return this.targets.find(target=>target.part.id===partId)?.state.peek?.(address);
  }

  displays() {
    return this.targets.filter(target=>target.part.kind==='ssd1306').map(target=>{
      const pixels=target.state.pixels();
      return {id:target.part.id,powered:target.powered,enabled:target.state.enabled,
        digest:oledDigest(pixels),pixels};
    });
  }
}
