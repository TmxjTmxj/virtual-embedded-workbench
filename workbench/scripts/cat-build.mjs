import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {checkFlashRange,inspectElf} from './stm32.mjs';

const exec=promisify(execFile);
const builder=fileURLToPath(new URL('./build-cat-firmware.py',import.meta.url));

export async function compileCat(source,board,signal) {
  if(!process.env.WORKBENCH_CAT_SOURCE)throw new Error('请先将 WORKBENCH_CAT_SOURCE 指向你本机的 CAT deskpet-dev 主控源码。');
  const project=resolve(process.env.WORKBENCH_CAT_SOURCE);
  const python=process.env.WORKBENCH_PYTHON??'python.exe';
  const temp=resolve(tmpdir());
  const root=await mkdtemp(join(temp,'workbench-cat-compile-'));
  try {
    const main=source.trim()?source:await readFile(join(project,'User','main.c'),'utf8');
    if(!main.trim()||main.length>50_000)throw new Error('CAT 主程序为空或超过 50,000 字符。');
    const path=join(root,'main.c'),output=join(root,'CAT.elf');
    await writeFile(path,main);
    const {stdout,stderr}=await exec(python,[builder,project,output,'--main',path],
      {cwd:root,windowsHide:true,timeout:65_000,maxBuffer:512_000,signal,env:{...process.env,PYTHONIOENCODING:'utf-8'}});
    const elf=await readFile(output);
    checkFlashRange(inspectElf(elf),board.renode.flashBytes);
    return {source:main,elf:elf.toString('base64'),log:[stdout,stderr].join('\n').split(root).join('[构建目录]').trim()};
  } catch(error) {
    throw new Error(String(error.stderr||error.stdout||error.message).split(root).join('[构建目录]').trim().slice(-7000));
  } finally {
    if(dirname(resolve(root))===temp&&resolve(root).startsWith(temp+sep+'workbench-cat-compile-')) {
      await rm(root,{recursive:true,force:true,maxRetries:2});
    }
  }
}
