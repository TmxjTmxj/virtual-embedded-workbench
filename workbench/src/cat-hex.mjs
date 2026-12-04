function record(type,address,bytes) {
  const data=[bytes.length,address>>8,address&255,type,...bytes];
  data.push(-data.reduce((sum,value)=>sum+value,0)&255);
  return ':'+data.map(value=>value.toString(16).padStart(2,'0')).join('').toUpperCase();
}

export function catFlashHex(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=offset=>view.getUint16(offset,true);
  const u32=offset=>view.getUint32(offset,true);
  if(bytes.length<52||view.getUint32(0)!==0x7f454c46||bytes[4]!==1||bytes[5]!==1||u16(16)!==2||u16(18)!==40) {
    throw new Error('CAT 串口烧录需要 ARM ELF。');
  }
  const table=u32(28),entry=u16(42),count=u16(44);
  if(table<52||entry<32||table+entry*count>bytes.length)throw new Error('CAT ELF 装载表无效。');
  const segments=[];
  for(let index=0;index<count;index++) {
    const row=table+index*entry;
    const offset=u32(row+4),address=u32(row+12),size=u32(row+16);
    if(u32(row)!==1||!size)continue;
    if(address<0x08000000||address+size>0x08010000||offset+size>bytes.length||size>u32(row+20)) {
      throw new Error('CAT ELF 装载段超出 STM32F103C8T6 的 64 KiB Flash。');
    }
    segments.push({offset,address,size});
  }
  if(!segments.length)throw new Error('CAT ELF 不含 Flash 数据。');
  const result=[];
  for(const {offset,address,size} of segments.sort((a,b)=>a.address-b.address)) {
    let upper=-1;
    for(let index=0;index<size;) {
      const at=address+index;
      if(at>>>16!==upper) {
        upper=at>>>16;
        result.push(record(4,0,[upper>>8,upper&255]));
      }
      const frame=at&65535;
      const stop=index+Math.min(16,size-index,65536-frame);
      result.push(record(0,frame,bytes.subarray(offset+index,offset+stop)));
      index=stop;
    }
  }
  result.push(record(1,0,[]));
  return result.join('\r\n')+'\r\n';
}
