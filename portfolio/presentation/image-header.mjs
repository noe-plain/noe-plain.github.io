// Read dimensions before sending untrusted image data to the browser decoder.
// PNG (W3C PNG3), JPEG (T.81), WebP container (RFC 9649).
import { MAX_PIXELS } from './model.mjs?v=20261227-archive';
const jpegSOF=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
const ascii=(bytes,start,end)=>String.fromCharCode(...bytes.subarray(start,end));
const invalid=()=>Error('Bildformat oder Bildkopf ist ungültig.');
function check(width,height){
  if(!width||!height||width*height>MAX_PIXELS)throw Error('Bild ist zu gross oder ungültig.');
  return {width,height};
}
function jpegDimensions(bytes){
  const n=bytes.length,view=new DataView(bytes.buffer,bytes.byteOffset,n);
  if(n<4||bytes[0]!==0xff||bytes[1]!==0xd8)throw invalid();
  let offset=2;
  while(offset<n){
    if(bytes[offset++]!==0xff)throw invalid();
    while(offset<n&&bytes[offset]===0xff)offset++;
    if(offset>=n)return undefined; // The header may extend beyond our first read.
    const marker=bytes[offset++];
    if(marker===0xda||marker===0xd9||marker===0x00)throw invalid();
    if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
    if(offset+2>n)return undefined;
    const size=view.getUint16(offset);
    if(size<2)throw invalid();
    if(offset+size>n)return undefined;
    if(jpegSOF.has(marker)){
      if(size<8)throw invalid();
      const width=view.getUint16(offset+5),height=view.getUint16(offset+3);
      // A rare DNL JPEG can specify its height after the initial scan.
      if(!height&&width)return null;
      return check(width,height);
    }
    offset+=size;
  }
}
export async function inspectPhotoHeader(blob){
  // AVIF can store multiple spatial extents for primary/auxiliary items,
  // tiles, or layers. Leave interpretation to the native decoder rather
  // than rejecting legal images based on a guessed ispe box.
  if(blob.type==='image/avif')return null;
  const bytes=new Uint8Array(await blob.slice(0,blob.type==='image/jpeg'?65536:33).arrayBuffer());
  const n=bytes.length,view=new DataView(bytes.buffer,bytes.byteOffset,n);
  if(blob.type==='image/png'){
    if(n<33||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||view.getUint32(8)!==13||ascii(bytes,12,16)!=='IHDR')throw invalid();
    return check(view.getUint32(16),view.getUint32(20));
  }
  if(blob.type==='image/jpeg'){
    let dimensions=jpegDimensions(bytes);
    // Large EXIF/ICC segments may precede the frame header; file length is
    // already capped by the caller. Do not reject valid large metadata.
    if(dimensions===undefined&&blob.size>n)dimensions=jpegDimensions(new Uint8Array(await blob.arrayBuffer()));
    if(dimensions===undefined)throw invalid();
    return dimensions;
  }
  if(blob.type==='image/webp'){
    if(n<25||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,12)!=='WEBP'||view.getUint32(4,true)+8>blob.size)throw invalid();
    const format=ascii(bytes,12,16),size=view.getUint32(16,true);
    if(size+20>blob.size)throw invalid();
    if(format==='VP8X'&&n>=30&&size>=10){
      const u24=i=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536;
      return check(u24(24)+1,u24(27)+1);
    }
    if(format==='VP8L'&&size>=5&&bytes[20]===0x2f){
      const packed=view.getUint32(21,true);
      return check((packed&0x3fff)+1,((packed>>>14)&0x3fff)+1);
    }
    if(format==='VP8 '&&n>=30&&size>=10&&(bytes[20]&1)===0&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a)
      return check(view.getUint16(26,true)&0x3fff,view.getUint16(28,true)&0x3fff);
  }
  throw invalid();
}
export async function decodePhotoWithTimeout(image,ms=15000){
  let timer;
  try{
    await Promise.race([image.decode(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Bild konnte nicht rechtzeitig geladen werden.')),ms);
    })]);
  }finally{clearTimeout(timer);}
}
