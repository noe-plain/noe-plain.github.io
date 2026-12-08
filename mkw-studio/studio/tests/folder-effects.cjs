const assert = require("node:assert/strict");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1450, height: 950 },
    });
    const errors = [];
    page.setDefaultTimeout(9000);
    page.on("pageerror", (error) => {
      console.error(error.stack);
      errors.push(error.message);
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Ordnereffekt prüfen");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);

    const fixture = await page.evaluate(() => {
      const frame = MKWCarouselPolicy.frame(p.carousel, 0);
      const shape = (x, overrides = {}) =>
        carouselObject("shape", {
          x: frame.x + x,
          y: frame.y + 100,
          w: 100,
          h: 100,
          shapeKind: "rect",
          fill: "#667788",
          fillEnabled: true,
          strokeWidth: 0,
          ...overrides,
        });
      const a = shape(100),
        b = shape(200),
        hidden = shape(300, { visible: false });
      a.effects = { noise: 13, noiseEnabled: false };
      // The UI protects locked layers from being moved; lock the layer after grouping.
      carouselSelect([a.id, b.id, hidden.id]);
      carouselCreateFolder();
      b.locked = true;
      carouselPanel();
      return { folder: carouselUI.folder, a: a.id, b: b.id, hidden: hidden.id };
    });
    const row = page.locator(`[data-folder="${fixture.folder}"]`);
    const fx = page.locator(`[data-layer-effects="${fixture.folder}"]`);
    const button = page.locator("#carouselAddEffect");
    const layers = () =>
      page.evaluate(
        ({ folder }) => ({
          folder: p.carousel.folders.find((f) => f.id === folder).effects,
          members: p.carousel.objects
            .filter((o) => o.folderId === folder)
            .map((o) => o.effects ?? null),
        }),
        fixture,
      );
    assert.match(await button.getAttribute("aria-label"), /Ordnereffekt/);
    await button.click();
    await page
      .getByRole("menuitem", { name: "Gaussscher Weichzeichner" })
      .click();
    await page.locator("[data-effect-done]").click();
    assert.deepEqual(await layers(), {
      folder: { blur: 8, blurEnabled: true },
      members: [{ noise: 13, noiseEnabled: false }, null, null],
    });
    await fx.locator("[data-effect-edit=blur]").click();
    const effectNumber = page.locator("#carouselEffectNumber");
    await effectNumber.fill("");
    await effectNumber.pressSequentially("30/0");
    assert.equal(await layers().then((v) => v.folder.blur), 8);
    await effectNumber.press("Escape");
    assert.equal(await effectNumber.inputValue(), "8");
    await page.locator("#carouselEffectNumber").fill("8 + 8");
    await page.locator("#carouselEffectNumber").press("Enter");
    await page.locator("[data-effect-done]").click();
    assert.equal(
      await fx.locator("[data-effect-summary=blur]").textContent(),
      "16 px",
    );
    assert.equal(await layers().then((v) => v.folder.blur), 16);
    await page.locator("#undo").click();
    assert.equal(await layers().then((v) => v.folder.blur), 8);
    await page.locator("#redo").click();
    assert.equal(await layers().then((v) => v.folder.blur), 16);

    const measure = (surface = page) =>
      surface.evaluate(async () => {
        const canvas = makeCanvas(450, 300),
          ctx = exportContext(canvas);
        await carouselPaint(ctx, 0, 1, true);
        const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
        return {
          seam: alpha(199, 150),
          halo: alpha(92, 150),
          hidden: alpha(360, 150),
        };
      });
    const composed = await measure();
    assert(
      composed.seam > 248,
      `Seam should be opaque after one blur: ${JSON.stringify(composed)}`,
    );
    assert(
      composed.halo > 0 && composed.halo < 200,
      "The consolidated group has a blur halo",
    );
    assert.equal(composed.hidden, 0);
    await fx.locator("[data-effect-toggle=blur]").click();
    assert.equal((await measure()).halo, 0);
    await fx.locator("[data-effect-toggle=blur]").click();
    await row.locator("[data-folder-action=collapse]").click();
    assert(
      await fx.isVisible(),
      "Folder effects are available even when the member list is collapsed",
    );
    await row.locator("[data-folder-action=locked]").click();
    assert(await fx.locator("[data-effect-edit=blur]").isDisabled());
    await row.locator("[data-folder-action=locked]").click();
    await row.locator("[data-folder-action=visible]").click();
    assert.deepEqual(await measure(), { seam: 0, halo: 0, hidden: 0 });
    await row.locator("[data-folder-action=visible]").click();

    await row.locator("[data-folder-action=select]").click();
    assert.match(await button.getAttribute("aria-label"), /Ordnereffekt/);
    await button.click();
    await page.getByRole("menuitem", { name: "Rauschen · monochrom" }).click();
    await page.locator("[data-effect-done]").click();
    const noiseResult = await page.evaluate(async ({ folder }) => {
      const f = p.carousel.folders.find((v) => v.id === folder);
      const base = makeCanvas(450, 300),
        preview = makeCanvas(450, 300);
      await carouselPaint(exportContext(base), 0, 1, true);
      const frame = MKWCarouselPolicy.frame(p.carousel, 0);
      const ctx = exportContext(preview);
      ctx.translate(-frame.x, -frame.y);
      await carouselPaint(
        ctx,
        null,
        1,
        true,
        null,
        null,
        () => true,
        image,
        p,
        true,
        false,
        true,
        { x: frame.x + 180, y: frame.y + 130, w: 40, h: 50 },
      );
      const a = exportContext(base).getImageData(190, 145, 30, 10).data;
      const b = ctx.getImageData(190, 145, 30, 10).data;
      const sameCroppedNoise = a.every((value, i) => value === b[i]);
      const q = clone(snapshot());
      q.carousel.folders.find((v) => v.id === folder).effects.noise = 101;
      let invalidRejected = false;
      try {
        validateCarousel(q);
      } catch {
        invalidRejected = true;
      }
      return { sameCroppedNoise, invalidRejected, noise: f.effects.noise };
    }, fixture);
    assert.deepEqual(noiseResult, {
      sameCroppedNoise: true,
      invalidRejected: true,
      noise: 12,
    });
    await fx.locator("[data-effect-remove=noise]").click();

    const exported = await page.evaluate(async ({ folder }) => {
      const frame = MKWCarouselPolicy.frame(p.carousel, 0);
      const png = await encodedBoard(p.boards[0], {
        format: "png",
        quality: 90,
        colours: 256,
        transparent: true,
      });
      const im = await createImageBitmap(png.blob);
      const canvas = makeCanvas(frame.w, frame.h),
        ctx = exportContext(canvas);
      ctx.drawImage(im, 0, 0);
      const pngPixels = [92, 199, 360].map(
        (x) => ctx.getImageData(x, 150, 1, 1).data[3],
      );
      const pdf = await carouselEncodePDFPage(p.boards[0], {
        format: "pdf",
        pdf: carouselPDFPreset("original"),
      });
      const pdfBitmap = await createImageBitmap(pdf.previewBlob);
      const pdfCtx = exportContext(makeCanvas(frame.w, frame.h));
      pdfCtx.drawImage(pdfBitmap, 0, 0);
      const pdfHalo = pdfCtx.getImageData(92, 150, 1, 1).data[0];
      const hiCtx = exportContext(makeCanvas(900, 600));
      await carouselPaint(hiCtx, 0, 2, true);
      const hiHalo = hiCtx.getImageData(184, 300, 1, 1).data[3];
      const psd = (await loadPSDLibrary()).readPsd(await (await buildCarouselPSD()).arrayBuffer());
      const name = p.carousel.folders.find((f) => f.id === folder).name;
      const group = psd.children.find((v) => v.name === name);
      return {
        pngPixels,
        pdfHalo,
        hiHalo,
        psdAppearance: !!group?.children?.find(
          (v) => v.name === "Ordnereffekt · Darstellung",
        )?.canvas,
        psdEditable: !!group?.children?.find(
          (v) => v.name === "Originalebenen · bearbeitbar" && v.hidden,
        )?.children?.length,
      };
    }, fixture);
    assert.deepEqual(exported.pngPixels, [composed.halo, composed.seam, 0]);
    assert(
      exported.pdfHalo > 102 && exported.pdfHalo < 255,
      "PDF kept the softened edge",
    );
    assert(
      exported.hiHalo > 0 && exported.hiHalo < 200,
      "2× output kept the softened edge",
    );
    assert(exported.psdAppearance && exported.psdEditable);
    await page.locator("#save").click();
    await page.evaluate(() => (window.showSaveFilePicker = undefined));
    const download = page.waitForEvent("download");
    await page.locator("#saveProject").click();
    const file = artifact("mkw-folder-effects-test.mkw");
    await (await download).saveAs(file);
    const reopened = await browser.newPage({
      viewport: { width: 1450, height: 950 },
    });
    reopened.on("pageerror", (error) => errors.push(error.message));
    await reopened.goto(process.env.STUDIO_URL);
    await reopened.locator("#startDesigner").waitFor();
    await reopened.locator("#projectFile").setInputFiles(file);
    await waitForProjectReady(reopened);
    assert.equal(
      await reopened.evaluate(
        (id) => p.carousel.folders.find((f) => f.id === id).effects.blur,
        fixture.folder,
      ),
      16,
    );
    assert.deepEqual(await measure(reopened), composed);
    assert.deepEqual(errors, []);
    console.log(
      "PASS selected folder-only FX; overlap/halo, preserved member effects, locked/hidden members, undo/redo, PNG+PSD, MKW reopening",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
