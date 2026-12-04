import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from './compiler.mjs';
import { f407Example,runF407Suite } from './f407-simulation.mjs';
import { startF407Live } from './f407-live.mjs';
import { f407EnvironmentExample,runF407Environment } from './f407-environment.mjs';
import { nucleoExample } from '../examples/nucleo-f401re/fixture.mjs';
import { mixedProject } from '../examples/f407-mixed/fixture.mjs';
import { f407ButtonSuite,usesEnvironmentAcceptance } from '../src/f407-suite.mjs';
import { repairOutput,repairThermal } from './repair-thermal.mjs';
import { openProject, readSource, saveSource, buildProject, importElf, listProbes,
  inspectTarget, prepareFlash, executeFlash, toolStatus, openInEnvironment } from './stm32.mjs';

const preferredPort=Number(process.env.UNO_PORT??4173);
let port=preferredPort;
const host = '127.0.0.1';
const atPort=value=>'http://'+host+':'+value;
let origin=atPort(port);
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const buildFiles=['index.html','app.js','app.css','worker.js'];
const snapshot=new Map();
const fingerprint=createHash('sha256').update(resolve(dist));
for(const filename of buildFiles) {
  const content=await readFile(resolve(dist,filename)).catch(error=>{
    if(error.code!=='ENOENT')throw error;
    console.error('Missing build output '+filename+'. Run npm.cmd run build first.');
    process.exit(1);
  });
  snapshot.set('/'+filename,content);
  fingerprint.update(content);
}
fingerprint.update(await readFile(fileURLToPath(import.meta.url)));
const service={kind:'virtual-embedded-workbench',api:3,instance:fingerprint.digest('hex')};
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.wrl': 'model/vrml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
let compiling = false;
let renodeRunning = false;
let liveRenode;
async function closeLive(session) {
  if(session!==liveRenode)return;
  clearTimeout(session.expiry);
  try {await session.handle?.close();} finally {
    if(session===liveRenode)liveRenode=undefined;
  }
}
function refreshLive(session) {
  clearTimeout(session.expiry);
  session.expiry=setTimeout(()=>void closeLive(session).catch(console.error),180_000);
  session.expiry.unref();
}
const hardwareRoutes = new Map([
  ['/api/stm32/projects/open',openProject], ['/api/stm32/sources/read',readSource],
  ['/api/stm32/sources/save',saveSource], ['/api/stm32/builds',buildProject],
  ['/api/stm32/artifacts',importElf], ['/api/stm32/probes',listProbes],
  ['/api/stm32/targets/inspect',inspectTarget], ['/api/stm32/flash/prepare',prepareFlash],
  ['/api/stm32/flash/execute',executeFlash],
  ['/api/stm32/toolchains',toolStatus], ['/api/stm32/environment/open',openInEnvironment],
]);

async function readJson(request,limit) {
  const chunks=[];
  let count=0;
  for await(const chunk of request) {
    count+=chunk.length;
    if(count>limit) throw Object.assign(new Error('请求超过大小限制。'),{code:'BODY_TOO_LARGE'});
    chunks.push(chunk);
  }
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!body || Array.isArray(body) || typeof body!=='object') throw new Error('请求格式无效。');
  return body;
}

