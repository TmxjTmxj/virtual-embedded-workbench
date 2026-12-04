import {
  CPU, AVRIOPort, AVRTimer, AVRUSART, AVRADC, AVRClock, AVRTWI, AVRSPI, PinState, avrInstruction,
} from 'avr8js';
import {avrPin,avrProfile} from './avr-profile.mjs';
import { readHex } from './intel-hex.mjs';
import { anchorsFor, catalog, findSupplyConflict, initialParts, normalizeParts, topology, validateWires } from './circuit.mjs';
import { isCapacitor,isLED } from './parts.mjs';
import {ShiftRegister595} from './shift-register.mjs';
import { getBoard } from './boards.mjs';
import { MAX_ANALOG_STEP_US, solveNetwork } from './passive-network.mjs';
import { I2cBus } from './i2c-bus.mjs';
import { SpiBus } from './spi-bus.mjs';
import { RcServo } from './rc-servo.mjs';
import { ambientAt, isTemperatureSensor, normalizeEnvironment, validTemperature } from './environment.mjs';

export const CPU_HZ = getBoard().clockHz;
export class Uno {
  constructor(hex, wires, scenario, parts=initialParts(scenario), environment,board=getBoard()) {
    this.board=board;
    validateWires(wires, scenario, parts,board);
    const conflict = findSupplyConflict(wires, scenario, parts,board);
    if (conflict) throw new Error(conflict);
    // avr8js already allocates the first 0x100 data bytes for registers.
    const memory=(board.sramBytes??2048)+(board.sramStart??0x100)-0x100;
    this.cpu=new CPU(readHex(hex,board.flashBytes),memory);
    this.clockHz = board.clockHz;
    this.parts = normalizeParts(parts).map(part=>({...part,pins:part.pins.slice()}));
    this.wireProbes=wires.map(({id,a})=>[id,a]);
    this.buttons = this.parts.filter(part=>part.kind==='button');
    this.servos=this.parts.filter(part=>part.kind==='rcServo').map(part=>({...part,model:new RcServo()}));
    this.shiftRegisters=this.parts.filter(part=>part.kind==='sn74hc595').map(part=>({...part,model:new ShiftRegister595()}));
    this.node = topology(wires,false,scenario,this.parts,board);
    this.activeButtons = new Set();
    this.releases = new Map();
    this.memory = new Map();
    this.capacitive=this.parts.some(part=>isCapacitor(part.kind));
    this.updatedAt=0;
    this.traced=board.defaultTraces;
    this.edges=[];
    this.probe=board.defaultProbe;
    this.environment = normalizeEnvironment(environment,this.parts);
    this.temperature = ambientAt(this.environment,0);
    this.temperatureSensors = this.parts.filter(isTemperatureSensor);
    this.nextEnvironmentCycle = Infinity;
    if(this.environment.mode!=='manual') this.scheduleTemperature();
    this.serial = '';
    this.netDirty = true;
    const profile=avrProfile(board);
    const ports=Object.fromEntries(Object.entries(profile.ports).map(([name,config])=>[name,new AVRIOPort(this.cpu,config)]));
    this.pins = board.pins.map(name => {
      const [port,bit]=avrPin(board,name);
      return [name,ports[port],bit];
    });
    Object.values(ports).forEach(port=>port.addListener(()=>{this.netDirty=true;}));
    for(const config of profile.timers)new AVRTimer(this.cpu,config);
    new AVRClock(this.cpu, this.clockHz);
    const uart = new AVRUSART(this.cpu,profile.uart,this.clockHz);
    uart.onByteTransmit = byte => { this.serial += String.fromCharCode(byte); };
    this.adc = new AVRADC(this.cpu,profile.adc);
    this.adc.avcc=board.gpioVoltage;
    this.signals = {};
    this.resolve();
    const twi=new AVRTWI(this.cpu,profile.twi,this.clockHz);
    const spi=new AVRSPI(this.cpu,profile.spi,this.clockHz);
    if(board.i2c)this.i2c=new I2cBus(twi,this);
    if(board.spi)this.spi=new SpiBus(spi,this);
  }

  get ms() { return this.cpu.cycles / (this.clockHz / 1000); }

  setButton(pressed, id=this.buttons[0]?.id) {
    if(!this.buttons.some(part=>part.id===id)) return;
    if(pressed) this.activeButtons.add(id);
    else this.activeButtons.delete(id);
    this.resolve();
  }

  pulseButton(duration = 80, id=this.buttons[0]?.id) {
    if(!this.buttons.some(part=>part.id===id)) return;
    this.releases.set(id,this.ms+duration);
    this.setButton(true,id);
  }

  temperatureFor(id, ms=this.ms) {
    return Object.hasOwn(this.environment.overrides,id)
      ? this.environment.overrides[id]
      : ambientAt(this.environment,ms);
  }

