import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32 } from 'node:zlib';
import { newSlide, photoKey } from './model.mjs';
import { packPresentation, loadPresentation, filename } from './archive.mjs';

const slide=newSlide('show'), id='test-photo-image';
slide.photos=[id];slide.cue='2026-12-10T17:00';slide.notes='Private Notiz für die Moderation';
const original={name:'Konzert',colour:'#ffd80c',transition:'slide',slides:[slide]};
// Real PNG fixture; optional standard tEXt chunk supplies distinct content.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAAAFElEQVR4nGNICZhGEmIY1TA0NQAAUXXOQZI2Q5QAAAAASUVORK5CYII=','base64');
function photo(index){
  if(index===undefined)return new Blob([png],{type:'image/png'});
  const data=Buffer.from('Index\0'+index),type=Buffer.from('tEXt'),head=Buffer.alloc(4),tail=Buffer.alloc(4);
  head.writeUInt32BE(data.length);tail.writeUInt32BE(crc32(Buffer.concat([type,data])));
  return new Blob([png.subarray(0,-12),head,type,data,tail,png.subarray(-12)],{type:'image/png'});
}
const media=new Map([[id,{name:'Foto.png',blob:photo()}]]);
test('portable file retains all content and uses a three-letter extension',async()=>{
  const blob=await packPresentation(original,media);
  const result=await loadPresentation(blob);
  const key=await photoKey(media.get(id).blob);
  assert.deepEqual(result.project,{...original,slides:[{...slide,photos:[key]}]});
  assert.equal(result.photos.get(key).name,'Foto.png');
  assert.deepEqual(await result.photos.get(key).blob.arrayBuffer(),await media.get(id).blob.arrayBuffer());
  assert.equal(filename('Konzert/Ost.pre'),'Konzert-Ost.pre');
});
test('an explicitly saved accent is not replaced by the new default',async()=>{
  const deck={name:'Alte Präsentation',colour:'#3648E5',slides:[newSlide('text')]};
  const {project}=await loadPresentation(await packPresentation(deck,new Map()));
  assert.equal(project.colour,'#3648e5');
  assert.equal(project.transition,'none');
});
test('truncated or corrupted bytes do not open',async()=>{
  const blob=await packPresentation(original,media);
  const content=new Uint8Array(await blob.arrayBuffer());
  content[50]^=1;
  await assert.rejects(loadPresentation(new Blob([content])));
  await assert.rejects(loadPresentation(blob.slice(0,blob.size-30)));
});

test('identical bytes occupy only one entry even with two legacy reference IDs',async()=>{
 const duplicate='test-photo-copy';
 const input={...original,slides:[slide,{...newSlide('image'),photos:[duplicate]}]};
 const packed=await packPresentation(input,new Map([...media,[duplicate,media.get(id)]]));
 const opened=await loadPresentation(packed);
 assert.equal(opened.photos.size,1);
 assert.equal(opened.project.slides[0].photos[0],opened.project.slides[1].photos[0]);
});

test('two slides can use different focal points on the same packed image',async()=>{
 const first={...slide,focus:{[id]:{x:.25,y:.8}}}, other={...newSlide('image'),photos:[id],focus:{[id]:{x:.6,y:.2}}};
 const opened=await loadPresentation(await packPresentation({...original,slides:[first,other]},media));
 const key=opened.project.slides[0].photos[0];
 assert.equal(opened.photos.size,1);
 assert.deepEqual(opened.project.slides.map(item=>item.focus[key]),[{x:.25,y:.8},{x:.6,y:.2}]);
});

