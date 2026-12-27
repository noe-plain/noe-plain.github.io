const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { inflateRawSync } = require("node:zlib");
const fs = require("node:fs/promises");
const { waitForProjectReady } = require("./browser.cjs");

function firstJPEG(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(end >= 0, "ZIP central directory");
  let next = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(next), 0x02014b50);
    const method = zip.readUInt16LE(next + 10);
    const bytes = zip.readUInt32LE(next + 20);
    const nameLength = zip.readUInt16LE(next + 28);
    const name = zip.toString("utf8", next + 46, next + 46 + nameLength);
    const local = zip.readUInt32LE(next + 42);
    next +=
      46 +
      nameLength +
      zip.readUInt16LE(next + 30) +
      zip.readUInt16LE(next + 32);
    if (!name.endsWith(".jpg")) continue;
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const start =
      local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    assert([0, 8].includes(method));
    const payload = zip.subarray(start, start + bytes);
    return { name, content: method === 8 ? inflateRawSync(payload) : payload };
  }
  assert.fail("JPEG missing in export");
}

module.exports = async function checkExportQueue(browser) {
  const page = await browser.newPage({
    viewport: { width: 1500, height: 1000 },
    acceptDownloads: true,
  });
  try {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Export-Audit");
    await page.locator("#cn").fill("12");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.evaluate(async () => {
      await carouselWaitForPaint();
      MKWSpreadUI.commit({ type: "enable" });
      const c = makeCanvas(2400, 3000),
        ctx = exportContext(c);
      const gradient = ctx.createLinearGradient(0, 0, c.width, c.height);
      gradient.addColorStop(0, "#4f328d");
      gradient.addColorStop(1, "#d7a435");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", 0.92);
      c.width = c.height = 1;
      const photo = {
        id: uid(),
        name: "Synthetic photo",
        width: 2400,
        height: 3000,
        data,
        original: data,
      };
      p.images.push(photo);
      for (const a of p.carousel.artboards)
        p.carousel.objects.push(
          carouselDefault("image", {
            x: a.x,
            y: a.y,
            w: a.w,
            h: a.h,
            imageId: photo.id,
            pageId: a.id,
            artboardScoped: true,
          }),
        );
      changed();
      await carouselWaitForPaint();
      window.exportGates = [];
      window.exportHold = true;
      window.exportPeak = 0;
      const native = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
        const hold =
          window.exportHold &&
          document.querySelector("#exportDialog").open &&
          args[0] === "image/jpeg" &&
          this.width >= 1000;
        return native.call(
          this,
          (blob) => {
            if (hold && window.exportHold) {
              window.exportGates.push(() => cb(blob));
              window.exportPeak = Math.max(
                window.exportPeak,
                window.exportGates.length,
              );
            } else cb(blob);
          },
          ...args,
        );
      };
      window.restoreExportBlob = () => {
        HTMLCanvasElement.prototype.toBlob = native;
      };
    });
    await page.locator("#carouselExport").click();
    await page.waitForFunction(() => window.exportGates.length === 1);
    for (const quality of [30, 60, 85]) {
      await page.locator("#exportQuality").evaluate((el, value) => {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, quality);
      // Deliberately exceed the UI's 220ms debounce while the first encoder is stalled.
      await page.waitForTimeout(350);
    }
    assert.equal(
      await page.evaluate(() => window.exportPeak),
      1,
      "at most one full-resolution encoder",
    );
    const epoch = await page.evaluate(() => exportCacheEpoch);
    await page.locator("#closeExport").click();
    await page.waitForFunction(
      (previous) => exportCacheEpoch > previous,
      epoch,
    );
    await page.evaluate(() => {
      window.exportHold = false;
      window.exportGates.splice(0).forEach((release) => release());
      window.restoreExportBlob();
    });
    await page.waitForFunction(
      () => exportEncodings.size === 0 && !previewRefreshTask,
    );
    assert.deepEqual(
      await page.evaluate(() => [exportCache.size, exportCacheBytes]),
      [0, 0],
      "closed dialog cannot be repopulated by a late encoder",
    );

    // Reopening, reviewing and real downloading must still share the exact full-resolution result.
    await page.locator("#carouselExport").click();
    assert.equal(await page.locator("#exportQuality").inputValue(), "85");
    // A scroll before the debounce expires changes which cards are prepared first.
    const visible = await page.evaluate(() => {
      const root = document.querySelector("#exportNames");
      root.scrollTop = root.scrollHeight;
      const bounds = root.getBoundingClientRect();
      const ids = [...root.querySelectorAll(".export-card")]
        .filter((cell) => {
          const r = cell.getBoundingClientRect();
          return (
            r.bottom > bounds.top &&
            r.top < bounds.bottom &&
            r.right > bounds.left &&
            r.left < bounds.right
          );
        })
        .map((cell) => cell.dataset.id);
      window.exportOrder = [];
      const native = encodeBoardFile;
      encodeBoardFile = function (board, ...args) {
        window.exportOrder.push(board.id);
        return native(board, ...args);
      };
      window.restoreExportOrder = () => {
        encodeBoardFile = native;
      };
      return ids;
    });
    await page.waitForFunction(() => window.exportOrder.length > 0);
    assert(
      visible.includes(await page.evaluate(() => window.exportOrder[0])),
      "visible card is encoded ahead of offscreen cards",
    );
    await page.evaluate(() => window.restoreExportOrder());
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    const size = await page.locator("#reviewImage").evaluate(async (image) => {
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    });
    assert.deepEqual(size, [1080, 1350]);
    await page.locator("#closeReview").click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".export-size")].every(
        (size) => size.dataset.bytes,
      ),
    );
    const expected = await page.evaluate(async () => {
      const first = exportPlan[0],
        entry = await encodedBoard(first.board, exportSettings());
      const digest = await crypto.subtle.digest(
        "SHA-256",
        await entry.blob.arrayBuffer(),
      );
      return {
        name: first.name,
        bytes: entry.blob.size,
        hash: [...new Uint8Array(digest)]
          .map((n) => n.toString(16).padStart(2, "0"))
          .join(""),
      };
    });
    const firstCardSize = await page
      .locator(".export-card")
      .first()
      .locator(".export-size")
      .getAttribute("data-bytes");
    assert.equal(Number(firstCardSize), expected.bytes);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#zip").click(),
    ]);
    assert.equal(await file.failure(), null);
    const jpeg = firstJPEG(await fs.readFile(await file.path()));
    assert.equal(jpeg.name, expected.name);
    assert.equal(jpeg.content.length, expected.bytes);
    assert.equal(
      createHash("sha256").update(jpeg.content).digest("hex"),
      expected.hash,
    );
    await page.waitForFunction(() => !busy);
    // Escape also clears the cache, not only the explicit Close action.
    const reopenedEpoch = await page.evaluate(() => exportCacheEpoch);
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      (previous) => exportCacheEpoch > previous,
      reopenedEpoch,
    );
    assert.deepEqual(
      await page.evaluate(() => [exportCache.size, exportCacheBytes]),
      [0, 0],
    );
    // PDF pages have their own cache insertion path. Invalidate a running
    // lossless page after its canvas has been encoded, before the callback.
    await page.evaluate(() => {
      const native = HTMLCanvasElement.prototype.toBlob;
      window.pdfRelease = null;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
        if (args[0] === "image/png" && this.width >= 1000)
          return native.call(
            this,
            (blob) => {
              window.pdfRelease = () => cb(blob);
            },
            ...args,
          );
        return native.call(this, cb, ...args);
      };
      window.pdfResult = encodedBoard(clone(p.boards[0]), {
        format: "pdf",
        pdf: carouselPDFPreset("original"),
      }).then(
        () => null,
        (error) => error.name,
      );
      window.restorePdfBlob = () => {
        HTMLCanvasElement.prototype.toBlob = native;
      };
    });
    await page.waitForFunction(() => typeof window.pdfRelease === "function");
    const pdfOutcome = await page.evaluate(async () => {
      clearExportCache();
      window.pdfRelease();
      window.restorePdfBlob();
      return [await window.pdfResult, exportCache.size, exportCacheBytes];
    });
    assert.deepEqual(
      pdfOutcome,
      ["AbortError", 0, 0],
      "PDF result from expired cache epoch is discarded",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS bounded export queue: 12 slides, 4 rapid revisions, stale cache empty, full-resolution review and exact exported bytes",
    );
  } finally {
    await page.close();
  }
};
