const outputPins=[14,0,1,2,3,4,5,6];

export class ShiftRegister595 {
  shift=0;
  known=0;
  latch=0;
  latchKnown=0;
  shiftClock=undefined;
  latchClock=undefined;
  outputs=[];

  sample(pins,voltageAt) {
    const ground=voltageAt(pins[7]),voltage=voltageAt(pins[15])-ground;
    let output=[];
    if(voltage>=2&&voltage<=6) {
      const read=index=>{
        const measured=voltageAt(pins[index])-ground;
        return measured<=voltage*.3?0:measured>=voltage*.7?1:undefined;
      };
      const clear=read(9),shiftClock=read(10),latchClock=read(11),enable=read(12),serial=read(13);
      // A shared clock samples the previous shift value into the storage register.
      if(this.latchClock===0&&latchClock===1) {
        this.latch=this.shift;
        this.latchKnown=this.known;
      }
      if(clear===0) {
        this.shift=0;
        this.known=255;
      } else if(clear===1&&this.shiftClock===0&&shiftClock===1) {
        this.shift=((this.shift<<1)|(serial??0))&255;
        this.known=((this.known<<1)|Number(serial!==undefined))&255;
      }
      this.shiftClock=shiftClock;
      this.latchClock=latchClock;
      if(enable===0)output=outputPins.flatMap((index,bit)=>this.latchKnown&(1<<bit)?
        [[pins[index],ground+((this.latch>>bit)&1)*voltage]]:[]);
      if(this.known&128)output.push([pins[8],ground+(this.shift>>7)*voltage]);
    } else {
      this.shift=0;this.known=0;this.latch=0;this.latchKnown=0;
      this.shiftClock=this.latchClock=undefined;
    }
    const changed=output.length!==this.outputs.length||
      output.some(([pin,value],index)=>pin!==this.outputs[index][0]||Math.abs(this.outputs[index][1]-value)>1e-5);
    if(changed)this.outputs=output;
    return changed;
  }
}
