const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { launch } = require("./browser.cjs");
const basePath = path.resolve(__dirname, "..", "..");

(async () => {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const file = path.resolve(
      basePath,
      "." +
        url.pathname.replace(/^\/mkw-studio(?=\/)/, "") +
        (url.pathname.endsWith("/") ? "index.html" : ""),
    );
    try {
      assert(file.startsWith(basePath + path.sep));
      const mime = {
        ".html": "text/html",
        ".css": "text/css",
        ".js": "text/javascript",
        ".otf": "font/otf",
      }[path.extname(file)];
      const bytes = await fs.readFile(file);
      res.writeHead(200, mime ? { "Content-Type": mime } : {});
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await launch();
  try {
    const home = `http://127.0.0.1:${server.address().port}/mkw-studio/`;
    const page = await browser.newPage({
      viewport: { width: 390, height: 760 },
      acceptDownloads: true,
    });
    const errors = [],
      foreign = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (!r.url().startsWith(home) && !/^(blob|data):/.test(r.url()))
        foreign.push(r.url());
    });
    await page.goto(home);
    const hubLink = page.getByRole("link", { name: "WebP-Konverter öffnen" });
    await hubLink.focus();
    await hubLink.press("Enter");
    await page
      .getByRole("heading", { name: "Bilder in WebP umwandeln" })
      .waitFor();
    assert.equal(await page.getByRole("complementary").isVisible(), false);
    const source = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 32;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#1a70b0";
      ctx.fillRect(10, 4, 42, 24);
      return canvas.toDataURL().split(",")[1];
    });
    await page
      .locator("#fileInput")
      .setInputFiles({
        name: "Test Bild.png",
        mimeType: "image/png",
        buffer: Buffer.from(source, "base64"),
      });
    const exportButton = page.getByRole("button", { name: "Zum Export" });
    await exportButton.waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    const mode = page.getByRole("button", { name: "Originalgrösse" });
    assert.equal(await mode.getAttribute("aria-pressed"), "true");
    await exportButton.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Bilder exportieren" });
    await dialog.waitFor();
    assert.match(
      await dialog.locator(".export-name").textContent(),
      /test-bild.*\.webp/i,
    );
    assert.match(
      await dialog.locator(".export-choice").textContent(),
      /64 × 32/,
    );
    const download = async () => {
      const [d] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download").click(),
      ]);
      return [d.suggestedFilename(), await fs.readFile(await d.path())];
    };
    const decode = (bytes, type) =>
      page.evaluate(
        async ({ data, type }) => {
          const bitmap = await createImageBitmap(
            new Blob([new Uint8Array(data)], { type }),
          );
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(bitmap, 0, 0);
          return [
            bitmap.width,
            bitmap.height,
            [...ctx.getImageData(0, 0, 1, 1).data],
          ];
        },
        { data: [...bytes], type },
      );
    const [webp, webpData] = await download();
    assert.match(webp, /\.webp$/i);
    assert.equal(webpData.toString("ascii", 8, 12), "WEBP");
    assert.deepEqual(await decode(webpData, "image/webp"), [
      64,
      32,
      [0, 0, 0, 0],
    ]);
    await page.locator("#closeExport:enabled").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert(await exportButton.evaluate((el) => el === document.activeElement));
    await page
      .locator("#addFileInput")
      .setInputFiles({
        name: "ungueltig.png",
        mimeType: "image/png",
        buffer: Buffer.from("kein Bild"),
      });
    await page
      .getByRole("status")
      .filter({ hasText: "ungueltig.png" })
      .waitFor();
    assert(await exportButton.isEnabled());
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.getByRole("button", { name: "Grösse ändern" }).click();
    await page.locator("#targetWidth").fill("300");
    await page.locator("#targetHeight").fill("600");
    await page.locator("[data-size='600x500']").click();
    await exportButton.click();
    await dialog.waitFor();
    await page.getByRole("button", { name: /JPG Weisser Hintergrund/ }).click();
    const [zip, archive] = await download();
    assert.equal(zip, "bilder-jpg.zip");
    const entries = [];
    for (let p = 0; archive.readUInt32LE(p) === 0x04034b50; ) {
      const size = archive.readUInt32LE(p + 18),
        n = archive.readUInt16LE(p + 26),
        extra = archive.readUInt16LE(p + 28);
      const name = archive.toString("utf8", p + 30, p + 30 + n),
        start = p + 30 + n + extra;
      entries.push([name, archive.subarray(start, start + size)]);
      p = start + size;
    }
    assert.equal(entries.length, 2);
    assert(
      entries.every(
        ([name, bytes]) =>
          name.endsWith(".jpg") && bytes[0] === 255 && bytes[1] === 216,
      ),
    );
    for (const [name, bytes] of entries) {
      const [, w, h] = name.match(/-(\d+)x(\d+)\.jpg$/);
      assert(["300x600", "600x500"].includes(`${w}x${h}`));
      assert.deepEqual((await decode(bytes, "image/jpeg")).slice(0, 2), [
        +w,
        +h,
      ]);
    }
    await page.locator("#closeExport:enabled").click();
    await page.getByRole("link", { name: "Zur Toolübersicht" }).click();
    await page.waitForURL(home);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    console.log(
      "PASS compact WebP entry, keyboard and focus, transparent single download, JPG ZIP in two sizes, local-only and hub return",
    );
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
