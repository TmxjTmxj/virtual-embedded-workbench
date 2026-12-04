import {RP2040,GPIOPinState,I2CMode} from 'rp2040js';
import {anchorsFor,findSupplyConflict,topology,validateWires} from './circuit.mjs';
import {ambientAt,isTemperatureSensor,normalizeEnvironment,validTemperature} from './environment.mjs';
import {catalog,isLED} from './parts.mjs';
import {solveNetwork} from './passive-network.mjs';
import {picoImage} from './pico-elf.mjs';
import {I2cBus} from './i2c-bus.mjs';

function connectI2c(chip, runtime) {
  const peripheral=chip.i2c[0];
  const channel={
    get sclFrequency() {
      return Math.max(1,Math.round(chip.clkSys/Math.max(1,peripheral.sclHighPeriod+peripheral.sclLowPeriod)));
    },
    pinsReady:()=>[runtime.board.i2c.sda,runtime.board.i2c.scl].every(pin=>chip.gpio[Number(pin.slice(2))].functionSelect===3),
    completeStart:()=>peripheral.completeStart(),completeStop:()=>peripheral.completeStop(),
    completeConnect:ack=>peripheral.completeConnect(ack),completeWrite:ack=>peripheral.completeWrite(ack),
    completeRead:value=>peripheral.completeRead(value),
  };
  const bus=new I2cBus(channel,runtime);
  peripheral.onStart=repeated=>bus.start(repeated);
  peripheral.onStop=()=>bus.stop();
  peripheral.onConnect=(address,mode)=>bus.connectToSlave(address,mode===I2CMode.Write);
  peripheral.onWriteByte=value=>bus.writeByte(value);
  peripheral.onReadByte=ack=>bus.readByte(ack);
  return bus;
}

export class PicoRuntime {
  constructor({board,elf,wires,scenario,parts,environment}) {
    validateWires(wires,scenario,parts,board);
    const conflict=findSupplyConflict(wires,scenario,parts,board);
    if(conflict)throw new Error(conflict);
    if(typeof elf!=='string')throw new Error('Pico 运行需要 Arm ELF。');
    const image=picoImage(elf,board.pico);
    const chip=new RP2040();
    chip.flash.fill(255);
    for(const segment of image.segments)chip.flash.set(segment.bytes,segment.address-board.pico.flashStart);
    const core=chip.core;
    core.VTOR=board.pico.flashStart;
    core.SP=image.stack;
    core.PC=image.reset;
    chip.onBreak=()=>{throw new Error('Pico 固件在 0x'+core.PC.toString(16)+' 停止执行。');};
    chip.uart[0].onByte=byte=>{this.serial+=String.fromCharCode(byte);};
    this.chip=chip;this.board=board;this.wires=wires;this.scenario=scenario;
    this.parts=parts.map(part=>({...part}));
    this.environment=normalizeEnvironment(environment,this.parts);
    this.temperature=ambientAt(this.environment,0);
    this.pins=board.pins.map(pin=>[pin,chip.gpio[Number(pin.slice(2))]]);
    this.buttons=new Set(parts.filter(part=>part.kind==='button').map(part=>part.id));
    this.probe=board.defaultProbe;
    this.traced=new Set(board.defaultTraces);
    this.releases=new Map();this.signals={};this.edges=[];this.serial='';
    this.inputStates=new Map();
    this.cpu={addClockEvent:(callback,cycles)=>chip.clock.createAlarm(callback).schedule(cycles*1e9/this.clockHz)};
    for(const [,pin] of this.pins) {
      pin.checkForUpdates();
      pin.addListener(()=>{this.dirty=true;});
    }
    this.resolve();
    if(board.i2c)this.i2c=connectI2c(chip,this);
  }

  get ms() {return this.chip.clock.nanos/1e6;}
  get clockHz() {return this.chip.clkSys;}
  setProbe(pin) {if(Object.hasOwn(anchorsFor(this.board),pin))this.probe=pin;}
  setTracePins(pins) {this.traced=new Set((pins??[]).filter(pin=>this.board.pins.includes(pin)));}
  pulseButton(duration,partId=this.buttons.values().next().value) {
    if(this.buttons.has(partId)) {this.releases.set(partId,this.ms+duration);this.resolve();}
  }
  setTemperature(value) {
    if(validTemperature(value)) {this.environment={...this.environment,mode:'manual',temperature:value};this.resolve();}
  }
  temperatureFor(id,ms=this.ms) {return this.environment.overrides[id]??ambientAt(this.environment,ms);}
  setSensorTemperature(id,value) {
    if(this.parts.some(part=>part.id===id)&&validTemperature(value)) {this.environment.overrides[id]=value;this.resolve();}
  }
  setPartValue(id,value) {
    const part=this.parts.find(item=>item.id===id);
    if(part?.kind==='pot'&&Number.isFinite(value)&&value>=0&&value<=100) {part.value=value;this.resolve();}
  }

