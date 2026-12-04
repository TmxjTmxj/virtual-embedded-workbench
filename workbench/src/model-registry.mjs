export function indexModels(models,kind,validate) {
  const entries=new Map();
  for(const model of models) {
    if(typeof model?.id!=='string'||!model.id) throw new Error(kind+'缺少模型 ID。');
    if(entries.has(model.id)) throw new Error(kind+' ID 重复：'+model.id+'。');
    if(model.manifestVersion!==1) throw new Error(kind+'清单版本不受支持：'+model.id+'。');
    validate(model);
    entries.set(model.id,Object.freeze(model));
  }
  return Object.freeze(Object.fromEntries(entries));
}

export function indexBoards(models) {
  return indexModels(models,'板卡',board=>{
    const routes=[...board.pins,...(board.adcPins??[]),board.ground,board.defaultProbe,...board.defaultTraces,
      ...Object.keys(board.supplies),...board.internalNets.flat(),...(board.logicSupply?[board.logicSupply]:[]),
      ...(board.renode?[board.renode.input.pin,board.renode.output.pin]:[]),
      ...[board.i2c,board.spi].filter(Boolean).flatMap(({instance,...pins})=>Object.values(pins))];
    const unmapped=routes.find(pin=>!Object.hasOwn(board.anchors,pin));
    if(unmapped) throw new Error(board.id+' 缺少引脚映射 '+unmapped+'。');
    if(board.gpio&&board.pins.some(pin=>!/^P[A-I](?:[0-9]|1[0-5])$/.test(board.gpio[pin]))) {
      throw new Error(board.id+' 的 GPIO 端点缺少有效的 MCU 引脚映射。');
    }
    for(const [pin,anchor] of Object.entries(board.anchors)) {
      if(anchor.length!==3||!anchor.every(Number.isFinite)) throw new Error(board.id+' 的引脚坐标无效：'+pin+'。');
    }
    if(!board.render||!['uno-r3','headers'].includes(board.render.kind))
      throw new Error(board.id+' 缺少受支持的板形。');
  });
}

export function indexParts(models) {
  return indexModels(models,'器件',model=>{
    if(!model.pins?.length||model.offsets?.length!==model.pins.length||
      !model.offsets.every(Number.isInteger)) throw new Error(model.id+' 缺少引脚或封装映射。');
    if(model.unit&&(![model.min,model.max,model.value].every(Number.isFinite)||
      model.min>model.value||model.max<model.value)) throw new Error(model.id+' 的标称参数超出范围。');
  });
}
