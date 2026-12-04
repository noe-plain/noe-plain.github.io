const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Verlaufsformen");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const id = await page.evaluate(() =>
      carouselObject("shape", {
        x: 120, y: 340, w: 400, h: 400, strokeWidth: 0,
        fill: "#ff0000", fillEnd: "#0000ff", fillAngle: 0,
      }).id,
    );
    await page.locator("[data-paint-channel=fill]").click();
    const setKind = async (kind) => {
      await page.locator(`[data-gradient-kind=${kind}]`).click();
      assert.equal(await page.locator(`[data-gradient-kind=${kind}]`).getAttribute("aria-pressed"), "true");
    };
    await page.locator("#paintMode").selectOption("gradient");
    await setKind("radial");
    await page.locator("#paintCentreX").fill("25");
    await page.locator("#paintCentreY").fill("75");
    assert(!(await page.locator("#paintSpacing").isVisible()));
    assert.deepEqual(
      await page.evaluate(() => carouselSelected().at(-1).fillCentre),
      { x: .25, y: .75 },
    );
    await setKind("angular");
    await page.locator("#paintAngle").fill("90");
    await setKind("dots");
    await page.locator("#paintSpacing").fill("20");
    assert(!(await page.locator("#paintCentreX").isVisible()));
    await setKind("grid");
    assert.equal(await page.locator("#paintSpacing").inputValue(), "20");
    assert.match(await page.locator("#paintGradientBar").evaluate((e) => e.style.background), /linear-gradient/);
    await page.locator("#paintClose").click();
    const evidence = await page.evaluate(async (id) => {
      const selected = p.carousel.objects.find((o) => o.id === id);
      const base = { ...selected, x: 0, y: 0, w: 200, h: 200,
        fillAngle: 0, fillCentre: { x: .25, y: .75 },
        fillSpacing: .25,
        fillStops: [{ at: 0, colour: "#ff0000", alpha: 1, mid: .5 },
                    { at: 1, colour: "#0000ff", alpha: 1, mid: .5 }],
      };
      const canvas = makeCanvas(200, 200), ctx = canvas.getContext("2d");
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      const render = async (fillMode) => {
        ctx.clearRect(0, 0, 200, 200);
        await carouselPaintVector(ctx, { ...base, fillMode });
      };
      await render("radial");
      const radial = [pixel(50, 150), pixel(148, 150)];
      await render("angular");
      const angle = [pixel(50, 170), pixel(50, 125)];
      await render("dots");
      const dots = [pixel(25, 25), pixel(75, 25), pixel(4, 4), pixel(6, 16)];
      await render("grid");
      const grid = [pixel(25, 25), pixel(75, 25), pixel(4, 4), pixel(6, 16)];
      const standalone = carouselDefault("gradient", { x: 0, y: 0, w: 200, h: 200 });
      studioPaintWrite(standalone, "fill", studioPaintRead({ ...base, fillMode: "angular" }));
      ctx.clearRect(0, 0, 200, 200);
      ctx.fillStyle = await studioCanvasPaint(ctx, standalone, "fill");
      ctx.fillRect(0, 0, 200, 200);
      const standaloneAngle = [pixel(50, 170), pixel(50, 125)];
      const source = clone(snapshot());
      const blob = await MKWProjectFile.encodeZip(source);
      const opened = await MKWProjectAssets.hydrate(await MKWProjectFile.decode(blob));
      validateCarousel(opened);
      const properties = opened.carousel.objects.find((o) => o.id === id);
      const invalid = [];
      for (const values of [{ fillCentre: { x: 2, y: 0 } }, { strokeSpacing: 0 }, { fillMode: "external" }]) {
        try { studioValidatePaint({ ...properties, ...values }); invalid.push(false); }
        catch { invalid.push(true); }
      }
      const png = await encodedBoard(clone(p.boards[0]), {
        format: "png", quality: 90, png8: false, colours: 256, transparent: false,
      });
      const bitmap = await createImageBitmap(png.blob),
        actual = makeCanvas(bitmap.width, bitmap.height),
        expected = makeCanvas(bitmap.width, bitmap.height),
        sample = (image) => Array.from(image.getContext("2d").getImageData(selected.x + 15, selected.y + 22, 1, 1).data);
      actual.getContext("2d").drawImage(bitmap, 0, 0);
      await carouselPaint(exportContext(expected), 0);
      return {
        radial, angle, standaloneAngle, dots, grid, invalid, actual: sample(actual), expected: sample(expected),
        state: [properties.fillMode, properties.fillSpacing, properties.fillAngle, properties.fillCentre],
      };
    }, id);
    assert(evidence.radial[0][0] > 246 && evidence.radial[1][2] > 240);
    assert(evidence.angle[0][0] > evidence.angle[1][0] + 90);
    assert.deepEqual(evidence.angle, evidence.standaloneAngle);
    for (const [center, repeated, corner] of [evidence.dots, evidence.grid]) {
      assert(center[0] > 230 && corner[2] > 200);
      assert.deepEqual(center, repeated);
    }
    assert.notDeepEqual(evidence.dots[3], evidence.grid[3]);
    assert.deepEqual(evidence.state, ["grid", .20, 90, { x: .25, y: .75 }]);
    assert(evidence.invalid.every(Boolean));
    assert.deepEqual(evidence.actual, evidence.expected);
    assert.deepEqual(errors, []);
    console.log("PASS radial centre, angular paint, repeating dots/grid, MKW roundtrip, invalid settings and PNG paint parity");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
