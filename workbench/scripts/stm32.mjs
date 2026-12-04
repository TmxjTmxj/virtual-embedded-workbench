import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, readdir, realpath, rename, stat, writeFile, unlink } from 'node:fs/promises';
import { delimiter, dirname, basename, resolve, join, relative, isAbsolute, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const jobsRoot = process.env.WORKBENCH_JOBS || join(tmpdir(), 'embedded-workbench');
const cubeclt=process.env.WORKBENCH_CUBECLT || 'D:/STM32cubeclt';
const pathKey=Object.keys(process.env).find(key=>key.toUpperCase()==='PATH') ?? 'Path';
const toolDirs=['GNU-tools-for-STM32/bin','CMake/bin','Ninja/bin','STM32CubeProgrammer/bin'].map(path=>join(cubeclt,path));
const toolEnv={...process.env,[pathKey]:[...toolDirs.filter(existsSync),process.env[pathKey]].filter(Boolean).join(delimiter)};
const preferTool=(override,known,fallback)=>override || (existsSync(known)?known:fallback);
const programmer=preferTool(process.env.STM32_PROGRAMMER_CLI,join(cubeclt,'STM32CubeProgrammer/bin/STM32_Programmer_CLI.exe'),'STM32_Programmer_CLI.exe');
const cmake=preferTool(process.env.WORKBENCH_CMAKE,join(cubeclt,'CMake/bin/cmake.exe'),'cmake.exe');
const gcc=preferTool(process.env.WORKBENCH_ARM_GCC,join(cubeclt,'GNU-tools-for-STM32/bin/arm-none-eabi-gcc.exe'),'arm-none-eabi-gcc.exe');
export { gcc as armCompiler };
const ninja=preferTool(process.env.WORKBENCH_NINJA,join(cubeclt,'Ninja/bin/ninja.exe'),'ninja.exe');
const gdb=preferTool(process.env.WORKBENCH_GDB,join(cubeclt,'GNU-tools-for-STM32/bin/arm-none-eabi-gdb.exe'),'arm-none-eabi-gdb.exe');
const gdbServer=join(cubeclt,'STLink-gdb-server/bin/ST-LINK_gdbserver.exe');
const cubemx=preferTool(process.env.WORKBENCH_CUBEMX,'D:/STM32cubemx/stm32cumemx/STM32CubeMX.exe','STM32CubeMX.exe');
const clion=process.env.WORKBENCH_CLION||'clion64.exe';
const artifacts = new Map();
const projects = new Map();
const confirmations = new Map();
const fileWrites = new Set();
let probeBusy = false;
let buildBusy = false;

export const sha256 = contents => createHash('sha256').update(contents).digest('hex');
function failure(code, message, log = '') {
  return Object.assign(new Error(message), { code, log });
}

async function run(binary, args, options = {}) {
  try {
    const result = await exec(binary, args, {
      cwd: options.cwd, env:toolEnv, windowsHide: true, timeout: options.timeout ?? 25_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return (result.stdout + '\n' + result.stderr).trim();
  } catch (error) {
    if (error.code === 'ENOENT') throw failure('TOOL_MISSING', '找不到 ' + binary + '。请检查本机工具链与 PATH。');
    const log=(String(error.stdout || '')+'\n'+String(error.stderr || '')).trim().slice(-60000);
    throw failure(error.killed ? 'TOOL_TIMEOUT' : 'TOOL_FAILED',
      error.killed ? '工具等待超时，请检查实际设备或构建状态。' : '工具退出失败，请查看日志。',log);
  }
}

function within(root, path) {
  const rel = relative(root,path);
  return Boolean(rel) && rel !== '..' && !rel.startsWith('..\\') && !rel.startsWith('../') && !isAbsolute(rel);
}

const textExtensions = new Set(['.c','.cc','.cpp','.cxx','.h','.hpp','.s','.ld','.ioc','.cmake','.ino']);
const skippedDirs = new Set(['build','out','debug','release','drivers','middlewares','cmakefiles','node_modules']);
const sourceFile = name => basename(name) === 'CMakeLists.txt' || (textExtensions.has(extname(name).toLowerCase()));
async function enumerateSources(root) {
  const pending = [root];
  const files = [];
  while (pending.length && files.length < 400) {
    const dir=pending.shift();
    for (const ent of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (ent.name.startsWith('.') || ent.isSymbolicLink()) continue;
      const path=join(dir,ent.name);
      if (ent.isDirectory() && !skippedDirs.has(ent.name.toLowerCase())) pending.push(path);
      if (ent.isFile() && sourceFile(ent.name)) files.push(relative(root,path).replaceAll('\\','/'));
      if (files.length >= 400) break;
    }
  }
  return files;
}

async function configureMetadata(root,sources) {
  const candidates=sources.filter(path=>/\.ioc$/i.test(path));
  if(candidates.length!==1) return {ioc:null,chip:null,pack:null};
  const file=await realpath(join(root,candidates[0]));
  if(!within(root,file) || (await stat(file)).size>512*1024) return {ioc:null,chip:null,pack:null};
  const config=new Map((await readFile(file,'utf8')).split(/\r?\n/).map(line=>{
    const key=line.indexOf('=');
    return [line.slice(0,key),line.slice(key+1).trim()];
  }));
  return {ioc:candidates[0],chip:config.get('Mcu.UserName')||config.get('Mcu.Name')||null,
    pack:config.get('ProjectManager.FirmwarePackage')||null};
}

export async function toolStatus() {
  const check=async(name,path,args)=>{
    try {
      const output=await run(path,args,{timeout:6000});
      const version=output.split(/\r?\n/).map(line=>line.trim()).find(line=>
        /^(?:cmake version|arm-none-eabi-gcc|GNU gdb|STM32CubeProgrammer v|\d+\.\d+)/i.test(line));
      return {name,path,available:true,version:version||'已响应'};
    }
    catch(error) { return {name,path,available:false,version:error.message}; }
  };
  const tools=await Promise.all([
    check('CMake',cmake,['--version']),check('Arm GCC',gcc,['--version']),check('Ninja',ninja,['--version']),
    check('Arm GDB',gdb,['--version']),
    check('STM32CubeProgrammer',programmer,['--version']),
  ]);
  tools.push(...[['STM32CubeMX',cubemx],['CLion',clion],['ST-LINK GDB Server',gdbServer]].map(([name,path])=>({
    name,path,available:existsSync(path),version:existsSync(path)?'安装文件已发现':'可通过环境变量指定安装入口',
  })));
  return {tools};
}

export async function openInEnvironment({projectId,tool}) {
  const project=projectById(projectId);
  const exe=tool==='clion'?clion:tool==='cubemx'?cubemx:null;
  if(!exe) throw failure('TOOL_MISSING','请选择 CLion 或 STM32CubeMX。');
  await new Promise((done,fail)=>{
    const process=spawn(exe,tool==='clion'?[project.root]:[],{
      cwd:project.root,env:toolEnv,detached:true,stdio:'ignore',
    });
    process.once('error',()=>fail(failure('TOOL_MISSING','无法启动 '+exe+'。')));
    process.once('spawn',()=>{process.unref();done();});
  });
  return {started:true,ioc:project.metadata.ioc?join(project.root,project.metadata.ioc):null};
}

function projectById(id) {
  const project=projects.get(id);
  if (!project) throw failure('PROJECT_MISSING','当前会话没有这个工程，请重新打开目录。');
  return project;
}

export async function openProject({ path }) {
  if (typeof path !== 'string' || !isAbsolute(path) || /^(?:\\\\|\/\/)/.test(path) || path.length>1000) throw failure('INVALID_PATH','请输入本机工程的完整目录。');
  let root;
  try {
    root=await realpath(path);
    const manifest=await realpath(join(root,'CMakeLists.txt'));
    if (!within(root,manifest)) throw new Error('manifest');
    await access(manifest);
  } catch {
    throw failure('PROJECT_INVALID','找不到工程目录或 CMakeLists.txt。');
  }
  const list=await run(cmake,['--list-presets=configure'],{cwd:root});
  const presets=Array.from(list.matchAll(/^\s+"([^"\r\n]{1,120})"(?:\s+-[^\r\n]*)?\s*$/gm),match=>match[1]);
  if (!presets.length) throw failure('PRESET_MISSING','该工程没有可用的 CMake 配置预设。');
  const sources=await enumerateSources(root);
  const metadata=await configureMetadata(root,sources);
  const id=randomUUID();
  if (projects.size>=20) projects.delete(projects.keys().next().value);
  projects.set(id,{ root,presets,sources,metadata });
  return { id,path:root,presets,sources,metadata };
}

async function projectFile(project,name) {
  if (typeof name!=='string' || !project.sources.includes(name)) throw failure('BAD_FILE','请选择工程文件列表中的源码。');
  const file=await realpath(resolve(project.root,name));
  if (!within(project.root,file) || !(await stat(file)).isFile() || (await stat(file)).size>512*1024) {
    throw failure('BAD_FILE','文件超出工程范围或大小超过 512 KiB。');
  }
  return file;
}

export async function readSource({ projectId, name }) {
  const file=await projectFile(projectById(projectId),name);
  const content=await readFile(file);
  let text;
  try { text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(content); }
  catch { throw failure('SOURCE_ENCODING','该编辑器只打开 UTF-8 源码。'); }
  return { name,text,revision:sha256(content) };
}

export async function saveSource({ projectId, name, text, revision }) {
  const project=projectById(projectId);
  if (typeof text!=='string' || Buffer.byteLength(text)>512*1024 || !/^[0-9a-f]{64}$/.test(revision ?? '')) {
    throw failure('BAD_FILE','源码或版本校验无效。');
  }
  const file=await projectFile(project,name);
  if (fileWrites.has(file) || buildBusy) throw failure('BUSY','工程当前正在保存或构建。');
  fileWrites.add(file);
  const temporary=join(dirname(file),'.workbench-'+randomUUID()+'.tmp');
  try {
    const previous=await readFile(file);
    if (sha256(previous)!==revision) throw failure('EDIT_CONFLICT','文件已被其他编辑器修改。请重新打开后再保存。');
    if (previous[0]===0xef && previous[1]===0xbb && previous[2]===0xbf && text.charCodeAt(0)!==0xfeff) text='\ufeff'+text;
    if (previous.includes(Buffer.from('\r\n'))) text=text.replace(/\r?\n/g,'\r\n');
    const contents=Buffer.from(text);
    await writeFile(temporary,contents,{ flag:'wx',mode:(await stat(file)).mode });
    if (sha256(await readFile(file))!==revision) throw failure('EDIT_CONFLICT','保存时文件已被其他编辑器修改。');
    await rename(temporary,file);
    return {name,text,revision:sha256(contents)};
  } finally {
    fileWrites.delete(file);
    await unlink(temporary).catch(()=>{});
  }
}

function printableHex(n) { return '0x'+n.toString(16).toUpperCase().padStart(8,'0'); }

export function inspectElf(bytes) {
  if (bytes.length<52 || bytes.readUInt32BE(0)!==0x7f454c46 || bytes[4]!==1 || bytes[5]!==1 ||
      bytes.readUInt16LE(16)!==2 || bytes.readUInt16LE(18)!==40) {
    throw failure('INVALID_ELF','需要 Arm 32 位小端可执行 ELF。');
  }
  const table=bytes.readUInt32LE(28), entrySize=bytes.readUInt16LE(42), count=bytes.readUInt16LE(44);
  if (entrySize<32 || !count || table<52 || table+entrySize*count>bytes.length) throw failure('INVALID_ELF','ELF 装载表无效。');
  const windows=[];
  for(let index=0;index<count;index++) {
    const row=table+index*entrySize;
    if(bytes.readUInt32LE(row)!==1) continue;
    const offset=bytes.readUInt32LE(row+4), start=bytes.readUInt32LE(row+12), size=bytes.readUInt32LE(row+16);
    if(!size) continue;
    if(offset+size>bytes.length || size>bytes.readUInt32LE(row+20) || start+size>0x100000000) {
      throw failure('INVALID_ELF','ELF 装载段越界。');
    }
    windows.push({ start,end:start+size });
  }
  if(!windows.length) throw failure('INVALID_ELF','ELF 无可装载数据。');
  windows.sort((a,b)=>a.start-b.start);
  return windows;
}

function takeArtifact(name,bytes,source) {
  if(bytes.length>16*1024*1024) throw failure('ARTIFACT_SIZE','ELF 超过 16 MiB。');
  const windows=inspectElf(bytes);
  const start=windows[0].start,end=Math.max(...windows.map(window=>window.end));
  const id=randomUUID();
  const view={id,name:basename(name),digest:sha256(bytes),bytes:bytes.length,start:printableHex(start),
    endExclusive:printableHex(end),source};
  if(artifacts.size>=8) artifacts.delete(artifacts.keys().next().value);
  artifacts.set(id,{view,bytes,windows});
  return view;
}

export function importElf({name,encoded}) {
  if(typeof name!=='string' || name.length>240 || !/\.elf$/i.test(name) ||
    typeof encoded!=='string' || encoded.length>22_369_624 || !/^[a-z0-9+/]+={0,2}$/i.test(encoded)) {
    throw failure('INVALID_ELF','请选择有效的 .elf 文件。');
  }
  return takeArtifact(name,Buffer.from(encoded,'base64'),'已导入 ELF');
}

async function makeJob(prefix) {
  await mkdir(jobsRoot,{ recursive:true });
  return mkdtemp(join(jobsRoot,prefix));
}

async function buildOutputs(buildDir) {
  const reply=join(buildDir,'.cmake','api','v1','reply');
  const index=(await readdir(reply)).filter(name=>/^index-.*\.json$/.test(name)).sort().at(-1);
  if (!index) throw failure('NO_CODEMODEL','CMake 未返回 File API 索引。');
  async function load(name) {
    if (typeof name!=='string' || basename(name)!==name) throw failure('NO_CODEMODEL','CMake 返回了无效的索引。');
    return JSON.parse(await readFile(join(reply,name),'utf8'));
  }
  const info=await load(index);
  const model=await load(info.reply?.['codemodel-v2']?.jsonFile);
  const elf=new Map();
  for(const config of model.configurations) for(const target of config.targets) {
    const details=await load(target.jsonFile);
    if(details.type!=='EXECUTABLE') continue;
    for(const artifact of details.artifacts ?? []) {
      if(!/\.elf$/i.test(artifact.path)) continue;
      let path;
      try { path=await realpath(resolve(buildDir,artifact.path)); }
      catch(error) { if(error.code==='ENOENT') continue; throw error; }
      if(within(buildDir,path) && !elf.has(path)) {
        const bytes=await readFile(path);
        elf.set(path,takeArtifact(path,bytes,'CMake · '+config.name));
        if(elf.size===8) return [...elf.values()];
      }
    }
  }
  return [...elf.values()];
}

export async function buildProject({projectId,preset}) {
  const project=projectById(projectId);
  if(!project.presets.includes(preset)) throw failure('PRESET_INVALID','请选择工程提供的配置预设。');
  if(buildBusy || fileWrites.size) throw failure('BUSY','另一项构建或保存正在运行。');
  buildBusy=true;
  try {
    const dir=await makeJob('build-');
    const query=join(dir,'.cmake','api','v1','query');
    await mkdir(query,{recursive:true});
    await writeFile(join(query,'codemodel-v2'),'');
    const config=await run(cmake,['--preset',preset,'-B',dir],{cwd:project.root,timeout:120000});
    const log=await run(cmake,['--build',dir,'--parallel','4'],{cwd:project.root,timeout:180000});
    const outputs=await buildOutputs(dir);
    if(!outputs.length) throw failure('NO_ELF','构建成功，File API 未发现工作区构建目录内的 Arm ELF。',log.slice(-50000));
    return { buildDir:dir,artifacts:outputs,log:(config+'\n'+log).slice(-60000) };
  } finally { buildBusy=false; }
}

export function parseProbes(log) {
  const list=[];
  for(const match of log.matchAll(/^\s*(?:ST[- ]?LINK\s+SN|Serial\s+number|SN)\s*:\s*([0-9a-f]{8,48})\s*$/gim)) {
    const serial=match[1].toUpperCase();
    if(!list.some(item=>item.serial===serial)) list.push({serial});
  }
  if(!list.length && !/no ST[- ]?Link detected|no debug probe/i.test(log)) {
    throw failure('PROBE_OUTPUT','已运行 STM32CubeProgrammer，但无法解析探针状态。',log);
  }
  return list;
}

export function parseTarget(log,serial) {
  const field=name=>log.match(new RegExp('^\\s*'+name+'\\s*:\\s*([^\\r\\n]+)','im'))?.[1].trim();
  const actual=field('ST[- ]?LINK SN');
  const deviceId=field('Device ID')?.toLowerCase();
  const flash=field('Flash size')?.match(/^(\d+(?:\.\d+)?)\s*([KM])(?:i?B|Bytes?)/i);
  const voltage=field('Voltage');
  if(actual?.toUpperCase()!==serial || !/^0x[0-9a-f]+$/.test(deviceId??'') || !flash ||
    /no stm32 target|error:/i.test(log)) {
    throw failure('NO_TARGET','指定探针未确认目标芯片。请检查目标供电、共地和 SWD 接线。',log);
  }
  return { serial,deviceId,flashBytes:Number(flash[1])*(flash[2].toUpperCase()==='K'?1024:1048576),
    voltage:voltage??'—',name:field('Device name')??'—',board:field('Board')??'—' };
}

async function probeOperation(action) {
  if(probeBusy) throw failure('BUSY','ST-LINK 正在执行另一项操作。');
  probeBusy=true;
  try { return await action(); }
  finally { probeBusy=false; }
}

export async function listProbes() {
  return probeOperation(async()=>{
    const log=await run(programmer,['-l','stlink']);
    return { probes:parseProbes(log),log };
  });
}

function connection(serial,frequency) {
  if(!/^[0-9A-F]{8,48}$/.test(serial ?? '') || ![100,400,1000,1800,4000].includes(frequency)) {
    throw failure('INVALID_PROBE','请选择已枚举的探针与 SWD 频率。');
  }
  return ['-c','port=SWD','sn='+serial,'mode=HOTPLUG','freq='+frequency];
}

async function connect(serial,frequency) {
  const log=await run(programmer,connection(serial,frequency));
  return { target:parseTarget(log,serial),log };
}

export async function inspectTarget({serial,frequency}) {
  return probeOperation(()=>connect(serial,frequency));
}

export function checkFlashRange(windows,flashBytes) {
  if(!Number.isSafeInteger(flashBytes) || flashBytes<=0 || windows.some(
    ({start,end})=>start<0x08000000 || end>0x08000000+flashBytes)) {
    throw failure('FLASH_RANGE','ELF 装载地址超出该目标的内部 Flash 范围。');
  }
}

export async function prepareFlash({serial,frequency,artifactId,expectedDeviceId,reset}) {
  return probeOperation(async()=>{
    const artifact=artifacts.get(artifactId);
    if(!artifact) throw failure('ARTIFACT_MISSING','请先构建或重新导入 ELF。');
    const {target,log}=await connect(serial,frequency);
    if(target.deviceId!==expectedDeviceId) throw failure('TARGET_CHANGED','目标芯片已变化，请重新读取。',log);
    checkFlashRange(artifact.windows,target.flashBytes);
    const ticket=randomUUID();
    for(const [id,entry] of confirmations) if(Date.now()>entry.expires || entry.target.serial===serial) confirmations.delete(id);
    confirmations.set(ticket,{ artifact,target,serial,frequency,reset:reset===true,expires:Date.now()+120000 });
    return {ticket,target,artifact:artifact.view,reset:reset===true,expiresSeconds:120};
  });
}

export async function executeFlash({ticket}) {
  return probeOperation(async()=>{
    const plan=confirmations.get(ticket);
    confirmations.delete(ticket);
    if(!plan || Date.now()>plan.expires) throw failure('CONFIRMATION_REQUIRED','烧录确认已过期或已使用。');
    const {target}=await connect(plan.serial,plan.frequency);
    if(target.deviceId!==plan.target.deviceId || target.flashBytes!==plan.target.flashBytes) {
      throw failure('TARGET_CHANGED','检测到芯片变化。请重新读取并确认。');
    }
    checkFlashRange(plan.artifact.windows,target.flashBytes);
    const job=await makeJob('flash-');
    const file=join(job,'firmware.elf');
    await writeFile(file,plan.artifact.bytes,{flag:'wx'});
    try {
      const args=connection(plan.serial,plan.frequency);
      const log=await run(programmer,[...args,'-d',file,'-v'],{timeout:120000});
      if(!/download verified successfully|verification (?:was )?successful|verification passed/i.test(log) ||
        /error:|verification failed/i.test(log)) {
        throw failure('VERIFY_UNKNOWN','工具未确认校验成功。请检查日志和目标板状态。',log);
      }
      let reset='not-requested';
      let resetLog='';
      if(plan.reset) {
        try {
          resetLog=await run(programmer,[...args,'-rst']);
          reset=/\breset\b.*\bsuccess|\bsuccess.*\breset/i.test(resetLog)?'confirmed':'unknown';
        } catch(error) { reset='unknown';resetLog=error.log || error.message; }
      }
      return { verified:true,reset,artifact:plan.artifact.view,target,log:log+(resetLog?'\n'+resetLog:'') };
    } finally { await unlink(file).catch(()=>{}); }
  });
}
