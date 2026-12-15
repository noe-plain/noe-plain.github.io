const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const { resolve, extname } = require("node:path");
const { chromium, firefox } = require("playwright");
(async () => {
  const root = resolve("dist");
  const mime = { ".mjs": "text/javascript", ".wasm": "application/wasm", ".html": "text/html", ".ttf": "font/ttf" };
  const server = createServer(async (req, res) => {
    const target = resolve(root, "." + new URL(req.url, "http://localhost").pathname);
    if (!target.startsWith(root + "/")) return res.writeHead(404).end();
    try {
      const bytes = await readFile(target);
      res.writeHead(200, {"Content-Type": mime[extname(target)] ?? "text/plain"}).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const origin = "http://127.0.0.1:" + server.address().port;
  const name = process.env.BROWSER === "firefox" ? "firefox" : "chromium";
  let browser;
  try {
    browser = await ({ chromium, firefox })[name].launch({ executablePath: process.env.BROWSER_PATH });
    const page = await browser.newPage();
    const outgoing = [];
    await page.context().route("**/*", (route) => {
      if (route.request().url().startsWith(origin + "/")) return route.continue();
      outgoing.push(route.request().url());
      return route.abort();
    });
    page.on("pageerror", (err) => console.error(err));
    await page.goto(origin + "/index.html");
    for (let i = 0; i < 2; i++) {
      await page.locator("button").click();
      await page.locator("button:enabled").waitFor();
      console.log(name, await page.locator("[role=status]").textContent());
      const { preview, download } = await page.evaluate(async () => {
        const frame = document.querySelector("iframe");
        const link = document.querySelector("a");
        if (!frame.src || !link.href) return {};
        return { preview: Array.from(new Uint8Array(await (await fetch(frame.src)).arrayBuffer())),
          download: Array.from(new Uint8Array(await (await fetch(link.href)).arrayBuffer())) };
      });
      assert.ok(preview?.length);
      assert.deepEqual(preview, download);
      const ready = page.waitForEvent("download");
      await page.locator("a").click();
      const saved = await ready;
      await saved.saveAs(name + ".pdf");
      assert.deepEqual(await readFile(name + ".pdf"), Buffer.from(preview));
    }
    assert.deepEqual(outgoing, []);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
