const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile, mkdtemp, writeFile, rm } = require("node:fs/promises");
const { resolve, join } = require("node:path");
const { tmpdir } = require("node:os");
const playwright = require("playwright");

(async () => {
  const root = resolve(__dirname, "../..");
  const temp = await mkdtemp(join(tmpdir(), "dossier-follow-"));
  const ext = { html: "text/html", css: "text/css", mjs: "text/javascript", js: "text/javascript", svg: "image/svg+xml", wasm: "application/wasm", otf: "font/otf", ttf: "font/ttf" };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (!/^\/(dossier-editor\/app\/|studio\/static\/(fonts|mkw-zip)\/)[a-zA-Z0-9._/-]+$/.test(path))
      return res.writeHead(404).end();
    try {
      const bytes = await readFile(resolve(root, "." + path));
      res.writeHead(200, { "Content-Type": ext[path.split(".").at(-1)] || "application/octet-stream" }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    const { readDossier, newDossier } = await import("./dossier-model.mjs");
    const { encodeDossier } = await import("./dossier-file.mjs");
    const fixture = join(temp, "follow.dossier");
    const authored = "Orchester und Publikum erleben das Konzert gemeinsam. ".repeat(100);
    const project = readDossier({ ...newDossier("blank"), title: "Schreibstelle Test", blocks: [
      { id: "cover", type: "cover", title: "Test", subtitle: "Schreibstelle" },
      { id: "writing", type: "summary", title: "Schreibstelle", runs: [{ text: authored }] },
    ] });
    await writeFile(fixture, new Uint8Array(await (await encodeDossier(project)).arrayBuffer()));
    browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({ executablePath: process.env.BROWSER_PATH });
    const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
    await page.goto("http://127.0.0.1:" + server.address().port + "/dossier-editor/app/index.html");
    await page.locator("#file").setInputFiles(fixture);
    const input = page.locator('[data-block-id="writing"] textarea');
    await page.locator("#preview-mode").click();
    const canvas = page.locator("#pdf-canvas");
    const follow = page.locator("#pdf-follow");
    const jump = page.locator("#pdf-writing-jump");
    await canvas.locator("xpath=self::*[@data-page='1']").waitFor({ timeout: 20000 });
    assert.equal(await follow.isChecked(), true);
    await input.focus();
    await input.press(process.platform === "darwin" ? "Meta+ArrowUp" : "Control+Home");
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();
    await page.locator(".pdf-highlight").waitFor();
    assert(await input.evaluate((el) => el === document.activeElement), "automatic follow keeps writing focus");
    assert(await input.evaluate((el) => el.clientHeight >= 160), "long text grows beyond four lines");
    await page.locator("#pdf-pages").selectOption("1");
    await canvas.locator("xpath=self::*[@data-page='1']").waitFor();
    assert.equal(await follow.isChecked(), false);
    await input.focus();
    await input.press("ArrowRight");
    await page.locator(".pdf-highlight").waitFor({ state: "hidden" });
    await page.waitForFunction(() => !document.getElementById("pdf-writing-jump").disabled);
    assert.equal(await canvas.getAttribute("data-page"), "1");
    await jump.click();
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();
    await page.locator(".pdf-highlight").waitFor();
    assert(await jump.evaluate((el) => el === document.activeElement), "explicit jump does not steal focus from its trigger");
    assert.equal(await follow.isChecked(), true);
    await page.locator("#pdf-zoom").selectOption("1.5");
    assert.equal(await follow.isChecked(), false);
    await page.locator(".pdf-highlight").waitFor({ state: "hidden" });
    console.log("PASS real PDF writing position and line cue, pause on page and zoom, retained focus, explicit resume and growing text area");
  } finally {
    if (browser) await browser.close();
    server.close();
    await rm(temp, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
