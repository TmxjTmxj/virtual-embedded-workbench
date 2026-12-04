import {spiConfig} from 'avr8js';
import {Mcp3008} from './mcp3008.mjs';

const READ=0x03, WRITE=0x02, RDSR=0x05, WRSR=0x01, WREN=0x06, WRDI=0x04;

export class Eeprom25LC256 {
  bytes=new Uint8Array(32768).fill(255);
  protection=0;
  enabled=false;

  settle(ms) {
    if(!this.pending||ms<this.pending.ready) return;
    const {writes,protection}=this.pending;
    if(writes) for(const [address,value] of writes) this.bytes[address]=value;
    if(protection!==undefined)this.protection=protection;
    this.pending=undefined;
  }

  select() {this.command=undefined;this.count=0;this.address=0;this.writes=new Map();this.setting=undefined;}

  transfer(value,ms) {
    this.settle(ms);
    if(this.count++===0) {
      if(!this.pending||value===RDSR)this.command=value;
      return 255;
    }
    if(this.command===RDSR) return this.protection|(this.enabled?2:0)|(this.pending?1:0);
    if(this.command===WRSR&&this.count===2) this.setting=value&0x8c;
    if(this.command!==READ&&this.command!==WRITE)return 255;
    if(this.count<=3) {this.address=((this.address<<8)|value)&0x7fff;return 255;}
    if(this.command===READ) {
      const byte=this.bytes[this.address];
      this.address=(this.address+1)&0x7fff;
      return byte;
    }
    this.writes.set(this.address,value);
    this.address=(this.address&~63)|((this.address+1)&63);
    return 255;
  }

  release(ms,wpHigh,valid=true) {
    if(!valid)return;
    if(this.count===1&&this.command===WREN)this.enabled=true;
    if(this.count===1&&this.command===WRDI)this.enabled=false;
    if(!this.enabled)return;
    if(this.command===WRITE&&this.writes.size) {
      const firstProtected=[32768,24576,16384,0][this.protection>>2&3];
      const writes=[...this.writes].filter(([address])=>address<firstProtected);
      if(writes.length)this.pending={ready:ms+5,writes};
      this.enabled=false;
    }
    if(this.command===WRSR&&this.setting!==undefined&&(!(this.protection&128)||wpHigh)) {
      this.pending={ready:ms+5,protection:this.setting};
      this.enabled=false;
    }
  }

  peek(address,ms) {this.settle(ms);return this.bytes[address];}
}

const devices={
  eeprom25lc256:{create:()=>new Eeprom25LC256(),cs:0,so:1,wp:2,gnd:3,si:4,sck:5,hold:6,vcc:7,
    minimum:2.5,maximum:5.5,maxHz:10e6},
  mcp3008:{create:()=>new Mcp3008(),gnd:8,cs:9,si:10,so:11,sck:12,analogGround:13,reference:14,vcc:15,
    minimum:2.7,maximum:5.5,maxHz:1e6},
};

export class SpiBus {
  events=[];

  constructor(spi,uno) {
    this.spi=spi;
    this.uno=uno;
    this.devices=uno.parts.filter(part=>devices[part.kind]).map(part=>{
      const model=devices[part.kind];
      return {...part,model,memory:model.create()};
    });
    spi.onTransfer=value=>this.devices.length?this.transfer(value):255;
  }

  connection(device) {
    const {node,voltages,board,conflict,signals}=this.uno;
    const {model,pins}=device;
    const {cs,so,wp,gnd,si,sck,hold,vcc,analogGround,reference}=model;
    const at=index=>voltages.get(node(pins[index]));
    const supply=at(vcc)-at(gnd);
    const powered=node(pins[gnd])===node(board.ground)&&supply>=model.minimum&&supply<=model.maximum&&!conflict;
    const eligible=hold===undefined||at(hold)>=supply*.7;
    const referenceVolts=at(reference)-at(analogGround);
    const validReference=reference===undefined||
      node(pins[analogGround])===node(pins[gnd])&&referenceVolts>0&&referenceVolts<=supply;
    const readVoltage=index=>{
      const reading=at(index)-at(analogGround);
      return Number.isFinite(reading)?reading:undefined;
    };
    const clockPin=board.spi;
    const inputConnected=node(pins[si])===node(clockPin.mosi)&&node(pins[sck])===node(clockPin.sck);
    const outputConnected=node(pins[so])===node(clockPin.miso);
    const chipSelect=board.pins.find(pin=>node(pin)===node(pins[cs]));
    return {selected:chipSelect!==undefined&&signals[chipSelect]===0,wpHigh:at(wp)>=supply*.7,
      reason:!powered?'no-power':!eligible?'hold-not-high':!validReference?'reference-invalid':
        !inputConnected?'spi-wiring':!outputConnected?'miso-open':null,
      reference:referenceVolts,readVoltage};
  }

  sample() {
    for(const device of this.devices) {
      const {selected,wpHigh,reason}=this.connection(device);
      if(selected) {
        if(!device.transaction) {
          device.memory.select();
          device.transaction={partId:device.id,startMs:this.uno.ms,bytes:0,tx:[],rx:[],reason:null};
        }
        if(reason&&(!device.transaction.reason||device.transaction.reason==='miso-open'))device.transaction.reason=reason;
      } else if(device.transaction) {
        const item=device.transaction;
        if(reason&&(!item.reason||item.reason==='miso-open'))item.reason=reason;
        device.memory.release(this.uno.ms,wpHigh,!item.reason||item.reason==='miso-open');
        if(item.bytes)this.events.push({...item,endMs:this.uno.ms});
        device.transaction=undefined;
      }
    }
  }

  transfer(value) {
    this.sample();
    const selected=this.devices.filter(device=>device.transaction);
    if(!selected.length) return 255;
    const {spi,uno}=this;
    const mode=uno.cpu.data[spiConfig.SPCR]&0x0c;
    const hostReason=selected.length!==1?'chip-select-contention':
      !spi.isMaster||spi.dataOrder!=='msbFirst'||(mode!==0&&mode!==12)?'spi-mode':null;
    let response=255;
    for(const device of selected) {
      const item=device.transaction;
      const busReason=hostReason??(spi.spiFrequency>device.model.maxHz?'spi-mode':null);
      if(busReason&&(!item.reason||item.reason==='miso-open'))item.reason=busReason;
      item.clockHz=spi.spiFrequency;
      if(!item.reason||item.reason==='miso-open') {
        const output=device.memory.transfer(value,uno.ms,this.connection(device));
        if(!item.reason)response=output;
      }
      if(item.bytes++<72) {item.tx.push(value);item.rx.push(response);}
    }
    return response;
  }

  peek(id,address) {return this.devices.find(device=>device.id===id)?.memory.peek?.(address,this.uno.ms);}
  drain() {return this.events.splice(0);}
}
