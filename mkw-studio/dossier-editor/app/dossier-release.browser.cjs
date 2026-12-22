const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { execFileSync } = require("node:child_process");
const { extname, resolve, sep } = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// With DOSSIER_LIVE_ORIGIN set, run the same synthetic entry-point check on
// the published site. No account, customer data or writes to the server.
const publicOrigin = process.env.DOSSIER_LIVE_ORIGIN;
const workspace = resolve(__dirname, "../../..");
const mime = {".html":"text/html",".css":"text/css",".js":"text/javascript",
  ".mjs":"text/javascript",".wasm":"application/wasm",".svg":"image/svg+xml",
  ".otf":"font/otf",".ttf":"font/ttf",".typ":"text/plain",".pat":"application/octet-stream"};
const server = publicOrigin ? null : createServer(async (req,res) => {
  const path = new URL(req.url,"http://localhost").pathname;
  try {
    if (!/^\/mkw-studio\/[\w/.-]*$/.test(path))
      return res.writeHead(403).end();
    const full = resolve(workspace, "." + path, ...(path.endsWith("/") ? ["index.html"] : []));
    if (!full.startsWith(workspace + sep + "mkw-studio" + sep))
      return res.writeHead(403).end();
    const bytes=await readFile(full);
    res.writeHead(200, {"content-type":mime[extname(full)] || "application/octet-stream"});
    res.end(bytes);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});

(async () => {
  if (server) await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const origin = publicOrigin || `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.BROWSER_PATH});
    const page = await browser.newPage({acceptDownloads:true});
    const requested=[];
    page.on("request", req=>requested.push(req.url()));
    page.on("pageerror", e=>console.error(e.message));
    await page.goto(origin + "/mkw-studio/" + (publicOrigin ? "?dossier-check=" + Date.now() : ""));
    const links = page.locator("#toolsGrid article");
    assert.equal(await links.count(),5);
    for (const tool of ["studio","webp-konverter","signaturgenerator","dossier-editor","daten-trennen"])
      assert.equal(await links.filter({has:page.locator(`a[href*="/${tool}/"]`)}).count(),1,tool);
    await page.getByRole("link",{name:"Dossier-Editor öffnen"}).click();
    await page.getByRole("button",{name:/^Kurzdossier/}).click();
    const title=page.getByLabel("Projektname", { exact:true });
    await title.fill("Konzert für Schulklassen");
    await title.press("Tab");
    const cover=page.locator("#blocks > li").first();
    const upload=cover.getByLabel("Bild auswählen");
    const buffer=Buffer.from(await page.evaluate(async () => {
      const c=new OffscreenCanvas(840,1188),ctx=c.getContext("2d");
      ctx.fillStyle="#28394b";ctx.fillRect(0,0,840,1188);
      ctx.fillStyle="#465872";ctx.fillRect(0,0,420,1188);
      return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
    }));
    await upload.setInputFiles({name:"Testmotiv.png",mimeType:"image/png",buffer});
    await cover.locator("img").waitFor();
    await page.setViewportSize({ width: 1800, height: 1400 });
    await page.locator('#workspace[data-layout="wide"]').waitFor();
    const coverID = await cover.getAttribute("data-block-id");
    await page.locator('.block-dock [data-category="Text"]').click();
    const tool = page.locator('[data-block-tool="paragraph"]');
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => scrollY === 0);
    await tool.scrollIntoViewIfNeeded();
    const source = await tool.boundingBox(), target = await cover.boundingBox();
    const x = source.x + source.width / 2, y = source.y + source.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 9, y, { steps: 4 });
    await page.mouse.move(target.x + 48, target.y + 20, { steps: 12 });
    await page.waitForFunction(() =>
      document.querySelector("#blocks > li:nth-child(2)")?.dataset.dropEdge === "before",
    );
    await page.mouse.up();
    assert.equal(await cover.getAttribute("data-block-id"), coverID);
    assert.match(await page.locator("#blocks > li").nth(1).locator("h3").textContent(), /Absatz/);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.equal(await cover.getAttribute("data-block-id"), coverID);

    const body=page.locator("#blocks > li").nth(1).getByLabel("Text",{exact:true});
    await body.fill("Vermittlung für Schulklassen und Konzertveranstaltungen.");
    await body.press("Tab");
    assert.ok(await page.locator("#pdf-panel").isVisible());
    await page.getByRole("button",{name:"Zur PDF-Vorschau"}).click();
    await page.locator("#export-action").click();
    const download=page.getByRole("link",{name:"PDF herunterladen"});
    const timeout = publicOrigin ? 240000 : 25000;
    await download.waitFor({timeout});
    assert.equal(await download.getAttribute("href"),await page.locator("#pdf-open").getAttribute("href"));
    assert.match(await page.locator("#pdf-status").textContent(),/Schweizer Silbentrennung aktiv/);
    assert.match(await page.locator("#pdf-font-status").textContent(),/Replica LL/);
    const [file]=await Promise.all([page.waitForEvent("download"),download.click()]);
    const f=await file.path();
    assert.match(execFileSync("pdfinfo",[f],{encoding:"utf8"}),/^Pages:\s+2$/m);
    assert.match(execFileSync("pdftotext",["-f","1","-l","1",f,"-"],{encoding:"utf8"}).replace(/\s+/g," "),/KONZERT FÜR SCHULKLASSEN/);
    const fonts=execFileSync("pdffonts",[f],{encoding:"utf8"});
    assert.match(fonts,/ReplicaLL-Bold.*yes\s+yes/);
    assert.match(fonts,/ReplicaLL-Regular.*yes\s+yes/);
    for (const tail of ["compiler.wasm","brand-positive.svg","brand-negative.svg","dehyph-reformed.pat"])
      assert.ok(requested.some(url=>new URL(url).pathname.endsWith(tail)),tail);
    assert.ok(requested.every(url=>new URL(url).origin===origin));
    const fresh = await browser.newPage({ acceptDownloads: true });
    await fresh.goto(origin + "/mkw-studio/dossier-editor/app/");
    await fresh.getByRole("button", { name:/^Leeres Dossier/ }).click();
    const fixed = fresh.locator("#blocks > li:first-child");
    assert.equal(await fixed.getAttribute("data-block-type"), "cover");
    assert.equal(await fixed.getByRole("button", { name:"Titelseite entfernen" }).count(), 0);
    assert.equal(await fixed.getByRole("button", { name:"Titelseite duplizieren" }).count(), 0);
    await fresh.locator("#insert-end").click();
    await fresh.locator('[data-block-tool="cover"]').click();
    assert.equal(await fresh.locator("#blocks > li").count(), 1);
    await fresh.locator("#export-action").click();
    const emptyPDF = fresh.getByRole("link", { name:"PDF herunterladen" });
    await emptyPDF.waitFor({timeout});
    const [blank] = await Promise.all([fresh.waitForEvent("download"), emptyPDF.click()]);
    const blankPath = await blank.path();
    assert.match(execFileSync("pdfinfo", [blankPath], {encoding:"utf8"}), /^Pages:\s+1$/m);
    assert.match(execFileSync("pdftotext", [blankPath,"-"], {encoding:"utf8"}), /Ohne Titel/);
    await fresh.close();
    console.log("PASS Tool-Übersicht → Dossier → PDF mit Hausschrift, echter Wortmarke und reformierten Trennmustern");
  } finally {
    await browser?.close();
    server?.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
