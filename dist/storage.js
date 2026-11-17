import { defaultState, recoverState, LEGACY_KEY } from './state.js';
const clone = value => structuredClone(value);
export class Repository {
  constructor(adapter,{legacyStorage=globalThis.localStorage,onExternal=()=>{}}={}) {this.adapter=adapter;this.legacyStorage=legacyStorage;this.onExternal=onExternal;this.revision=0;this.pending=0;this.queue=Promise.resolve();this.id=crypto.randomUUID();}
  async load(){
    const records=await this.adapter.read(); let raw=records.current?.state, issues=[];
    this.revision=records.current?.revision||0;
    if(!raw&&records.lastGood?.state){raw=records.lastGood.state;issues.push('A última cópia válida foi recuperada.');}
    let legacyRaw;
    if(!raw)try{legacyRaw=this.legacyStorage?.getItem(LEGACY_KEY);if(legacyRaw)raw=JSON.parse(legacyRaw);}catch{issues.push('O arquivo antigo ficou preservado para recuperação.');}
    let result=recoverState(raw);
    if(result.issues.length&&records.lastGood?.state){const backup=recoverState(records.lastGood.state);if(!backup.issues.length){
      const repaired={...raw}, priorIssues=result.issues;
      const hasRecoveredGroup=Array.isArray(raw?.groups)&&raw.groups.some(group=>result.state.groups.some(valid=>valid.id===group?.id));
      if(raw?.version===2&&!hasRecoveredGroup){repaired.groups=backup.state.groups;repaired.groupId=backup.state.groupId;}
      if(!result.state.customCategories.length&&backup.state.customCategories.length)repaired.customCategories=backup.state.customCategories;
      repaired.quarantine=result.state.quarantine;
      result=recoverState(repaired);result.issues=[...new Set([...priorIssues,...result.issues])];
    }}
    if(legacyRaw&&issues.length)result.state.quarantine.push({section:'legacy',data:legacyRaw});
    this.recovering=Boolean(issues.length||result.issues.length);
    return {state:result.state,issues:[...issues,...result.issues]};
  }
  save(state){
    const snapshot=clone(state);this.pending++;
    const write=async()=>{const revision=await this.adapter.write(snapshot,this.revision,{preserveBackup:this.recovering});this.revision=revision;this.recovering=false;this.channel?.postMessage({source:this.id,revision});};
    const promise=this.queue.catch(()=>{}).then(write);this.queue=promise;return promise.finally(()=>{this.pending--;});
  }
  flush(){return this.queue;}
  connect(){if(typeof BroadcastChannel==='undefined')return;this.channel=new BroadcastChannel('jornada-data-v2');this.channel.onmessage=event=>{if(event.data.source!==this.id&&event.data.revision>this.revision)this.onExternal(event.data);};}
  close(){this.channel?.close();this.adapter.close?.();}
}
export function memoryAdapter(){let records={};return {async read(){return clone(records);},async write(state,expected,{preserveBackup=false}={}){if((records.current?.revision||0)!==expected)throw Object.assign(new Error('Os dados mudaram em outra aba.'),{code:'STALE'});const revision=expected+1;records={lastGood:preserveBackup?records.lastGood:records.current,current:{state:clone(state),revision}};return revision;}};}
export function openIndexedDB(factory=globalThis.indexedDB){
  return new Promise((resolve,reject)=>{
    if(!factory)return reject(new Error('Armazenamento indisponível.'));
    let settled=false;const request=factory.open('impostor-jornada-v2',1);
    const timer=setTimeout(()=>{settled=true;reject(new Error('Feche outras abas do jogo para liberar o armazenamento.'));},5000);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('snapshots'))request.result.createObjectStore('snapshots');};
    request.onerror=()=>{clearTimeout(timer);settled=true;reject(request.error);};
    request.onsuccess=()=>{
      clearTimeout(timer);if(settled){request.result.close();return;}settled=true;
      const db=request.result;db.onversionchange=()=>db.close();
      resolve({
        read(){return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),store=tx.objectStore('snapshots'),current=store.get('current'),lastGood=store.get('lastGood');tx.oncomplete=()=>resolve({current:current.result,lastGood:lastGood.result});tx.onabort=()=>reject(tx.error);});},
        write(state,expected,{preserveBackup=false}={}){return new Promise((resolve,reject)=>{
          const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots'),read=store.get('current');let error,revision;
          read.onsuccess=()=>{const current=read.result;if((current?.revision||0)!==expected){error=Object.assign(new Error('Os dados mudaram em outra aba. Reabra o jogo para continuar.'),{code:'STALE'});tx.abort();return;}
            revision=expected+1;if(current&&!preserveBackup)store.put(current,'lastGood');store.put({state:clone(state),revision,updatedAt:new Date().toISOString()},'current');};
          tx.oncomplete=()=>resolve(revision);tx.onabort=()=>reject(error||tx.error||new Error('Não foi possível salvar.'));
        });},close(){db.close();}
      });
    };
  });
}
export async function createRepository(options={}){
  let adapter,warning='';try{adapter=await openIndexedDB(options.indexedDB);}catch(error){adapter=memoryAdapter();warning='O jogo está em memória. Exporte um backup antes de fechar. '+error.message;}
  const repository=new Repository(adapter,options);repository.connect();
  let boot;try{boot=await repository.load();}catch(error){boot={state:defaultState(),issues:['Não foi possível ler os dados. Nenhum registro anterior foi apagado.']};warning=error.message;}
  return {repository,...boot,warning};
}
