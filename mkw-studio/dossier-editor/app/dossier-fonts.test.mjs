import { test } from "node:test";
import assert from "node:assert/strict";
import { fontInfo } from "./dossier-fonts.mjs";

function testHeader(flag) {
  const output = new Uint8Array(91);
  const v = new DataView(output.buffer);
  v.setUint32(0,0x00010000);
  v.setUint16(4,2);
  v.setUint32(12,0x4f532f32);
  v.setUint32(20,44);
  v.setUint32(24,10);
  v.setUint32(28,0x6e616d65);
  v.setUint32(36,54);
  v.setUint32(40,30);
  v.setUint16(52,flag);
  v.setUint16(56,1);
  v.setUint16(58,18);
  v.setUint16(60,3);
  v.setUint16(64,1033);
  v.setUint16(66,1);
  v.setUint16(68,12);
  for (const [i,c] of [..."Notura"].entries()) v.setUint16(72 + i*2,c.charCodeAt(0));
  return output;
}
test("font family plus conservative embedding flags for a subset in PDF",()=>{
  for (const flag of [0,4,8]) assert.deepEqual(fontInfo(testHeader(flag)),{family:"Notura"});
  for (const flag of [1,2,12,256,512,1024]) assert.throws(()=>fontInfo(testHeader(flag)),/Teilschrift/);
});
test("truncated and unsupported containers never enter the font engine",()=>{
  const outside=testHeader(0);
  new DataView(outside.buffer).setUint32(20,0xffffffff);
  assert.throws(()=>fontInfo(outside),/Schriftdateien/);
  const collection = testHeader(0);
  new DataView(collection.buffer).setUint32(0,0x74746366);
  assert.throws(()=>fontInfo(collection),/Schriftdateien/);
});
