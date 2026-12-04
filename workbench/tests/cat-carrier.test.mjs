import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {getBoard} from '../src/boards.mjs';
import {parseProject} from '../src/project-file.mjs';

test('CAT carrier round-trips its actual connector pads and the 72 MHz runtime profile',async()=>{
  const pack=JSON.parse(await readFile(new URL('../examples/custom-models/cat-deskpet-v11.board.json',import.meta.url),'utf8'));
  const project=parseProject({version:6,board:pack.id,boardPack:pack,scenario:'blank',source:'',parts:[],wires:[]});
  const board=getBoard(project.board,project.boardPack);
  assert.equal(board.clockHz,72_000_000);
  assert.equal(board.renode.timerHz,board.clockHz);
  assert.equal(board.render.width,78);
  assert.equal(board.render.depth,54);
  assert.deepEqual(board.anchors.PB8,[3.937,6.1,27.94]);
  assert.deepEqual(board.anchors.PA10,[56.516,6.1,17.653]);
  for(const pin of ['PA0','PA1','PA2','PA3','PA6','PB9','PB10','PB11'])assert.ok(board.pins.includes(pin));
  assert.throws(()=>getBoard(pack.id,{...pack,clockHz:71_000_000}),/时钟配置/);
});
