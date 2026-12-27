import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectPhotoHeader,decodePhotoWithTimeout } from './image-header.mjs';
const blob=(bytes,type)=>new Blob([bytes],{type:'image/'+type});
const png=(w,h)=>{
  const bytes=new Uint8Array(33),view=new DataView(bytes.buffer);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  view.setUint32(16,w);view.setUint32(20,h);
  return blob(bytes,'png');
};
const jpeg=(w,h,metadata=[])=>blob(Uint8Array.from([255,216,...metadata,255,192,0,11,8,h>>>8,h&255,w>>>8,w&255,1,1,17,0,255,217]),'jpeg');
const webp=(format,w,h)=>{
  const bytes=new Uint8Array(30),v=new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF'),0);v.setUint32(4,22,true);
  bytes.set(new TextEncoder().encode('WEBP'+format),8);v.setUint32(16,10,true);
  if(format==='VP8X'){
    for(const [offset,value] of [[24,w-1],[27,h-1]])
      for(let i=0;i<3;i++)bytes[offset+i]=(value>>>(i*8))&255;
  }else if(format==='VP8L'){
    bytes[20]=0x2f;v.setUint32(21,((w-1)|((h-1)<<14))>>>0,true);
  }else{
    bytes.set([0x9d,1,0x2a],23);v.setUint16(26,w,true);v.setUint16(28,h,true);
  }
  return blob(bytes,'webp');
};
test('PNG, JPEG and all WebP header formats have checked source dimensions',async()=>{
  for(const image of [png(6000,4000),jpeg(6000,4000),...['VP8X','VP8L','VP8 '].map(format=>webp(format,6000,4000))])
    assert.deepEqual(await inspectPhotoHeader(image),{width:6000,height:4000});
  for(const image of [png(20000,20000),jpeg(20000,20000),...['VP8X','VP8L','VP8 '].map(format=>webp(format,16000,16000)),png(0,1200)])
    await assert.rejects(inspectPhotoHeader(image),/gross oder ungültig/);
});
test('large JPEG metadata is tolerated, incomplete headers are rejected, AVIF/DNL retain browser validation',async()=>{
  const segment=[255,225,255,255,...new Uint8Array(65533)], image=jpeg(4000,6000,segment);
  assert.deepEqual(await inspectPhotoHeader(image),{width:4000,height:6000});
  for(const image of [png(400,300),jpeg(400,300),webp('VP8X',400,300)])
    await assert.rejects(inspectPhotoHeader(image.slice(0,12,image.type)));
  assert.equal(await inspectPhotoHeader(jpeg(480,0)),null);
  assert.equal(await inspectPhotoHeader(blob([0],'avif')),null);
});
test('native decode timeout rejects a stalled image and propagates real decoder failures',async()=>{
  await assert.rejects(decodePhotoWithTimeout({decode:()=>new Promise(()=>{})},5),/rechtzeitig/);
  await assert.rejects(decodePhotoWithTimeout({decode:()=>Promise.reject(Error('kaputt'))}),/kaputt/);
  await decodePhotoWithTimeout({decode:()=>Promise.resolve()});
});

test('shared reader applies the caller edge limit and accepts explicitly supplied MIME',async()=>{
  const {inspectImageHeader}=await import('../shared/image-header.mjs');
  const photo=png(4000,2000);
  assert.deepEqual(await inspectImageHeader(photo.slice(0,photo.size),{type:'image/png',maxPixels:100_000_000}),{width:4000,height:2000});
  await assert.rejects(inspectImageHeader(photo,{maxPixels:100_000_000,maxEdge:3840}),/gross oder ungültig/);
  assert.deepEqual(await inspectImageHeader(png(3840,2160),{maxPixels:100_000_000,maxEdge:3840}),{width:3840,height:2160});
});
