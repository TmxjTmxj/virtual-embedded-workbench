export class Mcp3008 {
  select() {
    this.bytes=0;
    this.started=false;
    this.code=null;
  }

  transfer(value,_ms,{readVoltage,reference}) {
    const byte=this.bytes++;
    if(byte===0) {
      this.started=value===1;
      return 0;
    }
    if(byte===1&&this.started&&(value&0x80)) {
      const channel=(value>>4)&7;
      const vin=readVoltage(channel)??0;
      this.code=Math.min(1023,Math.max(0,Math.floor(vin/reference*1024)));
      return this.code>>8;
    }
    return byte===2&&this.code!==null?this.code&255:255;
  }

  release() {}
}
