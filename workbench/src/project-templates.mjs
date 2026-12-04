import { getBoard } from './boards.mjs';
import { initialParts,scenarios } from './circuit.mjs';
import { parseProject } from './project-file.mjs';

export function buttonProject(boardId,breadboard,source) {
  return buttonAssembly({board:boardId,breadboard},source);
}

export function buttonAssembly({board:boardId,breadboard,boardPack},source) {
  const board=getBoard(boardId,boardPack);
  const [button,led]=buttonPins(board);
  const ledGround=Object.hasOwn(board.anchors,'GND2')?'GND2':board.ground;
  const renamed={D2:button,D9:led,GND2:ledGround,
    GND1:board.renode?board.logicSupply??'3V3':ledGround===board.ground?'BB:D8':board.ground};
  const wires=scenarios.button.wires.map(wire=>({...wire,a:renamed[wire.a]??wire.a}));
  return parseProject({version:6,board:boardId,boardPack,breadboard,scenario:'blank',
    source,firmware:null,parts:initialParts('button'),wires});
}

export const buttonPins=board=>[board.renode?.input.pin??board.buttonPins?.input??'D2',
  board.renode?.output.pin??board.buttonPins?.output??'D9'];
export const supportsButtonAssembly=board=>
  [...buttonPins(board),...(board.renode?[board.logicSupply??'3V3']:[])].every(pin=>Object.hasOwn(board.anchors,pin));
