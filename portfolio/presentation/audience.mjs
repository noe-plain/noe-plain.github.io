import { TYPES, transitionValue, colourValue, contrastText, focalPoint } from './model.mjs?v=20261211-uebergaenge';
import { createStageTransition } from './transitions.mjs';
import { createFrameRenderer } from './frame.mjs?v=20261211-uebergaenge';

import { keepScreenAwake } from './wake-lock.mjs?v=20261211-wachhalten';

const display=document.getElementById('audience'),stage=document.getElementById('audience-stage');
const fullscreen=document.getElementById('audience-full'), note=document.getElementById('audience-note');
const renderer=createFrameRenderer(), motion=createStageTransition(stage), origin=location.origin, openerWindow=window.opener;
let revision=0,lastSequence=0;
const session=new URLSearchParams(location.search).get('connection');
let pendingPhoto=null;
const decodeLimit=10000;
async function decodePhoto(image){
  let timer;
  try{await Promise.race([image.decode(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Bild konnte nicht rechtzeitig geladen werden.')),decodeLimit);})]);}
  finally{clearTimeout(timer);}
}
const wakeScreen=keepScreenAwake(text=>{
  const status=document.getElementById('audience-wake-note');status.hidden=!text;status.textContent=text;
});
function reply(state,detail={}) {
  if (openerWindow && !openerWindow.closed) openerWindow.postMessage({type:'presentation-output-'+state,session,...detail},origin);
}
function photo(value) {
  if (!value || typeof value.src!=='string') return null;
  try {
    const url=new URL(value.src);
    if(url.protocol!=='blob:'||url.origin!==origin)return null;
    const img=new Image();
    img.alt=typeof value.name==='string'?value.name.slice(0,160):'';
    img.decoding='async';img.draggable=false;img.src=url.href;
    return img;
  }catch{return null;}
}
window.addEventListener('message',async ({source,origin:sender,data})=>{
  if(!openerWindow||sender!==origin||source!==openerWindow||data?.session!==session)return;
  if(data?.type==='presentation-confirm-fullscreen'&&document.fullscreenEnabled&&!document.fullscreenElement){
    display.classList.add('confirm-fullscreen');
    note.textContent='Ein Klick für Vollbild';
    fullscreen.focus({preventScroll:true});
    return;
  }
  if(data?.type!=='presentation-frame'||!Number.isSafeInteger(data.sequence)||data.sequence<=lastSequence)return;
  const sequence=data.sequence;
  const payload=data.frame;
  if(!payload?.waiting&&!payload?.blackout&&!Object.hasOwn(TYPES,payload?.type))return;
  lastSequence=sequence;wakeScreen(true);
  const version=++revision;
  pendingPhoto?.removeAttribute('src');pendingPhoto=null;
  display.classList.toggle('blackout',payload.blackout===true);
  if(payload.blackout===true){motion.reset();renderer.clear(stage);reply('rendered',{sequence});return;}
  stage.style.setProperty('--theme',colourValue(payload?.colour));
  stage.style.setProperty('--on-theme',contrastText(payload?.colour));
  if(payload?.waiting){
    motion.reset();renderer.clear(stage);reply('rendered',{sequence});return;
  }
  const slide={type:payload.type,title:typeof payload.title==='string'?payload.title.slice(0,80):'',body:typeof payload.body==='string'?payload.body.slice(0,420):'',fit:payload.fit==='contain'?'contain':'cover',side:payload.side==='left'?'left':'right'};
  const image=photo(payload.photo);
  if(payload.photo&&!image){reply('error',{sequence});return;}
  if(image){
    pendingPhoto=image;
    try{await decodePhoto(image);}catch{
      if(version===revision){pendingPhoto=null;image.removeAttribute('src');motion.reset();renderer.render(stage,slide,null);reply('error',{sequence});}
      return;
    }
  }
  if(version===revision){
    pendingPhoto=null;
    motion.render(typeof payload.key==='string'?payload.key.slice(0,80):null,transitionValue(payload.transition),()=>renderer.render(stage,slide,image,false,focalPoint(payload.focus)));
    reply('rendered',{sequence});
  }
});
async function toggleFullscreen(){
  try{
    if(document.fullscreenElement===display)await document.exitFullscreen();
    else await display.requestFullscreen({navigationUI:'hide'});
  }catch{note.textContent='Vollbild ist in diesem Browser gerade nicht verfügbar.';}
}
if(document.fullscreenEnabled){
  fullscreen.hidden=false;
  fullscreen.addEventListener('click',toggleFullscreen);
  document.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()!=='f'||event.ctrlKey||event.metaKey||event.altKey||event.repeat)return;
    event.preventDefault();void toggleFullscreen();
  });
}else note.textContent='Dieser Browser erlaubt hier kein Vollbild.';
document.addEventListener('fullscreenchange',()=>{
  const full=document.fullscreenElement===display;
  display.classList.remove('confirm-fullscreen');
  fullscreen.textContent=full?'Vollbild verlassen':'Vollbild öffnen';
  if(!full)note.textContent='Für Vollbild hier klicken oder F drücken.';
  reply('fullscreen',{full});
});
let lastRatio;
const resize=new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect;
  const ratio=Math.round(width/Math.max(1,height)*1000)/1000;
  if(ratio!==lastRatio){lastRatio=ratio;reply('ratio',{ratio});}
});
resize.observe(stage);
reply('ready',{canFullscreen:document.fullscreenEnabled===true,full:document.fullscreenElement===display});