  resolve() {
    this.dirty=false;
    this.temperature=ambientAt(this.environment,this.ms);
    const node=topology(this.wires,new Set(this.releases.keys()),this.scenario,this.parts,this.board);
    this.node=node;
    const fixed=new Map(),elements=[],drivers=new Map();
    const {board}=this,logic=Object.hasOwn(board.anchors,'3V3')?node('3V3'):'$logic';
    if(logic==='$logic')fixed.set(logic,board.gpioVoltage);
    let fault='';
    const drive=(pin,voltage)=>{
      const end=node(pin);
      if(fixed.has(end)&&fixed.get(end)!==voltage)fault='输出争用：'+drivers.get(end)+' ↔ '+pin+'。';
      drivers.set(end,pin);fixed.set(end,voltage);
    };
    Object.entries(board.supplies).forEach(([pin,voltage])=>drive(pin,voltage));
    for(const [name,pin] of this.pins) {
      if(pin.value===GPIOPinState.Low||pin.value===GPIOPinState.High)drive(name,pin.value*board.gpioVoltage);
      if(pin.value===GPIOPinState.InputPullUp||pin.value===GPIOPinState.InputPullDown) {
        elements.push({type:'resistor',id:'$pull:'+name,a:node(name),b:pin.value===GPIOPinState.InputPullUp?logic:node(board.ground),ohms:50_000});
      }
    }
    const resistor=(id,a,b,ohms)=>elements.push({type:'resistor',id,a,b,ohms});
    for(const {id,kind,pins,value} of this.parts) {
      const [a,b,c]=pins.map(node),model=catalog[kind];
      if(kind==='resistor')resistor(id,a,b,value);
      if(model.resistance)resistor(id,a,b,model.resistance(value,this.temperatureFor(id)));
      if(model.voltage)elements.push({type:'diode',id,a,b,forward:model.voltage});
      if(kind==='pot') {resistor(id+':1',a,b,Math.max(1,value*100));resistor(id+':3',b,c,Math.max(1,(100-value)*100));}
    }
    this.networkState={fixed,elements};
    this.faultMessage=fault;
    const {voltages,currents}=fault?{voltages:new Map(),currents:{}}:solveNetwork(fixed,elements);
    this.voltages=voltages;this.currents=currents;
    for(const [name,pin] of this.pins) {
      const voltage=voltages.get(node(name));
      const level=voltage>=board.gpioVoltage*.7?1:voltage<=board.gpioVoltage*.3?0:null;
      if(pin.value!==GPIOPinState.Low&&pin.value!==GPIOPinState.High) {
        const high=level===1;
        if(this.inputStates.get(name)!==high) {pin.setInputValue(high);this.inputStates.set(name,high);}
      }
      if(this.signals[name]!==level&&this.traced.has(name))this.edges.push({pin:name,ms:this.ms,value:level});
      this.signals[name]=level;
    }
    for(const pin of board.adcPins) {
      const voltage=voltages.get(node(pin))??0;
      this.chip.adc.channelValues[Number(pin.slice(2))-26]=Math.min(4095,Math.max(0,Math.floor(voltage/board.gpioVoltage*4096)));
    }
  }

  advance(ms) {
    const {core,clock}=this.chip;
    const until=clock.nanos+ms*1e6;
    const timed=this.environment.mode!=='manual';
    while(clock.nanos<until&&!this.faultMessage) {
      if(this.releases.size)for(const [id,time] of this.releases) {
        if(time<=this.ms) {this.releases.delete(id);this.dirty=true;}
      }
      if(this.dirty||timed&&ambientAt(this.environment,this.ms)!==this.temperature)this.resolve();
      if(this.faultMessage)break;
      if(core.waiting) {
        const nextRelease=this.releases.size?Math.min(...this.releases.values())*1e6-clock.nanos:Infinity;
        clock.tick(Math.max(1,Math.min(until-clock.nanos,nextRelease,clock.nanosToNextAlarm||Infinity)));
      } else clock.tick(Math.max(1,core.executeInstruction())*1e9/this.clockHz);
    }
    if(this.dirty&&!this.faultMessage)this.resolve();
  }

  frame() {
    this.i2c?.sample();
    const {edges,serial}=this;
    this.edges=[];this.serial='';
    const current=this.parts.reduce((sum,part)=>sum+(isLED(part.kind)?this.currents[part.id]??0:0),0);
    const sensors=this.parts.filter(isTemperatureSensor).map(({id,kind,value})=>{
      const input=this.temperatureFor(id);
      if(kind==='lm75b')return {id,input,...this.i2c?.temperatureReading(id)};
      return {id,input,resistance:catalog[kind].resistance(value,input)};
    });
    return {ms:this.ms,serial,current,currents:this.currents,probe:this.probe,signals:{...this.signals},edges,
      pressedIds:[...this.releases.keys()],voltage:this.voltages.get(this.node(this.probe))??null,
      wireVoltages:Object.fromEntries(this.wires.map(wire=>[wire.id,this.voltages.get(this.node(wire.a))??null])),
      ambient:this.temperature,sensors,displays:this.i2c?.displays()??[],i2c:this.i2c?.drain()??[],spi:[],warnings:[],
      conflict:Boolean(this.faultMessage),faultMessage:this.faultMessage};
  }
}
