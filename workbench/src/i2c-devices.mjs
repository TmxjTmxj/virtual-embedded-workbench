/* Device models consume I²C bytes and virtual time. Bus wiring belongs to i2c-bus.mjs. */
import { Ds3231 } from './ds3231.mjs';
import { Ssd1306 } from './ssd1306.mjs';
import {Ads1115} from './ads1115.mjs';
import {Bh1750} from './bh1750.mjs';
export class Eeprom24LC256 {
  constructor() {
    this.bytes = new Uint8Array(32768).fill(0xff);
    this.pointer = 0;
    this.busyUntil = 0;
    this.staged = [];
    this.prefix = [];
  }

  fromEnvironment({ms}) {
    if(!this.pending || ms<this.busyUntil) return;
    const {page,writes}=this.pending;
    writes.forEach((value,offset)=>{ this.bytes[page|offset]=value; });
    this.pending=undefined;
  }

  begin({ms}) {
    this.fromEnvironment({ms});
    if (ms < this.busyUntil) return false;
    this.staged = [];
    this.prefix = [];
    this.page = undefined;
    return true;
  }

  write(value) {
    if (this.prefix.length < 2) {
      this.prefix.push(value);
      if (this.prefix.length === 2) {
        this.pointer = ((this.prefix[0] << 8) | value) & 0x7fff;
        this.page = this.pointer & ~63;
      }
      return true;
    }
    // A single page-write can overwrite earlier positions if the host keeps sending data.
    this.staged[this.pointer & 63] = value;
    this.pointer = this.page | ((this.pointer + 1) & 63);
    return true;
  }

  read() {
    const value = this.bytes[this.pointer];
    this.pointer = (this.pointer + 1) & 0x7fff;
    return value;
  }

  end({ms, writeProtected}) {
    if (this.staged.length && !writeProtected) {
      this.pending={page:this.page,writes:this.staged};
      this.busyUntil = ms + 5;
    }
    this.staged = [];
  }

  disconnect() {
    this.staged = [];
    this.prefix = [];
    this.page = undefined;
    this.pending=undefined;
    this.busyUntil=0;
  }

  peek(address) { return this.bytes[address]; }
}

export class LM75B {
  constructor() {
    this.pointer = 0;
    this.position = 0;
    this.config = 0;
    this.rawTemperature = 0;
    this.thresholds = [75 << 8, 80 << 8];
    this.nextSample = 10;
    this.convertedTemperature = null;
  }

  fromEnvironment({temperature, temperatureAt, ms}) {
    if (this.config & 1 || ms < this.nextSample) return;
    const sampleTime = this.nextSample + Math.floor((ms - this.nextSample) / 100) * 100;
    const input = temperatureAt ? temperatureAt(sampleTime) : temperature;
    const bounded = Math.min(125, Math.max(-55, input));
    this.convertedTemperature = Math.round(bounded * 8) / 8;
    this.rawTemperature = ((this.convertedTemperature * 8) << 5) & 0xffff;
    this.nextSample = sampleTime + 100;
  }

  begin(context) {
    this.fromEnvironment(context);
    this.position = 0;
    return true;
  }

  write(value, context) {
    const position = this.position++;
    if (position === 0) {
      this.pointer = value & 3;
      return true;
    }
    if (this.pointer === 1 && position === 1) {
      const wasShutdown = this.config & 1;
      this.config = value & 0x1f;
      if (wasShutdown && !(this.config & 1)) this.nextSample = context.ms + 10;
    } else if (this.pointer >= 2 && position === 1) {
      this.pendingThreshold = value << 8;
    } else if (this.pointer >= 2 && position === 2) {
      this.thresholds[this.pointer - 2] = (this.pendingThreshold | value) & 0xff80;
    }
    return true;
  }

  read(context) {
    this.fromEnvironment(context);
    const position = this.position++;
    if (this.pointer === 1) return this.config;
    if (position % 2 === 0) {
      this.readPair = this.pointer === 0 ? this.rawTemperature : this.thresholds[this.pointer - 2];
      return this.readPair >> 8;
    }
    return this.readPair & 0xff;
  }

  end() {}

  disconnect({ms}) {
    this.pointer = 0;
    this.position = 0;
    this.config = 0;
    this.rawTemperature = 0;
    this.thresholds = [75 << 8, 80 << 8];
    this.nextSample = ms + 10;
    this.convertedTemperature = null;
  }
}

// Order is significant: board/package pins are numbered from 1 in the datasheets.
export const i2cDevices = Object.freeze({
  ads1115:{
    title:'Texas Instruments ADS1115',base:0x48,sda:3,scl:2,address:[],ground:1,power:0,
    addresses:[0x48,0x49,0x4a,0x4b],minVoltage:2,maxVoltage:5.5,maxFrequency:400000,create:()=>new Ads1115(),
    addressAt(root) {
      const strap=[1,0,3,2].findIndex(pin=>root(4)===root(pin));
      return strap<0?undefined:0x48+strap;
    },
    source:'https://www.ti.com/lit/ds/symlink/ads1115.pdf',
  },
  bh1750:{
    title:'ROHM BH1750FVI',base:0x23,sda:3,scl:2,address:[],ground:1,power:0,
    addresses:[0x23,0x5c],minVoltage:2.4,maxVoltage:3.6,maxFrequency:400000,create:()=>new Bh1750(),
    addressAt(root) {return root(4)===root(1)?0x23:root(4)===root(0)?0x5c:undefined;},
    source:'https://www.rohm.com/products/sensors-mems/ambient-light-sensor-ics/bh1750fvi-product',
  },
  ds3231:{
    title:'Analog Devices DS3231',base:0x68,sda:2,scl:3,address:[],ground:0,power:1,
    minVoltage:2.3,maxVoltage:5.5,maxFrequency:400000,create:()=>new Ds3231(),
    source:'https://www.analog.com/en/products/ds3231.html',
  },
  eeprom24lc256: {
    title:'Microchip 24LC256', base:0x50, sda:4, scl:5, address:[0,1,2], ground:3, power:7,
    wp:6, minVoltage:2.5, maxVoltage:5.5, maxFrequency:400000, create:()=>new Eeprom24LC256(),
    source:'https://www.microchip.com/en-us/product/24LC256',
  },
  lm75b: {
    title:'NXP LM75B', base:0x48, sda:0, scl:1, address:[6,5,4], ground:3, power:7,
    minVoltage:2.8, maxVoltage:5.5, maxFrequency:400000, create:()=>new LM75B(),
    source:'https://www.nxp.com/docs/en/data-sheet/LM75B.pdf',
  },
  ssd1306: {
    title:'SSD1306 128×32 I²C breakout',base:0x3c,sda:3,scl:2,address:[4],ground:0,power:1,
    minVoltage:3.3,maxVoltage:5.5,maxFrequency:400000,create:()=>new Ssd1306(),
    source:'https://www.adafruit.com/product/931',
  },
});