const server=createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');
  const send = (status, data) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(data));
  };
  try {
    if (request.headers.host !== host + ':' + port) return send(403, { error: '请从本机地址访问。' });
    const pathname = decodeURIComponent(new URL(request.url, origin).pathname);
    if(pathname==='/api/workbench/health'&&request.method==='GET')return send(200,service);
    if (pathname === '/api/simulation/f407/example' && request.method === 'GET') {
      const kind=new URL(request.url,origin).searchParams.get('kind');
      const loader={mixed:mixedProject,environment:f407EnvironmentExample,nucleo:nucleoExample}[kind]??f407Example;
      try { return send(200,await loader()); }
      catch(error) { return send(503,{error:error.message}); }
    }
    if(['/api/simulation/f407/live/start','/api/simulation/f407/live/step','/api/simulation/f407/live/stop'].includes(pathname)) {
      if(request.method!=='POST')return send(405,{error:'方法不受支持。'});
      if(request.headers.origin!==origin||!request.headers['content-type']?.startsWith('application/json'))
        return send(403,{error:'请求必须来自本机工作台。'});
      const start=pathname.endsWith('/start');
      const body=await readJson(request,start?3_200_000:8192);
      if(start) {
        if(renodeRunning||liveRenode)return send(409,{error:'Renode 正在执行另一项作业。'});
        const session=liveRenode={id:crypto.randomUUID()};
        try {
          session.handle=await startF407Live(body.project);
          if(response.destroyed){await closeLive(session);return;}
          refreshLive(session);
          return send(200,{sessionId:session.id});
        } catch(error) {
          await closeLive(session);
          if(!response.destroyed)return send(422,{error:error.message});
          return;
        }
      }
      const session=liveRenode;
      if(!session?.handle||body.sessionId!==session.id)return send(404,{error:'实时会话已结束。'});
      try {
        if(pathname.endsWith('/stop')) {
          await closeLive(session);
          return send(200,{state:'stopped'});
        }
        refreshLive(session);
        return send(200,await session.handle.step(body));
      } catch(error) {return send(422,{error:error.message});}
    }
    if (pathname === '/api/simulation/f407' && request.method === 'POST') {
      if(request.headers.origin!==origin||!request.headers['content-type']?.startsWith('application/json')) {
        return send(403,{error:'请求必须来自本机工作台。'});
      }
      if(renodeRunning||liveRenode) return send(409,{error:'Renode 正在执行另一项作业。'});
      renodeRunning=true;
      try {
        const {project,probe,actions}=await readJson(request,3_200_000);
        if(usesEnvironmentAcceptance(project)&&actions===undefined&&!project.testPlan)
          return send(200,await runF407Environment(project));
        const suite=project.testPlan??f407ButtonSuite(project);
        if(suite.cases?.length!==1) throw new Error('界面单次作业需要一个工况，多工况计划可从命令行运行。');
        if(actions!==undefined) suite.cases[0].actions=actions;
        const [result]=await runF407Suite(project,suite,probe);
        return send(200,result);
      } catch(error) {
        return send(422,{state:'fault',error:error.message});
      } finally { renodeRunning=false; }
    }
    if(['/api/repair/thermal','/api/repair/output'].includes(pathname)&&request.method==='POST') {
      if(request.headers.origin!==origin||!request.headers['content-type']?.startsWith('application/json'))
        return send(403,{error:'请求必须来自本机工作台。'});
      if(compiling)return send(409,{error:'编译器正忙。'});
      compiling=true;
      const cancellation=new AbortController();
      response.once('close',()=>{if(!response.writableEnded)cancellation.abort();});
      try {
        const {project}=await readJson(request,500000);
        const repair=pathname.endsWith('/thermal')?repairThermal:repairOutput;
        const report=await repair(project,{signal:cancellation.signal});
        return send(200,report);
      } catch(error) {
        if(!response.destroyed)return send(422,{error:error.message});
      } finally { compiling=false; }
      return;
    }
    if(hardwareRoutes.has(pathname)) {
      if(request.method!=='POST') return send(405,{error:'方法不受支持。',code:'METHOD'});
      if(request.headers.origin!==origin || !request.headers['content-type']?.startsWith('application/json')) {
        return send(403,{error:'请求必须来自本机工作台。',code:'ORIGIN'});
      }
      try {
        const body=await readJson(request,pathname.endsWith('/artifacts')?23_000_000:3_200_000);
        return send(200,await hardwareRoutes.get(pathname)(body));
      } catch(error) {
        const status={BODY_TOO_LARGE:413,BUSY:409,EDIT_CONFLICT:409,TOOL_MISSING:503}[error.code] ?? 422;
        return send(status,{error:error.message,code:error.code??'INVALID_REQUEST',log:error.log??''});
      }
    }
    if (pathname === '/api/compile' && request.method === 'POST') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        return send(403, { error: '编译请求必须来自本机工作台。' });
      }
      if (compiling) return send(409, { error: '编译器正忙。' });
      compiling = true;
      try {
        let input = '';
        for await (const chunk of request) {
          input += chunk;
          if (input.length > 300_000) return send(413, { error: '源码超出大小限制。' });
        }
        const {source,board,boardPack}=JSON.parse(input);
        send(200, await compile(source,board,{boardPack}));
      } catch (error) {
        send(422, { error: error.message });
      } finally {
        compiling = false;
      }
      return;
    }
    if (request.method !== 'GET') return send(405, { error: '方法不受支持。' });
    const page=({'/':'/index.html','/components':'/components.html'})[pathname]??pathname;
    const path = resolve(dist, '.' + page);
    if (!path.startsWith(resolve(dist) + sep)) return send(404, { error: '文件不存在。' });
    const content = snapshot.get(page)??await readFile(path);
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Cache-Control':'no-cache' });
    response.end(content);
  } catch (error) {
    send(error.code === 'ENOENT' ? 404 : 400, { error: '读取失败。请检查路径或构建输出。' });
  }
});

function ready(url,reused=false) {
  console.log((reused?'Workbench already running  ':'Embedded Workbench  ')+url);
  if(port!==preferredPort)console.log('The default port is occupied. Browser storage is separate on this port.');
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    const opener = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true });
    opener.on('error', () => console.log('Open in your browser: '+url));
    opener.unref();
  }
}

async function compatible(url) {
  try {
    const response=await fetch(url+'/api/workbench/health',{signal:AbortSignal.timeout(700)});
    if(!response.ok)return false;
    const other=await response.json();
    return Object.entries(service).every(([key,value])=>other?.[key]===value);
  } catch { return false; }
}

server.on('listening',()=>ready(origin));
server.on('error',async error=>{
  if(error.code==='EADDRINUSE') {
    if(await compatible(origin)){ready(origin,true);return;}
    if(process.env.UNO_PORT===undefined&&port<preferredPort+10) {
      origin=atPort(++port);
      server.listen(port,host);
      return;
    }
    console.error('Cannot start on '+origin+'. The port belongs to another service.');
  } else console.error('Cannot start the workbench: '+error.message);
  process.exitCode=1;
});
if(!Number.isInteger(port)||port<1||port>65535) {
  console.error('UNO_PORT must be an integer between 1 and 65535.');
  process.exitCode=2;
} else server.listen(port,host);
