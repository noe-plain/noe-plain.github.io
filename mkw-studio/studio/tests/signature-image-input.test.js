const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../../signaturgenerator/image-input.mjs');
function png(width,height) {
  const data = new Uint8Array(24), view=new DataView(data.buffer);
  data.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  view.setUint32(16,width);view.setUint32(20,height);
  return data;
}
test('signature image header limits reject oversized or incomplete raster files before decoding',async()=>{
  const {inspectImage,MAX_IMAGE_BYTES,outputDimensions}=await load();
  assert.deepEqual(await inspectImage(new Blob([png(1200,400)],{type:'image/png'})),{width:1200,height:400});
  await assert.rejects(inspectImage(new Blob([png(12000,12000)],{type:'image/png'})),/zu gross/);
  await assert.rejects(inspectImage(new Blob([png(100,100).subarray(0,20)],{type:'image/png'})),/nicht gelesen/);
  class Huge extends Blob {get size(){return MAX_IMAGE_BYTES+1;} slice(){assert.fail('Oversize file must not be read');}}
  await assert.rejects(inspectImage(new Huge([],{type:'image/png'})),/32 MB/);
  assert.deepEqual(outputDimensions(1200,400,false),{width:840,height:280});
  assert.deepEqual(outputDimensions(100,600,false),{width:100,height:600});
  assert.throws(()=>outputDimensions(10,10000,false),/zu schmal/);
  assert.deepEqual(outputDimensions(1000,6000,false),{width:341,height:2048});
});
test('JPEG SOF and all three WebP container varieties give bounded dimensions',async()=>{
  const {imageDimensions}=await load();
  const jpeg=Uint8Array.of(0xff,0xd8,0xff,0xe0,0,4,0,0,0xff,0xc2,0,8,8,0x01,0x68,0x03,0x48,3);
  assert.deepEqual(imageDimensions(jpeg,'image/jpeg'),{width:840,height:360});
  assert.equal(imageDimensions(jpeg.subarray(0,15),'image/jpeg'),null);
  const webp=(type,chunk)=>{
    const bytes=new Uint8Array(20+chunk.length),view=new DataView(bytes.buffer);
    bytes.set(Buffer.from('RIFF'));view.setUint32(4,bytes.length-8,true);
    bytes.set(Buffer.from('WEBP'+type),8);view.setUint32(16,chunk.length,true);
    bytes.set(chunk,20);return bytes;
  };
  const vp8x=Uint8Array.of(0,0,0,0,0x47,0x03,0,0x67,0x01,0);
  const vp8=Uint8Array.of(0,0,0,0x9d,1,0x2a,0x48,3,0x68,1);
  const vp8l=new Uint8Array(5);vp8l[0]=0x2f;new DataView(vp8l.buffer).setUint32(1,839|(359<<14),true);
  for(const [type,chunk] of [['VP8X',vp8x],['VP8 ',vp8],['VP8L',vp8l]])
    assert.deepEqual(imageDimensions(webp(type,chunk),'image/webp'),{width:840,height:360});
  const bad=webp('VP8X',vp8x);new DataView(bad.buffer).setUint32(16,0xffffffff,true);
  assert.equal(imageDimensions(bad,'image/webp'),null);
});
