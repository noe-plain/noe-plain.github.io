import { inspectPhotoHeader, decodePhotoWithTimeout } from './image-header.mjs?v=20261227-shared';
import { MAX_PREPARED_PHOTO_BYTES, MAX_PHOTO_NAME, MAX_PROJECT_MEDIA_BYTES, mediaFits } from './limits.mjs';
import { TYPES, TRANSITIONS, transitionValue, MAX_SLIDES, MAX_PER_SHOW, MAX_PHOTOS, MAX_FILE_BYTES, MAX_PIXELS, uid, colourValue, contrastText, secondsValue, newSlide, normalizeProject, movement, wrapPhoto, validCue, cuesForRun, photoKey, localDay, photoDimensions, PHOTO_QUALITY, pointerTravelled, focalPoint } from './model.mjs?v=20261227-archive';
import { DraftConflict, openStorage, readDraft, save } from './storage.mjs?v=20261211-draft-revision';
import { createColourPicker, interfaceAccent } from './colour-picker.mjs?v=20261211-folienkontrast';
import { createTimePicker, canonicalTime } from './time-picker.mjs?v=20261211-zeigeruhr';
import { keepScreenAwake } from './wake-lock.mjs?v=20261211-wachhalten';
import { createCalendar } from './calendar.mjs';
import { createStageTransition } from './transitions.mjs';
import { createFrameRenderer } from './frame.mjs?v=20261211-uebergaenge';

const $ = id => document.getElementById(id);
const make = (tag,text = '',className = '') => {
  const e = document.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e;
};
const action = (text,fn,label) => { const b = make('button',text); b.type='button'; if (label) b.setAttribute('aria-label',label); b.addEventListener('click',fn); return b; };
const assets = new Map();
const photoIds = (deck = project) => new Set(deck.slides.flatMap(slide => slide.photos));
const assetBytes = ids => [...ids].reduce((sum,id)=>sum+(assets.get(id)?.blob.size??0),0);
const mediaLimitNotice = 'Die Präsentation ist zu gross für eine .pre-Datei. Verwende kleinere Bilder oder teile die Präsentation auf.';
let persistedIds = new Set(), revision = null, draftConflict = false;
const conflictHint = 'In einem anderen Tab wurde gespeichert. Sichere deine Änderungen hier als .pre, bevor du diesen Tab neu lädst.';
const past = [], future = [];
const HISTORY_LIMIT = 24, HISTORY_IMAGE_BUDGET = 96 * 1024 * 1024;
let editGroup = null;
let project = normalizeProject(), selected = 0, previewPhoto = 0, db, ready = false, busy = false;
let removed = null, removedPhoto = null, saving = null, saveAgain = false, saveTimer;
let player = null, photoTimer, cueTimer, operatorTimer, controlTimer, openedProject = null;
let audience=null, outputReady=false, outputFull=false, outputCanFullscreen=false, outputFullscreenTimer, connectionTimer, controlsAnchor=null,lastPointer=null,returnButton=null;
const current = () => project.slides[selected];
let operatorNextKey=null;
let outputSession=null, outputReadyTimer, firstFrameTimer, frameTimer, frameSequence=0, pendingFrame=null, lastFrameSignature='', firstFrameShown=false, outputFailure=false;
const OUTPUT_READY_TIMEOUT=8000, OUTPUT_FRAME_TIMEOUT=12000;
const notice = text => { $('notice').textContent = text; };
const status = text => { $('save-status').textContent = text; };
const viewer = $('viewer'), fullBody=viewer.querySelector('.view-body'), openDialog=$('open-dialog');
fullBody.tabIndex=-1;
const wakeScreen=keepScreenAwake(text=>{
  const note=$('viewer-wake-note');note.hidden=!text;note.textContent=text;
});
function addAsset(id,record) {
  assets.set(id,{name:typeof record.name==='string'?record.name:'Bild', blob:record.blob,
    thumbBlob:record.thumb, src:URL.createObjectURL(record.blob), thumb:record.thumb instanceof Blob?URL.createObjectURL(record.thumb):null});
}
function releaseAsset(asset){asset.released=true;URL.revokeObjectURL(asset.src);if(asset.thumb)URL.revokeObjectURL(asset.thumb);}