test('50 full slides can reuse 500 unique photos and keep every focus and text field',async()=>{
  const {MAX_SLIDES,MAX_PHOTOS,MAX_MANIFEST_BYTES}=await import('./limits.mjs');
  const images=new Map();
  for(let i=0;i<MAX_PHOTOS;i++){
    const blob=photo(i);
    images.set(await photoKey(blob),{name:'\u0001'.repeat(160),blob});
  }
  const photos=[...images.keys()];
  const input={name:'\u0001'.repeat(90),colour:'#db5461',transition:'fade',slides:Array.from({length:MAX_SLIDES},()=>({
    ...newSlide('show'), title:'\u0001'.repeat(80),body:'\u0001'.repeat(420),notes:'\u0001'.repeat(1200),
    photos:[...photos],focus:Object.fromEntries(photos.map(id=>[id,{x:.999,y:.999}]))
  }))};
  const packed=await packPresentation(input,images);
  const local=new DataView(await packed.slice(0,30).arrayBuffer());
  const manifestBytes=local.getUint32(22,true);
  assert(manifestBytes>256*1024,'reproduces the old limit failure');
  assert(manifestBytes<=MAX_MANIFEST_BYTES);
  const opened=await loadPresentation(packed);
  assert.deepEqual(opened.project,input);
  assert.equal(opened.photos.size,MAX_PHOTOS);
  assert.equal(opened.photos.get(photos[0]).name,images.get(photos[0]).name);
  // Alter only the advertised local manifest size; import must reject before reading it.
  const badHeader=new Uint8Array(await packed.slice(0,30).arrayBuffer());
  new DataView(badHeader.buffer).setUint32(22,MAX_MANIFEST_BYTES+1,true);
  await assert.rejects(loadPresentation(new Blob([badHeader,packed.slice(30)])));
});

test('per-image and aggregate media budgets are bounded before expensive archive work',async()=>{
  const {MAX_PREPARED_PHOTO_BYTES,MAX_PROJECT_MEDIA_BYTES,mediaFits}=await import('./limits.mjs');
  class OversizedPhoto extends Blob {
    get size(){return MAX_PREPARED_PHOTO_BYTES+1;}
    arrayBuffer(){assert.fail('A too-large image must not be read or hashed');}
  }
  const invalidMedia=new Map([[id,{name:'Zu gross.png',blob:new OversizedPhoto([Uint8Array.of(137)],{type:'image/png'})}]]);
  await assert.rejects(packPresentation(original,invalidMedia),/20 MB/);
  assert.equal(mediaFits(MAX_PROJECT_MEDIA_BYTES-10,10),true);
  assert.equal(mediaFits(MAX_PROJECT_MEDIA_BYTES-10,11),false);
  assert.equal(mediaFits(0,Infinity),false);
  assert.equal(mediaFits(-1,12),false);
  await assert.rejects(packPresentation({...original,slides:[{...slide,photos:[id,id]}]},media));
});

test('archive rejects oversized or incomplete image headers before replacing the project',async()=>{
  const huge=Buffer.from(png);huge.writeUInt32BE(20000,16);huge.writeUInt32BE(20000,20);
  for(const bytes of [huge,png.subarray(0,12)]){
    const blob=await packPresentation(original,new Map([[id,{name:'Bild.png',blob:new Blob([bytes],{type:'image/png'})}]]));
    await assert.rejects(loadPresentation(blob),/Bild/);
  }
});

test('portable progress reports actual phases and abort prevents subsequent work',async()=>{
  const progress=[];
  const baseline=await packPresentation(original,media);
  const packed=await packPresentation(original,media,{onProgress:value=>progress.push(value)});
  assert.deepEqual(await packed.arrayBuffer(),await baseline.arrayBuffer());
  assert.deepEqual(progress,[{phase:'hash',done:0,total:1},{phase:'hash',done:1,total:1},{phase:'write',done:0,total:2},{phase:'write',done:1,total:2},{phase:'write',done:2,total:2}]);
  const controller=new AbortController(), seen=[];
  await assert.rejects(packPresentation(original,media,{signal:controller.signal,onProgress(value){
    seen.push(value);if(value.phase==='write'&&value.done===1)controller.abort();
  }}),{name:'AbortError'});
  assert.equal(seen.at(-1).done,1);
  const openController=new AbortController(), read=[];
  await assert.rejects(loadPresentation(packed,{signal:openController.signal,onProgress(value){
    read.push(value);if(value.done===0)openController.abort();
  }}),{name:'AbortError'});
  assert.deepEqual(read,[{phase:'read',done:0,total:1}]);
  const opened=await loadPresentation(packed,{onProgress:value=>read.push(value)});
  assert.equal(opened.photos.size,1);
  assert.deepEqual(read.at(-1),{phase:'read',done:1,total:1});
});
