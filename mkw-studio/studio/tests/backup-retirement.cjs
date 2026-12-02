const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const fixture = path.join(__dirname, "fixtures", "fd-legacy-artwork.mkw");
    const bytes = fs.readFileSync(fixture);
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview:enabled").waitFor();
    assert.equal(
      await page.locator("#startNew, .start-backup-link").count(),
      0,
    );
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.locator(".start-mode-card").count(), 2);
      assert(
        await page
          .locator("#startDialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await page.screenshot({
        path: artifact(`backup-retirement-start-${width}.png`),
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator("#startCampaignPreview").click();
    assert.deepEqual(
      await page
        .locator("[data-project-mode]")
        .evaluateAll((els) => els.map((el) => el.dataset.projectMode)),
      ["preview", "carousel"],
    );
    await page.screenshot({ path: artifact("backup-retirement-setup.png") });
    await page.keyboard.press("Escape");
    assert(
      await page
        .locator("#startCampaignPreview")
        .evaluate((el) => el === document.activeElement),
    );
    await page.locator("#startOpen").focus();
    await page.keyboard.press("Enter");
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    await page.locator("#projectFile").setInputFiles(fixture);
    await page.waitForFunction(
      () =>
        !busy &&
        p.meta.title === "Alte Konzertgestaltung" &&
        !document.querySelector("#projectOpeningDialog"),
    );
    await waitForProjectReady(page);
    assert(
      await page.evaluate(
        () => !p.campaign && !p.carousel && p.boards.length === 2,
      ),
    );
    const capture = () =>
      page.evaluate(async () => {
        const settings = {
          format: "png",
          quality: 95,
          transparent: false,
          png8: false,
        };
        const result = [];
        for (const b of p.boards) {
          const { blob } = await encodedBoard(b, settings);
          const bmp = await createImageBitmap(blob),
            c = makeCanvas(b.w, b.h),
            ctx = exportContext(c);
          ctx.drawImage(bmp, 0, 0);
          bmp.close();
          const data = ctx.getImageData(0, 0, b.w, b.h).data;
          result.push({
            w: b.w,
            h: b.h,
            pixels: Array.from(
              new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
            ).join(","),
          });
        }
        return result;
      });
    const original = await page.evaluate(() => ({
      id: p.projectId,
      boards: structuredClone(p.boards),
      images: structuredClone(p.images),
    }));
    const before = await capture();
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    const convert = page.locator(`[data-convert-project="${original.id}"]`);
    assert(await convert.isVisible());
    await convert.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Kopie umwandeln" }).waitFor();
    await page.keyboard.press("Escape");
    assert(await convert.evaluate((el) => el === document.activeElement));
    assert.equal(await page.evaluate(() => p.projectId), original.id);
    await convert.click();
    await page.getByRole("button", { name: "Kopie umwandeln" }).click();
    await page.waitForFunction(
      () => !busy && !!p.campaign && p.projectId !== undefined,
      {},
      { timeout: 30000 },
    );
    assert.notEqual(await page.evaluate(() => p.projectId), original.id);
    assert.deepEqual(
      await capture(),
      before,
      "Both converted artwork exports retain all pixels",
    );
    const originalPreserved = await page.evaluate(async (id) => {
      const old = (await MKWProjectStore.open(id)).project;
      return { id: old.projectId, boards: old.boards, images: old.images };
    }, original.id);
    assert.deepEqual(originalPreserved, original);
    await page.screenshot({
      path: artifact("backup-retirement-converted.png"),
    });
    const zip = await page.evaluate(async () =>
      Array.from(
        new Uint8Array(
          await (await MKWProjectFile.encodeZip(snapshot())).arrayBuffer(),
        ),
      ),
    );
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    await page
      .locator("#projectFile")
      .setInputFiles({
        name: "FD-Kopie.mkw",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(zip),
      });
    await page.waitForFunction(
      () =>
        !busy && p.campaign && !document.querySelector("#projectOpeningDialog"),
    );
    assert.deepEqual(
      await capture(),
      before,
      "MKW-ZIP reopening preserves converted artwork",
    );
    assert.deepEqual(
      fs.readFileSync(fixture),
      bytes,
      "Input file is never rewritten",
    );
    await page.locator("#newproject").click();
    assert.equal(
      await page
        .locator("[data-project-mode=preview]")
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#setupName").fill("Aktuelle FD-Kampagne");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    assert(await page.evaluate(() => !!p.campaign && !p.images.length));
    assert.deepEqual(errors, []);
    console.log(
      "PASS two new-project modes, keyboard and cancellation, genuine old gzip file, library conversion, identical PNG pixels, original untouched, ZIP reopening and current FD creation",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
