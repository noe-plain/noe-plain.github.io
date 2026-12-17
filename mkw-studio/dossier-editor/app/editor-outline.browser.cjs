const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");

const fixture = `<!doctype html><meta charset="utf-8"><title>Dossier navigation fixture</title>
<style>[hidden]{display:none!important}</style>
<details id="picker" open><summary>Elemente</summary>
<label for="search">Element suchen</label><input id="search">
<p id="context" role="status"></p><button id="append" type="button">Ans Ende</button>
<div id="tools"></div></details><ol id="outline"></ol>
<ol id="blocks">
 <li id="block-cover" data-block-type="cover" data-block-id="cover" data-block-index="0" tabindex="-1"><div class="fields"><input aria-label="Titelseite bearbeiten"></div></li>
 <li id="block-intro" data-block-type="summary" data-block-id="intro" data-block-index="1" tabindex="-1"><div class="fields"><textarea aria-label="Einleitung bearbeiten"></textarea></div></li>
 <li id="block-end" data-block-type="heading" data-block-id="end" data-block-index="2" tabindex="-1"><div class="fields"><input aria-label="Letzter Titel"></div></li>
</ol>
<button id="plus" type="button">Hier hinzufügen</button>
<script type="module">
import { bindOutline } from "/editor-outline.mjs";
import { bindArrange, toolGroups } from "/editor-arrange.mjs";

const byId = id => document.getElementById(id);
const items = [{ id: "cover", type: "cover", title: "Ausblick" },
  { id: "intro", type: "summary", title: "Einleitung <sicher>" },
  { id: "end", type: "heading" }];
const names = Object.fromEntries(toolGroups.flatMap(([, types]) => types.map(type => [type, type])));
Object.assign(names, { cover: "Titelseite", summary: "Kurzbeschrieb", heading: "Überschrift", paragraph: "Absatz" });
const pages = new Map([["intro", 2]]);
const calls = [];
const outline = bindOutline({
  list: byId("outline"), blocks: byId("blocks"), names, pageFor: id => pages.get(id),
  jump: id => calls.push(["jump", id]), onActiveChange: () => arrange.refreshContext(),
});
const arrange = bindArrange({
  tools: byId("tools"), list: byId("blocks"), names,
  picker: byId("picker"), search: byId("search"), context: byId("context"),
  append: byId("append"), identity: () => "dossier", getContext: () => ({ blocks: items, activeId: outline.activeId() }),
  placement: (_, slot) => Math.max(1, slot), add: (type, slot) => calls.push(["add", type, slot]), move: () => {},
});
byId("plus").onclick = () => arrange.openAt(1, byId("plus"));
outline.render(items, "dossier");
window.state = { calls, outline, items, pages };
</script>`;

(async () => {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/") return res.writeHead(200, { "Content-Type": "text/html" }).end(fixture);
      if (!/^\/[a-z-]+\.mjs$/.test(path)) return res.writeHead(404).end();
      const bytes = await readFile(resolve(__dirname, "." + path));
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
      executablePath: process.env.BROWSER_PATH,
    });
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => Boolean(window.state));
    const intro = page.locator('[data-outline-id="intro"] .outline-edit');
    const preview = page.locator('[data-outline-id="intro"] .outline-preview');
    const calls = () => page.evaluate(() => window.state.calls);
    assert.equal(await intro.locator(".outline-title").textContent(), "Einleitung <sicher>");
    assert.equal(await intro.locator(".outline-type").textContent(), "Kurzbeschrieb");
    assert.equal(await preview.textContent(), "S. 2");
    await preview.click();
    assert.deepEqual(await calls(), [["jump", "intro"]]);
    await intro.click();
    assert.equal(await intro.getAttribute("aria-current"), "location");
    assert.equal(await page.locator(":focus").getAttribute("aria-label"), "Einleitung bearbeiten");
    await page.evaluate(() => {
      window.state.pages.set("intro", 6);
      window.state.outline.refreshPages();
    });
    assert.equal(await preview.textContent(), "S. 6");
    await page.locator('[data-block-tool="paragraph"]').click();
    assert.deepEqual((await calls()).at(-1), ["add", "paragraph", 2]);
    await page.locator("#append").click();
    await page.locator('[data-block-tool="heading"]').click();
    assert.deepEqual((await calls()).at(-1), ["add", "heading", 3]);
    await page.locator("#plus").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "search");
    await page.locator("#search").fill("uberschrift");
    assert.deepEqual(await page.locator("button[data-block-tool]:visible").allTextContents(), ["Überschrift"]);
    await page.keyboard.press("Enter");
    assert.deepEqual((await calls()).at(-1), ["add", "heading", 1]);
    await page.locator("#plus").click();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(":focus").getAttribute("id"), "plus");
    await page.locator('[aria-label="Letzter Titel"]').focus();
    assert.equal(await page.locator('[data-outline-id="end"] .outline-edit').getAttribute("aria-current"), "location");
    assert.equal(await intro.getAttribute("aria-current"), null);
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
