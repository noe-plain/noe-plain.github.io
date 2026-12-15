const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");

const root = resolve(__dirname, "../..");
const prefix = "/dossier-editor/app/";
const mime = { html: "text/html", css: "text/css", mjs: "text/javascript" };
(async () => {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (
        !/^\/(dossier-editor\/app\/[a-z.-]+\.(html|mjs|css)|studio\/static\/mkw-zip\/[a-z0-9-]+\.mjs)$/.test(
          path,
        )
      )
        return res.writeHead(404).end();
      const bytes = await readFile(resolve(root, "." + path));
      res
        .writeHead(200, { "Content-Type": mime[path.split(".").at(-1)] })
        .end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await playwright[
      process.env.MKW_TEST_BROWSER || "chromium"
    ].launch({ executablePath: process.env.BROWSER_PATH });
    const origin = "http://127.0.0.1:" + server.address().port;
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 390, height: 800 },
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + prefix + "index.html");
    await page.getByRole("button", { name: /^Kurzdossier/ }).click();
    await page.locator("#title").fill("Spendenprojekt");
    await page.locator("#title").press("Tab");
    assert.equal(await page.locator("#blocks li").count(), 4);
    await page.getByRole("button", { name: "Hinzufügen" }).click();
    const last = page.locator("#blocks li").last();
    await last
      .getByLabel("Text", { exact: true })
      .fill("<img src=x>\nZweite Zeile");
    await last.getByLabel("Text", { exact: true }).press("Tab");
    assert.equal(await page.locator("#outline img").count(), 0);
    assert.match(
      await page.locator("#outline li").last().textContent(),
      /<img src=x>/,
    );
    await last
      .getByRole("button", { name: "Absatz nach oben verschieben" })
      .click();
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /Absatz/,
    );
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.match(
      await page.locator("#outline li").last().textContent(),
      /Absatz/,
    );
    await page.getByRole("button", { name: "Wiederholen" }).click();
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /Absatz/,
    );
    await page.getByRole("button", { name: "Absatz entfernen" }).click();
    assert.equal(await page.locator("#blocks li").count(), 4);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Projekt herunterladen" }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "Spendenprojekt.dossier");
    const file = await download.path();
    await page.reload();
    await page
      .getByText("Letzter Entwurf aus diesem Browser geöffnet.")
      .waitFor();
    assert.equal(await page.locator("#title").inputValue(), "Spendenprojekt");
    await page.getByRole("button", { name: "Neu", exact: true }).click();
    await page.getByRole("button", { name: "Neues Dossier wählen" }).click();
    await page.getByRole("button", { name: /^Vollständiges Dossier/ }).click();
    assert.equal(await page.locator("#blocks li").count(), 8);
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(file);
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "Spendenprojekt");
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /<img src=x>/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS recipes, plain text, document outline, move/remove/undo/redo, mobile width, download/reopen and restore",
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
