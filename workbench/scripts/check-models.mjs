import {boards,getBoard} from '../src/boards.mjs';
import {catalog,supportsPart} from '../src/parts.mjs';
import catPack from '../examples/custom-models/cat-deskpet-v11.board.json' with {type:'json'};

const targets=[...Object.values(boards),getBoard(catPack.id,catPack)];
for(const board of targets) {
  for(const id of board.supportedParts??[]) {
    if(!Object.hasOwn(catalog,id)) throw new Error(board.id+' 引用了未注册的器件 '+id+'。');
  }
}
for(const part of Object.values(catalog)) {
  if(!targets.some(board=>supportsPart(board,part)))
    throw new Error(part.id+' 没有任何兼容板型。');
}
const matrix=targets.map(board=>({
  board:board.id,revision:board.revision,logicV:board.gpioVoltage,
  placeable:Object.values(catalog).filter(part=>supportsPart(board,part)).map(part=>part.id),
  capabilities:board.capabilities,
}));
console.log(JSON.stringify({catalogCount:Object.keys(catalog).length,boards:matrix},null,2));
