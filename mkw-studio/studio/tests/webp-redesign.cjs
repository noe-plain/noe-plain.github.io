const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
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
      const data = archive.subarray(start, start + size);
      assert.equal(archive.readUInt32LE(p + 14), crc32(data));
      entries.push([name, data]);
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
    const large = await browser.newPage({
      viewport: { width: 1440, height: 950 },
    });
    try {
      await large.goto(home + "webp-konverter/");
      await large.evaluate(async () => {
        window.sourceURLs = new Map();
        window.sourcePeak = 0;
        const create = URL.createObjectURL,
          revoke = URL.revokeObjectURL;
        URL.createObjectURL = function (blob) {
          const url = create.call(this, blob);
          if (blob.type.startsWith("image/")) {
            sourceURLs.set(url, blob.name);
            sourcePeak = Math.max(sourcePeak, sourceURLs.size);
          }
          return url;
        };
        URL.revokeObjectURL = function (url) {
          sourceURLs.delete(url);
          return revoke.call(this, url);
        };
        const src = Object.getOwnPropertyDescriptor(
          HTMLImageElement.prototype,
          "src",
        );
        let heldImport = false;
        Object.defineProperty(HTMLImageElement.prototype, "src", {
          ...src,
          set(value) {
            if (!heldImport && sourceURLs.get(value) === "Foto-1.jpg") {
              heldImport = true;
              window.releaseImport = () => src.set.call(this, value);
              return;
            }
            if (
              window.holdScrollName &&
              sourceURLs.get(value) === window.holdScrollName
            ) {
              window.holdScrollName = null;
              window.releaseScroll = () => src.set.call(this, value);
              return;
            }
            src.set.call(this, value);
          },
        });
        const canvas = document.createElement("canvas");
        canvas.width = 1800;
        canvas.height = 1200;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#376e94";
        ctx.fillRect(0, 0, 1800, 1200);
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.9),
        );
        const files = new DataTransfer();
        for (let i = 0; i < 12; i++)
          files.items.add(
            new File([blob], "Foto-" + i + ".jpg", { type: "image/jpeg" }),
          );
        const input = document.querySelector("#fileInput");
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await large.waitForFunction(
        () =>
          typeof releaseImport === "function" &&
          document.querySelectorAll(".artboard").length === 1 &&
          document.querySelector(".board-frame canvas").width > 1,
      );
      assert(
        await large.locator("#workflowExport").isDisabled(),
        "first preview appears while batch is still locked",
      );
      await large.evaluate(() => releaseImport());
      await large.waitForFunction(
        () =>
          document.querySelectorAll(".artboard").length === 12 &&
          document.querySelector(".board-frame canvas")?.width > 1 &&
          !document.querySelector("#workflowExport").disabled,
      );
      assert(
        await large.evaluate(() => sourceURLs.size <= 2 && sourcePeak <= 3),
        "at most two cached originals plus one import are retained",
      );
      const initial = await large.evaluate(() => ({
        allocated: [...document.querySelectorAll(".board-frame canvas")].filter(
          (c) => c.width > 1,
        ).length,
        lastHeight: document
          .querySelectorAll(".board-frame")
          .item(11)
          .getBoundingClientRect().height,
      }));
      assert(
        initial.allocated <= 5,
        "only nearby artboards have a backing store",
      );
      assert(
        initial.lastHeight > 100,
        "offscreen layout keeps its complete aspect ratio",
      );
      await large.evaluate(() => {
        window.previewDraws = 0;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (...args) {
          previewDraws++;
          return draw.apply(this, args);
        };
        const slider = document.querySelector("#viewZoom");
        for (let i = 0; i < 8; i++) {
          slider.value = 100 + i * 5;
          slider.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
      await large.waitForFunction(
        () => document.querySelector(".board-frame canvas").width === 1296,
      );
      assert(
        await large.evaluate(() => previewDraws <= 5),
        "zoom input coalesces drawing to visible previews",
      );
      const first = large.locator(".board-frame canvas").first();
      const last = large.locator(".board-frame canvas").last();
      await large.evaluate(() => (window.holdScrollName = "Foto-5.jpg"));
      await large.locator(".artboard").nth(5).scrollIntoViewIfNeeded();
      await large.waitForFunction(() => typeof releaseScroll === "function");
      await large.locator(".artboard").last().scrollIntoViewIfNeeded();
      await large.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await large.evaluate(() => releaseScroll());
      await large.waitForFunction(() => {
        const canvases = document.querySelectorAll(".board-frame canvas");
        return canvases[0].width === 1 && canvases[11].width > 1;
      });
      assert.equal(await first.evaluate((c) => c.width), 1);
      assert.equal(
        await large
          .locator(".board-frame canvas")
          .nth(5)
          .evaluate((c) => c.width),
        1,
        "obsolete decode never paints an offscreen board",
      );
      assert(
        await large.evaluate(() => sourceURLs.size <= 2),
        "scroll does not accumulate originals",
      );
      const color = await last.evaluate((c) => [
        ...c.getContext("2d").getImageData(1, 1, 1, 1).data,
      ]);
      assert(
        color[1] > 90 && color[3] === 255,
        "scrolled preview is painted with original pixels",
      );
      await large.locator("#workflowExport").click();
      await large.waitForFunction(
        () =>
          document.querySelectorAll(".export-card").length === 12 &&
          [...document.querySelectorAll(".export-preview canvas")].some(
            (c) => c.width > 1,
          ),
      );
      assert.equal(
        await large
          .locator(".board-frame canvas")
          .evaluateAll((cs) => cs.every((c) => c.width === 1)),
        true,
      );
      await large.evaluate(
        () => (window.firstExportCard = document.querySelector(".export-card")),
      );
      await large.locator("#exportSelectNone").click();
      assert.equal(
        await large.locator(".export-card input:checked").count(),
        0,
      );
      await large.locator("#exportSelectAll").click();
      assert.equal(
        await large.locator(".export-card input:checked").count(),
        12,
      );
      assert.equal(
        await large.evaluate(
          () => firstExportCard === document.querySelector(".export-card"),
        ),
        true,
      );
      await large.locator("#closeExport").click();
      assert.equal(await large.locator(".export-preview canvas").count(), 0);
      await large.locator(".artboard").last().scrollIntoViewIfNeeded();
      await large.waitForFunction(
        () =>
          document.querySelectorAll(".board-frame canvas").item(11).width > 1,
      );
      const replacement = await large.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 160;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#d82a25";
        ctx.fillRect(0, 0, 320, 160);
        return canvas.toDataURL("image/png").split(",")[1];
      });
      await large
        .locator(".artboard")
        .last()
        .locator("[data-replace-board]")
        .click();
      await large.locator("#replaceFileInput").setInputFiles({
        name: "Ersatz.png",
        mimeType: "image/png",
        buffer: Buffer.from(replacement, "base64"),
      });
      await large.waitForFunction(
        () =>
          document.querySelectorAll(".board-source").item(11).textContent ===
          "Ersatz.png",
      );
      await large.locator(".artboard").last().scrollIntoViewIfNeeded();
      await large.waitForFunction(() => {
        const c = document.querySelectorAll(".board-frame canvas").item(11);
        return (
          c.width > 1 &&
          c.getContext("2d").getImageData(1, 1, 1, 1).data[0] > 180
        );
      });
      await large.locator("#workflowExport").click();
      await large.locator("#exportSelectNone").click();
      await large.locator(".export-card input").last().check();
      const [d] = await Promise.all([
        large.waitForEvent("download"),
        large.locator("#download").click(),
      ]);
      const bytes = await fs.readFile(await d.path());
      const pixels = await decode(bytes, "image/webp");
      assert.deepEqual(pixels.slice(0, 2), [1800, 1200]);
      assert(
        pixels[2][0] > 180 && pixels[2][1] < 90,
        "export decodes the replacement original",
      );
      await large.locator("#closeExport:enabled").click();
      assert(
        await large.evaluate(() => sourceURLs.size <= 2),
        "export releases original source URLs",
      );
    } finally {
      await large.close();
    }
    // Exercise the actual ZIP implementation on a test-only page, including
    // data spanning multiple chunks and limits without allocating huge files.
    const zipPage = await context.newPage();
    try {
      await zipPage.route("**/webp-konverter/app.js?*", async (route) => {
        const response = await route.fetch();
        const source = await response.text();
        assert(source.trimEnd().endsWith("})();"));
        await route.fulfill({
          response,
          body: source.replace(
            /\}\)\(\);\s*$/,
            "window.testZip = zipFiles;})();",
          ),
        });
      });
      await zipPage.goto(home + "webp-konverter/");
      const result = await zipPage.evaluate(async () => {
        const bytes = Uint8Array.from(
          { length: 2 * 1024 * 1024 + 37 },
          (_, i) => (i * 31 + (i >>> 13)) & 255,
        );
        const reads = [];
        const original = Blob.prototype.arrayBuffer;
        Blob.prototype.arrayBuffer = function () {
          reads.push(this.size);
          return original.call(this);
        };
        let archive;
        try {
          archive = await window.testZip([
            { name: "Bühne.jpg", blob: new Blob([bytes]) },
            { name: "leer.webp", blob: new Blob([]) },
            { name: "text.webp", blob: new Blob(["123456789"]) },
          ]);
          const rejected = [];
          for (const entries of [
            Array.from({ length: 65536 }, () => ({
              name: "x",
              blob: new Blob([]),
            })),
            [{ name: "é".repeat(32768), blob: new Blob([]) }],
            [{ name: "x", blob: { size: 0xffffffff - 99 } }],
            [
              { name: "small", blob: new Blob(["test"]) },
              { name: "big", blob: { size: 0xffffffff } },
            ],
          ]) {
            const before = reads.length;
            try {
              await window.testZip(entries);
              rejected.push(false);
            } catch (e) {
              rejected.push(
                /zu gross/.test(e.message) && reads.length === before,
              );
            }
          }
          const header = new Uint8Array(
            await original.call(archive.slice(0, 30)),
          );
          const tail = new Uint8Array(await original.call(archive.slice(-22)));
          const offset = new DataView(tail.buffer).getUint32(16, true);
          const directory = new Uint8Array(
            await original.call(archive.slice(offset, -22)),
          );
          const data = new Uint8Array(
            await original.call(archive.slice(30 + 10, 30 + 10 + bytes.length)),
          );
          const h = new DataView(header.buffer),
            c = new DataView(directory.buffer),
            e = new DataView(tail.buffer);
          return {
            reads,
            rejected,
            firstCrc: h.getUint32(14, true),
            centralCrc: c.getUint32(16, true),
            firstName: new TextDecoder().decode(
              directory.slice(46, 46 + c.getUint16(28, true)),
            ),
            firstSize: h.getUint32(18, true),
            count: e.getUint16(10, true),
            directorySize: e.getUint32(12, true),
            archiveSize: archive.size,
            offset,
            firstByte: data[0],
            lastByte: data.at(-1),
            payloadMatches: data.every((b, i) => b === bytes[i]),
          };
        } finally {
          Blob.prototype.arrayBuffer = original;
        }
      });
      const expected = Buffer.from(
        Uint8Array.from(
          { length: 2 * 1024 * 1024 + 37 },
          (_, i) => (i * 31 + (i >>> 13)) & 255,
        ),
      );
      assert.deepEqual(result.reads, [1048576, 1048576, 37, 9]);
      assert.deepEqual(result.rejected, [true, true, true, true]);
      assert.equal(result.firstCrc, crc32(expected));
      assert.equal(result.centralCrc, result.firstCrc);
      assert.equal(result.firstName, "Bühne.jpg");
      assert.equal(result.firstSize, expected.length);
      assert.equal(result.count, 3);
      assert.equal(
        result.offset + result.directorySize + 22,
        result.archiveSize,
      );
      assert(result.payloadMatches);
    } finally {
      await zipPage.close();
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
