export function picoImage(bytes, target) {
  const data=typeof bytes==='string'?Uint8Array.from(atob(bytes),char=>char.charCodeAt(0)):bytes;
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const u16=offset=>view.getUint16(offset,true),u32=offset=>view.getUint32(offset,true);
  if(data.length<52||u32(0)!==0x464c457f||data[4]!==1||data[5]!==1||u16(16)!==2||u16(18)!==40) {
    throw new Error('Pico 需要 Arm 32 位小端可执行 ELF。');
  }
  const table=u32(28),entrySize=u16(42),count=u16(44);
  if(entrySize<32||table<52||!count||count>128||table+entrySize*count>data.length) {
    throw new Error('Pico ELF 的装载表无效。');
  }
  const flash=target.flashStart,end=flash+target.flashBytes,segments=[];
  for(let index=0;index<count;index++) {
    const header=table+entrySize*index;
    const from=u32(header+4),address=u32(header+12),size=u32(header+16);
    if(u32(header)!==1||!size)continue;
    if(from+size>data.length||size>u32(header+20)||address<flash||address+size>end) {
      throw new Error('Pico ELF 装载段超出 Flash 范围。');
    }
    segments.push({address,bytes:data.subarray(from,from+size)});
  }
  segments.sort((a,b)=>a.address-b.address);
  const vector=segments[0];
  if(!vector||vector.address!==flash||vector.bytes.length<8||segments.some((item,i)=>
    i>0&&segments[i-1].address+segments[i-1].bytes.length>item.address)) {
    throw new Error('Pico ELF 须在 0x10000000 提供向量表，且装载段不可重叠。');
  }
  const header=new DataView(vector.bytes.buffer,vector.bytes.byteOffset,vector.bytes.byteLength);
  const stack=header.getUint32(0,true),entry=header.getUint32(4,true),reset=entry-1;
  if(stack<=0x20000000||stack>0x20000000+target.sramBytes||stack%4||!(entry&1)||
    !segments.some(item=>item.address<=reset&&reset+2<=item.address+item.bytes.length)) {
    throw new Error('Pico ELF 的堆栈或复位入口无效。');
  }
  return {segments,stack,reset};
}
