const midnight=Date.UTC(2000,0,1);
const encode=value=>(Math.floor(value/10)<<4)|(value%10);
const decode=value=>(value>>4)*10+(value&15);
const toRegisters=date=>[
  encode(date.getUTCSeconds()),encode(date.getUTCMinutes()),encode(date.getUTCHours()),
  date.getUTCDay()+1,encode(date.getUTCDate()),encode(date.getUTCMonth()+1),encode(date.getUTCFullYear()%100),
];

export class Ds3231 {
  pointer=0;
  epoch=midnight;
  originMs=0;
  weekdays=0;

  calendar(ms) {
    const elapsed=Math.floor((ms-this.originMs)/1000);
    const date=new Date(this.epoch+elapsed*1000);
    const bytes=toRegisters(date);
    bytes[3]=(bytes[3]+this.weekdays+6)%7+1;
    return bytes;
  }

  begin({writing,ms}) {
    this.selectRegister=writing;
    this.latched=this.calendar(ms);
    return true;
  }

  read() {
    const value=this.latched[this.pointer]??(this.pointer===0x0f?0x80:0);
    this.pointer=(this.pointer+1)%0x13;
    return value;
  }

  write(byte,{ms}) {
    if(this.selectRegister) {
      this.pointer=byte%0x13;
      this.selectRegister=false;
      return true;
    }
    const register=this.pointer;
    this.pointer=(register+1)%0x13;
    if(register>6) return false;
    const bytes=this.calendar(ms);
    bytes[register]=byte;
    const [seconds,minutes,hours,weekday,day,month,year]=bytes;
    const limits=[[seconds,59,0],[minutes,59,0],[hours,23,0],[day,31,1],[month,12,1],[year,99,0]];
    if(limits.some(([bcd,max,min])=>(bcd&15)>9||decode(bcd)>max||decode(bcd)<min)||weekday<1||weekday>7) return false;
    this.epoch=Date.UTC(2000+decode(year),decode(month)-1,decode(day),decode(hours),decode(minutes),decode(seconds));
    this.originMs=ms;
    this.weekdays=(weekday-(new Date(this.epoch).getUTCDay()+1)+7)%7;
    return true;
  }

  end() {}

  disconnect({ms}) {
    this.epoch=midnight;
    this.originMs=ms;
    this.weekdays=0;
    this.pointer=0;
  }
}
