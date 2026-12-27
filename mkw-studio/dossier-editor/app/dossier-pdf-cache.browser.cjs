const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");

(async () => {
  const root = resolve(__dirname, "../..");
  const server = createServer(async (req, res) => {
    if (req.url === "/") return res.writeHead(200, {"Content-Type":"text/html"}).end("<!doctype html><title>Crop cache test</title>");
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (!/^\/(?:dossier-editor\/app|studio\/static\/mkw-zip)\/[a-zA-Z0-9.-]+\.mjs$/.test(path)) return res.writeHead(404).end();
      res.writeHead(200, {"Content-Type":"text/javascript"}).end(await readFile(resolve(root, "." + path)));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({ executablePath: process.env.BROWSER_PATH });
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port);
    const result = await page.evaluate(async () => {
      const { makePdfWorker } = await import("/dossier-editor/app/dossier-pdf.mjs");
      const { newDossier } = await import("/dossier-editor/app/dossier-model.mjs");
      const { importRaster } = await import("/dossier-editor/app/dossier-media.mjs");
      const project = newDossier();
      const media = new Map();
      let seed = 123456789;
      const random = () => {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        return seed >>> 0;
      };
      for (let i=0; i<4; i++) {
        const canvas = new OffscreenCanvas(2400, 1100);
        const ctx = canvas.getContext("2d");
        const data = ctx.createImageData(canvas.width, canvas.height);
        const rgba = new Uint32Array(data.data.buffer);
        for (let p=0; p<rgba.length; p++) rgba[p] = random();
        ctx.putImageData(data,0,0);
        const {blob,meta} = await importRaster(await canvas.convertToBlob({type:"image/png"}));
        media.set(meta.hash,blob);
        project.assets.push(meta);
        project.blocks.push({id:"image-"+i, type:"image",image:{asset:meta.hash,format:"auto",focus:{x:0.5,y:0.5}}});
      }
      let decoded=0;
      const decode = window.createImageBitmap;
      window.createImageBitmap = (...args) => {decoded++; return decode(...args);};
      const hashes = [], counts=[], durations=[], sizes=[];
      // Only replace the Typst compiler: real rasterization and buffer ownership
      // are exercised, including the byte-for-byte worker input.
      window.Worker = class extends EventTarget {
        terminate() {}
        async postMessage(message, transfers) {
          const copy = structuredClone(message,{transfer:transfers});
          const digests = await Promise.all(copy.rasters.map(async r=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",r.bytes)), b=>b.toString(16).padStart(2,"0")).join("")));
          hashes.push(digests);
          sizes.push(copy.rasters.map(r=>r.bytes.byteLength));
          this.dispatchEvent(new MessageEvent("message",{data:{id:copy.id,bytes:new TextEncoder().encode("%PDF-1").buffer}}));
        }
      };
      const engine=makePdfWorker();
      for (let i=0;i<3;i++) {
        project.title="Text edit "+i;
        decoded=0;
        const start=performance.now();
        await engine.build(project,media,"high",undefined);
        durations.push(performance.now()-start);
        counts.push(decoded);
      }
      engine.clearCrops();
      decoded=0;
      await engine.build(project,media,"high",undefined);
      counts.push(decoded);
      // Removing the first two images frees their cache slots for the
      // new working set. Reopening that set then decodes nothing.
      project.blocks = project.blocks.slice(2);
      decoded=0;
      await engine.build(project,media,"high",undefined);
      counts.push(decoded);
      decoded=0;
      await engine.build(project,media,"high",undefined);
      counts.push(decoded);
      const asset=project.blocks[0].image.asset;
      const original=media.get(asset);
      media.set(asset,original.slice(0,original.size,original.type));
      decoded=0;
      await engine.build(project,media,"high",undefined);
      counts.push(decoded);
      return {counts,hashes,sizes,durations};
    });
    console.log(JSON.stringify(result));
    assert.equal(result.counts[0],4);
    assert.ok(result.sizes[0].reduce((a,b)=>a+b,0)>24*1024**2, "fixture must exceed cache capacity");
    assert.ok(result.counts[1]<4 && result.counts[1]>0,"preserve working-set crops beyond capacity");
    assert.equal(result.counts[2], result.counts[1]);
    assert.equal(result.counts[3],4,"explicit clear discards all crops");
    assert.deepEqual(result.counts.slice(4),[2,0,1],"evict unused entries, invalidate replaced Blob");
    for (const hashes of result.hashes.slice(0,4)) assert.deepEqual(hashes,result.hashes[0]);
    for (const hashes of result.hashes.slice(4)) assert.deepEqual(hashes,result.hashes[0].slice(2));
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
