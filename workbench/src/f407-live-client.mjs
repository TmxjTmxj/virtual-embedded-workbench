async function send(action,body,keepalive=false) {
  const response=await fetch('./api/simulation/f407/live/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive,
  });
  const result=await response.json();
  if(!response.ok)throw new Error(result.error??'实时作业请求失败。');
  return result;
}

export async function connectF407Live(project,{probe,onSample,onFault}) {
  const {sessionId}=await send('start',{project});
  const buttons=new Map();
  const catCommands=[];
  let sendingCat=false;
  let playing=false,closed=false,timer,pending,closing;
  function pump() {
    if(playing)exchange();
  }
  function exchange() {
    if(closed||pending)return;
    const batch=[...buttons.values()].slice(0,20);
    for(const action of batch)buttons.delete(action.partId);
    const command=catCommands.shift();
    sendingCat=Boolean(command);
    pending=send('step',{sessionId,probe:probe(),buttons:batch,catCommand:command})
      .then(data=>{if(!closed)onSample(data);})
      .catch(error=>{
        playing=false;
        if(!closed)onFault(error);
      }).finally(()=>{
        pending=undefined;
        sendingCat=false;
        if(playing&&!closed)timer=setTimeout(pump,0);
      });
    return pending;
  }
  function pause() {
    playing=false;
    clearTimeout(timer);
    return pending;
  }
  return {
    pulse(partId,durationMs){if(playing&&!closed)buttons.set(partId,{partId,durationMs});},
    submitCat(port,bytes) {
      if(closed||sendingCat||catCommands.length||!Array.isArray(bytes)||!bytes.length||bytes.length>16||
        bytes.some(byte=>!Number.isInteger(byte)||byte<0||byte>255))return false;
      catCommands.push(...bytes.map(byte=>({port,byte})));
      return true;
    },
    pause,
    step(){return playing?undefined:exchange();},
    resume(){if(!closed){playing=true;pump();}},
    close(){
      closed=true;
      if(!closing)closing=Promise.resolve(pause()).then(()=>send('stop',{sessionId},true));
      return closing;
    },
  };
}
