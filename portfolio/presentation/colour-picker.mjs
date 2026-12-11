const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const parse=value=>typeof value==='string'&&/^#?[0-9a-f]{6}$/i.test(value.trim())?'#'+value.trim().replace(/^#/,'').toLowerCase():null;
const rgb=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
function luminance(hex){
  return rgb(hex).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
}
export const MIN_SLIDE_CONTRAST = 7;
export function assessColour(hex) {
  const value=parse(hex);if(!value)return null;
  const l=luminance(value),againstWhite=1.05/(l+.05),againstBlack=(l+.05)/.05;
  const [text,reading]=againstBlack>=againstWhite?['#000000',againstBlack]:['#ffffff',againstWhite];
  return {value,text,reading,againstWhite,allowed:reading>=MIN_SLIDE_CONTRAST};
}
// Light deck colours are preserved in the file and slide; only UI accents on white are tinted.
export function interfaceAccent(hex){
  const value=parse(hex);if(!value)return '#141414';
  const channels=rgb(value);
  for(let step=0;step<=10;step++){
    const tone='#'+channels.map(n=>Math.round(n*255*(1-step/10)).toString(16).padStart(2,'0')).join('');
    if(1.05/(luminance(tone)+.05)>=3)return tone;
  }
  return '#141414';
}
export function rgbToHsv(hex){
  const [r,g,b]=rgb(hex),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  const sector=!d?0:max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4;
  return {h:(sector*60+360)%360,s:max?d/max:0,v:max};
}
export function hsvToRgb({h,s,v}){
  h=(h%360+360)%360;
  const z=v*s,x=z*(1-Math.abs(h/60%2-1)),m=v-z;
  const parts=[[z,x,0],[x,z,0],[0,z,x],[0,x,z],[x,0,z],[z,0,x]][Math.floor(h/60)];
  return '#'+parts.map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('');
}
export function createColourPicker({dialog,opener,getColour,onPick}){
  const find=id=>dialog.querySelector('#'+id);
  const field=find('colour-field'),hue=find('colour-hue'),saturation=find('colour-saturation'),brightness=find('colour-value');
  const hex=find('colour-hex'),feedback=find('colour-feedback'),apply=find('colour-apply');
  let hsv,pointer=null,candidate=null;
  function update(value,write=true){
    candidate=assessColour(value);
    if(write&&candidate)hex.value=candidate.value.toUpperCase();
    if(candidate){
      dialog.style.setProperty('--pick-hue',hsv.h);
      dialog.style.setProperty('--pick-s',hsv.s*100+'%');dialog.style.setProperty('--pick-y',(1-hsv.v)*100+'%');
      dialog.style.setProperty('--pick-colour',candidate.value);dialog.style.setProperty('--pick-text',candidate.text);
      hue.value=hsv.h;saturation.value=hsv.s*100;brightness.value=hsv.v*100;
    }
    const message=!candidate?'Gib sechs Hexadezimalstellen ein, zum Beispiel #DB5461.':
      !candidate.allowed?`Textkontrast ${candidate.reading.toFixed(1).replace('.',',')}:1. Wähle einen helleren oder dunkleren Ton (mindestens 7:1).`:
      `Guter Textkontrast – ${candidate.reading.toFixed(1).replace('.',',')}:1`;
    if(feedback.textContent!==message)feedback.textContent=message;
    feedback.dataset.valid=String(!!candidate?.allowed);apply.disabled=!candidate?.allowed;
    if(candidate)hex.removeAttribute('aria-invalid');else hex.setAttribute('aria-invalid','true');
  }
  function point(event) {
    if(event.pointerId!==pointer)return;
    const r=field.getBoundingClientRect();
    if(!r.width||!r.height)return;
    hsv.s=clamp((event.clientX-r.left)/r.width,0,1);hsv.v=1-clamp((event.clientY-r.top)/r.height,0,1);
    update(hsvToRgb(hsv));
  }
  field.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||pointer!==null)return;
    pointer=e.pointerId;field.setPointerCapture(pointer);point(e);
  });
  field.addEventListener('pointermove',point);field.addEventListener('pointerup',point);
  field.addEventListener('lostpointercapture',e=>{if(pointer===e.pointerId)pointer=null;});
  for(const [control,key,scale] of [[hue,'h',1],[saturation,'s',.01],[brightness,'v',.01]])control.addEventListener('input',()=>{
    hsv[key]=Number(control.value)*scale;update(hsvToRgb(hsv));
  });
  hex.addEventListener('input',()=>{
    const value=parse(hex.value);if(value)hsv=rgbToHsv(value);update(value,false);
  });
  opener.addEventListener('click',()=>{
    const value=getColour();hsv=rgbToHsv(value);update(value);dialog.showModal();hue.focus();
  });
  find('colour-close').addEventListener('click',()=>dialog.close());
  apply.addEventListener('click',()=>{if(candidate?.allowed){onPick(candidate.value);dialog.close();}});
  dialog.addEventListener('close',()=>{pointer=null;opener.focus();});
}
