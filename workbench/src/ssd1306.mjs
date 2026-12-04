const commandArgs=new Map([[0x20,1],[0x21,2],[0x22,2],[0x26,6],[0x27,6],[0x29,5],[0x2a,5],
  [0x81,1],[0x8d,1],[0xa3,2],[0xa8,1],[0xd3,1],[0xd5,1],[0xd6,1],[0xd9,1],[0xda,1],[0xdb,1]]);

export class Ssd1306 {
  constructor() { this.disconnect(); }

  disconnect() {
    this.memory=new Uint8Array(1024);
    this.page=0;
    this.column=0;
    this.rangeColumn=[0,127];
    this.rangePage=[0,7];
    this.mode=2;
    this.enabled=false;
    this.inverted=false;
    this.entire=false;
    this.args=[];
    this.pending=null;
  }

  begin() {
    this.control=null;
    return true;
  }

  write(byte) {
    if(this.control===null) {
      if(byte&0x3f) return false;
      this.control=byte;
      return true;
    }
    if(this.control&0x40) this.writeMemory(byte);
    else this.command(byte);
    if(this.control&0x80) this.control=null;
    return true;
  }

  command(byte) {
    if(this.pending!==null) {
      this.args.push(byte);
      if(this.args.length===commandArgs.get(this.pending)) {
        const [start,end]=this.args;
        if(this.pending===0x20) this.mode=start&3;
        if(this.pending===0x21) {
          this.rangeColumn=[start&127,Math.max(start&127,end&127)];
          this.column=this.rangeColumn[0];
        }
        if(this.pending===0x22) {
          this.rangePage=[start&7,Math.max(start&7,end&7)];
          this.page=this.rangePage[0];
        }
        this.pending=null;
      }
      return;
    }
    if(commandArgs.has(byte)) {
      this.pending=byte;this.args=[];
    } else if(byte===0xae || byte===0xaf) this.enabled=byte===0xaf;
    else if(byte===0xa6 || byte===0xa7) this.inverted=byte===0xa7;
    else if(byte===0xa4 || byte===0xa5) this.entire=byte===0xa5;
    else if((byte&0xf8)===0xb0) this.page=byte&7;
    else if(byte<=0x0f) this.column=(this.column&0x70)|byte;
    else if(byte>=0x10&&byte<=0x17) this.column=(this.column&15)|((byte&7)<<4);
  }

  writeMemory(byte) {
    this.memory[this.page*128+this.column]=byte;
    if(this.mode===1) {
      if(this.page<this.rangePage[1]) this.page++;
      else {this.page=this.rangePage[0];this.column=this.column<this.rangeColumn[1]?this.column+1:this.rangeColumn[0];}
    } else if(this.column<(this.mode===0?this.rangeColumn[1]:127)) this.column++;
    else {
      this.column=this.mode===0?this.rangeColumn[0]:0;
      if(this.mode===0) this.page=this.page<this.rangePage[1]?this.page+1:this.rangePage[0];
    }
  }

  read() { return 0xff; }
  end() {}

  pixels() {
    const upper=this.memory.slice(0,512);
    if(!this.enabled) upper.fill(0);
    else if(this.entire) upper.fill(255);
    else if(this.inverted) for(let index=0;index<upper.length;index++) upper[index]^=255;
    return upper;
  }
}

export function oledDigest(bytes) {
  let digest=2166136261;
  for(const value of bytes) digest=Math.imul(digest^value,16777619);
  return (digest>>>0).toString(16).padStart(8,'0');
}
