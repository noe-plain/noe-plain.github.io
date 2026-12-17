const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFile, writeFile } = require("node:fs/promises");
const { createHash } = require("node:crypto");
const { join } = require("node:path");
const { performance } = require("node:perf_hooks");

// Invoked by the real editor PDF browser harness, with its same-origin server.
module.exports = async function testLongPdf({ browser, url, temp }) {
  const { readDossier, newDossier } = await import("./dossier-model.mjs");
  const { encodeDossier, decodeDossier } = await import("./dossier-file.mjs");
  const { rasterInfo } = await import("./dossier-media.mjs");
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1800, height: 900 } });
  const page = await context.newPage();
  const external = [];
  const origin = new URL(url).origin;
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.goto(url);
  const assets = new Map(), meta = [];
  const dimensions = [[3600, 2400], [3300, 2200], [2600, 3200], [4000, 2250]];
  for (const [seed, [width, height]] of dimensions.entries()) {
    const bytes = await page.evaluate(async ({ seed, width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createLinearGradient(0, height, width, 0);
      gradient.addColorStop(0, ["#225165", "#78314f", "#178755", "#155280"][seed]);
      gradient.addColorStop(1, "#b39874");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      let state = seed + 15;
      const rand = () => ((state = Math.imul(state, 1664525) + 1013904223 | 0) >>> 0) / 2 ** 32;
      for (let i = 0; i < 4000; i++) {
        ctx.fillStyle = i % 2 ? "#140a1c10" : "#f6eec620";
        ctx.fillRect(rand() * width, rand() * height, 2 + rand() * 100, 2 + rand() * 110);
      }
      return [...new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.96 })).arrayBuffer())];
    }, { seed, width, height });
    const src = Buffer.from(bytes);
    const info = rasterInfo(src);
    const blob = new Blob([src], {type:info.mime});
    const item = {...info, hash:createHash("sha256").update(src).digest("hex"), bytes:src.length, name:"Probe-" + seed + ".jpg"};
    meta.push(item);
    assets.set(item.hash, blob);
  }
  const photo = (i, format = "auto") => ({
    image: { asset: meta[i].hash, format, focus: {x:0.6,y:0.4} },
    alt: "Synthetische Farbflächen Motiv " + i,
    credit: "Satzprobe – fiktives Motiv",
  });
  const paragraph = "Das Programm verbindet gemeinsames Musizieren mit ersten Einblicken in die Probenarbeit. Schulen und Ensembles planen die Begegnungen zusammen. Eine Rückmeldung nach dem Besuch hilft dem Team, die nächste Etappe vorzubereiten. Für die Vermittlung sind eigene Termine eingeplant. ";
  const chapters = Array.from({length: 16}, (_, i) => {
    const key = String(i + 1).padStart(2, "0");
    return [
      {id:"heading-" + key, type:"heading", level:2, runs:[{text:"Kapitelprobe " + key}]},
      {id:"text-" + key, type:"paragraph", runs:Array.from({length:24}, (_, j) => [
        ...(j ? [{break:"paragraph"}] : []),
        {text:`Absatzanker ${key}-${String(j + 1).padStart(2,"0")}. ` + paragraph},
      ]).flat()},
      ...(i % 5 === 0 ? [{id:"image-" + key,type:"image",...photo(i / 5, "wide"),caption:"Bildprobe " + key}] : []),
    ];
  }).flat();
  const model = readDossier({
    ...newDossier("blank"), title:"Langes Dossier – Satzprobe", assets:meta,
    blocks:[
      {id:"cover", type:"cover", title:"Musikvermittlung – Satzprobe", ...photo(0)},
      ...chapters,
      {id:"table",type:"table",columns:["Etappe","Tätigkeit","Teilnehmende"],
        rows:Array.from({length:96}, (_, i) => ["Etappenprobe " + (i + 1),"Workshop und Probe",String(20+i)])},
      {id:"budget",type:"budget",title:"Finanzierung",finance:{
        income:[{label:"Eigenbeitrag",cents:300000}],
        expenses:Array.from({length:80}, (_,i) => ({label:"Kostenprobe " + (i + 1), cents:6250})),requested:145000}},
      {id:"contact",type:"contact",title:"Kontakt",runs:[{text:"Schlussanker",href:"https://example.org/kontakt"}]},
    ],
  });
  const file = join(temp, "lang.dossier");
  const fixture = await encodeDossier(model, assets);
  await writeFile(file, new Uint8Array(await fixture.arrayBuffer()));
  const started = performance.now();
  await page.locator("#file").setInputFiles(file);
  await page.locator("#block-contact").waitFor({timeout:30000});
  const importMs = Math.round(performance.now()-started);
  await page.locator("#export-action").click();
  const download = page.locator("#pdf-download");
  const metrics = [];
  let pageCount;
  for (const profile of ["high", "mail"]) {
    const start = performance.now();
    if (profile !== "high") await page.locator("#pdf-profile").selectOption(profile);
    await download.waitFor({timeout:45000});
    const ms = Math.round(performance.now()-start);
    const href = await download.getAttribute("href");
    assert.equal(href, await page.locator("#pdf-open").getAttribute("href"));
    const [saving] = await Promise.all([page.waitForEvent("download"), download.click()]);
    const pdf = join(temp, profile + "-long.pdf");
    await saving.saveAs(pdf);
    const bytes = await readFile(pdf);
    const digest = await page.evaluate(async (u) => {
      const pdf = await (await fetch(u)).arrayBuffer();
      return [...new Uint8Array(await crypto.subtle.digest("SHA-256", pdf))].map((b) => b.toString(16).padStart(2,"0")).join("");
    }, href);
    assert.equal(digest, createHash("sha256").update(bytes).digest("hex"));
    const poppler = (cmd, args) => execFileSync(cmd, args, {encoding:"utf8"});
    const info = poppler("pdfinfo", [pdf]);
    const n = Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
    assert.ok(n > 30 && n < 70, info);
    assert.match(info, /^Page size:.*A4/m);
    pageCount ??= n;
    assert.equal(n,pageCount,"Profiles must preserve pagination");
    const sheets = poppler("pdftotext", [pdf,"-"]).replaceAll("\u00ad", "").split("\f").slice(0,n);
    for (let i = 1; i <= 16; i++) {
      const key = String(i).padStart(2,"0");
      const first = sheets.findIndex((s) => s.includes("KAPITELPROBE " + key));
      assert.ok(first > 0);
      assert.ok(sheets[first].includes(`Absatzanker ${key}-01`), "Heading follows its content");
      for (let j = 1; j <= 24; j++) assert.ok(sheets.some((s) => s.includes(`Absatzanker ${key}-${String(j).padStart(2,"0")}`)));
    }
    assert.match(sheets.at(-1), /Schlussanker/);
    assert.ok(sheets.filter((s) => /Etappe/.test(s) && /Tätigkeit/.test(s)).length >= 2);
    for (let i = 1; i <= 96; i++) assert.ok(sheets.some((s) => new RegExp(`Etappenprobe ${i}(?!\\d)`).test(s)));
    for (let i = 1; i <= 80; i++) assert.ok(sheets.some((s) => new RegExp(`Kostenprobe ${i}(?!\\d)`).test(s)));
    assert.match(sheets.join(" "), /Finanzierungsbedarf: CHF 2’000\.00/);
    const images = poppler("pdfimages", ["-list", pdf]).split("\n").map((s) => s.trim().split(/\s+/)).filter((r) => r[2] === "image");
    assert.equal(images.length, 5);
    const edges = images.map((r) => Math.max(+r[3],+r[4])).sort((a,b) => a-b);
    assert.deepEqual(edges, profile === "high" ? [2400,2600,3000,3000,3000] : [1000,1000,1000,1000,1000]);
    assert.match(poppler("pdffonts", [pdf]), /DejaVu|ReplicaLL/);
    assert.match(poppler("pdfinfo", ["-url",pdf]), /https:\/\/example\.org\/kontakt/);
    await page.locator("#pdf-pages").selectOption(String(n));
    await page.locator(`#pdf-canvas[data-page="${n}"]`).waitFor({timeout:15000});
    metrics.push({profile,pages:n,bytes:bytes.length,readyMs:ms});
  }
  assert.ok(metrics[1].bytes < metrics[0].bytes);
  await page.locator("#file-menu > summary").click();
  const [saving] = await Promise.all([page.waitForEvent("download"),page.locator("#save").click()]);
  const savedFile = join(temp,"abgelegt.dossier");
  await saving.saveAs(savedFile);
  const restored = await decodeDossier(new Blob([await readFile(savedFile)]));
  assert.deepEqual(restored.model, model);
  for (const [id, src] of assets)
    assert.deepEqual(Buffer.from(await restored.assets.get(id).arrayBuffer()),Buffer.from(await src.arrayBuffer()));
  const reopened = await context.newPage();
  await reopened.goto(url);
  await reopened.locator("#file").setInputFiles(savedFile);
  await reopened.locator("#block-contact").waitFor({timeout:30000});
  assert.equal(await reopened.locator("#blocks > li").count(),model.blocks.length);
  assert.deepEqual(external,[]);
  console.log("PASS long dossier " + JSON.stringify({browser:browser.version(), blocks:model.blocks.length, projectBytes:fixture.size, importMs, profiles:metrics}));
  await context.close();
};
