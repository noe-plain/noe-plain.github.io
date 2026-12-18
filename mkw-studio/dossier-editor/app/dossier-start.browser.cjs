const { server, local } = require("./dossier-test-server.cjs");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const [serve] = server.listeners("request");
let visits = 0;
server.removeListener("request", serve);
server.on("request", (req, res) => {
  if (req.url === local) {
    if (++visits === 2) return res.writeHead(503).end();
    res.setHeader("Cache-Control", "public, max-age=600");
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
    await page.locator('[data-recipe="short"]').click();
    const ready = last => page.waitForFunction(old => {
      const link = document.querySelector("#pdf-download[href]");
      return link && link.href !== old && link.href;
    }, last).then(handle => handle.jsonValue());
    const first = await ready(null);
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
    const illustrated = await ready(first);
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
    assert.deepEqual(errors, []);
    console.log("Dossier startup retry, body leading and image reuse passed");
  } finally {
    server.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
