// File drags use the same DOM events as files dragged from Finder.
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname, sep } = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");
const root = resolve(__dirname, "../../..");
const local = "/mkw-studio/dossier-editor/app/";
const mime = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".typ": "text/plain", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = resolve(root, "." + path, ...(path.endsWith("/") ? ["index.html"] : []));
    if (!file.startsWith(root + sep + "mkw-studio" + sep)) return res.writeHead(403).end();
    res.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
});

(async () => {
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({ executablePath: process.env.BROWSER_PATH });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(10000);
    const exceptions = [];
    page.on("pageerror", e => exceptions.push(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port + local);
    await page.getByRole("button", { name: /^Leeres Dossier/ }).click();
    const cards = page.locator("#blocks > li");
    const block = type => cards.locator("xpath=self::*[@data-block-type='" + type + "']");
    const drop = async (target, files, effect = "copy") => {
      const actual = await target.evaluate(async (element, files) => {
        const transfer = new DataTransfer();
        for (const [name, color] of files) {
          let parts, mime;
          if (color) {
            const canvas = document.createElement("canvas");
            canvas.width = 80;
            canvas.height = 45;
            const context = canvas.getContext("2d");
            context.fillStyle = color;
            context.fillRect(0, 0, canvas.width, canvas.height);
            parts = [await new Promise(ok => canvas.toBlob(ok, "image/png"))];
            mime = "image/png";
          } else {
            parts = ["Keine Bilddatei"];
            mime = "text/plain";
          }
          transfer.items.add(new File(parts, name, { type: mime }));
        }
        const init = { bubbles: true, cancelable: true, dataTransfer: transfer };
        const preventedOver = !element.dispatchEvent(new DragEvent("dragover", init));
        const present = element.closest("[data-file-drop]")?.dataset.fileDrop;
        const preventedDrop = !element.dispatchEvent(new DragEvent("drop", init));
        return { preventedOver, preventedDrop, present };
      }, files);
      assert.equal(actual.preventedOver, true);
      assert.equal(actual.preventedDrop, true);
      if (effect === "copy") assert.equal(actual.present, "image");
      else assert.equal(actual.present, undefined);
    };
    const add = async type => {
      await page.locator("#insert-end").click();
      await page.locator("#element-tools [data-block-tool='" + type + "']").click();
      await block(type).waitFor();
    };
    const cover = block("cover");
    await drop(cover.locator(".photo-file-target input"), [["Titel.png", "navy"]]);
    await cover.locator(".image-crop img").waitFor();
    for (const [type, color] of [["image", "red"], ["imageText", "green"], ["portrait", "purple"]]) {
      await add(type);
      await drop(block(type).locator(".photo-file-target label"), [[type + ".png", color]]);
      await block(type).locator(".image-crop img").waitFor();
    }
    assert.equal(await cards.count(), 4);
    const photo = block("image");
    const chooser = photo.locator(".photo-file-target input");
    await drop(photo.locator(".image-crop img"), [["ersetzt.png", "gold"]]);
    await photo.getByRole("option", { name: "ersetzt.png" }).waitFor({ state: "attached" });
    assert.equal(await chooser.evaluate(n => n === document.activeElement), true);
    await page.locator(".image-drop-notice").getByRole("button", { name: "Rückgängig" }).click();
    await photo.getByRole("option", { name: "ersetzt.png" }).waitFor({ state: "detached" });
    await add("partners");
    const partners = block("partners");
    const collection = partners.locator(".logo-image-target");
    await drop(partners.locator(".logo-file-target input"), [["Logo 1.png", "orange"]]);
    await collection.getByText("Logo 1.png").waitFor();
    await drop(partners.locator(".logo-file-target label"), [["Logo 2.png", "brown"]]);
    await collection.getByText("Logo 2.png").waitFor();
    const alt = partners.getByLabel("Name des Partners im Alternativtext").first();
    await alt.fill("Kulturpartner");
    await alt.press("Tab");
    await drop(collection.nth(0).locator("img"), [["Logo neu.png", "teal"]]);
    await collection.getByText("Logo neu.png").waitFor();
    assert.deepEqual(await collection.locator("p").allTextContents(), ["Logo neu.png", "Logo 2.png"]);
    assert.equal(await alt.inputValue(), "Kulturpartner");
    await page.locator(".image-drop-notice").getByRole("button", { name: "Rückgängig" }).click();
    await collection.getByText("Logo 1.png").waitFor();
    assert.deepEqual(await collection.locator("p").allTextContents(), ["Logo 1.png", "Logo 2.png"]);
    assert.equal(await alt.inputValue(), "Kulturpartner");
    await drop(partners.locator(".logo-file-target input"), [["Logo 1 erneut.png", "orange"]]);
    await page.locator("#status").getByText("Dieses Logo ist hier schon enthalten.").waitFor();
    await drop(collection.nth(0), [["A.png", "cyan"], ["B.png", "magenta"]], "none");
    await page.locator("#status").getByText("Für dieses Feld nur ein Logo ziehen.").waitFor();
    await drop(photo.locator(".image-crop img"), [["notiz.txt", null]]);
    await page.locator("#status").getByText(/JPG|PNG|WebP/).waitFor();
    assert.deepEqual(await collection.locator("p").allTextContents(), ["Logo 1.png", "Logo 2.png"]);
    assert.equal(await cards.count(), 5);
    assert.deepEqual(exceptions, []);
    console.log("PASS file drags: cover, image, image with text, portrait, logo add/replace, undo and invalid files");
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
