import { spawn } from 'node:child_process';

export function startRenodeMonitor(runtime,root) {
  const process=spawn(runtime,['--plain','--disable-xwt','--console','run.resc'],{cwd:root,windowsHide:true});
  let tail='';
  let failure;
  let waiting;
  const complete=(error,result)=>{
    if(!waiting)return;
    const {resolve,reject,timer}=waiting;
    waiting=undefined;
    clearTimeout(timer);
    if(error)reject(error);
    else resolve(result);
  };
  const onData=chunk=>{
    tail=(tail+chunk.toString().replaceAll('\r','')).slice(-32768);
    if(!waiting||!tail.split('\n').includes(waiting.marker))return;
    const output=tail;
    tail='';
    complete(null,output);
  };
  process.stdout.on('data',onData);
  process.stderr.on('data',onData);
  const failed=error=>{failure=error;complete(error);};
  process.on('error',failed);
  process.stdin.on('error',failed);
  const closed=new Promise(resolve=>process.once('close',code=>{
    failed(new Error('Renode Monitor 已关闭，退出码 '+code+'。\n'+tail.slice(-1600)));
    resolve(code);
  }));
  function exchange(marker,commands=[]) {
    return new Promise((resolve,reject)=>{
      if(failure)return reject(failure);
      if(waiting)return reject(new Error('上一个 Monitor 步进尚未返回。'));
      const timer=setTimeout(()=>complete(new Error('Renode 未返回 '+marker+'。\n'+tail.slice(-1600))),12000);
      waiting={marker,resolve,reject,timer};
      if(commands.length)process.stdin.write([...commands,'echo "'+marker+'"'].join('\r\n')+'\r\n');
      else onData(Buffer.alloc(0));
    });
  }
  return {pid:process.pid,exchange,async close() {
    if(!failure)process.stdin.end('quit\r\n');
    const timer=setTimeout(()=>process.kill(),3000);
    try {return await closed;} finally {clearTimeout(timer);}
  }};
}

