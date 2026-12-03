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
    // Capture the legacy artwork with the reference renderer and add its
    // read-only source to the test browser library, without a public old mode.
    await page.evaluate(async (data) => {
      const source = MKWProjectAssets.hydrate(await MKWProjectFile.decode(new Blob([Uint8Array.from(data)])));
      await MKWProjects.startDocument(source);
      document.querySelector("#startDialog").close();
    }, Array.from(bytes));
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
    const original = await page.evaluate(async () => {
      const old = (await MKWProjectStore.open(p.projectId)).project;
      return { id: old.projectId, boards: old.boards, images: old.images };
    });
    const before = await capture();
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    assert.equal(await page.locator("[data-convert-project], #campaignConvert").count(), 0);
    const oldRow = page.locator(`[data-project-id="${original.id}"]`);
    assert.match(await oldRow.innerText(), /wird beim Öffnen umgewandelt/);
    await oldRow.press("Enter");
    await page.waitForFunction(
      () => !busy && !!p.campaign && !document.querySelector("#projectOpeningDialog"),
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
    assert.equal(await page.evaluate(() => !!MKWProjects.fileLink()), false);
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    const beforeFileOpen = await page.evaluate(() => p.projectId);
    await page.locator("#projectFile").setInputFiles(fixture);
    await page.waitForFunction((id) => !busy && p.campaign && p.projectId !== id, beforeFileOpen);
    assert.match(await page.evaluate(() => p.meta.title), /Alte Konzertgestaltung · Kopie/);
    assert.deepEqual(await capture(), before, "File picker migrates directly into equivalent campaign artwork");
    assert.equal(await page.evaluate(() => !!MKWProjects.fileLink()), false);
    const oldSnapshot = await page.evaluate(() => JSON.stringify({ p, history, future }));
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    const invalid = await page.evaluate(async (id) => {
      const bad = (await MKWProjectStore.open(id)).project;
      bad.projectId = uid();
      bad.boards[0].safe = { top: bad.boards[0].h, bottom: 1, left: 0, right: 0 };
      return JSON.stringify(bad);
    }, original.id);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async (text) => { window.lastRecoveryPrompt = text; },
      } });
    });
    await page.locator("#projectFile").setInputFiles({
      name: "Nicht-umwandelbar.mkw", mimeType: "application/json",
      buffer: Buffer.from(invalid),
    });
    await page.getByRole("button", { name: "Prompt kopieren" }).waitFor();
    assert.match(await page.locator("#projectOpenStatus").innerText(), /nicht umgewandelt.*Original bleibt unverändert/);
    assert.match(await page.locator("#legacyConversionHelp").innerText(), /ChatGPT, Claude oder Gemini/);
    assert.match(await page.locator("#legacyConversionHelp").innerText(), /keinen weiteren Weg/);
    await page.getByRole("button", { name: "Prompt kopieren" }).press("Enter");
    const copied = await page.evaluate(() => lastRecoveryPrompt);
    assert.match(copied, /project-file\.js.*campaign-migration\.js/);
    assert.match(copied, /MKWProjects\.openFile\(file\)/);
    assert.match(copied, /MKWProjectFile\.encodeZip\(snapshot\(\)\)/);
    assert.match(copied, /warte auf meine Zustimmung/);
    await page.screenshot({ path: artifact("backup-retirement-failsafe.png") });
    assert.match(await page.locator("#legacyConversionHelp [role=status]").innerText(), /kopiert/);
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => { throw Error("Clipboard denied"); };
    });
    await page.getByRole("button", { name: "Prompt kopieren" }).press("Enter");
    const manualPrompt = page.getByRole("textbox", { name: "Anleitung zur MKW-Umwandlung" });
    assert(await manualPrompt.isVisible());
    assert.match(await manualPrompt.inputValue(), /Lass die Eingabedatei unverändert/);
    assert.equal(await page.evaluate(() => JSON.stringify({ p, history, future })), oldSnapshot);
    await page.locator("#closeProjectLibrary").click();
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
    const beforeZip = await page.evaluate(() => p.projectId);
    await page
      .locator("#projectFile")
      .setInputFiles({
        name: "FD-Kopie.mkw",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(zip),
      });
    await page.waitForFunction(
      (id) => !busy && p.campaign && p.projectId !== id && !document.querySelector("#projectOpeningDialog"),
      beforeZip,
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
    await page.locator("#open").click();
    await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
    await page.locator("#projectFile").setInputFiles(path.join(__dirname, "fixtures", "fd-legacy-empty.mkw"));
    await page.waitForFunction(() => !busy && p.campaign && p.meta.title.endsWith(" · Kopie"));
    assert(await page.locator("#empty").isVisible());
    assert(!await page.locator(".dock").isVisible(), "Empty legacy files never show the old toolbar");
    assert.equal(await page.locator("#campaignConvert").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS two current modes, automatic legacy file/library conversion, original and PNG intact, clipboard recovery without project changes, ZIP reopening",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
