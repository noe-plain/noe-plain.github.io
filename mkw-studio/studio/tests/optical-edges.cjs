const assert = require("node:assert/strict"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Randausgleich");
    await page.locator("#cw").fill("600");
    await page.locator("#ch").fill("750");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const rows = await page.evaluate(() => {
      const results = [];
      for (const font of [
        "Replica LL Regular",
        "Replica LL",
        "Harriet Regular",
      ]) {
        for (const text of [
          "Ekh",
          "SO",
          "Vokal",
          "0123456789",
          "1. Konzert",
          "«Echo»",
          "  Echo",
        ]) {
          const a = MKWCarouselPolicy.frame(p.carousel, 0);
          const o = carouselDefault("text", {
            pageId: a.id,
            x: a.x + a.left,
            y: a.y + a.top,
            w: a.w - a.left - a.right,
            h: Math.min(400, a.h - a.top - a.bottom),
            font,
            size: 75,
            text,
            opticalAlign: true,
          });
          const line = carouselTextLayout(o).lines[0];
          const c = makeCanvas(800, 180),
            ctx = exportContext(c);
          ctx.textBaseline = "top";
          for (const run of line.runs) {
            carouselPaintTextRun(
              ctx,
              run,
              100 + line.x + run.x,
              run.dy + 4,
              "#000",
            );
          }
          const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
          let min = Infinity;
          for (let y = 0; y < c.height; y++) {
            for (let x = 0; x < c.width; x++) {
              if (pixels[(y * c.width + x) * 4 + 3] > 64) {
                min = Math.min(min, x);
                break;
              }
            }
          }
          p.carousel.objects = [o];
          const warning = carouselWarning(o);
          o.x -= 10;
          results.push({
            font,
            text,
            min,
            warning,
            outside: carouselWarning(o),
            left: line.ink.overhangLeft,
            right: line.ink.overhangRight,
            indent: line.ink.indent,
          });
        }
      }
      return results;
    });
    for (const r of rows) {
      const details = JSON.stringify(r);
      if (r.text === "«Echo»")
        assert(r.left > 0 && r.right > 0 && r.min < 100, details);
      else assert(r.left === 0 && r.right === 0, details);
      assert(Math.abs(r.min + r.left - (100 + r.indent)) <= 2.5, details);
      if (r.text === "Ekh" || r.text === "«Echo»") {
        assert.equal(r.warning, "", details);
        assert(r.outside, details);
      }
    }
    await page.evaluate(() => {
      const o = p.carousel.objects[0];
      o.x += 10;
      changed(false);
    });
    await page.locator("#carouselExport").click();
    await page.evaluate(() =>
      MKWFooterFeedback.report("Test: neue Exportmeldung", "error", "export"),
    );
    await page.locator("#exportMessages summary").click();
    assert(await page.locator("#exportMessageList").isVisible());
    await page.waitForFunction(() =>
      document
        .querySelector("#exportMessageList")
        .textContent.includes("Test: neue Exportmeldung"),
    );
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("#exportMessages").getAttribute("open"),
      null,
    );
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    assert(
      await page.locator(".export-viewbar #reviewCurrentExport").isVisible(),
    ); // A fitted portrait is height-limited; the old wide stage measured empty
    // chrome rather than the actual subject. Check the largest uncropped fit.
    const fit = await page.locator("#reviewImage").evaluate(async (image) => {
      await image.decode();
      const rect = image.getBoundingClientRect();
      const stage = image.closest(".review-stage").getBoundingClientRect();
      const hero = image.closest(".review-hero").getBoundingClientRect();
      const fittedWidth = Math.min(
        hero.width,
        (hero.height * image.naturalWidth) / image.naturalHeight,
      );
      return {
        width: rect.width,
        fittedWidth,
        frameDelta: Math.max(
          Math.abs(stage.width - rect.width),
          Math.abs(stage.height - rect.height),
        ),
        centerDelta: Math.abs(
          rect.x + rect.width / 2 - (hero.x + hero.width / 2),
        ),
        ratioDelta: Math.abs(
          rect.height - (rect.width * image.naturalHeight) / image.naturalWidth,
        ),
      };
    });
    assert(
      fit.fittedWidth > 0 && Math.abs(fit.width - fit.fittedWidth) <= 1,
      JSON.stringify(fit),
    );
    assert(
      fit.frameDelta <= 1 && fit.centerDelta <= 1 && fit.ratioDelta <= 1,
      JSON.stringify(fit),
    );
    await page.locator("#reviewPixels").click();
    assert(await page.locator(".review-original-pixels").count());
    await page.locator("#reviewFit").click();
    await page.screenshot({
      path: artifact("export-preview-focus-optical.png"),
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS visible text and digit edges, punctuation overhang, intentional indentation, safety warning and export review",
      rows,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