// History contains slide data and IDs, never copies of the images.
function capture() { return structuredClone({project,selected,previewPhoto,removed,removedPhoto}); }
function remember(group = null) {
  if (group && editGroup === group) return false;
  editGroup = group;
  past.push(capture());
  if (past.length > HISTORY_LIMIT) past.shift();
  future.length = 0;
  return true;
}
function includeRemoved(ids, slide, photo) {
  for (const id of slide?.slide.photos ?? []) ids.add(id);
  if (photo) ids.add(photo.id);
}
function pruneAssets() {
  const live = photoIds();
  includeRemoved(live,removed,removedPhoto);
  function retained() {
    const ids = new Set(live);
    for (const entry of [...past,...future]) {
      for (const id of photoIds(entry.project)) ids.add(id);
      includeRemoved(ids,entry.removed,entry.removedPhoto);
    }
    return ids;
  }
  let ids = retained();
  const extraBytes = () => {
    let bytes = 0;
    for (const id of ids) if (!live.has(id)) {
      const asset = assets.get(id);
      bytes += (asset?.blob.size ?? 0) + (asset?.thumbBlob?.size ?? 0);
    }
    return bytes;
  };
  while ((past.length || future.length) && extraBytes() > HISTORY_IMAGE_BUDGET) {
    if (past.length) past.shift(); else future.shift();
    ids = retained();
  }
  for (const [id,asset] of assets) if (!ids.has(id)) {
    releaseAsset(asset); assets.delete(id);
  }
}
function restoreHistory(redo) {
  const source = redo ? future : past, target = redo ? past : future;
  const currentState = capture(), key = JSON.stringify(currentState.project);
  let entry;
  // Native text Undo may already have removed the edit before focus left the field.
  while (source.length) {
    const candidate = source.pop();
    if (JSON.stringify(candidate.project) !== key) { entry = candidate; break; }
  }
  if (!entry) return;
  target.push(currentState);
  ({project,selected,previewPhoto,removed,removedPhoto} = entry);
  editGroup = null;
  $('project-name').value=project.name; $('theme').value=project.colour;
  theme(); renderFilmstrip(); renderEditor();
  if (document.activeElement === document.body) $('slides').querySelector('[aria-current=true]')?.focus({preventScroll:true});
  changed(true); notice(redo ? 'Änderung wiederholt.' : 'Änderung rückgängig gemacht.');
}
function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  if (!db) { status('Lokales Speichern nicht verfügbar.'); return Promise.resolve(); }
  if (draftConflict) { status(conflictHint); return Promise.resolve(); }
  if (saving) { saveAgain = true; return saving; }
  const ids = photoIds(), snapshot = structuredClone(project);
  const add = [...ids].filter(id => !persistedIds.has(id)).map(id => {
    const {name,blob,thumbBlob} = assets.get(id);
    return [id,{name,blob,thumb:thumbBlob}];
  });
  const remove = [...persistedIds].filter(id => !ids.has(id));
  saving = save(db,snapshot,{revision,add,remove}).then(nextRevision => {
    revision = nextRevision;
    persistedIds = ids;
    status('Auf diesem Gerät gespeichert');
  }).catch(error => {
    if (error instanceof DraftConflict) { draftConflict = true; status(conflictHint); }
    else status('Nicht gespeichert. Browser-Speicher prüfen.');
  }).finally(() => {
    saving = null;
    if (saveAgain) { saveAgain = false; void flush(); }
  });
  return saving;
}
function changed(immediate = false, collect = true) {
  if (collect) pruneAssets();
  clearTimeout(saveTimer); saveTimer = null;
  if (!db) { status('Änderungen bleiben nur in diesem Fenster.'); return; }
  if(draftConflict) { status(conflictHint); return; }
  status('Speichert …');
  if (immediate) void flush(); else saveTimer = setTimeout(flush,160);
}
function theme() {
  document.documentElement.style.setProperty('--theme',project.colour);
  document.documentElement.style.setProperty('--ui-theme',interfaceAccent(project.colour));
  document.documentElement.style.setProperty('--on-theme',contrastText(project.colour));
  $('theme-code').textContent = project.colour.toUpperCase();
  transitionInput.value=project.transition;
}
// A portable .pre stores the full images, not thumbnails. Generate the
// missing previews only near the visible grid, one decode at a time.
const thumbRecords=new WeakMap(), thumbQueue=new Set();
let generatingThumbnail=false;
const thumbObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(entry.isIntersecting&&entry.target.isConnected)thumbQueue.add(entry.target);
    else thumbQueue.delete(entry.target);
  }
  void drainThumbnails();
},{rootMargin:'80px'});
function forgetThumbnails(host){
  for(const pic of host.querySelectorAll('img')){
    thumbObserver.unobserve(pic);thumbQueue.delete(pic);
  }
}
async function createThumbnail(record){
  const source=new Image(),canvas=document.createElement('canvas');
  try{
    source.src=record.src;
    await decodePhotoWithTimeout(source,12000);
    if(record.released||!source.naturalWidth||!source.naturalHeight||
      source.naturalWidth*source.naturalHeight>MAX_PIXELS)return null;
    const scale=Math.min(1,480/source.naturalWidth,270/source.naturalHeight);
    canvas.width=Math.max(1,Math.round(source.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(source.naturalHeight*scale));
    canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
    return await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.80));
  }finally{
    source.removeAttribute('src');canvas.width=canvas.height=1;
  }
}
async function drainThumbnails(){
  if(generatingThumbnail)return;
  generatingThumbnail=true;
  try{
    while(thumbQueue.size){
      const pic=thumbQueue.values().next().value;
      thumbQueue.delete(pic);
      const record=thumbRecords.get(pic);
      if(!pic.isConnected||!record||record.released){thumbObserver.unobserve(pic);continue;}
      if(!record.thumb&&!record.thumbFailed){
        let blob;
        try{blob=await createThumbnail(record);}catch{}
        if(!record.released){
          if(blob){record.thumbBlob=blob;record.thumb=URL.createObjectURL(blob);}
          else record.thumbFailed=true;
        }
      }
      // The grid might have been replaced or the project closed during decoding.
      // Only the still-visible targets are populated; future requests reuse the cache.
      for(const target of [pic,...thumbQueue]){
        if(thumbRecords.get(target)!==record)continue;
        if(target.isConnected&&!record.released&&record.thumb)target.src=record.thumb;
        thumbObserver.unobserve(target);thumbQueue.delete(target);
      }
    }
  }finally{generatingThumbnail=false;}
}
function image(id,thumbnail=false) {
  const record = assets.get(id);
  if (!record) return null;
  const pic = make('img'); pic.alt=record.name; pic.decoding='async'; pic.draggable=false;
  if(!thumbnail)pic.src=record.src;
  else{
    pic.loading='lazy';
    if(record.thumb)pic.src=record.thumb;
    else if(!record.thumbFailed){thumbRecords.set(pic,record);thumbObserver.observe(pic);}
  }
  return pic;
}
const frames=createFrameRenderer(), motion=createStageTransition($('projection'));
const transitionInput=$('deck-transition');
for(const [value,title] of Object.entries(TRANSITIONS))transitionInput.add(new Option(title,value));
function renderFace(host,slide,photoIndex,isPreview) {
  const id=slide.photos[photoIndex]||slide.photos[0];
  frames.render(host,slide,slide.type==='text'?null:image(id),isPreview,slide.focus?.[id]);
}
function renderPreview() { renderFace($('preview'),current(),previewPhoto,true); }
function renderFilmstrip() {
  const children = project.slides.map((slide,i) => {
    const item=make('li','','slide-row'),b=action('',()=>select(i,true));
    item.dataset.order=i;item.draggable=!busy&&project.slides.length>1;
    b.dataset.index=i; b.setAttribute('aria-current',String(i===selected));
    const title=make('span','','slide-label'); title.append(make('span',slide.title.trim()||TYPES[slide.type]),make('small',slide.cue?'Mit Startzeit':slide.title.trim()?TYPES[slide.type]:''));
    b.append(make('span',String(i+1).padStart(2,'0')),title);
    const remove=action('',()=>deleteSlide(i),`Folie ${i+1} entfernen`);
    const svgNS='http://www.w3.org/2000/svg';
    const icon=document.createElementNS(svgNS,'svg'), stroke=document.createElementNS(svgNS,'path');
    icon.setAttribute('viewBox','0 0 16 16');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
    stroke.setAttribute('d','M4 4l8 8m0-8-8 8');icon.append(stroke);remove.append(icon);
    remove.className='slide-delete';remove.title='Folie entfernen';remove.hidden=project.slides.length<=1;
    remove.disabled=busy;
    item.append(b,remove);return item;
  });
  $('slides').replaceChildren(...children);
  $('slide-position').textContent=`Folie ${selected+1} von ${project.slides.length}`;
  $('earlier').disabled=busy||selected===0; $('later').disabled=busy||selected===project.slides.length-1;
  $('preview-prev').disabled=busy||!ready||selected===0;
  $('preview-next').disabled=busy||!ready||selected===project.slides.length-1;
  for (const b of $('add-menu').querySelectorAll('button')) b.disabled=busy||!ready||project.slides.length>=MAX_SLIDES;
}
function renderPhotos(){
  const slide=current(),show=slide.type==='show';
  forgetThumbnails($('photo-list'));
  $('photo-list').replaceChildren(...slide.photos.map((photoId,index)=>{
    const pic=image(photoId,true),tile=action('',()=>{
      const previouslySelected=$('photo-list').children[previewPhoto];
      if(previouslySelected){previouslySelected.setAttribute('aria-pressed','false');previouslySelected.tabIndex=-1;}
      tile.setAttribute('aria-pressed','true');tile.tabIndex=0;
      previewPhoto=index;renderPhotoSelection();renderPreview();focusPhoto(index);
    },`Bild ${index+1} anzeigen`);
    tile.className='photo-tile';tile.dataset.order=index;tile.draggable=show&&!busy&&slide.photos.length>1;
    tile.setAttribute('aria-pressed',String(previewPhoto===index));tile.tabIndex=previewPhoto===index?0:-1;
    tile.title=assets.get(photoId)?.name||'Bild';
    if(pic){pic.alt='';pic.loading='lazy';pic.draggable=false;tile.append(pic);}
    tile.append(make('span',String(index+1),'photo-number'));
    return tile;
  }));
  renderPhotoSelection();
}
$('photo-list').addEventListener('keydown',event=>{
  const tile=event.target.closest('button.photo-tile'),grid=event.currentTarget;
  if(!tile||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const i=Number(tile.dataset.order),end=grid.childElementCount-1;
  const next={ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-columns,ArrowDown:i+columns,Home:0,End:end};
  if(!Object.hasOwn(next,event.key))return;
  event.preventDefault();
  const index=Math.max(0,Math.min(end,next[event.key]));
  if(index!==i)grid.children[index].click();
});
function renderPhotoSelection(){
  const slide=current(),show=slide.type==='show',id=slide.photos[previewPhoto],record=assets.get(id);
  $('pick-library').disabled=busy||!availableMedia(slide).length||show&&slide.photos.length>=MAX_PER_SHOW;
  $('photo-list').hidden=!show||!slide.photos.length;
  $('photo-selection').hidden=!record||!show;
  $('photo-settings').hidden=!record;
  $('photo-selected-label').textContent=show?'Ausgewähltes Bild':'Datei';
  $('photo-current').textContent=record?(show?`Bild ${previewPhoto+1} von ${slide.photos.length} – ${record.name}`:record.name):'';
  $('photo-current').title=record?.name||'';
  $('photo-current').hidden=!record;
  $('photo-order').hidden=!show||slide.photos.length<2;
  $('photo-earlier').disabled=busy||previewPhoto===0;
  $('photo-later').disabled=busy||previewPhoto>=slide.photos.length-1;
  $('photo-remove').hidden=!record;
  $('photo-remove').disabled=busy||!record;
  $('photo-focus').hidden=slide.fit!=='cover';$('photo-focus').disabled=busy||!record;
  $('photo-undo-box').hidden=removedPhoto?.slideId!==slide.id;
  $('photo-hint').textContent=!slide.photos.length?(show?'Bilder lassen sich gesammelt hinzufügen.':''):'';
}
function focusPhoto(index){
  if($('photo-list').hidden){$('pick-files').focus();return;}
  const tile=$('photo-list').children[index];
  tile?.focus({preventScroll:true});tile?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function removePhoto(){
  const slide=current(),id=slide.photos[previewPhoto];
  if(!id||busy)return;
  remember();
  removedPhoto={slideId:slide.id,id,index:previewPhoto,focus:slide.focus?.[id]};slide.photos.splice(previewPhoto,1);
  if(slide.focus)delete slide.focus[id];
  previewPhoto=Math.min(previewPhoto,Math.max(0,slide.photos.length-1));
  renderEditor();changed(true);$('photo-undo').focus();
}
function positionPhotoActions(show){
  const place=(id,slot)=>{
    const control=$(id),target=$(slot);
    if(control.parentElement!==target)target.append(control);
  };
  place('photo-current',show?'photo-selected-title':'photo-library-title');
  place('photo-remove',show?'photo-selected-tools':'photo-file-actions');
  const tools=$('photo-selected-tools');
  if(show){
    if($('photo-focus').parentElement!==tools)tools.prepend($('photo-focus'));
  }else place('photo-focus','photo-crop-actions');
  $('photo-settings').classList.toggle('single-photo',!show);
}
function renderEditor() {
  const slide=current(), show=slide.type==='show', split=slide.type==='split';
  positionPhotoActions(show);
  $('editor-type').textContent=TYPES[slide.type]+' bearbeiten';
  $('text-fields').hidden=slide.type!=='text'&&!split; $('photo-fields').hidden=slide.type==='text';
  $('seconds-field').hidden=!show; $('side-field').hidden=!split;
  $('title').value=slide.title; $('body').value=slide.body; $('slide-notes').value=slide.notes;
  const [date='',time='']=slide.cue.split('T');
  $('cue-time').removeAttribute('aria-invalid');
  $('cue-date').value=date;$('cue-time').value=time;
  $('cue-enabled').checked=!!slide.cue;$('cue-fields').hidden=!slide.cue;
  renderCueNote();
  $('side').value=slide.side; $('fit').value=slide.fit; $('seconds').value=slide.seconds;
  $('files').multiple=show; $('photo-library-label').textContent=show?'Bilder':'Bild';
  $('pick-files-label').textContent=show?'Bilder hinzufügen':slide.photos.length?'Bild ersetzen':'Bild auswählen';
  $('pick-files').disabled=busy; $('undo-box').hidden=!removed; $('undo').disabled=busy;
  renderPhotos(); renderPreview();
}
function select(index,focus=false) {
  if (busy) return;
  editGroup=null; selected=index; previewPhoto=0; notice(''); renderFilmstrip(); renderEditor();
  if (focus) $('slides').querySelector(`[data-index="${index}"]`)?.focus();
}
function moveSlide(from,to){
  if(busy||!project.slides[from]||!project.slides[to]||from===to)return;
  remember();
  const selectedId=current().id;
  project.slides=movement(project.slides,from,to);
  selected=project.slides.findIndex(slide=>slide.id===selectedId);
  renderFilmstrip();renderEditor();changed(true);
  $('slides').querySelector(`[data-index="${to}"]`)?.focus({preventScroll:true});
}
function movePhoto(from,to) {
  const slide=current();
  if(busy||slide.type!=='show'||!slide.photos[from]||!slide.photos[to]||from===to)return;
  remember();
  const selectedId=slide.photos[from];
  slide.photos=movement(slide.photos,from,to);previewPhoto=slide.photos.indexOf(selectedId);
  renderPhotos();renderPreview();changed(true);focusPhoto(previewPhoto);
}
function deleteSlide(index=selected) {
  if (project.slides.length<2 || busy || !project.slides[index]) return;
  remember();
  const selectedId=current().id;
  removed={index,slide:project.slides.splice(index,1)[0]};
  const next=project.slides.findIndex(slide=>slide.id===selectedId);
  select(next<0?Math.min(index,project.slides.length-1):next);
  changed(true);$('undo').focus();
}
function bindReorder(container,move){
  let from=null,target=null;
  const row=event=>event.target instanceof Element?event.target.closest('[data-order]'):null;
  function clear(){if(target)delete target.dataset.dropSide;target=null;from=null;}
  container.addEventListener('dragstart',event=>{
    const item=row(event);
    if(!item?.draggable||busy){event.preventDefault();return;}
    from=+item.dataset.order;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(from));
  });
  container.addEventListener('dragover',event=>{
    const item=row(event);if(from===null||!item)return;
    event.preventDefault();
    if(target!==item){if(target)delete target.dataset.dropSide;target=item;}
    const index=+item.dataset.order;
    if(index!==from)item.dataset.dropSide=index>from?'after':'before';
  });
  container.addEventListener('drop',event=>{
    const item=row(event);if(from===null||!item){clear();return;}
    event.preventDefault();const index=+item.dataset.order,previous=from;clear();move(previous,index);
  });
  container.addEventListener('dragend',clear);
}
async function decodePhoto(file) {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || !file.size || file.size>MAX_FILE_BYTES) throw new Error('Format oder Dateigrösse nicht unterstützt');
  await inspectPhotoHeader(file);
  const url=URL.createObjectURL(file),pic=new Image();let canvas;
  try {
    pic.src=url;await decodePhotoWithTimeout(pic);
    if (!pic.naturalWidth || pic.naturalWidth * pic.naturalHeight > MAX_PIXELS) throw new Error('Bild zu gross');
    canvas=document.createElement('canvas');
    const {width,height}=photoDimensions(pic.naturalWidth,pic.naturalHeight);canvas.width=width;canvas.height=height;
    canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',PHOTO_QUALITY));
    if (!blob) throw new Error('Bild nicht lesbar');
    if (blob.size>MAX_PREPARED_PHOTO_BYTES) throw new DOMException('Bilddatei zu gross','PreparedPhotoTooLarge');
    const mini=Math.min(1,480/pic.naturalWidth,270/pic.naturalHeight);
    canvas.width=Math.max(1,Math.round(pic.naturalWidth*mini));canvas.height=Math.max(1,Math.round(pic.naturalHeight*mini));
    canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);
    const thumb=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.80));
    return {name:file.name.slice(0,MAX_PHOTO_NAME),blob,thumb};
  } finally { pic.removeAttribute('src');if(canvas)canvas.width=canvas.height=1;URL.revokeObjectURL(url); }
}
async function importPhotos(files) {
  if (!files.length || busy || !ready) return;
  const slide=current(), show=slide.type==='show';
  const room=show?MAX_PER_SHOW-slide.photos.length:1;
  if (room<=0) {notice('Bildlimit erreicht. Entferne zuerst ein Bild.');return;}
  setBusy(true);
  const added=[], errors=[], seen=new Set(show?slide.photos:[]);
  const batch=files.slice(0,show?MAX_PER_SHOW*2:1);
  const common=new Set(project.slides.filter(other=>show||other!==slide).flatMap(other=>other.photos));
  let skipped=0, atLimit=false, atByteLimit=false, oversized=[], mediaBytes=assetBytes(common);
  for (const [index,file] of batch.entries()) {
    if(added.length>=room){atLimit=true;break;}
    notice(`Bild ${index+1} von ${batch.length} wird vorbereitet …`);
    try {
      const record=await decodePhoto(file), id=await photoKey(record.blob);
      if(seen.has(id)){skipped++;continue;}
      if(!common.has(id)&&common.size>=MAX_PHOTOS){atLimit=true;continue;}
      if(!common.has(id)){
        if(!mediaFits(mediaBytes,record.blob.size)){atByteLimit=true;continue;}
        mediaBytes+=record.blob.size;
      }
      seen.add(id);common.add(id);if(!assets.has(id))addAsset(id,record);
      added.push(id);
    } catch(error) {if(error?.name==='PreparedPhotoTooLarge')oversized.push(file.name);else errors.push(file.name);}
  }
  if (added.length) {
    remember();
    const old=show?[]:slide.photos;
    slide.photos=show?[...slide.photos,...added]:added;
    if(slide.focus)for(const id of old){if(!slide.photos.includes(id))delete slide.focus[id];}
    previewPhoto=show?slide.photos.length-added.length:0;changed(true);
  }
  setBusy(false);renderEditor();
  notice([atByteLimit&&mediaLimitNotice,oversized.length&&`Bild nach Aufbereitung grösser als 20 MB: ${oversized.slice(0,3).join(', ')}. Bitte verkleinern.`,(files.length>room||atLimit)&&`Bildlimit erreicht: maximal ${MAX_PER_SHOW} pro Diashow und ${MAX_PHOTOS} unterschiedliche Bilder pro Präsentation.`,skipped>0&&'Identische Bilder sind bereits auf dieser Folie.',errors.length&&`Nicht lesbar oder nicht unterstützt: ${errors.slice(0,3).join(', ')}${errors.length>3?` und ${errors.length-3} weitere`:''}.`].filter(Boolean).join(' ')||'');
}

