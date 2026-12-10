import { localDay } from './model.mjs';

const atNoon = value => new Date(value+'T12:00');
function monthStart(year,month) {
  const d=new Date(2000,0,1,12);
  d.setFullYear(year,month,1);
  return d;
}
function step(date,days) {
  const copy=new Date(date);copy.setDate(copy.getDate()+days);return copy;
}
function moveMonth(date,offset) {
  const next=monthStart(date.getFullYear(),date.getMonth()+offset);
  const limit=monthStart(next.getFullYear(),next.getMonth()+1);limit.setDate(0);
  next.setDate(Math.min(date.getDate(),limit.getDate()));return next;
}
export function calendarDays(date) {
  const first=monthStart(date.getFullYear(),date.getMonth());
  const offset=(first.getDay()+6)%7;
  const end=monthStart(date.getFullYear(),date.getMonth()+1);end.setDate(0);
  const count=Math.ceil((offset+end.getDate())/7)*7;
  return Array.from({length:count},(_,i)=>{
    const day=step(first,i-offset);
    return {key:localDay(0,day.getTime()),number:day.getDate(),inMonth:day.getMonth()===date.getMonth()};
  });
}
export function createCalendar({dialog,opener,getDate,onPick}) {
  const $=id=>dialog.querySelector('#'+id);
  const grid=$('calendar-days');
  const monthFormat=new Intl.DateTimeFormat('de-CH',{month:'long',year:'numeric'});
  const dayFormat=new Intl.DateTimeFormat('de-CH',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  let cursor;
  const keepFocus=(focus)=>{
    $('calendar-month').textContent=monthFormat.format(cursor);
    const picked=getDate(),today=localDay(),active=localDay(0,cursor.getTime());
    const doc=dialog.ownerDocument;
    grid.replaceChildren(...calendarDays(cursor).map(({key,number,inMonth})=>{
      if(!inMonth){const placeholder=doc.createElement('span');placeholder.setAttribute('aria-hidden','true');return placeholder;}
      const button=doc.createElement('button');
      button.type='button';button.dataset.date=key;button.textContent=String(number);
      button.tabIndex=key===active?0:-1;button.setAttribute('aria-label',dayFormat.format(atNoon(key)));
      button.setAttribute('aria-pressed',String(key===picked));
      if(key===today)button.setAttribute('aria-current','date');
      button.addEventListener('click',()=>{onPick(key);dialog.close();});return button;
    }));
    if(focus) grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
  };
  opener.addEventListener('click',()=>{
    cursor=atNoon(getDate()||localDay());
    keepFocus(false);dialog.showModal();grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
  });
  $('calendar-prev').addEventListener('click',()=>{cursor=moveMonth(cursor,-1);keepFocus(false);});
  $('calendar-next').addEventListener('click',()=>{cursor=moveMonth(cursor,1);keepFocus(false);});
  $('calendar-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>opener.focus({preventScroll:true}));
  grid.addEventListener('keydown',event=>{
    if(!(event.target instanceof HTMLElement)||!event.target.dataset.date)return;
    const current=atNoon(event.target.dataset.date), deltas={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if(Object.hasOwn(deltas,event.key)) cursor=step(current,deltas[event.key]);
    else if(event.key==='Home')cursor=step(current,-((current.getDay()+6)%7));
    else if(event.key==='End')cursor=step(current,6-((current.getDay()+6)%7));
    else if(event.key==='PageUp'||event.key==='PageDown')cursor=moveMonth(current,event.key==='PageUp'?-1:1);
    else return;
    event.preventDefault();keepFocus(true);
  });
}