  scheduleTemperature() {
    const {mode,points}=this.environment;
    const next=points.find(point=>point.ms>this.ms);
    const at=next && mode==='linear'?Math.min(next.ms,Math.floor(this.ms)+1):next?.ms;
    this.nextEnvironmentCycle=at===undefined?Infinity:at*(this.clockHz/1000);
  }

  setTemperature(value) {
    if(!validTemperature(value)) return;
    this.i2c?.sample();
    this.environment.temperature=value;
    this.environment.mode='manual';
    this.nextEnvironmentCycle=Infinity;
    this.temperature=value;
    this.resolve();
  }

  setSensorTemperature(id,value) {
    if(!this.temperatureSensors.some(part=>part.id===id) || value!==null && !validTemperature(value)) return;
    this.i2c?.sample();
    if(value===null) delete this.environment.overrides[id];
    else this.environment.overrides[id]=value;
    this.resolve();
  }

  sensorReadings() {
    return this.temperatureSensors.map(({id,kind,value,pins:[,output,ground]})=>{
      const input=this.temperatureFor(id);
      if(kind==='lm75b')return {id,input,...this.i2c?.temperatureReading(id)};
      const model=catalog[kind];
      if(model.resistance) return {id,input,resistance:model.resistance(value,input)};
      const powered=this.poweredLm35.has(id);
      const volts=this.voltages.get(this.node(output))-this.voltages.get(this.node(ground));
      return {id,input,powered,volts:powered&&Number.isFinite(volts)?volts:null};
    });
  }

  setPartValue(id,value) {
    const part=this.parts.find(part=>part.id===id&&part.kind==='pot');
    if(!part || !Number.isFinite(value) || value<0 || value>100) return;
    part.value=value;
    this.resolve();
  }

  setProbe(name) {
    if(Object.hasOwn(anchorsFor(this.board),name)) this.probe=name;
  }

  setTracePins(pins) {
    if(pins?.length===3 && pins.every(pin=>this.board.pins.includes(pin))) {
      this.traced=[...pins];
      this.edges=[];
      for(const pin of new Set(this.traced)) this.edges.push({pin,ms:this.ms,value:this.signals[pin]});
    }
  }

  network() {
    const node=end=>end==='$logic'?end:this.node(end);
    const fixed=new Map();
    const fixedPads=new Map();
    const drivers=new Map();
    const elements=[];
    const conflicts=new Set();
    function drive(name, voltage) {
      const key = node(name);
      if(!drivers.has(key)) drivers.set(key,[]);
      drivers.get(key).push(name+' '+voltage+' V');
      if (fixed.has(key) && fixed.get(key)!==voltage) conflicts.add(key);
      else fixed.set(key,voltage);
    }
    const add=(type,id,a,b,params)=>elements.push({type,id,a:node(a),b:node(b),...params});
    const resistor=(id,a,b,ohms)=>add('resistor',id,a,b,{ohms});
    const {supplies,gpioVoltage,internalLogicSupply}=this.board;
    const logicSupply=this.board.logicSupply??'5V';
    const logicNode=Object.hasOwn(supplies,logicSupply)?logicSupply:'$logic';
    if(logicNode==='$logic')fixed.set(logicNode,internalLogicSupply??gpioVoltage);
    for (const [pin,voltage] of Object.entries(supplies)) drive(pin,voltage);
    for (const [name, port, pin] of this.pins) {
      const state = port.pinState(pin);
      if (state === PinState.High || state === PinState.Low) {
        drive(name,state===PinState.High?gpioVoltage:0);
        fixedPads.set(node(name),name);
      }
      if (state===PinState.InputPullUp) resistor('$pull:'+name,logicNode,name,30000);
    }
    this.sensorPowered=false;
    this.poweredLm35=new Set();
    const regulators=new Map(fixed);
    for(const {id,kind,pins:[a,b,c],value} of this.parts) {
      if(kind==='resistor') resistor(id,a,b,value);
      const model=catalog[kind];
      if(model.resistance) resistor(id,a,b,model.resistance(value,this.temperatureFor(id)));
      if(isCapacitor(kind))add('capacitor',id,a,b,{farads:value*1e-6});
      if(model.voltage) add('diode',id,a,b,{forward:model.voltage});
      if(kind==='button'&&this.activeButtons.has(id)) resistor(id,a,c,1);
      if(kind==='pot') {
        resistor(id+':1',a,b,Math.max(1,value*100));
        resistor(id+':3',b,c,Math.max(1,(100-value)*100));
      }
      if(kind==='lm35') {
        const supply=regulators.get(node(a))-regulators.get(node(c));
        if(supply>=4 && supply<=30 && !conflicts.has(node(a)) && !conflicts.has(node(c))) {
          this.sensorPowered=true;
          this.poweredLm35.add(id);
          const input=Object.hasOwn(this.environment.overrides,id)?this.environment.overrides[id]:this.temperature;
          drive(b,regulators.get(node(c))+Math.max(0,input)*.01);
        }
      }
    }
    for(const {model} of this.shiftRegisters)for(const [pin,voltage] of model.outputs)drive(pin,voltage);
    return {fixed,elements,conflicts,fixedPads,drivers};
  }