// Registry entries are shared by ID. Only images still used in this project are offered.
function availableMedia(slide) {
  const onSlide=new Set(slide.photos);
  return [...photoIds()].filter(id=>!onSlide.has(id)&&assets.has(id));
}
const mediaDialog=$('media-dialog'), mediaSearch=$('media-search');
const mediaSelected=new Set();
let mediaAnchor=null;
function mediaState(visibleCount){
  const count=mediaSelected.size;
  $('media-apply').disabled=!count;
  $('media-apply').textContent=count>1?`${count} Bilder einfügen`:'Bild einfügen';
  $('media-status').textContent=visibleCount===0?'Keine passenden Bilder.':count?`${count} ausgewählt.`:'';
}
function renderMedia(){
  const slide=current(),multi=slide.type==='show';
  const room=multi?MAX_PER_SHOW-slide.photos.length:1;
  const query=mediaSearch.value.trim().toLocaleLowerCase('de-CH');
  const ids=availableMedia(slide).filter(id=>assets.get(id).name.toLocaleLowerCase('de-CH').includes(query));
  const list=$('media-results');
  $('media-shortcuts').hidden=!multi;
  forgetThumbnails(list);
  list.replaceChildren(...ids.map((id,index)=>{
    const name=assets.get(id).name;
    const tile=action('',event=>{
      const anchor=ids.indexOf(mediaAnchor);
      if(multi&&event.shiftKey&&anchor>=0){
        const range=ids.slice(Math.min(anchor,index),Math.max(anchor,index)+1);
        const next=new Set(event.metaKey||event.ctrlKey?mediaSelected:[]);
        for(const key of range)next.add(key);
        if(next.size>room){$('media-status').textContent='Für diesen Bereich hat die Diashow nicht genug Platz.';return;}
        mediaSelected.clear();for(const key of next)mediaSelected.add(key);
      }else{
        if(mediaSelected.has(id))mediaSelected.delete(id);
        else if(!multi){mediaSelected.clear();mediaSelected.add(id);}
        else if(mediaSelected.size<room)mediaSelected.add(id);
        else {$('media-status').textContent='Diese Diashow hat keinen Platz für weitere Bilder.';return;}
        mediaAnchor=id;
      }
      for(const item of list.children)item.setAttribute('aria-pressed',String(mediaSelected.has(item.dataset.media)));
      mediaState(ids.length);
    },name);
    tile.className='media-item';tile.dataset.media=id;tile.title=name;
    tile.setAttribute('aria-pressed',String(mediaSelected.has(id)));
    const thumbnail=image(id,true);thumbnail.alt='';thumbnail.loading='lazy';
    tile.append(thumbnail,make('span',name));return tile;
  }));
  mediaState(ids.length);
}
$('pick-library').addEventListener('click',()=>{
  if(!ready||busy)return;
  mediaSelected.clear();mediaAnchor=null;mediaSearch.value='';renderMedia();mediaDialog.showModal();
});
mediaSearch.addEventListener('input',renderMedia);
$('media-cancel').addEventListener('click',()=>mediaDialog.close());
mediaDialog.addEventListener('close',()=>{mediaSelected.clear();mediaAnchor=null;$('media-results').replaceChildren();});
$('media-apply').addEventListener('click',()=>{
  if(!mediaDialog.open||busy||!mediaSelected.size)return;
  const slide=current(), show=slide.type==='show', allowed=new Set(availableMedia(slide));
  const added=[...mediaSelected].filter(id=>allowed.has(id)).slice(0,show?MAX_PER_SHOW-slide.photos.length:1);
  if(!added.length)return;
  remember();
  const old=slide.photos;
  slide.photos=show?[...old,...added]:added;
  if(!show&&slide.focus)for(const id of old)delete slide.focus[id];
  previewPhoto=show?old.length:0;
  mediaDialog.close();renderEditor();changed(true);
  if(show)focusPhoto(previewPhoto);else $('pick-files').focus();
  notice(added.length===1?'Bild aus der Mediathek eingefügt.':`${added.length} Bilder aus der Mediathek eingefügt.`);
});

