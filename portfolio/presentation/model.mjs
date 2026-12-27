import { MAX_SLIDES, MAX_PHOTOS, MAX_PER_SHOW } from './limits.mjs';
export { MAX_SLIDES, MAX_PHOTOS, MAX_PER_SHOW };
export const TYPES = Object.freeze({ text:'Text', split:'Text mit Seitenbild', image:'Bild', show:'Diashow' });
export const DEFAULT_THEME = '#db5461';
export const TRANSITIONS = Object.freeze({none:'Ohne Übergang',fade:'Überblenden',slide:'Schieben',dip:'Über Schwarz'});
export const transitionValue = value => Object.hasOwn(TRANSITIONS,value) ? value : 'none';
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const uid = () => globalThis.crypto.randomUUID();
export const colourValue = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : DEFAULT_THEME;
export function contrastText(colour) {
  const parts = colourValue(colour).slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255);
  const [r,g,b] = parts.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b >= .179 ? '#000000' : '#ffffff';
}
export const secondsValue = value => Math.min(120, Math.max(1, Math.round(Number(value) || 5)));
export const movement = (list, from, to) => {
  if (![from,to].every(i => Number.isInteger(i) && i >= 0 && i < list.length) || from === to) return [...list];
  const copy = [...list]; const [item] = copy.splice(from,1); copy.splice(to,0,item); return copy;
};
const validId = value => typeof value === 'string' && /^[0-9a-z-]{8,64}$/i.test(value);
const clip = (value, count) => typeof value === 'string' ? value.slice(0, count) : '';
export const newSlide = type => ({ id:uid(), type:Object.hasOwn(TYPES,type) ? type : 'text',title:'',body:'',notes:'', photos:[], focus:{}, side:'right', fit:type==='text' ? 'contain' : 'cover',seconds:5,cue:'' });
export function normalizeProject(input) {
  const seenSlides = new Set(), usedPhotos = new Set();
  const slides = [];
  for (const raw of Array.isArray(input?.slides) ? input.slides.slice(0, MAX_SLIDES) : []) {
    if (!raw || !validId(raw.id) || seenSlides.has(raw.id) || !Object.hasOwn(TYPES,raw.type)) continue;
    seenSlides.add(raw.id);
    const limit = raw.type === 'text' ? 0 : raw.type === 'show' ? MAX_PER_SHOW : 1;
    const photos = [], seenPhotos = new Set();
    for (const id of Array.isArray(raw.photos) ? raw.photos.slice(0,MAX_PER_SHOW) : []) {
      if (photos.length>=limit) break;
      if (!validId(id)||seenPhotos.has(id)||!usedPhotos.has(id)&&usedPhotos.size>=MAX_PHOTOS) continue;
      usedPhotos.add(id);seenPhotos.add(id);photos.push(id);
    }
    const focus=Object.fromEntries(photos.flatMap(id=>{
      const point=raw.focus&&Object.hasOwn(raw.focus,id)?focalPoint(raw.focus[id]):null;
      return point?[[id,point]]:[];
    }));
    slides.push({id:raw.id,type:raw.type,title:clip(raw.title,80),body:clip(raw.body,420),notes:clip(raw.notes,1200),photos,focus,
      side:raw.side==='left'?'left':'right',fit:raw.fit==='cover'?'cover':'contain',seconds:secondsValue(raw.seconds),cue:validCue(raw.cue)});
  }
  if (!slides.length) slides.push(newSlide('text'));
  return {name:clip(input?.name,90)||'Meine Präsentation',colour:colourValue(input?.colour),transition:transitionValue(input?.transition),slides};
}
export function wrapPhoto(index, count) {
  return count > 0 ? ((index % count) + count) % count : 0;
}
export function validCue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return '';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = n => String(n).padStart(2,'0');
  return `${String(d.getFullYear()).padStart(4,'0')}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` === value ? value : '';
}
export const cuesForRun = (slides, now = Date.now()) => slides.flatMap((slide,index) => {
  const due = validCue(slide.cue) ? new Date(slide.cue).getTime() : 0;
  return due >= now ? [{index,due}] : [];
}).sort((a,b) => a.due-b.due || a.index-b.index);

export async function photoKey(blob) {
  const digest=await globalThis.crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function localDay(offset=0, now=Date.now()) {
  const date=new Date(now);
  date.setDate(date.getDate()+offset);
  const pad=n=>String(n).padStart(2,'0');
  return `${String(date.getFullYear()).padStart(4,'0')}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
}

// Same image preparation settings as the Diashow player.
export const MAX_PIXELS = 100_000_000;
export const PHOTO_LONG_EDGE = 3840;
export const PHOTO_QUALITY = .90;
export function photoDimensions(width,height) {
  const scale=Math.min(1,PHOTO_LONG_EDGE/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export function pointerTravelled(origin,point,threshold=50) {
  return Math.hypot(point.x-origin.x,point.y-origin.y)>=threshold;
}

export function focalPoint(value) {
  if (!value||!Number.isFinite(value.x)||!Number.isFinite(value.y)) return null;
  const clamp=n=>Math.round(Math.max(0,Math.min(1,n))*1000)/1000;
  return {x:clamp(value.x),y:clamp(value.y)};
}
export function cropPosition(point,iw,ih,fw,fh) {
  const focus=focalPoint(point);
  if(!focus||![iw,ih,fw,fh].every(n=>Number.isFinite(n)&&n>0))return '50% 50%';
  const scale=Math.max(fw/iw,fh/ih);
  const position=(fraction,scaled,frame,alignment)=>{
    const overflow=scaled-frame;
    if(overflow<.001)return 50;
    const covered=Math.max(0,Math.min(overflow,fraction*scaled-alignment*frame));
    return Math.round(covered/overflow*100000)/1000;
  };
  return `${position(focus.x,iw*scale,fw,.5)}% ${position(focus.y,ih*scale,fh,1/3)}%`;
}
