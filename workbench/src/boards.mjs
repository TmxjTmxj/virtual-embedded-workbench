import {indexBoards} from './model-registry.mjs';
import uno from './model-packs/uno-r3.mjs';
import discovery from './model-packs/f407-discovery.mjs';
import nano from './model-packs/nano-classic.mjs';
import proMini from './model-packs/pro-mini.mjs';
import nucleo from './model-packs/nucleo-f401re.mjs';
import mega from './model-packs/mega2560.mjs';
import pico from './model-packs/pico.mjs';
import bluePill from './model-packs/blue-pill.mjs';
import {duemilanove,proMini5} from './model-packs/avr-variants.mjs';
import {materializeBoard,normalizeBoardPack} from './model-pack-file.mjs';

export const defaultBoardId = uno.id;
export const f407BoardId = discovery.id;
export const boards = indexBoards([uno,nano,mega,proMini,proMini5,duemilanove,pico,bluePill,discovery,nucleo]);

export function getBoard(id = defaultBoardId,pack) {
  if(pack!==undefined) {
    const data=decodeBoardPack(pack);
    if(id!==data.id)throw new Error('工程板卡编号与导入板包不一致。');
    return materializeBoard(data,getBoard(data.base));
  }
  if (!Object.hasOwn(boards,id)) throw new Error('未支持的虚拟板卡：'+String(id));
  return boards[id];
}
export const decodeBoardPack=value=>normalizeBoardPack(value,getBoard);
export const projectBoard=project=>getBoard(project.board,project.boardPack);
