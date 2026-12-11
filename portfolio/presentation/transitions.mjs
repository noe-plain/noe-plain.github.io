// Transition state lives only in the current output window.
export function createStageTransition(host) {
  let lastKey=null, running=null;
  const cancel=()=>{
    if(running){running.animations.forEach(a=>a.cancel());running.layer.remove();running=null;}
    delete host.dataset.transitioning;
  };
  function render(key,mode,draw){
    if(key!==null&&key===lastKey&&host.querySelector('.face'))return;
    cancel();
    const previous=host.querySelector('.face');
    const animate=lastKey!==null&&key!==null&&mode!=='none'&&previous&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ghost=animate?previous.cloneNode(true):null;
    lastKey=key;
    draw();
    const next=host.querySelector('.face');
    if(!ghost||!next||!next.animate)return;
    const layer=ghost;
    layer.classList.add('transition-ghost');
    layer.setAttribute('aria-hidden','true');layer.inert=true;
    host.insertBefore(layer,next);
    host.dataset.transitioning=mode;
    const options={duration:mode==='dip'?460:360,easing:'ease-in-out',fill:'both'};
    const animations=mode==='fade'?[next.animate([{opacity:0},{opacity:1}],options)]:
      mode==='slide'?[next.animate([{transform:'translateX(18%)',opacity:.28},{transform:'none',opacity:1}],options),
        layer.animate([{transform:'none',opacity:1},{transform:'translateX(-8%)',opacity:0}],options)]:
      [layer.animate([{opacity:1},{opacity:0,offset:.5},{opacity:0}],options),
        next.animate([{opacity:0},{opacity:0,offset:.5},{opacity:1}],options)];
    const ticket={layer,animations};running=ticket;
    void Promise.allSettled(animations.map(a=>a.finished)).then(()=>{if(running===ticket)cancel();});
  }
  return {render,reset(){lastKey=null;cancel();}};
}
