const measurementModes=new Set([0x10,0x11,0x13,0x20,0x21,0x23]);
export class Bh1750 {
  constructor() {this.disconnect();}
  disconnect() {this.active=false;this.mode=undefined;this.next=undefined;this.mtreg=69;this.result=0;this.position=0;}
  get timing() {return Math.max(31,Math.min(254,this.mtreg))/69;}
  get period() {return ((this.mode&15)===3?16:120)*this.timing;}
  fromEnvironment({ms,value}) {
    if(this.next===undefined||ms<this.next)return;
    const raw=value*1.2*this.timing*((this.mode&15)===1?2:1);
    this.result=Math.min(65535,(this.mode&15)===3?Math.round(raw/4)*4:Math.round(raw));
    if(this.mode&0x20) {this.next=undefined;this.active=false;}
    else this.next+=this.period*(Math.floor((ms-this.next)/this.period)+1);
  }
  begin(context) {this.fromEnvironment(context);this.position=0;return true;}
  write(command,context) {
    this.fromEnvironment(context);
    if(command===0) {this.active=false;this.next=undefined;}
    else if(command===1)this.active=true;
    else if(command===7&&this.active)this.result=0;
    else if((command&0xf8)===0x40)this.mtreg=(this.mtreg&31)|((command&7)<<5);
    else if((command&0xe0)===0x60)this.mtreg=(this.mtreg&224)|(command&31);
    else if(measurementModes.has(command)) {
      this.active=true;this.mode=command;this.next=context.ms+this.period;
    }
    return true;
  }
  read(context) {
    this.fromEnvironment(context);
    if(this.position++%2===0) {this.pair=this.result;return this.pair>>8;}
    return this.pair&255;
  }
  end() {}
}
