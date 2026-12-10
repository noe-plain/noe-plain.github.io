import { TYPES, MAX_SLIDES, MAX_PER_SHOW, MAX_PHOTOS, MAX_FILE_BYTES, uid, colourValue, contrastText, secondsValue, newSlide, normalizeProject, movement, wrapPhoto, validCue, cuesForRun, photoKey, localDay } from './model.mjs?v=20261210-accent';
import { openStorage, read, save } from './storage.mjs';
import { createCalendar } from './calendar.mjs';

const $ = id => document.getElementById(id);
const make = (tag,text = '',className = '') => {
  const e = document.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e;
};
const action = (text,fn,label) => { const b = make('button',text); b.type='button'; if (label) b.setAttribute('aria-label',label); b.addEventListener('click',fn); return b; };
const assets = new Map(), pending = new Map(), deletions = new Set();
const photoIds = () => new Set(project.slides.flatMap(slide => slide.photos));
let project = normalizeProject(), selected = 0, previewPhoto = 0, db, ready = false, busy = false;
let removed = null, saving = null, saveAgain = false, saveTimer;
let player = null, photoTimer, cueTimer, controlTimer, openedProject = null;
const current = () => project.slides[selected];
const notice = text => { $('notice').textContent = text; };
const status = text => { $('save-status').textContent = text; };
const viewer = $('viewer'), fullBody=viewer.querySelector('.view-body'), openDialog=$('open-dialog');
fullBody.tabIndex=-1;
function addAsset(id,record) {
  assets.set(id,{name:typeof record.name==='string'?record.name:'Bild', blob:record.blob, src:URL.createObjectURL(record.blob)});
}
function queueDrop(ids) {
  const retained = photoIds();
  for (const id of ids) if (!retained.has(id)) {
    const entry = assets.get(id);
    if (entry) URL.revokeObjectURL(entry.src);
    assets.delete(id); pending.delete(id); deletions.add(id);
  }
}
function flush() {
  clearTimeout(saveTimer);
  if (!db) { status('Lokales Speichern nicht verfügbar.'); return Promise.resolve(); }
  if (saving) { saveAgain = true; return saving; }
  const add = [...pending], remove = [...deletions], snapshot = structuredClone(project);
  saving = save(db,snapshot,{add,remove}).then(() => {
    for (const [id,record] of add) if (pending.get(id) === record) pending.delete(id);
    for (const id of remove) deletions.delete(id);
    status('Auf diesem Gerät gespeichert');
  }).catch(() => status('Nicht gespeichert. Browser-Speicher prüfen.')).finally(() => {
    saving = null;
    if (saveAgain) { saveAgain = false; void flush(); }
  });
  return saving;
}
function changed(immediate = false) {
  clearTimeout(saveTimer);
  if (!db) { status('Änderungen bleiben nur in diesem Fenster.'); return; }
  status('Speichert …');
  if (immediate) void flush(); else saveTimer = setTimeout(flush,160);
}
function theme() {
  document.documentElement.style.setProperty('--theme',project.colour);
  document.documentElement.style.setProperty('--on-theme',contrastText(project.colour));
  $('theme-code').textContent = project.colour.toUpperCase();
}
function image(id) {
  const record = assets.get(id);
  if (!record) return null;
  const pic = make('img'); pic.src=record.src; pic.alt=record.name; pic.decoding='async'; pic.draggable=false;
  return pic;
}
function fitCopy(words, slide) {
  const split = slide.type==='split';
  const h = words.querySelector('h2'), p = words.querySelector('p');
  // Scale down only when text needs more room. Approximate first, then fit in the actual layout.
  let heading=split?4.7:6.3, body=split?2.55:3.1;
  for (let i=0;i<16;i++) {
    words.style.setProperty('--heading','calc(var(--unit) * '+heading+')'); words.style.setProperty('--copy','calc(var(--unit) * '+body+')');
    if (words.scrollHeight <= words.clientHeight+1 && h.scrollWidth <= h.clientWidth+1 && p.scrollWidth <= p.clientWidth+1) break;
    heading*=.92; body*=.92;
  }
}
const textResize = new ResizeObserver(entries => { for (const {target} of entries) if (target._slide) fitCopy(target,target._slide); });
function renderFace(host,slide,photoIndex,isPreview) {
  const prev = host.querySelector('.words'); if (prev) textResize.unobserve(prev);
  const face = make('div','','face'); face.dataset.type=slide.type; face.dataset.side=slide.side; face.style.setProperty('--fit',slide.fit);
  if (slide.type==='text'||slide.type==='split') {
    const words = make('div','','words'), heading = make('h2',slide.title || (isPreview && !slide.body ? 'Dein Titel' : '')), body=make('p',slide.body);
    heading.hidden=!heading.textContent; body.hidden=!body.textContent;
    const rule=make('div','','slide-rule');rule.setAttribute('aria-hidden','true');rule.hidden=heading.hidden&&body.hidden;
    words.append(heading,rule,body); words._slide=slide;
    face.append(words); textResize.observe(words);
  }
  if (slide.type!=='text') {
    const visual=make('div','','visual'), id=slide.photos[photoIndex]||slide.photos[0], pic=image(id);
    if (pic) visual.append(pic);
    else if (isPreview) visual.append(make('span',slide.type==='show'?'Bilder für die Diashow auswählen':'Bild auswählen','empty'));
    face.append(visual);
  }
  host.replaceChildren(face);
  const words=face.querySelector('.words'); if (words) fitCopy(words,slide);
}
function renderPreview() { renderFace($('preview'),current(),previewPhoto,true); }
function renderFilmstrip() {
  const children = project.slides.map((slide,i) => {
    const item = make('li'), b=action('',()=>select(i,true));
    b.dataset.index=i; b.setAttribute('aria-current',String(i===selected));
    const title=make('span','','slide-label'); title.append(make('span',slide.title.trim()||TYPES[slide.type]),make('small',slide.cue?'Mit Startzeit':slide.title.trim()?TYPES[slide.type]:''));
    b.append(make('span',String(i+1).padStart(2,'0')),title); item.append(b); return item;
  });
  $('slides').replaceChildren(...children);
  $('slide-position').textContent=`Folie ${selected+1} von ${project.slides.length}`;
  $('earlier').disabled=busy||selected===0; $('later').disabled=busy||selected===project.slides.length-1;
  $('remove').disabled=busy||project.slides.length<=1;
  for (const b of $('add-menu').querySelectorAll('button')) b.disabled=busy||!ready||project.slides.length>=MAX_SLIDES;
}
function renderPhotos() {
  const slide=current();
  $('photo-list').replaceChildren(...slide.photos.map((id,i)=>{
    const tile=make('div','','photo-tile');
    const preview=action('',()=>{previewPhoto=i;renderPhotos();renderPreview();$('photo-list').children[i]?.querySelector('button')?.focus();},`Bild ${i+1} anzeigen`);
    const pic=image(id); if (pic) {pic.loading='lazy'; preview.append(pic);}
    preview.setAttribute('aria-pressed',String(previewPhoto===i));
    const buttons=make('div','','photo-actions-small');
    if (slide.type==='show') {
      const left=action('←',()=>movePhoto(i,i-1),`Bild ${i+1} nach vorne`),right=action('→',()=>movePhoto(i,i+1),`Bild ${i+1} nach hinten`);
      left.disabled=busy||i===0;right.disabled=busy||i===slide.photos.length-1;buttons.append(left,right);
    }
    const discard=action('×',()=>{slide.photos.splice(i,1);queueDrop([id]);previewPhoto=Math.min(previewPhoto,Math.max(0,slide.photos.length-1));renderPhotos();renderPreview();changed(true);$('pick-files').focus();},`Bild ${i+1} entfernen`);
    discard.disabled=busy; buttons.append(discard);tile.append(preview,buttons);return tile;
  }));
}
function renderEditor() {
  const slide=current(), show=slide.type==='show', split=slide.type==='split';
  $('editor-type').textContent=TYPES[slide.type]+' bearbeiten';
  $('text-fields').hidden=slide.type!=='text'&&!split; $('photo-fields').hidden=slide.type==='text';
  $('seconds-field').hidden=!show; $('side-field').hidden=!split;
  $('title').value=slide.title; $('body').value=slide.body;
  const [date='',time='']=slide.cue.split('T');
  $('cue-date').value=date;$('cue-time').value=time;
  $('cue-enabled').checked=!!slide.cue;$('cue-fields').hidden=!slide.cue;
  renderCueNote();
  $('side').value=slide.side; $('fit').value=slide.fit; $('seconds').value=slide.seconds;
  $('files').multiple=show; $('pick-files').textContent=show?'Bilder hinzufügen':slide.photos.length?'Bild ersetzen':'Bild auswählen';
  $('pick-files').disabled=busy; $('undo-box').hidden=!removed; $('undo').disabled=busy;
  renderPhotos(); renderPreview();
}
function select(index,focus=false) {
  if (busy) return;
  selected=index; previewPhoto=0; notice(''); renderFilmstrip(); renderEditor();
  if (focus) $('slides').querySelector(`[data-index="${index}"]`)?.focus();
}
function moveSlide(delta) {
  const to=selected+delta; project.slides=movement(project.slides,selected,to); select(to,true); changed(true);
}
function movePhoto(from,to) {
  const slide=current(); slide.photos=movement(slide.photos,from,to);previewPhoto=to;renderPhotos();renderPreview();changed(true);
  $('photo-list').children[to]?.querySelector('button')?.focus();
}
function deleteSlide() {
  if (project.slides.length<2 || busy) return;
  if (removed) queueDrop(removed.slide.photos);
  removed={index:selected,slide:project.slides.splice(selected,1)[0]};
  select(Math.min(selected,project.slides.length-1)); changed(true); $('undo').focus();
}
async function decodePhoto(file) {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || !file.size || file.size>MAX_FILE_BYTES) throw new Error('Format oder Dateigrösse nicht unterstützt');
  const url=URL.createObjectURL(file);
  try {
    const pic=new Image();pic.src=url;await pic.decode();
    if (!pic.naturalWidth || pic.naturalWidth * pic.naturalHeight > 60_000_000) throw new Error('Bild zu gross');
    const scale=Math.min(1,2160/Math.max(pic.naturalWidth,pic.naturalHeight)), canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(pic.naturalWidth*scale));canvas.height=Math.max(1,Math.round(pic.naturalHeight*scale));
    canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.84));
    if (!blob) throw new Error('Bild nicht lesbar');
    return {name:file.name.slice(0,160),blob};
  } finally { URL.revokeObjectURL(url); }
}
async function importPhotos(files) {
  if (!files.length || busy || !ready) return;
  const slide=current(), show=slide.type==='show';
  const room=show?MAX_PER_SHOW-slide.photos.length:1;
  if (room<=0) {notice('Bildlimit erreicht. Entferne zuerst ein Bild.');return;}
  setBusy(true);
  const added=[], errors=[];
  const common=new Set(project.slides.filter(other=>show||other!==slide).flatMap(other=>other.photos));
  let skipped=0, atLimit=false;
  for (const file of files.slice(0,room)) {
    notice(`Bereite ${file.name} vor …`);
    try {
      const record=await decodePhoto(file), id=await photoKey(record.blob);
      if(added.includes(id)||show&&slide.photos.includes(id)){skipped++;continue;}
      if(!common.has(id)&&common.size>=MAX_PHOTOS){atLimit=true;continue;}
      common.add(id);if(!assets.has(id)){pending.set(id,record);addAsset(id,record);}
      added.push(id);
    } catch {errors.push(file.name);}
  }
  if (added.length) {
    const old=show?[]:slide.photos;
    slide.photos=show?[...slide.photos,...added]:added;queueDrop(old);
    previewPhoto=show?slide.photos.length-added.length:0;changed(true);
  }
  setBusy(false);renderEditor();
  notice([(files.length>room||atLimit)&&'Das Bildlimit wurde erreicht.',skipped>0&&'Identische Bilder sind bereits auf dieser Folie.',errors.length&&`Nicht lesbar oder nicht unterstützt: ${errors.slice(0,3).join(', ')}${errors.length>3?` und ${errors.length-3} weitere`:''}.`].filter(Boolean).join(' ')||'');
}

