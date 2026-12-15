const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { launch, artifact } = require("./browser.cjs");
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
        ".svg": "image/svg+xml",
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
    const context = await browser.newContext({
      viewport: { width: 390, height: 760 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [],
      foreign = [],
      codecRequests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().endsWith("/assets/webp-codec.js"))
        codecRequests.push(r.url());
      if (!r.url().startsWith(home) && !/^(blob|data):/.test(r.url()))
        foreign.push(r.url());
    });
    await page.goto(home);
    assert.match(
      await page
        .locator('meta[http-equiv="Content-Security-Policy"]')
        .getAttribute("content"),
      /script-src 'self'/,
    );
    const hubLink = page.getByRole("link", { name: "WebP-Konverter öffnen" });
    await hubLink.focus();
    await hubLink.press("Enter");
    await page
      .getByRole("heading", { name: "Bilder in WebP umwandeln" })
      .waitFor();
    const theme = page.locator("#themeToggle");
    const header = page.locator(".hub-header .hub-brand");
    assert.equal(await header.getAttribute("href"), "../");
    assert.match(await header.locator("img").getAttribute("src"), /-pos\.svg$/);
    await page.waitForFunction(
      () => document.querySelector("#hubLogo")?.naturalWidth > 0,
    );
    await theme.focus();
    await theme.press("Enter");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.match(await header.locator("img").getAttribute("src"), /-neg\.svg$/);
    assert.equal(
      await theme.getAttribute("aria-label"),
      "Helle Darstellung verwenden",
    );
    const family = await page.context().newPage();
    try {
      await family.goto(home + "signaturgenerator/");
      assert.equal(
        await family.locator("html").getAttribute("data-theme"),
        "dark",
      );
      await family.locator("#themeToggle").click();
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
    } finally {
      await family.close();
    }
    assert.match(await header.locator("img").getAttribute("src"), /-pos\.svg$/);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({ path: artifact("webp-material-entry-mobile.png") });
    assert.equal(await page.getByRole("complementary").isVisible(), false);
    const toolsJump = page.getByRole("link", { name: "Grösse & Ausschnitt" });
    assert.equal(await toolsJump.isVisible(), false);
    const source = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 32;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#1a70b0";
      ctx.fillRect(10, 4, 42, 24);
      return canvas.toDataURL().split(",")[1];
    });
    await page.locator("#fileInput").setInputFiles({
      name: "Test Bild.png",
      mimeType: "image/png",
      buffer: Buffer.from(source, "base64"),
    });
    const exportButton = page.getByRole("button", { name: "Zum Export" });
    await exportButton.waitFor();
    await toolsJump.focus();
    await toolsJump.press("Enter");
    await page.waitForFunction(() => {
      const el = document.getElementById("conversionTools");
      const top = el.getBoundingClientRect().top;
      return el === document.activeElement && top >= 60 && top < innerHeight;
    });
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
    const appearance = await dialog.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        radius: style.borderTopLeftRadius,
        surface: style.backgroundColor,
        hasTheme: Boolean(
          getComputedStyle(document.documentElement)
            .getPropertyValue("--md-sys-color-surface-container-high")
            .trim(),
        ),
      };
    });
    assert.equal(appearance.radius, "28px");
    assert.equal(appearance.hasTheme, true);
    assert.notEqual(appearance.surface, "rgb(36, 42, 52)");
    await page.screenshot({
      path: artifact("webp-material-export-mobile.png"),
    });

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
    await page.locator("#addFileInput").setInputFiles({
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
    await page.screenshot({ path: artifact("webp-material-desktop.png") });
    assert.equal(await toolsJump.isVisible(), false);
    await page.getByRole("button", { name: "Grösse ändern" }).click();
    await page.locator("#targetWidth").fill("600 ÷ 2");
    await page.locator("#targetWidth").press("Enter");
    assert.equal(await page.locator("#targetWidth").inputValue(), "300");
    await page.locator("#targetHeight").fill("1200 ÷ 0");
    await page.locator("#targetHeight").press("Enter");
    assert.equal(
      await page.locator("#targetHeight").getAttribute("aria-invalid"),
      "true",
    );
    assert(
      await exportButton.isDisabled(),
      "Invalid dimensions block the export step",
    );
    await page.locator("#targetHeight").press("Escape");
    assert.equal(
      await page.locator("#targetHeight").getAttribute("aria-invalid"),
      null,
    );
    await page.locator("#targetHeight").fill("300 × 2");
    await page.locator("#targetHeight").press("Tab");
    assert.equal(await page.locator("#targetHeight").inputValue(), "600");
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
    await page
      .getByRole("link", { name: "Toolübersicht", exact: true })
      .click();
    await page.waitForURL(home);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    assert.deepEqual(codecRequests, [], "native WebP and JPG need no fallback");
    for (const target of [
      home + "webp-konverter/",
      pathToFileURL(path.join(basePath, "webp-konverter/index.html")).href,
    ]) {
      const fallback = await browser.newPage({ acceptDownloads: true });
      try {
        const requests = [];
        const isHTTP = target.startsWith("http:");
        const matcher = "**/assets/webp-codec.js";
        fallback.on("request", (request) => {
          if (request.url().endsWith("/assets/webp-codec.js"))
            requests.push(request.url());
        });
        await fallback.addInitScript(() => {
          const native = HTMLCanvasElement.prototype.toBlob;
          HTMLCanvasElement.prototype.toBlob = function (
            callback,
            type,
            quality,
          ) {
            return native.call(
              this,
              callback,
              type === "image/webp" ? "image/png" : type,
              quality,
            );
          };
        });
        await fallback.goto(target);
        await fallback.locator("#fileInput").setInputFiles({
          name: "Test Bild.png",
          mimeType: "image/png",
          buffer: Buffer.from(source, "base64"),
        });
        await fallback.locator("#workflowExport").click();
        assert.deepEqual(
          requests,
          [],
          "codec not loaded before a WebP download",
        );
        const button = fallback.locator("#download");
        if (isHTTP) {
          await fallback.route(matcher, (route) => route.abort());
          await button.click();
          await fallback
            .getByText("Der lokale WebP-Encoder konnte nicht geladen werden.", {
              exact: false,
            })
            .waitFor();
          await fallback.unroute(matcher);
        }
        for (const _ of [1, 2]) {
          const [downloaded] = await Promise.all([
            fallback.waitForEvent("download"),
            button.click(),
          ]);
          const bytes = await fs.readFile(await downloaded.path());
          assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
          assert.deepEqual(await decode(bytes, "image/webp"), [
            64,
            32,
            [0, 0, 0, 0],
          ]);
        }
        if (isHTTP)
          assert.equal(
            requests.length,
            2,
            "one failed load and one shared retry",
          );
      } finally {
        await fallback.close();
      }
    }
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
