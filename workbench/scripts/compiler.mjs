import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { resolve, join, dirname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { getBoard } from '../src/boards.mjs';
import { armCompiler,checkFlashRange,inspectElf } from './stm32.mjs';
import {picoImage} from '../src/pico-elf.mjs';
import {compileCat} from './cat-build.mjs';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const tools = resolve(process.env.UNO_TOOLING ?? join(root, '.tooling'));
const cli = process.env.ARDUINO_CLI ?? join(tools, 'cli', 'arduino-cli.exe');
const env = {
  ...process.env,
  ARDUINO_DIRECTORIES_DATA: process.env.ARDUINO_DIRECTORIES_DATA ?? join(tools, 'arduino-data'),
  ARDUINO_DIRECTORIES_USER: process.env.ARDUINO_DIRECTORIES_USER ?? join(tools, 'arduino-user'),
  ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
};
const linkers=Object.freeze({
  'st:stm32f407g-disc1':['firmware/f407-button/link.ld','cortex-m4'],
  'st:nucleo-f401re':['firmware/nucleo-f401re/link.ld','cortex-m4'],
  'st:stm32f103c8-blue-pill':['firmware/blue-pill/link.ld','cortex-m3'],
  'raspberrypi:pico-rp2040':['firmware/pico/link.ld','cortex-m0plus'],
});

async function compileArm(source,board,signal) {
  const target=linkers[board.toolchainBase??board.id];
  if(!target)throw new Error('这个板型尚未提供虚拟固件链接脚本。');
  const [linker,cortex]=target;
  const temporary=resolve(tmpdir());
  const job=await mkdtemp(join(temporary,'wb-arm-build-'));
  try {
    const input=join(job,'main.c'),output=join(job,'firmware.elf');
    await writeFile(input,source,'utf8');
    const result=await exec(armCompiler,['-mcpu='+cortex,'-mthumb','-std=c11','-g','-Os','-ffreestanding',
      '-fno-builtin','-nostdlib','-Wl,--build-id=none,--fatal-warnings','-T',join(root,linker),input,'-lgcc','-o',output],
      {cwd:job,windowsHide:true,timeout:60000,maxBuffer:1024*1024,signal});
    const elf=await readFile(output);
    if(board.pico)picoImage(elf,board.pico);
    else checkFlashRange(inspectElf(elf),board.renode.flashBytes);
    return {elf:elf.toString('base64'),log:[result.stdout.trim(),result.stderr.trim(),board.shortName+' · Arm ELF 构建完成'].filter(Boolean).join('\n')};
  } catch(error) {
    if(error.code==='ENOENT')throw new Error('找不到 Arm GNU 工具链。可配置 WORKBENCH_CUBECLT 或 WORKBENCH_ARM_GCC。');
    const details=String(error.stderr||error.stdout||error.message).split(job).join('[构建目录]');
    throw new Error(details.trim().slice(0,12000));
  } finally {
    if(dirname(resolve(job))===temporary&&resolve(job).startsWith(temporary+sep+'wb-arm-build-')) {
      await rm(job,{recursive:true,force:true,maxRetries:2});
    }
  }
}

export async function compile(source, boardId, {signal,boardPack}={}) {
  const board=getBoard(boardId,boardPack);
  if (typeof source !== 'string' || (!source.trim()&&!board.cat) || source.length > 50_000) {
    throw new Error('请输入有效源码，最多 50,000 字符。');
  }
  if(board.cat)return compileCat(source,board,signal);
  if(board.firmwareFormat==='elf')return compileArm(source,board,signal);
  const jobs = join(tools, 'jobs');
  await mkdir(jobs, { recursive: true });
  const job = await mkdtemp(join(jobs, 'build-'));
  try {
    const sketch = join(job, 'workbench');
    const out = join(job, 'output');
    await mkdir(sketch);
    await writeFile(join(sketch, 'workbench.ino'), source, 'utf8');
    const result = await exec(cli, [
      'compile', '--fqbn', board.compileTarget, '--output-dir', out,
      '--build-path', join(job, 'cache'), sketch,
    ], { env, cwd: root, windowsHide: true, timeout: 60_000, maxBuffer: 1024 * 1024,signal });
    return {
      hex: await readFile(join(out, 'workbench.ino.hex'), 'utf8'),
      elf: (await readFile(join(out, 'workbench.ino.elf'))).toString('base64'),
      log: (result.stdout + result.stderr).trim(),
    };
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('未找到 Arduino CLI。请先运行 setup-toolchain.ps1。');
    const details = String(error.stderr || error.stdout || error.message).split(job).join('[构建目录]');
    throw new Error(details.trim().slice(0, 12000));
  } finally {
    await rm(job, { recursive: true, force: true, maxRetries: 2 });
  }
}
