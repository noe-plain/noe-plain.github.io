// Header inspection keeps malformed or oversized files out of the browser decoder.
// PNG IHDR, JPEG SOF, WebP RIFF (VP8/VP8L/VP8X); the browser validates full pixels.
export const MAX_IMAGE_BYTES = 32 * 1024 ** 2;
export const MAX_IMAGE_PIXELS = 50_000_000;
const MAX_SOURCE_EDGE = 16384;
const MAX_OUTPUT_HEIGHT = 2048;
const supported = new Set(['image/png','image/jpeg','image/webp']);
const invalid = () => Error('Das Bild konnte nicht gelesen werden. Bitte PNG, JPG oder WebP auswählen.');
const dimensionsError = () => Error('Das Bild ist zu gross oder zu schmal. Bitte verkleinern oder zuschneiden.');
const ascii = (bytes,start,end) => String.fromCharCode(...bytes.subarray(start,end));
const jpegSOF = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
export function imageDimensions(bytes, type, fileSize = bytes.length) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), n=bytes.length;
  if(type==='image/png'){
    if(n<24||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||view.getUint32(8)!==13||ascii(bytes,12,16)!=='IHDR')return null;
    return {width:view.getUint32(16),height:view.getUint32(20)};
  }
  if(type==='image/jpeg'){
    if(n<4||bytes[0]!==0xff||bytes[1]!==0xd8)return null;
    let offset=2;
    while(offset<n){
      if(bytes[offset++]!==0xff)return null;
      while(offset<n&&bytes[offset]===0xff)offset++;
      if(offset>=n)return null;
      const marker=bytes[offset++];
      if(marker===0xda||marker===0xd9||marker===0x00)return null;
      if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
      if(offset+2>n)return null;
      const size=view.getUint16(offset);
      if(size<2||offset+size>n)return null;
      if(jpegSOF.has(marker)){
        if(size<8)return null;
        return {width:view.getUint16(offset+5),height:view.getUint16(offset+3)};
      }
      offset+=size;
    }
    return null;
  }
  if(type==='image/webp'){
    if(n<25||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,12)!=='WEBP'||view.getUint32(4,true)+8>fileSize)return null;
    const format=ascii(bytes,12,16), chunkSize=view.getUint32(16,true);
    if(chunkSize+20>fileSize)return null;
    if(format==='VP8X'&&n>=30&&chunkSize>=10){
      const u24=i=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536;
      return {width:u24(24)+1,height:u24(27)+1};
    }
    if(format==='VP8L'&&chunkSize>=5&&bytes[20]===0x2f){
      const packed=view.getUint32(21,true);
      return {width:(packed&0x3fff)+1,height:((packed>>>14)&0x3fff)+1};
    }
    if(format==='VP8 '&&chunkSize>=10&&n>=30&&(bytes[20]&1)===0&&bytes[23]===0x9d&&bytes[24]===0x01&&bytes[25]===0x2a)
      return {width:view.getUint16(26,true)&0x3fff,height:view.getUint16(28,true)&0x3fff};
  }
  return null;
}
function checkedDimensions(dimensions){
  if(!dimensions)throw invalid();
  const {width,height}=dimensions;
  if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=MAX_SOURCE_EDGE)||width*height>MAX_IMAGE_PIXELS)throw dimensionsError();
  return dimensions;
}
export async function inspectImage(file, signal){
  if(!file||!supported.has(file.type))throw Error('Bitte PNG, JPG oder WebP auswählen.');
  if(!file.size||file.size>MAX_IMAGE_BYTES)throw Error('Bitte ein Bild mit höchstens 32 MB auswählen.');
  signal?.throwIfAborted();
  const head=new Uint8Array(await file.slice(0, Math.min(file.size,1024*1024)).arrayBuffer());
  signal?.throwIfAborted();
  let dimensions=imageDimensions(head,file.type,file.size);
  // JPEG APP metadata can be larger than the first MiB. The full fallback is
  // still bounded by MAX_IMAGE_BYTES and only used when the header is unclear.
  if(!dimensions&&file.type==='image/jpeg'&&file.size>head.length){
    dimensions=imageDimensions(new Uint8Array(await file.arrayBuffer()),file.type,file.size);
    signal?.throwIfAborted();
  }
  return checkedDimensions(dimensions);
}
export function outputDimensions(width,height,isLogo){
  checkedDimensions({width,height});
  if(height>width*8)throw dimensionsError();
  const scale=Math.min(1,(isLogo?640:840)/width,MAX_OUTPUT_HEIGHT/height);
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
async function boundedBitmap(file,signal){
  let timer, expired=false;
  const task=createImageBitmap(file).then(bitmap=>{
    if(expired||signal.aborted){bitmap.close();throw new DOMException('Bildverarbeitung abgebrochen.','AbortError');}
    return bitmap;
  });
  try{
    return await Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>{expired=true;reject(Error('Bild konnte nicht rechtzeitig geladen werden.'));},12000);
    })]);
  }finally{clearTimeout(timer);}
}
function dataURL(file,signal){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    const abort=()=>reader.abort();
    const done=(error,value)=>{signal.removeEventListener('abort',abort);error?reject(error):resolve(value);};
    reader.onload=()=>done(null,reader.result);
    reader.onerror=()=>done(invalid());
    reader.onabort=()=>done(new DOMException('Bildverarbeitung abgebrochen.','AbortError'));
    signal.throwIfAborted();
    signal.addEventListener('abort',abort,{once:true});
    try{reader.readAsDataURL(file);}catch(error){done(error);}
  });
}
export async function prepareImage(file,{isLogo=false,designer=false,signal}){
  await inspectImage(file,signal);
  signal.throwIfAborted();
  let bitmap,canvas;
  try{
    bitmap=await boundedBitmap(file,signal);
    signal.throwIfAborted();
    checkedDimensions(bitmap);
    if(designer){
      if(bitmap.width!==840||bitmap.height!==360)throw Error('Der Konzertbanner muss 840 × 360 px gross sein.');
      return {width:840,height:360,data:await dataURL(file,signal)};
    }
    const {width,height}=outputDimensions(bitmap.width,bitmap.height,isLogo);
    canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw invalid();
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
    ctx.drawImage(bitmap,0,0,width,height);
    const data=canvas.toDataURL(isLogo?'image/png':'image/jpeg',.92);
    if(!data.startsWith('data:image/'))throw invalid();
    return {width,height,data};
  }finally{
    bitmap?.close();
    if(canvas)canvas.width=canvas.height=1;
  }
}