function syncPhotoTimer() {
  clearInterval(photoTimer);
  if (!player) return;
  const slide=project.slides[player.index];
  if (!player.waiting && !player.paused && slide.type==='show' && slide.photos.length>1) {
    photoTimer=setInterval(()=>{ if (!player) return; player.photo=wrapPhoto(player.photo+1,slide.photos.length);renderShow(); },slide.seconds*1000);
  }
}
function renderShow() {
  if (!player) return;
  if (player.waiting) {
    const standby = make('div','','face');
    const time = new Date(player.cues.find(cue=>cue.index===0).due);
    $('projection').replaceChildren(standby);
    $('show-position').textContent='Start um '+new Intl.DateTimeFormat('de-CH',{hour:'2-digit',minute:'2-digit'}).format(time);
    $('previous').disabled=true;$('next').disabled=false;$('pause').hidden=true;
    return;
  }
  const slide=project.slides[player.index], multiple=slide.type==='show'&&slide.photos.length>1;
  renderFace($('projection'),slide,player.photo,false);
  $('show-position').textContent=`Folie ${player.index+1} / ${project.slides.length}`+(multiple?` – Bild ${player.photo+1} / ${slide.photos.length}`:'');
  $('previous').disabled=player.index===0&&player.photo===0;
  $('next').disabled=player.index===project.slides.length-1&&(!multiple||player.photo===slide.photos.length-1);
  $('pause').hidden=!multiple;
  $('pause').textContent=player.paused?'Bilder fortsetzen':'Bilder pausieren';
}
function scheduleCue() {
  clearTimeout(cueTimer);
  if (!player) return;
  const next=player.cues.find(cue=>cue.index>player.index || player.waiting && cue.index===0);
  if (!next) return;
  cueTimer=setTimeout(applyCues,Math.max(0,Math.min(86_400_000,next.due-Date.now())));
}
function applyCues() {
  if (!player) return;
  const now=Date.now(), due=player.cues.filter(cue=>cue.due<=now&&(cue.index>player.index || player.waiting && cue.index===0));
  player.cues=player.cues.filter(cue=>cue.due>now);
  if (due.length) showSlide(Math.max(...due.map(cue=>cue.index)));
  else scheduleCue();
}
function showSlide(index) {
  if (!player || index<0 || index>=project.slides.length) return;
  player.index=index;player.photo=0;player.paused=false;player.waiting=false;
  player.cues=player.cues.filter(cue=>cue.index>index);
  renderShow();syncPhotoTimer();scheduleCue();
}
function navigate(delta,photosFirst=true) {
  if (!player) return;
  if (player.waiting) {if (delta>0) showSlide(0);return;}
  const slide=project.slides[player.index], nextPhoto=player.photo+delta;
  if (photosFirst && slide.type==='show' && nextPhoto>=0 && nextPhoto<slide.photos.length) {
    player.photo=nextPhoto;renderShow();syncPhotoTimer();return;
  }
  const previous=player.index;
  showSlide(player.index+delta);
  if (photosFirst && delta<0 && player.index!==previous) {
    const prior=project.slides[player.index];
    if (prior.type==='show' && prior.photos.length) { player.photo=prior.photos.length-1;renderShow();syncPhotoTimer(); }
  }
}
function peekControls() {
  viewer.classList.add('show-controls');clearTimeout(controlTimer);
  controlTimer=setTimeout(()=>viewer.classList.remove('show-controls'),1600);
}
function start() {
  if (!ready || busy || viewer.open) return;
  player={index:0,photo:0,paused:false,cues:cuesForRun(project.slides)};
  player.waiting=player.cues.some(cue=>cue.index===0);
  viewer.showModal();viewer.tabIndex=-1;viewer.focus();renderShow();syncPhotoTimer();scheduleCue();
}
function togglePhotoPause() {
  if (!player || player.waiting || project.slides[player.index].type!=='show') return;
  player.paused=!player.paused;renderShow();syncPhotoTimer();
}
async function fullscreen() {
  try {
    if (document.fullscreenElement===fullBody) await document.exitFullscreen();
    else await fullBody.requestFullscreen({navigationUI:'hide'});
    fullBody.focus();
  } catch { $('full').textContent='Vollbild nicht verfügbar'; }
}
function end() {
  if (document.fullscreenElement===fullBody) document.exitFullscreen().catch(()=>{});
  viewer.close();
}
viewer.addEventListener('close',()=>{
  textResize.disconnect();
  const previewWords=$('preview').querySelector('.words'); if (previewWords) textResize.observe(previewWords);
  player=null;clearInterval(photoTimer);clearTimeout(cueTimer);clearTimeout(controlTimer);
  viewer.classList.remove('show-controls');$('projection').replaceChildren();$('present').focus();
});
viewer.addEventListener('pointermove',peekControls);
viewer.addEventListener('pointerdown',peekControls);
viewer.addEventListener('keydown',event=>{
  if (!player || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.key===' ' && event.target.closest('button')) return;
  const mapped={ArrowLeft:()=>navigate(-1),ArrowRight:()=>navigate(1),ArrowUp:()=>navigate(-1,false),ArrowDown:()=>navigate(1,false),
    ' ':()=>navigate(1),Home:()=>showSlide(0),End:()=>showSlide(project.slides.length-1),f:fullscreen,p:togglePhotoPause};
  const key=Object.hasOwn(mapped,event.key)?event.key:event.key.toLowerCase();
  if (Object.hasOwn(mapped,key)) {
    event.preventDefault();mapped[key]();
  }
});
document.addEventListener('fullscreenchange',()=>{ $('full').textContent=document.fullscreenElement===fullBody?'Vollbild verlassen':'Vollbild'; });
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && ready && (pending.size||deletions.size||saveTimer)) void flush();
  if (!document.hidden && player) applyCues();
});
addEventListener('pagehide',()=>{ if (ready && (pending.size||deletions.size||saveTimer)) void flush(); });
$('present').addEventListener('click',start);
$('previous').addEventListener('click',()=>navigate(-1));$('next').addEventListener('click',()=>navigate(1));
$('pause').addEventListener('click',togglePhotoPause);$('full').addEventListener('click',fullscreen);$('stop').addEventListener('click',end);
$('project-name').addEventListener('input',()=>{project.name=$('project-name').value;changed();});
$('theme').addEventListener('input',()=>{project.colour=colourValue($('theme').value);theme();changed();});
$('earlier').addEventListener('click',()=>moveSlide(-1));$('later').addEventListener('click',()=>moveSlide(1));$('remove').addEventListener('click',deleteSlide);
$('undo').addEventListener('click',()=>{
  if (!removed || busy || project.slides.length>=MAX_SLIDES) return;
  if (photoIds().size+removed.slide.photos.length>MAX_PHOTOS) {notice('Zum Wiederherstellen zuerst andere Bilder entfernen.');return;}
  const {index,slide}=removed;removed=null;project.slides.splice(index,0,slide);select(index,true);changed(true);
});
for (const button of $('add-menu').querySelectorAll('[data-add]')) button.addEventListener('click',()=>{
  if (busy||!ready||project.slides.length>=MAX_SLIDES) return;
  project.slides.splice(selected+1,0,newSlide(button.dataset.add));select(selected+1);changed(true);
  $(button.dataset.add==='text'||button.dataset.add==='split'?'title':'pick-files').focus();
});
for (const id of ['title','body']) $(id).addEventListener('input',()=>{current()[id]=$(id).value;renderFilmstrip();renderPreview();changed();});
$('fit').addEventListener('change',()=>{current().fit=$('fit').value;renderPreview();changed(true);});
$('side').addEventListener('change',()=>{current().side=$('side').value;renderPreview();changed(true);});
$('seconds').addEventListener('change',()=>{$('seconds').value=current().seconds=secondsValue($('seconds').value);changed(true);});
function renderCueNote() {
  const slide=current(),date=$('cue-date').value,time=$('cue-time').value;
  const past=slide.cue&&new Date(slide.cue).getTime()<Date.now();
  $('picked-date').textContent=date?new Intl.DateTimeFormat('de-CH',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(date+'T12:00')):'Datum wählen';
  $('cue-note').textContent=past?'Der Zeitpunkt ist vorbei. Die Folie bleibt manuell erreichbar.':
    date&&time&&!slide.cue?'Diese Zeit gibt es an diesem Datum nicht. Bitte wähle eine andere Uhrzeit.':
    slide.cue?'Die Folie startet zu dieser Zeit. Du kannst vorher mit → weitergehen.':'Wähle Datum und Uhrzeit für den automatischen Start.';
  for (const [id,offset] of [['cue-today',0],['cue-tomorrow',1]]) $(id).setAttribute('aria-pressed',String(date===localDay(offset)));
}
function updateCue() {
  const date=$('cue-date').value,time=$('cue-time').value;
  current().cue=validCue(date+'T'+time);
  renderCueNote();renderFilmstrip();changed(true);
}
$('cue-enabled').addEventListener('change',()=>{
  const enabled=$('cue-enabled').checked;$('cue-fields').hidden=!enabled;
  if (enabled) {
    if (!$('cue-date').value) $('cue-date').value=localDay();
    renderCueNote();$('cue-time').focus();
  } else { $('cue-date').value='';$('cue-time').value='';updateCue(); }
});
$('cue-time').addEventListener('change',updateCue);
createCalendar({
  dialog:$('date-dialog'), opener:$('pick-date'), getDate:()=>$('cue-date').value,
  onPick:value=>{$('cue-date').value=value;updateCue();}
});
for (const [id,offset] of [['cue-today',0],['cue-tomorrow',1]]) $(id).addEventListener('click',()=>{$('cue-date').value=localDay(offset);updateCue();});
$('pick-files').addEventListener('click',()=>$('files').click());
$('files').addEventListener('change',()=>{const selectedFiles=[...$('files').files];$('files').value='';void importPhotos(selectedFiles);});
async function initialize() {
  try {
    db=await openStorage();db.onversionchange=()=>{db.close();db=null;status('Speicherverbindung geschlossen.');};
    project=normalizeProject(await read(db,'project','active'));
    for (const id of photoIds()) {
      const record=await read(db,'photos',id);
      if (record?.blob instanceof Blob) addAsset(id,record);
    }
    for (const slide of project.slides) slide.photos=slide.photos.filter(id=>assets.has(id));
    status('Speichert auf diesem Gerät');
  } catch { db=null;status('Lokales Speichern nicht verfügbar.'); }
  ready=true; $('project-name').value=project.name;$('theme').value=project.colour;
  setBusy(false);$('full').hidden=!document.fullscreenEnabled;
  theme();renderFilmstrip();renderEditor();
}
function setBusy(value) {
  busy=value;
  for(const id of ['project-name','theme','present','open-file','save-file','pick-files','cue-enabled']) $(id).disabled=value||!ready;
  $('editor').inert=$('timing').inert=value||!ready;
  renderFilmstrip();
}
function prepareDownload(blob,name) {
  const link=make('a'),url=URL.createObjectURL(blob);
  link.href=url;link.download=name;link.hidden=true;document.body.append(link);
  link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10_000);
}
async function saveToFile() {
  if(busy||!ready)return;
  setBusy(true);notice('Präsentationsdatei wird erstellt …');
  try {
    const {packPresentation,filename}=await import('./archive.mjs');
    const blob=await packPresentation(structuredClone(project),assets);
    const name=filename(project.name);
    prepareDownload(blob,name);notice(name+' wurde zum Download bereitgestellt.');
  } catch { notice('Datei konnte nicht erstellt werden. Höchstens 200 MB sind möglich.'); }
  finally {setBusy(false);}
}
async function inspectFile(file) {
  if(!file||busy||!ready)return;
  setBusy(true);notice('Präsentationsdatei wird geprüft …');
  try {
    const {loadPresentation}=await import('./archive.mjs');
    openedProject=await loadPresentation(file);
    const slides=openedProject.project.slides.length, photos=openedProject.photos.size;
    $('open-description').textContent=`«${openedProject.project.name}» – ${slides} ${slides===1?'Folie':'Folien'}, ${photos} ${photos===1?'Bild':'Bilder'}.`;
    notice('');openDialog.showModal();
  } catch { openedProject=null;notice('Diese .pre-Datei konnte nicht gelesen werden. Dein Entwurf bleibt unverändert.'); }
  finally {setBusy(false);}
}
async function replaceProject() {
  if(!openedProject||busy)return;
  const {project:next,photos}=openedProject;
  setBusy(true);$('open-confirm').disabled=$('open-cancel').disabled=true;
  try {
    clearTimeout(saveTimer);saveAgain=false;
    while(saving) await saving;
    if(db)await save(db,next,{add:[...photos],remove:[...new Set([...assets.keys(),...deletions])].filter(id=>!photos.has(id))});
    for(const item of assets.values()) URL.revokeObjectURL(item.src);
    assets.clear(); pending.clear();deletions.clear();removed=null;
    for(const [id,record] of photos) addAsset(id,record);
    project=next;selected=previewPhoto=0;openedProject=null;
    $('project-name').value=project.name;$('theme').value=project.colour;theme();renderEditor();
    status(db?'Auf diesem Gerät gespeichert':'Änderungen bleiben nur in diesem Fenster.');
    openDialog.close();notice('Präsentation geöffnet.');
  } catch { $('open-description').textContent='Nicht genügend Speicher verfügbar. Dein aktueller Entwurf bleibt unverändert.'; }
  finally {setBusy(false);$('open-confirm').disabled=$('open-cancel').disabled=false;if(!openDialog.open)$('open-file').focus();}
}
$('save-file').addEventListener('click',saveToFile);
$('open-file').addEventListener('click',()=>$('project-file').click());
$('project-file').addEventListener('change',()=>{const [file]=$('project-file').files;$('project-file').value='';void inspectFile(file);});
$('open-confirm').addEventListener('click',replaceProject);
$('open-cancel').addEventListener('click',()=>openDialog.close());
openDialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
openDialog.addEventListener('close',()=>{openedProject=null;$('open-file').focus();});

void initialize();
