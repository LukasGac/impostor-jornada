import { VERSION, BUILD } from './release.js';
export function updateAvailable(registration){return Boolean(registration?.waiting);}
export function createPwa({onStatus=()=>{},onError=()=>{},canUpdate=()=>true,onReload=()=>location.reload()}={}) {
  let registration,checking=false,ready=false,error='',lastUpdate=0,pendingReload=false,applying=false,checkPromise;
  const status=()=>onStatus({ready,error,checking,waiting:updateAvailable(registration)||pendingReload,safe:canUpdate(),version:VERSION,build:BUILD});
  const message=(worker,type,timeout=4000)=>new Promise((resolve,reject)=>{
    if(!worker)return reject(new Error('A preparação offline ainda não terminou.'));
    const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(new Error('A preparação demorou. Tente novamente com conexão.'));},timeout);
    channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};
    try{worker.postMessage({type},[channel.port2]);}catch(e){clearTimeout(timer);reject(e);}
  });
  function watch(worker){if(!worker)return;worker.addEventListener('statechange',()=>{
    if(worker.state==='installed')checkOffline();
    if(worker.state==='redundant'){error='Não foi possível baixar todos os arquivos. A versão anterior foi mantida.';status();}
  });}
  async function checkOffline(){
    if(checkPromise)return checkPromise;
    checkPromise=(async()=>{try{const reply=await message(registration?.active,'CHECK_OFFLINE');ready=reply.ready===true;if(reply.build&&reply.build!==BUILD)pendingReload=true;if(ready)error='';}catch(e){ready=false;error=e.message;}finally{checkPromise=null;status();}})();return checkPromise;
  }
  async function checkUpdate(manual=false){
    if(checking)return;
    if(!navigator.onLine){if(manual)onError('Conecte à internet para procurar uma atualização.');return checkOffline();}
    if(!manual&&Date.now()-lastUpdate<60000)return status();
    if(!registration)return start();
    checking=true;lastUpdate=Date.now();status();
    try{await registration.update();error='';watch(registration.installing);}
    catch(e){error='Não foi possível procurar atualizações. Você pode continuar com a versão instalada.';if(manual)onError(error);}
    finally{checking=false;status();await checkOffline();}
  }
  async function start(){
    if(!('serviceWorker' in navigator)){error='Abra o jogo no Safari para preparar o uso offline.';status();return;}
    try{
      registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      registration.addEventListener('updatefound',()=>watch(registration.installing));watch(registration.installing);
      if(!registration.active){await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('A preparação offline não terminou. Toque em tentar novamente.')),12000);
        navigator.serviceWorker.ready.then(()=>{clearTimeout(timer);resolve();},e=>{clearTimeout(timer);reject(e);});
      });}
      await checkOffline();
    }catch(e){error=e.message;status();}
  }
  async function apply(){
    if(!canUpdate())return onError('Conclua a rodada e salve suas alterações antes de atualizar.');
    if(pendingReload){onReload();return;}
    if(!registration?.waiting)return checkUpdate(true);
    applying=true;
    try{const reply=await message(registration.waiting,'REQUEST_ACTIVATION',6000);if(!reply.ok){applying=false;onError(reply.reason||'Feche as outras abas do jogo e tente novamente.');}}
    catch(e){applying=false;onError(e.message);}
  }
  async function repair(){
    if(!navigator.onLine)return onError('Conecte à internet para preparar os arquivos offline.');
    await checkUpdate(true);
    if(registration?.waiting)return onError('Há uma atualização pronta. Aplique-a para preparar os novos arquivos.');
    if(!registration?.active)return start();
    try{checking=true;status();const reply=await message(registration.active,'REPAIR_OFFLINE',20000);if(!reply.ok)throw new Error(reply.reason||'Não foi possível preparar os arquivos.');await checkOffline();}
    catch(e){error=e.message;onError(error);}finally{checking=false;status();}
  }
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='CAN_ACTIVATE')event.ports[0]?.postMessage({safe:canUpdate()});});
  navigator.serviceWorker?.addEventListener('controllerchange',()=>{if(canUpdate()){if(applying||pendingReload){onReload();return;}}else pendingReload=true;checkOffline();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkOffline();checkUpdate();}});
  window.addEventListener('online',()=>{checkOffline();checkUpdate();});
  return {start,checkOffline,checkUpdate,apply,repair,refresh:status};
}
export function createWakeLock(onChange=()=>{}) {
  let lock=null,wanted=false;
  async function acquire(){
    if(!wanted||document.hidden||lock)return;
    try{if(navigator.wakeLock){lock=await navigator.wakeLock.request('screen');lock.addEventListener('release',()=>{lock=null;onChange(false);});onChange(true);}}catch{onChange(false);}
  }
  return {async set(value){wanted=Boolean(value);if(wanted)await acquire();else if(lock){const previous=lock;lock=null;await previous.release().catch(()=>{});onChange(false);}},resume:acquire};
}
