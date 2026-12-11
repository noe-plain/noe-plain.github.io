const pad = n => String(n).padStart(2,'0');
export function canonicalTime(value) {
  const match = typeof value==='string' && value.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? pad(Number(match[1]))+':'+match[2] : '';
}
export function createTimePicker({dialog,opener,getTime,onPick}){
  const find = id=>dialog.querySelector('#'+id);
  const hours=find('time-hours'),quick=find('time-quick'),minutes=find('time-minute');
  const apply=find('time-apply'),error=find('time-error'),display=find('picked-time');
  let hour=0;
  const isMinute=v=>/^\d{1,2}$/.test(v)&&Number(v)<60;
  function refresh(){
    const valid=isMinute(minutes.value),m=valid?pad(Number(minutes.value)):'';
    apply.disabled=!valid;error.hidden=valid;
    if(valid)minutes.removeAttribute('aria-invalid');else minutes.setAttribute('aria-invalid','true');
    display.value=pad(hour)+':'+(m||'--');
    Array.from(hours.children).forEach((b,i)=>{b.tabIndex=i===hour?0:-1;b.setAttribute('aria-pressed',String(i===hour));});
    Array.from(quick.children).forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===m)));
  }
  function add(host,label,select){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.addEventListener('click',select);host.append(b);return b;
  }
  for(let i=0;i<24;i++) {
    const b=add(hours,pad(i),()=>{hour=i;refresh();});
    b.setAttribute('aria-label',pad(i)+' Uhr');
    b.addEventListener('keydown',event=>{
      const map={ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6};
      if(!Object.hasOwn(map,event.key))return;
      event.preventDefault();hour=(i+map[event.key]+24)%24;refresh();hours.children[hour].focus();
    });
  }
  for(const minute of ['00','15','30','45'])add(quick,minute,()=>{minutes.value=minute;refresh();});
  minutes.addEventListener('input',refresh);
  opener.addEventListener('click',()=>{
    const preset=canonicalTime(getTime());
    hour=preset?Number(preset.slice(0,2)):new Date().getHours();
    minutes.value=preset.slice(3)||'00';refresh();
    dialog.showModal();hours.children[hour].focus();
  });
  find('time-close').addEventListener('click',()=>dialog.close());
  const commit=()=>{if(isMinute(minutes.value)){onPick(pad(hour)+':'+pad(Number(minutes.value)));dialog.close();}};
  apply.addEventListener('click',commit);
  minutes.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();commit();}});
  dialog.addEventListener('close',()=>opener.focus());
}
