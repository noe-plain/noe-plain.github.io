const pad = n => String(n).padStart(2,'0');
export function canonicalTime(value) {
  const match = typeof value==='string' && value.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? pad(Number(match[1]))+':'+match[2] : '';
}
const innerHour=n=>n===0||n>12;
export function dialValue(x,y,mode) {
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x,y)<.08)return null;
  const turn=(Math.atan2(x,-y)/(Math.PI*2)+1)%1;
  if(mode==='minute')return Math.round(turn*60)%60;
  const n=Math.round(turn*12)%12;
  return Math.hypot(x,y)<.35 ? n===0?0:12+n : n===0?12:n;
}
function renderMarks(host,mode){
  return Array.from({length:mode==='hour'?24:60},(_,value)=>{
    const span=document.createElement('span'),inner=mode==='hour'&&innerHour(value);
    const tick=mode==='minute'&&value%5!==0;
    const ratio=value/(mode==='hour'?12:60),r=inner?.27:tick?.425:.42;
    span.className=tick?'clock-tick':'clock-numeral';span.dataset.value=value;
    if(inner)span.dataset.inner='';
    span.textContent=tick?'':pad(value);
    span.style.setProperty('--clock-x',(50+100*r*Math.sin(2*Math.PI*ratio))+'%');
    span.style.setProperty('--clock-y',(50-100*r*Math.cos(2*Math.PI*ratio))+'%');
    host.append(span);return span;
  });
}
export function createTimePicker({dialog,opener,getTime,onPick}){
  const find=id=>dialog.querySelector('#'+id);
  const hours=find('clock-hours'),minuteMarks=find('clock-minutes'),minutes=find('time-minute');
  const apply=find('time-apply'),error=find('time-error'),display=find('picked-time'),dial=find('time-dial');
  const hourStep=find('clock-hour-step'),minuteStep=find('clock-minute-step');
  const marks={hour:renderMarks(hours,'hour'),minute:renderMarks(minuteMarks,'minute')};
  let hour=0,mode='hour',pointer=null;
  const isMinute=v=>/^\d{1,2}$/.test(v)&&Number(v)<60;
  function refresh(){
    const valid=isMinute(minutes.value),m=valid?pad(Number(minutes.value)):'';
    apply.disabled=!valid;error.hidden=valid;
    if(valid)minutes.removeAttribute('aria-invalid');else minutes.setAttribute('aria-invalid','true');
    display.value=pad(hour)+':'+(m||'--');find('clock-hour-value').textContent=pad(hour);find('clock-minute-value').textContent=m||'--';
    const hourMode=mode==='hour',value=hourMode?hour:Number(m||0);
    hourStep.setAttribute('aria-pressed',String(hourMode));minuteStep.setAttribute('aria-pressed',String(!hourMode));
    hours.hidden=!hourMode;minuteMarks.hidden=hourMode;
    find('clock-help').textContent=hourMode?'Stunde wählen, danach folgt die Minute.':'Minute wählen. Die kleinen Punkte stehen für einzelne Minuten.';
    dial.setAttribute('aria-label',hourMode?'Stunde':'Minute');
    dial.setAttribute('aria-valuemax',hourMode?'23':'59');
    dial.setAttribute('aria-valuenow',value);dial.setAttribute('aria-valuetext',pad(value)+(hourMode?' Uhr':' Minuten'));
    dial.style.setProperty('--clock-angle',value*(hourMode?30:6)+'deg');
    dial.style.setProperty('--clock-length',hourMode&&innerHour(hour)?'27%':'42%');
    for(const m of marks[mode])m.toggleAttribute('data-selected',Number(m.dataset.value)===value);
  }
  function setMode(next){mode=next;refresh();dial.focus({preventScroll:true});}
  function select(value){ if(mode==='hour')hour=value;else minutes.value=pad(value);refresh();}
  function pointerValue(event){
    const r=dial.getBoundingClientRect();
    return dialValue((event.clientX-r.left-r.width/2)/r.width,(event.clientY-r.top-r.height/2)/r.height,mode);
  }
  dial.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||pointer!==null)return;
    const value=pointerValue(event);if(value===null)return;
    pointer=event.pointerId;dial.setPointerCapture(pointer);select(value);
  });
  dial.addEventListener('pointermove',event=>{
    if(event.pointerId!==pointer)return;const value=pointerValue(event);if(value!==null)select(value);
  });
  dial.addEventListener('pointerup',event=>{
    if(event.pointerId!==pointer)return;
    const value=pointerValue(event);if(value!==null)select(value);
    pointer=null;
    if(mode==='hour'&&value!==null)setMode('minute');
  });
  dial.addEventListener('lostpointercapture',event=>{if(pointer===event.pointerId)pointer=null;});
  dial.addEventListener('keydown',event=>{
    const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1};
    if(Object.hasOwn(step,event.key)){
      event.preventDefault();
      const max=mode==='hour'?24:60,value=Number(dial.getAttribute('aria-valuenow'));
      select((value+step[event.key]+max)%max);
    }else if(event.key==='Enter'||event.key===' '){
      event.preventDefault();if(mode==='hour')setMode('minute');else apply.focus();
    }
  });
  hourStep.addEventListener('click',()=>setMode('hour'));minuteStep.addEventListener('click',()=>setMode('minute'));
  minutes.addEventListener('input',()=>{mode='minute';refresh();});
  opener.addEventListener('click',()=>{
    const preset=canonicalTime(getTime());hour=preset?Number(preset.slice(0,2)):new Date().getHours();
    minutes.value=preset.slice(3)||'00';mode='hour';refresh();dialog.showModal();dial.focus();
  });
  find('time-close').addEventListener('click',()=>dialog.close());
  const commit=()=>{if(isMinute(minutes.value)){onPick(pad(hour)+':'+pad(Number(minutes.value)));dialog.close();}};
  apply.addEventListener('click',commit);
  minutes.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();commit();}});
  dialog.addEventListener('close',()=>{pointer=null;opener.focus();});
}
