const rates=[8,16,32,64,128,250,475,860];
const ranges=[6.144,4.096,2.048,1.024,.512,.256,.256,.256];
const channels=[[0,1],[0,3],[1,3],[2,3],[0,-1],[1,-1],[2,-1],[3,-1]];

export class Ads1115 {
  constructor() {this.disconnect();}
  disconnect() {
    this.config=0x0583;this.thresholds=[0x8000,0x7fff];this.result=0;this.pointer=0;this.next=undefined;
  }
  fromEnvironment(context) {
    if(this.next===undefined||context.ms<this.next)return;
    const [high,low]=channels[(this.config>>12)&7];
    const value=pin=>pin<0?0:Math.min(context.supply,Math.max(0,context.pinVoltage(6+pin)??0));
    const scale=ranges[(this.config>>9)&7];
    this.result=Math.max(-32768,Math.min(32767,Math.round((value(high)-value(low))*32768/scale)))&0xffff;
    if(this.config&0x100)this.next=undefined;
    else {
      const period=this.period;
      this.next+=period*(Math.floor((context.ms-this.next)/period)+1);
    }
  }
  get period() {return 1000/rates[(this.config>>5)&7];}
  begin(context) {this.fromEnvironment(context);this.position=0;return true;}
  write(value,context) {
    this.fromEnvironment(context);
    const position=this.position++;
    if(position===0)this.pointer=value&3;
    if(position===1)this.high=value<<8;
    if(position===2) {
      const data=this.high|value;
      if(this.pointer===1) {
        this.config=data&0x7fff;
        if(!(data&0x100)||data&0x8000)this.next=context.ms+this.period;
      } else if(this.pointer>=2)this.thresholds[this.pointer-2]=data;
    }
    return true;
  }
  read(context) {
    this.fromEnvironment(context);
    const position=this.position++;
    if(position%2===0)this.pair=this.pointer===0?this.result:this.pointer===1?
      this.config|(this.next===undefined?0x8000:0):this.thresholds[this.pointer-2];
    return position%2?this.pair&255:this.pair>>8;
  }
  end() {}
}
