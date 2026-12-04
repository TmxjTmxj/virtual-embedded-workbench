import pack from '../examples/custom-models/cat-deskpet-v11.board.json' with {type:'json'};
import {catFixtures,catHarness,catSwitch} from './cat-carrier.mjs';
import {catBoardId} from './cat-profile.mjs';
import {parseProject} from './project-file.mjs';

export function makeCatProject(name='CAT 电子狗 v1.1 原版载板') {
  const devices=Object.values(catFixtures);
  return parseProject({version:6,board:catBoardId,boardPack:pack,breadboard:'carrier',scenario:'blank',
    name,source:'',firmware:null,
    parts:devices.map(({id,kind,pins})=>({id,kind,pins:[...pins]})),
    wires:[...devices.flatMap(({id})=>catHarness(id)),{...catSwitch}],
  });
}
