export function readHex(hex, flashSize = 32768) {
  const flash = new Uint8Array(flashSize).fill(0xff);
  let base = 0;
  let complete = false;
  let hasResetVector = false;
  for (const line of hex.trim().split(/\r?\n/)) {
    if (complete || !/^:(?:[0-9a-f]{2}){5,}$/i.test(line)) throw new Error('Intel HEX 格式无效。');
    const bytes = line.slice(1).match(/../g).map(byte => parseInt(byte, 16));
    const [count, high, low, type] = bytes;
    const offset = high * 256 + low;
    if (bytes.length !== count + 5 || bytes.reduce((a, b) => a + b, 0) % 256) {
      throw new Error('Intel HEX 校验失败。');
    }
    if (type === 0) {
      if (base + offset + count > flash.length) throw new Error('固件超出目标板的 Flash 容量。');
      flash.set(bytes.slice(4, -1), base + offset);
      hasResetVector ||= base + offset === 0 && count >= 2;
    } else if (type === 1 && count === 0 && offset === 0) {
      complete = true;
    } else if (type === 2 && count === 2 && offset === 0) {
      base = (bytes[4] * 256 + bytes[5]) * 16;
    } else if (type === 4 && count === 2 && offset === 0) {
      base = (bytes[4] * 256 + bytes[5]) * 65536;
    } else if (![3, 5].includes(type) || count !== 4 || offset !== 0) {
      throw new Error('Intel HEX 记录类型无效。');
    }
  }
  if (!complete || !hasResetVector) throw new Error('Intel HEX 缺少程序入口或结束记录。');
  return new Uint16Array(flash.buffer);
}