  resolve() {
    this.netDirty=false;
    const elapsed=(this.cpu.cycles-this.updatedAt)/this.clockHz;
    this.updatedAt=this.cpu.cycles;
    const before=this.networkState;
    const state=this.network();
    if(this.capacitive && before && elapsed>0 && !before.conflicts.size) {
      solveNetwork(before.fixed,before.elements,this.memory,elapsed);
    }
    this.networkState=state;
    const {fixed,elements,conflicts,fixedPads,drivers}=state;
    const {voltages,currents}=conflicts.size?{voltages:new Map(),currents:{}}:solveNetwork(fixed,elements,this.memory);
    this.voltages=voltages;
    this.currents=currents;
    const totals=new Map();
    for(const link of elements) {
      const current=currents[link.id]??0;
      totals.set(link.a,(totals.get(link.a)??0)+current);
      totals.set(link.b,(totals.get(link.b)??0)-current);
    }
    this.warnings=[...fixedPads].filter(([net])=>Math.abs(totals.get(net)??0)>.020).map(([,pin])=>pin+' 估算电流超过 20 mA');
    this.warnings.push(...this.parts.filter(({id,kind})=>isLED(kind)&&(currents[id]??0)>.020).map(({id})=>id+' LED 估算电流超过 20 mA'));
    this.conflict=conflicts.size>0;
    this.faultMessage=this.conflict?'输出争用：'+[...conflicts].map(net=>drivers.get(net).join(' ↔ ')).join('；'):'';
    const node=this.node;
    for(const {pins,model} of this.shiftRegisters) {
      if(model.sample(pins,pin=>voltages.get(node(pin))))this.netDirty=true;
    }
    for (const [name, port, pin] of this.pins) {
      const voltage = voltages.get(node(name));
      const high = voltage >= this.board.gpioVoltage*.6;
      port.setPin(pin, high);
      const signal=this.conflict?null:Number.isFinite(voltage)?(high?1:voltage<=this.board.gpioVoltage*.3?0:null):null;
      if(this.signals[name]!==signal && this.traced.includes(name)) this.edges.push({pin:name,ms:this.ms,value:signal});
      this.signals[name] = signal;
    }
    for(const pin of this.board.adcPins) {
      this.adc.channelValues[Number(pin.slice(1))]=voltages.get(node(pin))??0;
    }
    this.current=this.parts.reduce((sum,part)=>sum+(isLED(part.kind)?currents[part.id]??0:0),0);
    this.spi?.sample();
    for(const {pins:[gnd,vcc,signal],model} of this.servos) {
      const ref=voltages.get(node(gnd));
      model.sample({ms:this.ms,supply:voltages.get(node(vcc))-ref,signal:voltages.get(node(signal))-ref});
    }
  }

  actuatorReadings() {
    return this.servos.map(({id,model})=>({id,...model.reading(this.ms)}));
  }

  advance(ms) {
    const until = this.cpu.cycles + Math.round(ms * this.clockHz / 1000);
    while (this.cpu.cycles < until) {
      if(this.releases.size) for(const [id,time] of this.releases) if(this.ms>=time) {
        this.releases.delete(id);
        this.setButton(false,id);
      }
      avrInstruction(this.cpu);
      this.cpu.tick();
      if (this.cpu.cycles >= this.nextEnvironmentCycle) {
        const temperature=ambientAt(this.environment,this.ms);
        this.scheduleTemperature();
        if(temperature!==this.temperature) {
          this.temperature=temperature;
          this.netDirty=true;
        }
      }
      if (this.netDirty || this.capacitive && this.cpu.cycles-this.updatedAt>=MAX_ANALOG_STEP_US*(this.clockHz/1e6)) {
        this.resolve();
        if(this.conflict) break;
      }
    }
  }

  frame() {
    if(this.capacitive && this.cpu.cycles>this.updatedAt && !this.conflict) this.resolve();
    this.i2c?.sample();
    const { ms, serial, current, signals, sensorPowered, conflict, currents, probe, warnings, faultMessage } = this;
    const edges=this.edges;
    this.edges=[];
    this.serial = '';
    return { ms, serial, current, pressed:this.activeButtons.size>0, pressedIds:[...this.activeButtons],
      signals:{...signals},sensorPowered,conflict,currents,probe,voltage:this.voltages.get(this.node(probe))??null,
      wireVoltages:Object.fromEntries(this.wireProbes.map(([id,end])=>[id,this.voltages.get(this.node(end))??null])),
      ambient:ambientAt(this.environment,ms),sensors:this.sensorReadings(),
      warnings,edges,faultMessage,i2c:this.i2c?.drain()??[],spi:this.spi?.drain()??[],displays:this.i2c?.displays()??[],
      actuators:this.actuatorReadings() };
  }
}