const cueClock=new Intl.DateTimeFormat('de-CH',{hour:'2-digit',minute:'2-digit'});
const nextCue=()=>player?.cues.find(cue=>cue.index>player.index||player.waiting&&cue.index===0);
function syncPhotoTimer() {
  clearTimeout(photoTimer);
  if (!player) return;
  const slide=project.slides[player.index];
  player.photoDue=null;
  if (!player.waiting && !player.paused && slide.type==='show' && slide.photos.length>1) {
    player.photoDue=Date.now()+slide.seconds*1000;
    photoTimer=setTimeout(()=>moveShowPhoto(1),slide.seconds*1000);
  }
  syncOperatorClock();
}
function remaining(due,now) {
  const seconds=Math.max(0,Math.ceil((due-now)/1000));
  if(seconds<60)return seconds+' s';
  const minutes=Math.floor(seconds/60), rest=String(seconds%60).padStart(2,'0');
  return minutes<60?minutes+':'+rest+' min':
    Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0')+':'+rest+' h';
}
function operatorTiming(id,text){
  const field=$(id);
  if(field.textContent!==text)field.textContent=text;
  field.hidden=!text;
}
function updateOperatorClock(){
  if(!player||!audienceOpen())return;
  const now=Date.now(),cue=nextCue(),due=player.photoDue;
  operatorTiming('operator-photo-timer',player.paused?'Bilder pausiert':due?
    'Bild noch '+remaining(cue?Math.min(due,cue.due):due,now):'');
  const slide=cue&&project.slides[cue.index];
  operatorTiming('operator-cue-timer',slide?
    'In '+remaining(cue.due,now)+' automatisch: Folie '+(cue.index+1)+' – '+(slide.title.trim()||TYPES[slide.type])+' ('+cueClock.format(cue.due)+')':'');
}
function syncOperatorClock(){
  clearInterval(operatorTimer);
  updateOperatorClock();
  if(audienceOpen()&&player&&(player.photoDue||nextCue()))operatorTimer=setInterval(updateOperatorClock,250);
}
function renderOperator(){
  if(!audienceOpen()||!player)return;
  const {waiting,index}=player,slide=project.slides[index];
  const notes=$('operator-notes-text');
  const note=waiting?'Die Notizen erscheinen mit der ersten Folie.':slide.notes||'Keine Notizen für diese Folie.';
  const noteKey=waiting?'waiting':slide.id;
  if(notes.dataset.slide!==noteKey||notes.textContent!==note){
    notes.dataset.slide=noteKey;notes.textContent=note;notes.scrollTop=0;
  }
  notes.classList.toggle('is-empty',waiting||!slide.notes);
  const current=$('operator-current-label');
  const currentText=waiting?'Wartet auf den Start':slide.title.trim()||TYPES[slide.type];
  if(current.textContent!==currentText)current.textContent=currentText;
  const type=$('operator-current-type');
  type.hidden=waiting;
  if(!waiting&&type.dataset.type!==slide.type){
    const icon=document.querySelector(`#add-menu [data-add="${slide.type}"] svg`);
    type.replaceChildren(...(icon?[icon.cloneNode(true)]:[]),document.createTextNode(TYPES[slide.type]));
    type.dataset.type=slide.type;
  }
  const nextIndex=waiting?0:index+1;
  const next=project.slides[nextIndex], position=0;
  const host=$('operator-next-preview'), label=$('operator-next-label');
  host.hidden=!next;
  if(!next){label.textContent='Letzte Folie';frames.clear(host);operatorNextKey=null;return;}
  label.textContent='Folie '+(nextIndex+1)+' – '+(next.title.trim()||TYPES[next.type]);
  const key=next.id+':'+position;
  if(operatorNextKey!==key){renderFace(host,next,position,false);operatorNextKey=key;}
}
function renderShow() {
  if (!player) return;
  if (player.waiting) {
    const standby = make('div','','face');
    const time = new Date(player.cues.find(cue=>cue.index===0).due);
    motion.reset();$('projection').replaceChildren(standby);
    $('show-position').textContent='Start um '+new Intl.DateTimeFormat('de-CH',{hour:'2-digit',minute:'2-digit'}).format(time);
    $('previous').disabled=true;$('next').disabled=false;$('pause').hidden=true;
    renderOperator();sendFrame();return;
  }
  const slide=project.slides[player.index], multiple=slide.type==='show'&&slide.photos.length>1;
  motion.render(slide.id + ':' + player.photo,player.blackout?'none':project.transition,()=>renderFace($('projection'),slide,player.photo,false));
  $('show-position').textContent=`Folie ${player.index+1} / ${project.slides.length}`+(multiple?` – Bild ${player.photo+1} / ${slide.photos.length}`:'');
  $('previous').disabled=player.index===0;
  $('next').disabled=player.index===project.slides.length-1;
  $('pause').hidden=!multiple;
  $('pause').textContent=player.paused?'Bilder fortsetzen':'Bilder pausieren';
  renderOperator();sendFrame();
}
function scheduleCue() {
  clearTimeout(cueTimer);
  if (!player) return;
  const next=nextCue();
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
function navigate(delta) {
  if(!player)return;
  if(player.waiting){if(delta>0)showSlide(0);return;}
  showSlide(player.index+delta);
}
function moveShowPhoto(delta){
  if(!player||player.waiting)return;
  const slide=project.slides[player.index];
  if(slide.type!=='show'||slide.photos.length<2)return;
  player.photo=wrapPhoto(player.photo+delta,slide.photos.length);
  syncPhotoTimer();renderShow();
}
const toolbar=viewer.querySelector('.view-controls');
function audienceOpen(){return !!audience&&!audience.closed;}
function displayStatus(text){
  $('display-status').hidden=!text;$('display-status').textContent=text;
}
function operatorStatus(text) {
  $('operator-status').hidden=!text;$('operator-status').textContent=text;
}
function setOperator(active){
  fullBody.classList.toggle('operator-mode',active);
  $('operator-sidebar').hidden=!active;
  $('operator-current-heading').hidden=!active;
  $('operator-header').hidden=!active;
  if(active){
    $('operator-project').textContent=project.name.trim()||'Unbenannte Präsentation';
    delete $('operator-notes-text').dataset.slide;
  }
  if(!active){clearInterval(operatorTimer);frames.clear($('operator-next-preview'));operatorNextKey=null;fullBody.style.removeProperty('--output-ratio');}
  syncBlackout();
  $('show-output').hidden=!active;
  if(!active)clearOutputFullscreenHint();
  updateFullscreenButton();
  if(active){clearTimeout(controlTimer);fullBody.classList.remove('show-controls');}
}
function outputFullscreenHint(text){
  const hint=$('operator-full-hint');
  hint.textContent=text;hint.hidden=!text;
  if(text)$('full').setAttribute('aria-describedby',hint.id);
  else $('full').removeAttribute('aria-describedby');
}
function clearOutputFullscreenHint(){
  clearTimeout(outputFullscreenTimer);outputFullscreenTimer=undefined;
  outputFullscreenHint('');
}
function updateFullscreenButton(){
  const button=$('full'),dual=audienceOpen();
  button.hidden=dual?outputReady&&!outputCanFullscreen:!document.fullscreenEnabled;
  button.disabled=dual&&!outputReady;
  button.textContent=dual?(outputFull?'Beamer: Vollbild verlassen':'Beamer: Vollbild öffnen'):
    document.fullscreenElement===fullBody?'Vollbild verlassen':'Vollbild öffnen';
}
function clearOutputTimers(){
  clearTimeout(outputReadyTimer);clearTimeout(firstFrameTimer);clearTimeout(frameTimer);
  outputReadyTimer=firstFrameTimer=frameTimer=undefined;
}
function outputRecovery(show){
  outputFailure=show;
  $('retry-output').hidden=$('local-output').hidden=!show;
}
function outputProblem(message){
  if(!player||!audienceOpen())return;
  outputRecovery(true);operatorStatus(message);
}
function resetOutput(){
  clearOutputTimers();clearOutputFullscreenHint();
  outputReady=false;outputFull=false;outputCanFullscreen=false;pendingFrame=null;lastFrameSignature='';firstFrameShown=false;
  outputRecovery(false);
}
function openOutput(){
  resetOutput();outputSession=uid();
  const target=new URL('presentation-ausgabe.html',location.href);
  target.searchParams.set('connection',outputSession);
  const prior=audience;
  let opened;
  try{opened=window.open(target,'presentation-publikum','popup,width=1000,height=650');}
  catch{}
  if(!opened||opened.closed){audience=prior;return false;}
  audience=opened;return true;
}
function waitForOutput(){
  if(!player||!audienceOpen())return;
  const session=outputSession;
  operatorStatus('Das Beamerfenster wird geöffnet …');updateFullscreenButton();
  clearTimeout(outputReadyTimer);
  outputReadyTimer=setTimeout(()=>{
    if(session===outputSession&&!outputReady)outputProblem('Das Beamerfenster antwortet nicht. Erneut verbinden oder hier weiter präsentieren.');
  },OUTPUT_READY_TIMEOUT);
}
function sendFrame(force=false){
  if(!player||!outputReady||!audienceOpen())return;
  const slide=project.slides[player.index], id=slide.photos[player.photo]||slide.photos[0], record=assets.get(id);
  const frame=player.blackout?{blackout:true}:player.waiting?{waiting:true,colour:project.colour}:{
    key:slide.id+':'+player.photo,transition:project.transition,colour:project.colour,type:slide.type,title:slide.title,body:slide.body,fit:slide.fit,side:slide.side,
    photo:record?{src:record.src,name:record.name}:null,focus:slide.focus?.[id]||null
  };
  const signature=JSON.stringify(frame);
  if(!force&&signature===lastFrameSignature)return;
  lastFrameSignature=signature;
  const session=outputSession, sequence=++frameSequence;
  pendingFrame=sequence;
  clearTimeout(frameTimer);
  frameTimer=setTimeout(()=>{
    if(session===outputSession&&sequence===pendingFrame)outputProblem('Das aktuelle Bild wird auf dem Beamer nicht bestätigt. Erneut verbinden oder hier weiter präsentieren.');
  },OUTPUT_FRAME_TIMEOUT);
  audience.postMessage({type:'presentation-frame',session,sequence,frame},location.origin);
}
window.addEventListener('message',({source,origin,data})=>{
  if(origin!==location.origin||source!==audience||!audienceOpen()||!player||data?.session!==outputSession)return;
  if(data.type==='presentation-output-ready'){
    clearOutputTimers();firstFrameShown=false;pendingFrame=null;lastFrameSignature='';
    outputReady=true;outputCanFullscreen=data.canFullscreen===true;outputFull=data.full===true;
    updateFullscreenButton();
    operatorStatus('Beamerfenster verbunden. Erstes Bild wird geprüft …');
    const session=outputSession;
    firstFrameTimer=setTimeout(()=>{
      if(session===outputSession&&!firstFrameShown)outputProblem('Das erste Bild konnte noch nicht bestätigt werden. Erneut verbinden oder hier weiter präsentieren.');
    },OUTPUT_FRAME_TIMEOUT);
    sendFrame(true);
  }else if(data.type==='presentation-output-rendered'&&Number.isSafeInteger(data.sequence)&&data.sequence===pendingFrame){
    clearTimeout(frameTimer);pendingFrame=null;
    if(!firstFrameShown||outputFailure){
      firstFrameShown=true;clearTimeout(firstFrameTimer);outputRecovery(false);
      operatorStatus(outputFull?'Beamer läuft im Vollbild.':outputCanFullscreen?'Beamerfenster verbunden. Auf den zweiten Bildschirm ziehen und «Vollbild öffnen» wählen.':'Beamerfenster verbunden. Dieser Browser bietet hier kein Vollbild an.');
    }
  }else if(data.type==='presentation-output-ratio'&&Number.isFinite(data.ratio)&&data.ratio>=.2&&data.ratio<=7){
    fullBody.style.setProperty('--output-ratio',data.ratio);
  }else if(data.type==='presentation-output-fullscreen'&&typeof data.full==='boolean'){
    outputFull=data.full;clearOutputFullscreenHint();updateFullscreenButton();
    if(!outputFailure)operatorStatus(data.full?'Beamer läuft im Vollbild.':'Beamer im Fenster.');
  }else if(data.type==='presentation-output-error'&&Number.isSafeInteger(data.sequence)&&data.sequence===pendingFrame){
    clearTimeout(frameTimer);clearTimeout(firstFrameTimer);pendingFrame=null;
    outputProblem('Das aktuelle Bild konnte auf dem Beamer nicht angezeigt werden. Erneut verbinden oder hier weiter präsentieren.');
  }
});
function localOutput(message){
  clearInterval(connectionTimer);connectionTimer=undefined;outputSession=null;resetOutput();
  const popup=audience;audience=null;
  if(popup&&!popup.closed)try{popup.close();}catch{}
  setOperator(false);operatorStatus('');displayStatus(message);
  if(player){renderShow();peekControls();}
}
function checkAudience(){
  if(audienceOpen())return;
  localOutput('Das Beamerfenster wurde geschlossen.');
}
$('retry-output').addEventListener('click',()=>{
  if(!player)return;
  if(!openOutput()){localOutput('Das Beamerfenster wurde blockiert. Die Präsentation läuft hier weiter.');return;}
  setOperator(true);waitForOutput();
});
$('local-output').addEventListener('click',()=>localOutput('Die Präsentation läuft auf diesem Bildschirm weiter.'));
function hideControls(){
  fullBody.classList.remove('show-controls');
  controlsAnchor=lastPointer;
}
function peekControls(){
  if(!player || audienceOpen())return;
  fullBody.classList.add('show-controls');clearTimeout(controlTimer);
  controlTimer=setTimeout(hideControls,2500);
}
function start(event,dual=false) {
  if (!ready || busy || viewer.open) return;
  if(dual&&!openOutput()){
    displayStatus('Das Beamerfenster wurde blockiert. Erlaube Pop-ups für diese Seite und versuche es erneut.');
    return;
  }
  displayStatus('');
  returnButton=event?.currentTarget;
  lastPointer=event?.detail?{x:event.screenX,y:event.screenY}:null;
  controlsAnchor=lastPointer;
  player={index:0,photo:0,paused:false,blackout:false,cues:cuesForRun(project.slides)};
  player.waiting=player.cues.some(cue=>cue.index===0);
  viewer.showModal();wakeScreen(true);viewer.tabIndex=-1;viewer.focus();setOperator(dual);
  if(dual){waitForOutput();connectionTimer=setInterval(checkAudience,700);}
  renderShow();syncPhotoTimer();scheduleCue();
}
function syncBlackout(){
  const black=!!player?.blackout;
  $('blackout').setAttribute('aria-pressed',String(black));
  $('operator-blackout').hidden=!black;
  fullBody.classList.toggle('blackout',black&&!audienceOpen());
  if(black&&!audienceOpen())motion.reset();
}
$('blackout').addEventListener('click',()=>{
  if(!player)return;
  player.blackout=!player.blackout;syncBlackout();sendFrame();
});
function togglePhotoPause() {
  if (!player || player.waiting || project.slides[player.index].type!=='show') return;
  player.paused=!player.paused;renderShow();syncPhotoTimer();
}
async function fullscreen() {
  if(audienceOpen()){
    if(!outputReady||!outputCanFullscreen)return;
    const popup=audience;
    clearOutputFullscreenHint();
    const confirmInPopup=()=>{
      clearTimeout(outputFullscreenTimer);outputFullscreenTimer=undefined;
      if(popup!==audience||!audienceOpen()||!player||outputFull)return;
      outputFullscreenHint('Im Beamerfenster auf «Vollbild öffnen» klicken. Dein Browser braucht dort einen direkten Klick.');
      popup.postMessage({type:'presentation-confirm-fullscreen',session:outputSession},location.origin);
      try{popup.focus();}catch{}
    };
    try{
      const output=popup.document,stage=output.getElementById('audience');
      if(output.fullscreenElement){
        try{await output.exitFullscreen();}
        catch{outputFullscreenHint('Vollbild im Beamerfenster mit Esc verlassen.');}
        return;
      }
      // Browser activation is scoped to a window. A remote request may be refused or delayed.
      if(stage&&popup.navigator.userActivation?.isActive!==false){
        outputFullscreenTimer=setTimeout(confirmInPopup,1000);
        await stage.requestFullscreen({navigationUI:'hide'});return;
      }
    }catch{}
    confirmInPopup();
    return;
  }
  try {
    if (document.fullscreenElement===fullBody) await document.exitFullscreen();
    else await fullBody.requestFullscreen({navigationUI:'hide'});
    $('full').focus({preventScroll:true});
    peekControls();
  } catch { $('full').textContent='Vollbild nicht verfügbar';peekControls(); }
}
function end() {
  if (document.fullscreenElement===fullBody) document.exitFullscreen().catch(()=>{});
  viewer.close();
}
viewer.addEventListener('close',()=>{
  wakeScreen(false);player=null;clearTimeout(photoTimer);clearInterval(operatorTimer);clearTimeout(cueTimer);clearTimeout(controlTimer);clearInterval(connectionTimer);
  if(audienceOpen())audience.close();
  audience=null;outputSession=null;resetOutput();
  setOperator(false);operatorStatus('');hideControls();
  motion.reset();frames.clear($('projection'));(returnButton||$('present')).focus();
});
viewer.addEventListener('pointermove',event=>{
  if(!player||audienceOpen()||event.pointerType&&event.pointerType!=='mouse')return;
  lastPointer={x:event.screenX,y:event.screenY};
  if(!controlsAnchor){controlsAnchor=lastPointer;return;}
  if(pointerTravelled(controlsAnchor,lastPointer)){controlsAnchor=lastPointer;peekControls();}
});
viewer.addEventListener('pointerdown',event=>{if(event.pointerType!=='mouse')peekControls();});
toolbar.addEventListener('pointerenter',()=>{if(fullBody.classList.contains('show-controls'))clearTimeout(controlTimer);});
toolbar.addEventListener('pointerleave',()=>{if(fullBody.classList.contains('show-controls'))peekControls();});
document.addEventListener('keydown',event=>{
  if (!viewer.open || !player || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.target.id==='operator-notes-text'||event.key===' '&&event.target.closest('button')) return;
  if(event.shiftKey){
    const images={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1};
    if(Object.hasOwn(images,event.key)){event.preventDefault();moveShowPhoto(images[event.key]);}
    return;
  }
  const mapped={ArrowLeft:()=>navigate(-1),ArrowRight:()=>navigate(1),ArrowUp:()=>navigate(-1),ArrowDown:()=>navigate(1),
    ' ':()=>navigate(1),Home:()=>showSlide(0),End:()=>showSlide(project.slides.length-1),f:fullscreen,p:togglePhotoPause};
  const key=Object.hasOwn(mapped,event.key)?event.key:event.key.toLowerCase();
  if (Object.hasOwn(mapped,key)) {
    event.preventDefault();mapped[key]();
  }
});
document.addEventListener('fullscreenchange',()=>{
  setOperator(audienceOpen());
  if(player&&!audienceOpen())peekControls();
});
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && ready && (saveTimer||saving)) void flush();
  if (!document.hidden && player) applyCues();
});
addEventListener('pagehide',()=>{ clearOutputTimers(); if(audienceOpen())audience.close(); if (ready && (saveTimer||saving)) void flush(); });
$('present').addEventListener('click',event=>start(event));
$('present-second').addEventListener('click',event=>start(event,true));
$('previous').addEventListener('click',()=>navigate(-1));$('next').addEventListener('click',()=>navigate(1));
$('show-output').addEventListener('click',()=>{if(audienceOpen())audience.focus();});
$('pause').addEventListener('click',togglePhotoPause);$('full').addEventListener('click',fullscreen);$('stop').addEventListener('click',end);
document.addEventListener('focusout',()=>{editGroup=null;});
document.addEventListener('keydown',event=>{
  if (!ready || busy || event.defaultPrevented || event.repeat || event.isComposing || event.altKey ||
      event.metaKey===event.ctrlKey || event.key.toLowerCase()!=='z' || document.querySelector('dialog[open]')) return;
  const field=event.target;
  if (field instanceof HTMLElement &&
      (field.isContentEditable || field.matches('textarea,input:not([type]),input[type=text],input[type=number],input[type=time]'))) return;
  event.preventDefault();
  restoreHistory(event.shiftKey);
});
$('project-name').addEventListener('input',()=>{if(project.name!==$('project-name').value){const first=remember('name');project.name=$('project-name').value;changed(false,first);}});
createColourPicker({
  dialog:$('colour-dialog'),opener:$('theme'),getColour:()=>project.colour,
  onPick:colour=>{
    if(project.colour===colour)return;
    remember();project.colour=colour;$('theme').value=colour;theme();changed(true);
  }
});
transitionInput.addEventListener('change',()=>{
  const value=transitionValue(transitionInput.value);if(value===project.transition)return;
  remember();project.transition=value;changed(true);
});
$('preview-prev').addEventListener('click',()=>{if(selected>0)select(selected-1);});
$('preview-next').addEventListener('click',()=>{if(selected+1<project.slides.length)select(selected+1);});
$('earlier').addEventListener('click',()=>moveSlide(selected,selected-1));
$('later').addEventListener('click',()=>moveSlide(selected,selected+1));
bindReorder($('slides'),moveSlide);bindReorder($('photo-list'),movePhoto);
$('photo-earlier').addEventListener('click',()=>movePhoto(previewPhoto,previewPhoto-1));
$('photo-later').addEventListener('click',()=>movePhoto(previewPhoto,previewPhoto+1));
$('photo-remove').addEventListener('click',removePhoto);
$('photo-undo').addEventListener('click',()=>{
  if (busy||removedPhoto?.slideId!==current().id) return;
  const {id,index,focus}=removedPhoto;const slide=current();
  if(slide.photos.includes(id)){removedPhoto=null;renderPhotos();return;}
  if(slide.photos.length>=(slide.type==='show'?MAX_PER_SHOW:1)||(!photoIds().has(id)&&photoIds().size>=MAX_PHOTOS)){
    notice('Entferne zuerst ein anderes Bild, bevor du dieses wiederherstellst.');return;
  }
  const ids=photoIds();ids.add(id);
  if(assetBytes(ids)>MAX_PROJECT_MEDIA_BYTES){notice(mediaLimitNotice);return;}
  remember();removedPhoto=null;previewPhoto=Math.min(index,slide.photos.length);
  slide.photos.splice(previewPhoto,0,id);if(focus)(slide.focus??={})[id]=focus;renderEditor();changed(true);focusPhoto(previewPhoto);
});
$('undo').addEventListener('click',()=>{
  if (!removed || busy || project.slides.length>=MAX_SLIDES) return;
  const ids=photoIds();for(const id of removed.slide.photos)ids.add(id);
  if (ids.size>MAX_PHOTOS) {notice('Zum Wiederherstellen zuerst andere Bilder entfernen.');return;}
  if(assetBytes(ids)>MAX_PROJECT_MEDIA_BYTES){notice(mediaLimitNotice);return;}
  remember();const {index,slide}=removed;removed=null;project.slides.splice(index,0,slide);select(index,true);changed(true);
});
const focusDialog=$('focus-dialog');
let focusDraft=null, focusPointer=null;
const focusTarget=$('focus-target');
function drawFocusMarker() {
  const point=focusDraft?.point||{x:.5,y:.5};
  $('focus-marker').style.left=point.x*100+'%';$('focus-marker').style.top=point.y*100+'%';
}
$('photo-focus').addEventListener('click',()=>{
  const slide=current(),id=slide.photos[previewPhoto],record=assets.get(id);
  if(busy||!record||slide.fit!=='cover')return;
  focusDraft={slide,id,point:focalPoint(slide.focus?.[id])};
  $('focus-image').src=record.src;drawFocusMarker();focusDialog.showModal();$('focus-target').focus();
});
function pointFromPointer(event){
  if(!focusDraft)return;
  const {left,top,width,height}=$('focus-image').getBoundingClientRect();
  if(!width||!height)return;
  focusDraft.point=focalPoint({x:(event.clientX-left)/width,y:(event.clientY-top)/height});
  drawFocusMarker();
}
focusTarget.addEventListener('pointerdown',event=>{
  if(!focusDraft||!event.isPrimary||event.button!==0||focusPointer!==null)return;
  focusPointer=event.pointerId;
  focusTarget.setPointerCapture(event.pointerId);
  pointFromPointer(event);
});
focusTarget.addEventListener('pointermove',event=>{
  if(event.pointerId===focusPointer)pointFromPointer(event);
});
focusTarget.addEventListener('pointerup',event=>{
  if(event.pointerId===focusPointer)pointFromPointer(event);
});
focusTarget.addEventListener('lostpointercapture',event=>{
  if(event.pointerId===focusPointer)focusPointer=null;
});
$('focus-target').addEventListener('keydown',event=>{
  if(!focusDraft)return;
  const moves={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if(!Object.hasOwn(moves,event.key))return;
  event.preventDefault();
  const point=focusDraft.point||{x:.5,y:.5},[x,y]=moves[event.key],step=event.shiftKey?.1:.02;
  focusDraft.point=focalPoint({x:point.x+x*step,y:point.y+y*step});drawFocusMarker();
});
$('focus-reset').addEventListener('click',()=>{if(focusDraft){focusDraft.point=null;drawFocusMarker();}});
$('focus-cancel').addEventListener('click',()=>focusDialog.close());
$('focus-apply').addEventListener('click',()=>{
  if(!focusDraft)return;
  const {slide,id,point}=focusDraft;
  const previous=slide.focus?.[id];
  if ((previous?.x ?? null)!==(point?.x ?? null) || (previous?.y ?? null)!==(point?.y ?? null)) {
    remember();slide.focus??={};if(point)slide.focus[id]=point;else delete slide.focus[id];
    renderPreview();changed(true);
  }
  focusDialog.close();
});
focusDialog.addEventListener('close',()=>{
  // The native dialog restores focus on close. Its queued close event must
  // not clear a newly opened editor or steal focus from the next action.
  if(focusDialog.open)return;
  focusDraft=null;focusPointer=null;$('focus-image').removeAttribute('src');
  const active=document.activeElement;
  if(!active||active===document.body||focusDialog.contains(active))$('photo-focus').focus();
});
for (const button of $('add-menu').querySelectorAll('[data-add]')) button.addEventListener('click',()=>{
  if (busy||!ready||project.slides.length>=MAX_SLIDES) return;
  remember();project.slides.splice(selected+1,0,newSlide(button.dataset.add));select(selected+1);changed(true);
  $(button.dataset.add==='text'||button.dataset.add==='split'?'title':'pick-files').focus();
});
for (const id of ['title','body']) $(id).addEventListener('input',()=>{
  if(current()[id]===$(id).value)return;
  const first=remember(id);current()[id]=$(id).value;renderFilmstrip();renderPreview();changed(false,first);
});
$('slide-notes').addEventListener('input',()=>{
  const value=$('slide-notes').value;if(current().notes===value)return;
  const first=remember('notes');current().notes=value;changed(false,first);
});
$('fit').addEventListener('change',()=>{if(current().fit===$('fit').value)return;remember();current().fit=$('fit').value;renderPreview();renderPhotos();changed(true);});
$('side').addEventListener('change',()=>{if(current().side===$('side').value)return;remember();current().side=$('side').value;renderPreview();changed(true);});
$('seconds').addEventListener('change',()=>{const seconds=secondsValue($('seconds').value);$('seconds').value=seconds;if(current().seconds===seconds)return;remember();current().seconds=seconds;changed(true);});
function renderCueNote() {
  const slide=current(),date=$('cue-date').value,time=$('cue-time').value;
  const past=slide.cue&&new Date(slide.cue).getTime()<Date.now();
  const invalid=$('cue-time').getAttribute('aria-invalid')==='true';
  $('picked-date').textContent=date?new Intl.DateTimeFormat('de-CH',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(date+'T12:00')):'Datum wählen';
  $('cue-note').textContent=invalid?'Gib eine Uhrzeit von 00:00 bis 23:59 ein, zum Beispiel 19:30.':past?'Der Zeitpunkt ist vorbei. Die Folie bleibt manuell erreichbar.':
    date&&time&&!slide.cue?'Diese Zeit gibt es an diesem Datum nicht. Bitte wähle eine andere Uhrzeit.':
    slide.cue?'Die Folie startet zu dieser Zeit. Du kannst vorher mit → weitergehen.':'Wähle Datum und Uhrzeit für den automatischen Start.';
  for (const [id,offset] of [['cue-today',0],['cue-tomorrow',1]]) $(id).setAttribute('aria-pressed',String(date===localDay(offset)));
}
function updateCue() {
  const date=$('cue-date').value,raw=$('cue-time').value,time=canonicalTime(raw);
  if(raw.trim()&&!time){$('cue-time').setAttribute('aria-invalid','true');renderCueNote();return;}
  $('cue-time').removeAttribute('aria-invalid');
  if(time)$('cue-time').value=time;
  const cue=validCue(date+'T'+time);
  if(current().cue!==cue){remember();current().cue=cue;changed(true);}
  renderCueNote();renderFilmstrip();
}
$('cue-enabled').addEventListener('change',()=>{
  const enabled=$('cue-enabled').checked;$('cue-fields').hidden=!enabled;
  if (enabled) {
    if (!$('cue-date').value) $('cue-date').value=localDay();
    renderCueNote();$('cue-time').focus();
  } else { $('cue-date').value='';$('cue-time').value='';updateCue(); }
});
const timeField=$('cue-time');
timeField.addEventListener('input',()=>{
  if(/^\d{2}:\d{2}$/.test(timeField.value)&&canonicalTime(timeField.value))updateCue();
  else if(timeField.hasAttribute('aria-invalid')){timeField.removeAttribute('aria-invalid');renderCueNote();}
});
timeField.addEventListener('change',updateCue);
timeField.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();updateCue();}});
createTimePicker({
  dialog:$('time-dialog'),opener:$('pick-time'),getTime:()=>timeField.value,
  onPick:value=>{timeField.value=value;updateCue();}
});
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
    const draft=await readDraft(db,normalizeProject,photoIds);
    project=draft.project;revision=draft.revision;
    for (const [id,record] of draft.photos) addAsset(id,record);
    for (const slide of project.slides) slide.photos=slide.photos.filter(id=>assets.has(id));
    persistedIds=photoIds();
    status('Speichert auf diesem Gerät');
  } catch { db=null;status('Lokales Speichern nicht verfügbar.'); }
  ready=true; $('project-name').value=project.name;$('theme').value=project.colour;
  setBusy(false);$('full').hidden=!document.fullscreenEnabled;
  theme();renderFilmstrip();renderEditor();
}
function setBusy(value) {
  busy=value;
  for(const id of ['project-name','theme','deck-transition','present','present-second','open-file','save-file','pick-files','pick-library','cue-enabled']) $(id).disabled=value||!ready;
  $('editor').inert=$('timing').inert=value||!ready;
  renderFilmstrip();
  if(!value&&ready)$('pick-library').disabled=!availableMedia(current()).length||current().type==='show'&&current().photos.length>=MAX_PER_SHOW;
}
function prepareDownload(blob,name) {
  const link=make('a'),url=URL.createObjectURL(blob);
  link.href=url;link.download=name;link.hidden=true;document.body.append(link);
  link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10_000);
}
// Keep the portable-file check separate from the atomic IndexedDB replacement.
const archiveDialog=$('archive-dialog'),archiveProgress=$('archive-progress');
let archiveOperation=null;
function beginArchive(title,opener) {
  const controller=new AbortController();
  archiveOperation=controller;
  setBusy(true);
  $('archive-title').textContent=title;
  $('archive-phase').textContent='Datei wird vorbereitet …';
  archiveProgress.removeAttribute('value');
  $('archive-count').textContent='';
  $('archive-cancel').disabled=false;
  archiveDialog.showModal();
  $('archive-cancel').focus();
  const labels={hash:'Bilder prüfen',write:'Datei schreiben',read:'Bilder prüfen'};
  return {
    signal:controller.signal,
    onProgress({phase,done,total}) {
      if(controller.signal.aborted)return;
      // Avoid announcing every individual image to assistive technology.
      if(archiveProgress.dataset.phase!==phase){
        $('archive-phase').textContent=labels[phase];
        archiveProgress.dataset.phase=phase;
      }
      archiveProgress.max=Math.max(1,total);
      archiveProgress.value=total?done:1;
      const count=total?done+' von '+total:'Fertig';
      $('archive-count').textContent=count;
      archiveProgress.setAttribute('aria-valuetext',count);
    },
    finish() {
      archiveOperation=null;
      archiveProgress.removeAttribute('data-phase');
      archiveProgress.removeAttribute('aria-valuetext');
      archiveDialog.close();
      setBusy(false);
      $(opener).focus();
    }
  };
}
function cancelArchive() {
  if(!archiveOperation||archiveOperation.signal.aborted)return;
  archiveOperation.abort();
  $('archive-cancel').disabled=true;
  $('archive-phase').textContent='Wird abgebrochen …';
}
$('archive-cancel').addEventListener('click',cancelArchive);
archiveDialog.addEventListener('cancel',event=>{event.preventDefault();cancelArchive();});
async function saveToFile() {
  if(busy||!ready)return;
  const operation=beginArchive('Präsentation speichern','save-file');
  notice('');
  try {
    const {packPresentation,filename}=await import('./archive.mjs?v=20261227-shared');
    const blob=await packPresentation(structuredClone(project),assets,operation);
    operation.signal.throwIfAborted();
    const name=filename(project.name);
    prepareDownload(blob,name);notice(name+' wurde zum Download bereitgestellt.');
  } catch(error) { notice(operation.signal.aborted?'Speichern abgebrochen. Dein Entwurf bleibt unverändert.':error instanceof RangeError?error.message:'Datei konnte nicht erstellt werden.'); }
  finally {operation.finish();}
}
async function inspectFile(file) {
  if(!file||busy||!ready)return;
  const operation=beginArchive('Präsentation prüfen','open-file');
  notice('');
  try {
    const {loadPresentation}=await import('./archive.mjs?v=20261227-shared');
    openedProject=await loadPresentation(file,operation);
    operation.signal.throwIfAborted();
    const slides=openedProject.project.slides.length, photos=openedProject.photos.size;
    $('open-description').textContent=`«${openedProject.project.name}» – ${slides} ${slides===1?'Folie':'Folien'}, ${photos} ${photos===1?'Bild':'Bilder'}.`;
  } catch { openedProject=null;notice(operation.signal.aborted?'Öffnen abgebrochen. Dein Entwurf bleibt unverändert.':'Diese .pre-Datei konnte nicht gelesen werden. Dein Entwurf bleibt unverändert.'); }
  finally {operation.finish();}
  if(openedProject)openDialog.showModal();
}
async function replaceProject() {
  if(!openedProject||busy)return;
  const {project:next,photos}=openedProject;
  setBusy(true);$('open-confirm').disabled=$('open-cancel').disabled=true;
  try {
    clearTimeout(saveTimer);saveTimer=null;saveAgain=false;
    while(saving) await saving;
    if(db)revision=await save(db,next,{revision,add:[...photos],remove:[...persistedIds].filter(id=>!photos.has(id))});
    for(const item of assets.values()) releaseAsset(item);
    assets.clear();past.length=future.length=0;editGroup=null;removed=removedPhoto=null;
    persistedIds=new Set(photos.keys());
    for(const [id,record] of photos) addAsset(id,record);
    project=next;selected=previewPhoto=0;openedProject=null;
    $('project-name').value=project.name;$('theme').value=project.colour;theme();renderEditor();
    status(db?'Auf diesem Gerät gespeichert':'Änderungen bleiben nur in diesem Fenster.');
    openDialog.close();notice('Präsentation geöffnet.');
  } catch(error) {
    if(error instanceof DraftConflict) {
      draftConflict = true;status(conflictHint);
      $('open-description').textContent='Der Entwurf wurde in einem anderen Tab geändert. Schliesse dieses Fenster und sichere deine Änderungen bei Bedarf als .pre. Keine Datei wurde ersetzt.';
    } else $('open-description').textContent='Nicht genügend Speicher verfügbar. Dein aktueller Entwurf bleibt unverändert.';
  }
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
