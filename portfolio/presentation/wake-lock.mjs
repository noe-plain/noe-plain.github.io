// An active, visible presentation owns one screen lock per window.
export function keepScreenAwake(report = () => {}) {
  let active=false, suspended=false, pending=false, lock=null;
  const wanted=()=>active&&!suspended&&document.visibilityState==='visible';
  const unavailable='Bildschirm kann automatisch ausgehen. Prüfe die Energiespareinstellungen.';
  function drop(){
    const previous=lock;lock=null;
    if(previous&&!previous.released)void previous.release().catch(()=>{});
  }
  async function reconcile(){
    if(!wanted()){drop();report('');return;}
    if(pending||lock&&!lock.released)return;
    if(!navigator.wakeLock?.request){report(unavailable);return;}
    pending=true;
    try{
      const next=await navigator.wakeLock.request('screen');
      if(!wanted()){if(!next.released)void next.release().catch(()=>{});return;}
      if(next.released){report(unavailable);return;}
      lock=next;report('');
      next.addEventListener('release',()=>{
        if(lock!==next)return;
        lock=null;
        if(wanted())report(unavailable);
      },{once:true});
    }catch{if(wanted())report(unavailable);}
    finally{pending=false;}
  }
  document.addEventListener('visibilitychange',reconcile);
  window.addEventListener('pagehide',()=>{suspended=true;void reconcile();});
  window.addEventListener('pageshow',()=>{suspended=false;void reconcile();});
  return value=>{if(active!==value){active=value;void reconcile();}};
}
