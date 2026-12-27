import { inspectPhotoHeader } from './image-header.mjs?v=20261227-shared';
// Portable .pre files are a versioned, uncompressed ZIP. Photos are already compressed.
import { normalizeProject, photoKey } from './model.mjs?v=20261227-archive';
import { MAX_PHOTOS, MAX_PHOTO_NAME, MAX_ARCHIVE_MB, MAX_ARCHIVE_BYTES as MAX_ARCHIVE, MAX_ENTRY_NAME_BYTES, MAX_PREPARED_PHOTO_BYTES as MAX_PHOTO, MAX_MANIFEST_BYTES as MAX_JSON } from './limits.mjs';
// Bound central directory allocation by entry count and permitted name length.
const MAX_DIRECTORY = (MAX_PHOTOS + 1) * (46 + MAX_ENTRY_NAME_BYTES);
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8',{fatal:true});
const manifestName = 'presentation.json';
const validPath = name => name === manifestName || /^bilder\/[0-9a-z-]{8,64}\.(webp|png|jpg)$/.test(name);
const formats = { 'image/webp':'webp', 'image/png':'png', 'image/jpeg':'jpg' };
const fail = () => new Error('Diese .pre-Datei ist beschädigt oder nicht unterstützt.');
const tooLarge = () => new RangeError(`Die .pre-Datei überschreitet ${MAX_ARCHIVE_MB} MB. Verwende kleinere Bilder oder teile die Präsentation auf.`);
const table = Uint32Array.from({length:256},(_,n)=>{
  for (let i=0;i<8;i++) n=(n>>>1)^(n&1?0xedb88320:0);
  return n;
});
const dataView = bytes => new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
async function checksum(blob, signal) {
  signal?.throwIfAborted();
  let crc=0xffffffff;
  // Work on small blocks rather than duplicating the entire archive.
  for(let offset=0;offset<blob.size;offset+=262144) {
    const bytes=new Uint8Array(await blob.slice(offset,offset+262144).arrayBuffer());
    signal?.throwIfAborted();
    for(const value of bytes) crc=table[(crc^value)&255]^(crc>>>8);
  }
  return (crc^0xffffffff)>>>0;
}
async function zip(items, {signal, onProgress}={}) {
  const parts=[],index=[],used=new Set();let offset=0,directoryLength=0;
  if(!items.length || items.length>MAX_PHOTOS+1) throw fail();
  let total=22;
  for(const [name,blob] of items) {
    if(!validPath(name)||used.has(name)||!(blob instanceof Blob)||!blob.size||blob.size>(name===manifestName?MAX_JSON:MAX_PHOTO))throw fail();
    used.add(name); const nameBytes=encoder.encode(name).byteLength;
    total+=blob.size+30+46+2*nameBytes;
  }
  // Check the complete STORE size before computing any CRCs or building headers.
  if(total>MAX_ARCHIVE) throw tooLarge();
  onProgress?.({phase:'write',done:0,total:items.length});
  for(const [name,blob] of items) {
    signal?.throwIfAborted();
    const bytes=encoder.encode(name),crc=await checksum(blob,signal),header=new Uint8Array(30+bytes.length),h=dataView(header);
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);
    h.setUint16(12,33,true);h.setUint32(14,crc,true);h.setUint32(18,blob.size,true);h.setUint32(22,blob.size,true);h.setUint16(26,bytes.length,true);header.set(bytes,30);
    const central=new Uint8Array(46+bytes.length),c=dataView(central);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);central.set(header.subarray(4,26),6);
    c.setUint16(28,bytes.length,true);c.setUint32(42,offset,true);central.set(bytes,46);
    parts.push(header,blob);index.push(central);offset+=header.length+blob.size;directoryLength+=central.length;
    onProgress?.({phase:'write',done:index.length,total:items.length});
  }
  const tail=new Uint8Array(22),e=dataView(tail);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,index.length,true);e.setUint16(10,index.length,true);e.setUint32(12,directoryLength,true);e.setUint32(16,offset,true);
  if(offset+directoryLength+tail.length>MAX_ARCHIVE) throw tooLarge();
  signal?.throwIfAborted();
  return new Blob([...parts,...index,tail],{type:'application/zip'});
}
async function unzip(file, signal) {
  if(!(file instanceof Blob)||file.size<22||file.size>MAX_ARCHIVE)throw fail();
  const read=async(offset,length)=> {
    if(offset<0||length<0||offset+length>file.size)throw fail();
    signal?.throwIfAborted();
    const bytes=new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
    signal?.throwIfAborted();
    return bytes;
  };
  const end=dataView(await read(file.size-22,22)),count=end.getUint16(10,true);
  const size=end.getUint32(12,true),offset=end.getUint32(16,true);
  if(end.getUint32(0,true)!==0x06054b50||end.getUint32(4,true)!==0||end.getUint16(8,true)!==count||!count||count>MAX_PHOTOS+1||end.getUint16(20,true)!==0||size>MAX_DIRECTORY||offset+size!==file.size-22)throw fail();
  const bytes=await read(offset,size),directory=dataView(bytes),entries=new Map();
  let cursor=0,nextOffset=0;
  for(let index=0;index<count;index++){
    if(cursor+46>size||directory.getUint32(cursor,true)!==0x02014b50)throw fail();
    const flags=directory.getUint16(cursor+8,true),method=directory.getUint16(cursor+10,true);
    const crc=directory.getUint32(cursor+16,true),compressed=directory.getUint32(cursor+20,true),length=directory.getUint32(cursor+24,true),nameLength=directory.getUint16(cursor+28,true);
    const local=directory.getUint32(cursor+42,true);
    if(flags!==0x800||method!==0||compressed!==length||!length||!nameLength||nameLength>MAX_ENTRY_NAME_BYTES||cursor+46+nameLength>size||local!==nextOffset||directory.getUint16(cursor+30,true)||directory.getUint16(cursor+32,true)||directory.getUint16(cursor+34,true))throw fail();
    const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+nameLength));
    if(!validPath(name)||entries.has(name)||length>(name===manifestName?MAX_JSON:MAX_PHOTO))throw fail();
    const headBytes=await read(local,30+nameLength),head=dataView(headBytes);
    if(head.getUint32(0,true)!==0x04034b50||head.getUint16(6,true)!==flags||head.getUint16(8,true)!==method||head.getUint32(14,true)!==crc||head.getUint32(18,true)!==length||head.getUint32(22,true)!==length||head.getUint16(26,true)!==nameLength||head.getUint16(28,true)||decoder.decode(headBytes.subarray(30))!==name)throw fail();
    const start=local+30+nameLength;
    nextOffset=start+length;if(nextOffset>offset)throw fail();
    entries.set(name,{crc,start,length});cursor+=46+nameLength;
  }
  if(cursor!==size||nextOffset!==offset||!entries.has(manifestName))throw fail();
  return {entries,async extract(name,type){
    const entry=entries.get(name);if(!entry)throw fail();
    const blob=file.slice(entry.start,entry.start+entry.length,type);
    if(await checksum(blob,signal)!==entry.crc)throw fail();return blob;
  }};
}
// Normalization is used for legacy defaults, not to silently drop photos or slides.
function checkedProject(input) {
  if (!Array.isArray(input?.slides) || !input.slides.length) throw fail();
  const project=normalizeProject(input);
  if(project.slides.length!==input.slides.length || project.slides.some((slide,i)=>{
    const raw=input.slides[i];
    return slide.id!==raw.id || (raw.photos!==undefined && (!Array.isArray(raw.photos) || raw.photos.length!==slide.photos.length || raw.photos.some((id,n)=>id!==slide.photos[n])));
  }))throw fail();
  return project;
}
export async function packPresentation(project, assets, options={}) {
  const {signal,onProgress}=options;
  signal?.throwIfAborted();
  project=checkedProject(project);
  const refs=[...new Set(project.slides.flatMap(slide=>slide.photos))];
  const paths=new Map(), metadata=[], files=[], stored=new Set();
  for(const reference of refs){
    const record=assets.get(reference);
    if(!(record?.blob instanceof Blob)||!Object.hasOwn(formats,record.blob.type)||!record.blob.size)throw fail();
    if(record.blob.size>MAX_PHOTO)throw new RangeError('Ein Bild überschreitet die Dateigrenze von 20 MB. Bitte das Bild verkleinern.');
  }
  let bytes=0, done=0;
  onProgress?.({phase:'hash',done,total:refs.length});
  for(const reference of refs){
    signal?.throwIfAborted();
    const record=assets.get(reference),ext=record?.blob instanceof Blob && formats[record.blob.type];
    const id=await photoKey(record.blob);
    signal?.throwIfAborted();
    paths.set(reference,id);
    onProgress?.({phase:'hash',done:++done,total:refs.length});
    if(stored.has(id)) continue;
    stored.add(id);bytes+=record.blob.size;
    if(bytes>MAX_ARCHIVE)throw tooLarge();
    metadata.push({id,name:typeof record.name==='string'?record.name.slice(0,MAX_PHOTO_NAME):'Bild',mime:record.blob.type});
    files.push([`bilder/${id}.${ext}`,record.blob]);
  }
  const portable={...project,slides:project.slides.map(slide=>{
    const focus={};
    for(const id of slide.photos){
      const target=paths.get(id);
      if(slide.focus?.[id]&&!Object.hasOwn(focus,target))focus[target]=slide.focus[id];
    }
    return {...slide,focus,photos:[...new Set(slide.photos.map(id=>paths.get(id)))]};
  })};
  const manifest=new Blob([JSON.stringify({format:'noe-presentation',version:1,project:portable,photos:metadata})],{type:'application/json'});
  return zip([[manifestName,manifest],...files],options);
}
export async function loadPresentation(file, {signal,onProgress}={}) {
  signal?.throwIfAborted();
  const archive=await unzip(file,signal);
  const manifest=JSON.parse(await (await archive.extract(manifestName,'application/json')).text());
  if(manifest?.format!=='noe-presentation'||manifest.version!==1||!Array.isArray(manifest.project?.slides)||!Array.isArray(manifest.photos)||manifest.photos.length>MAX_PHOTOS||archive.entries.size!==manifest.photos.length+1)throw fail();
  const project=checkedProject(manifest.project),refs=new Set(project.slides.flatMap(slide=>slide.photos)),photos=new Map();
  if(refs.size!==manifest.photos.length||project.slides.length!==manifest.project.slides.length)throw fail();
  onProgress?.({phase:'read',done:0,total:manifest.photos.length});
  for(const item of manifest.photos) {
    signal?.throwIfAborted();
    if(!item||!refs.has(item.id)||photos.has(item.id)||typeof item.name!=='string'||!Object.hasOwn(formats,item.mime))throw fail();
    const blob=await archive.extract(`bilder/${item.id}.${formats[item.mime]}`,item.mime);
    await inspectPhotoHeader(blob);
    signal?.throwIfAborted();
    if(await photoKey(blob)!==item.id)throw fail();
    signal?.throwIfAborted();
    photos.set(item.id,{name:item.name.slice(0,MAX_PHOTO_NAME),blob});
    onProgress?.({phase:'read',done:photos.size,total:manifest.photos.length});
  }
  signal?.throwIfAborted();
  return {project,photos};
}
export function filename(value) {
  return (String(value).normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').trim().replace(/[. ]+$/g,'') || 'Präsentation').replace(/\.pre$/i,'')+'.pre';
}
