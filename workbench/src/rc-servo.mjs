export class RcServo {
  high=false;
  powered=false;

  sample({ms,supply,signal}) {
    this.powered=supply>=4.5&&supply<=6;
    if(!this.powered||!Number.isFinite(signal)) {
      this.high=false;
      this.rise=this.previousRise=this.pulse=this.lastCommand=undefined;
      return;
    }
    const high=signal>=2.7;
    if(high&&!this.high) {
      this.previousRise=this.rise;
      this.rise=ms;
    }
    if(!high&&this.high&&this.rise!==undefined) {
      const pulse=(ms-this.rise)*1000;
      const period=this.rise-this.previousRise;
      if(pulse>=900&&pulse<=2100&&period>=10&&period<=30) {
        this.pulse=pulse;
        this.lastCommand=ms;
      }
    }
    this.high=high;
  }

  reading(ms) {
    if(!this.powered) return {status:'no-power',pulseUs:null,commandPercent:null};
    if(this.lastCommand===undefined||ms-this.lastCommand>80) return {status:'no-valid-signal',pulseUs:null,commandPercent:null};
    return {status:'tracking',pulseUs:this.pulse,commandPercent:Math.max(0,Math.min(100,(this.pulse-1000)/10))};
  }
}
