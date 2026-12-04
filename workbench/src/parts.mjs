import {indexParts} from './model-registry.mjs';
import core from './model-packs/core-parts.mjs';
import sensors from './model-packs/resistive-sensors.mjs';
import controls from './model-packs/controls-and-interfaces.mjs';
import common from './model-packs/common-components.mjs';
import {normalizePartPack} from './model-pack-file.mjs';

export const catalog=indexParts([...core,...sensors,...controls,...common]);

export const partKinds=Object.fromEntries(Object.entries(catalog).map(([kind,part])=>[kind,part.label]));
export const isLED=kind=>Boolean(catalog[kind]?.light);
export const isCapacitor=kind=>kind==='capacitor'||Boolean(catalog[kind]?.capacitive);
export const decodePartPack=value=>normalizePartPack(value,id=>Object.hasOwn(catalog,id)?catalog[id]:undefined);
export function partModel({kind,pack}) {
  const base=catalog[kind];
  if(pack===undefined)return base;
  const data=decodePartPack(pack);
  if(kind!==data.base)throw new Error('器件行为编号与导入器件包不一致。');
  return {...base,label:data.name,offsets:data.offsets,pins:data.pins,value:data.value,mark:data.mark,color:data.color};
}

export function normalizeParts(parts) {
  if(Array.isArray(parts)) return parts;
  if(parts && typeof parts==='object') {
    return Object.entries(parts).map(([kind,pins])=>({id:kind,kind,pins,
      ...(catalog[kind]?.value!==undefined?{value:catalog[kind].value}:{})}));
  }
  throw new Error('器件数据无效。');
}

export function modelPackageVersions(parts) {
  return Object.fromEntries(parts.map(part=>[part.pack?.id??part.kind,part.pack?.version??catalog[part.kind].modelVersion])
    .sort(([a],[b])=>a<b?-1:a>b?1:0));
}

export function supportsPart(board,part) {
  return (!board.supportedParts||board.supportedParts.includes(part.id))&&
    (!part.engine||part.engine===board.engine||board.cat&&part.id==='rcServo')&&
    (!board.packKey||(part.protocol!=='I²C'||Boolean(board.i2c))&&(part.protocol!=='SPI'||Boolean(board.spi)))&&
    (part.minSupply===undefined||Object.values(board.supplies).some(voltage=>voltage>=part.minSupply));
}
