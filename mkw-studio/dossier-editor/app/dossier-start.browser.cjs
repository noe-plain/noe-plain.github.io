const { server, local } = require("./dossier-test-server.cjs");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const [serve] = server.listeners("request");
let visits = 0, downloads = 0, release;
const waitForPreview = new Promise(resolve => { release = resolve; });
server.removeListener("request", serve);
server.on("request", (req, res) => {
  if (req.url === local) {
    if (++visits === 2) return res.writeHead(503).end();
    res.setHeader("Cache-Control", "public, max-age=600");
  }
  if (req.url.includes("compiler.wasm")) {
    downloads++;
    res.setHeader("Cache-Control", "max-age=0");
    return require("node:fs/promises").readFile(__dirname + "/pdf-engine/runtime/compiler.wasm").then(async bytes => {
      res.writeHead(200, {"Content-Type":"application/wasm"});
      res.write(bytes.subarray(0, 1_100_000));
      await waitForPreview;
      res.end(bytes.subarray(1_100_000));
    });
  }
  serve(req, res);
});

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      const decode = window.createImageBitmap;
      window.decodes = 0;
      window.createImageBitmap = (...args) => { window.decodes++; return decode(...args); };
    });
    const url = "http://127.0.0.1:" + server.address().port + local;
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith("/startup-worker.mjs"));
    assert.equal((await page.goto(url)).status(), 200);
    assert.equal(visits, 3);
    assert.deepEqual(await page.evaluate(() => caches.keys()), []);
    // Long-running PDF streams must not be tied to the lifetime of the
    // startup service worker. Use a small resource on the same runtime path.
    const [asset] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith("/pdf-engine/layout.typ")),
      page.evaluate(() => fetch("./pdf-engine/layout.typ").then(r => r.text())),
    ]);
    assert.ok(asset.ok());
    assert.equal(asset.fromServiceWorker(), false);
    await page.locator('[data-recipe="short"]').click();
    const ready = last => page.waitForFunction(old => {
      const link = document.querySelector("#pdf-download[href]");
      return link && link.href !== old && link.href;
    }, last).then(handle => handle.jsonValue());
    // No title-page view may depend on the large engine arriving first.
    await page.locator("#title").fill("Winterkonzert");
    await page.locator("#title").press("Tab");
    await page.locator('#first-view canvas[aria-label*="Winterkonzert"]').waitFor({timeout: 5000});
    assert.equal(await page.locator("#pdf-download").getAttribute("href"), null);
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 600;
      canvas.getContext("2d").fillRect(0, 0, 900, 600);
      return canvas.toDataURL().split(",")[1];
    });
    await page.locator("#blocks > li").first().locator("input[type=file]").setInputFiles({
      name: "probe.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
    });
    await page.waitForFunction(() => {
      const ctx = document.querySelector("#first-view canvas").getContext("2d");
      return ctx.getImageData(100, 700, 1, 1).data[0] < 10;
    }, null, {timeout:5000});
    const body = page.locator('[data-block-type="summary"]').first().getByLabel("Text", { exact: true });
    await body.fill("Konzert im Stadthaus");
    await body.press("End");
    await page.locator(".live-page[data-page='2'] .live-summary").filter({hasText:"Konzert im Stadthaus"}).waitFor();
    assert.equal(downloads, 0, "Live pages work before the PDF engine is requested");
    await page.locator("#live-prev").click();
    await page.locator("#first-view canvas").waitFor();
    await page.locator("#preview-mode").click();
    await page.locator("#pdf-summary").filter({hasText:"1 MB"}).waitFor({timeout:10000});
    await page.locator("#live-next").click();
    await page.locator(".live-page[data-page='2']").waitFor();
    assert.equal(await page.locator("#pdf-download").getAttribute("href"), null);
    release();
    const illustrated = await ready(null);
    await page.locator("#pdf-canvas[data-page]").waitFor();
    assert.ok(await page.locator("#first-view").isHidden());
    const count = await page.evaluate(() => window.decodes);
    assert.ok(count > 0);
    const field = page.locator('[data-block-type="summary"]').first().getByLabel("Text", { exact: true });
    assert.ok(await field.evaluate(el => {
      const css = getComputedStyle(el);
      return Math.abs(parseFloat(css.lineHeight) / parseFloat(css.fontSize) - 1.2) < .001;
    }));
    await field.fill("Nur der Text hat sich geändert.");
    await ready(illustrated);
    assert.equal(await page.evaluate(() => window.decodes), count);
    await field.press("Tab");
    await page.getByText("Entwurf in diesem Browser gespeichert.", {exact:true}).waitFor();
    await page.waitForFunction(async () => {
      const keys = await caches.keys();
      const name = keys.find(key => key.startsWith("dossier-compiler:"));
      return name && (await (await caches.open(name)).keys()).length === 1;
    });
    await page.reload();
    await page.locator("#preview-mode").click();
    await page.locator("#pdf-canvas[data-page]").waitFor();
    assert.equal(downloads, 1, "reopening uses the compiled engine's versioned bytes");
    assert.deepEqual(errors, []);
    console.log("Dossier startup retry, body leading and image reuse passed");
  } finally {
    release();
    server.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
