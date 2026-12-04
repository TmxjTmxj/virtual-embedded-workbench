import { modelPackageVersions } from './parts.mjs';
import { projectBoard } from './boards.mjs';
import { revisionOf } from './project-proposal.mjs';

const limits={samples:1200,gpio:16000,uart:3000,bus:4096,spi:4096,inputs:100};

export async function createRunRecord(project,firmware) {
  const snapshot=structuredClone({...project,firmware});
  const board=projectBoard(snapshot);
  const contents=firmware.hex??firmware.elf;
  const bytes=firmware.hex?new TextEncoder().encode(contents):
    Uint8Array.from(atob(contents),character=>character.charCodeAt(0));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return {
    version:1,id:crypto.randomUUID(),projectId:snapshot.id,projectName:snapshot.name,snapshot,
    projectRevision:await revisionOf(snapshot),
    startedAt:new Date().toISOString(),state:'running',elapsedMs:0,
    target:{board:board.id,revision:board.revision,engine:board.engine,modelVersion:board.modelVersion,
      clockHz:board.clockHz,timeUnit:'ms',devices:modelPackageVersions(snapshot.parts)},
    firmwareSha256:Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join(''),
    samples:[],gpio:[],uart:[],bus:[],spi:[],inputs:[],checks:[],discarded:{},
  };
}

function append(record,key,items) {
  const list=record[key]??=[];
  for(const item of items) list.push(item);
  const omitted=Math.max(0,list.length-limits[key]);
  if(omitted) {
    list.splice(0,omitted);
    record.discarded[key]=(record.discarded[key]??0)+omitted;
  }
}

export function captureFrames(record,frames) {
  for(const frame of frames) {
    record.elapsedMs=frame.ms;
    append(record,'samples',[{ms:frame.ms,signals:frame.signals,currents:frame.currents,
      voltage:frame.voltage,probe:frame.probe,wireVoltages:frame.wireVoltages,ambient:frame.ambient,sensors:frame.sensors,
      displays:frame.displays?.map(({id,digest,enabled,powered})=>({id,digest,enabled,powered})),
      warnings:frame.warnings,actuators:frame.actuators,...(frame.cat?.leds?{catLeds:frame.cat.leds}:{})}]);
    append(record,'gpio',frame.edges??[]);
    append(record,'bus',frame.i2c??[]);
    append(record,'spi',frame.spi??[]);
    if(frame.serial) append(record,'uart',[{ms:frame.ms,text:frame.serial}]);
    if(frame.cat?.uartTx) {
      const batch=Object.entries(frame.cat.uartTx).filter(([,bytes])=>Array.isArray(bytes)&&bytes.length>0)
        .map(([port,bytes])=>({ms:frame.ms,port,bytes,text:port+' TX '+bytes.map(byte=>byte.toString(16).padStart(2,'0')).join(' ')}));
      if(batch.length)append(record,'uart',batch);
    }
  }
}

export function captureInput(record,input) {
  append(record,'inputs',[input]);
}

export function retainedRanges(record) {
  const time=event=>event?.ms??event?.atMs??event?.endMs??null;
  return Object.fromEntries(Object.keys(limits).map(key=>{
    const entries=record[key]??[];
    return [key,{count:entries.length,discarded:record.discarded[key]??0,firstMs:time(entries[0]),lastMs:time(entries.at(-1))}];
  }));
}

const openArchive=()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('embedded-workbench-runs',3);
  request.onupgradeneeded=()=>{
    const db=request.result;
    if(!db.objectStoreNames.contains('runs')) db.createObjectStore('runs',{keyPath:'id'}).createIndex('projectId','projectId');
    if(!db.objectStoreNames.contains('projects')) db.createObjectStore('projects',{keyPath:'id'});
    if(!db.objectStoreNames.contains('modelPacks')) db.createObjectStore('modelPacks',{keyPath:'key'});
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});

async function accessArchive(storeName,mode,operation) {
  const database=await openArchive();
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=database.transaction(storeName,mode);
      const request=operation(transaction.objectStore(storeName));
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onabort=()=>reject(transaction.error);
      transaction.onerror=()=>reject(transaction.error);
    });
  } finally { database.close(); }
}

export const saveRun=record=>accessArchive('runs','readwrite',store=>store.put(record));
export const readRuns=projectId=>accessArchive('runs','readonly',store=>store.index('projectId').getAll(projectId));
export const saveProject=project=>accessArchive('projects','readwrite',store=>store.put(project));
export const readProject=id=>accessArchive('projects','readonly',store=>store.get(id));
export const readProjects=()=>accessArchive('projects','readonly',store=>store.getAll());
export const saveModelPack=pack=>accessArchive('modelPacks','readwrite',store=>store.put({key:pack.format+':'+pack.id,pack}));
export const readModelPacks=()=>accessArchive('modelPacks','readonly',store=>store.getAll());
