const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await require("./browser.cjs").launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1900, height: 1200 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await require("./browser.cjs").seedStudioPreferences(page, {
      designerGrid: { columns: 6, rows: 6, gap: 0 },
    });
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:8900");
    await page.locator("#startDesigner").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Ausrichtung und Transparenz");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await page.locator("#carouselCanvas").waitFor();
    await page.waitForFunction(
      () => !busy && !document.querySelector("#projectSetup").open,
    );
    const point = async (x, y) =>
      page.evaluate(
        ([x, y]) => {
          const r = document
            .querySelector("#carouselCanvas")
            .getBoundingClientRect();
          return { x: r.left + x * carouselZoom, y: r.top + y * carouselZoom };
        },
        [x, y],
      );
    const drag = async (a, b, live) => {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 5 });
      if (live) await live();
      await page.mouse.up();
    };
    const object = () =>
      page.evaluate(() => ({
        ...p.carousel.objects.find((o) => o.id === carouselSelection),
      }));
    const close = (actual, expected, message) =>
      assert(
        Math.abs(actual - expected) < 0.01,
        `${message}: ${actual} ≠ ${expected}`,
      );
    for (const [i, type] of ["text", "image", "gradient"].entries()) {
      await page.evaluate(
        ([type, i]) => {
          carouselUI.tool = "select";
          carouselObject(type, {
            x: 210 + i * 100,
            y: 250 + i * 230,
            w: 123,
            h: 81,
          });
        },
        [type, i],
      );
      const before = await object();
      await drag(
        await point(before.x + 50, before.y + 30),
        await point(98 + 50, before.y + 30),
        async () => {
          await page
            .locator(".carousel-snap-line.vertical")
            .first()
            .waitFor({ state: "attached" });
          assert(
            (await page.locator(".carousel-snap-line.vertical").count()) > 0,
            "Snapping must show a guide",
          );
        },
      );
      const moved = await object();
      close(moved.x, 100, `${type} frame must snap on move`);
      assert.equal(
        await page.locator(".carousel-snap-line").count(),
        0,
        "Temporary guides disappear after drag",
      );
      const handle = await page
          .locator(".carousel-frame [data-corner=e]")
          .boundingBox(),
        end = await point(248, moved.y + moved.h / 2);
      await drag({ x: handle.x + 4, y: handle.y + 4 }, end);
      const resized = await object();
      close(
        resized.x + resized.w,
        100 + 880 / 6,
        `${type} frame must snap on resize`,
      );
    }
    // New frame: both the fixed corner and the drawn edge use the same snap guides.
    await page.locator("button[data-tool=gradient]").click();
    await drag(await point(98, 1052), await point(395, 1191));
    const created = await object();
    close(created.x, 100, "New frame start");
    close(created.x + created.w, 100 + (2 * 880) / 6, "New frame edge");
    // Start and end colour transparency are independent from the layer opacity and blend mode.
    await page.locator("[data-paint-channel=fill]").click();
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintAlpha").fill("75"); await page.locator("#paintAlpha").press("Enter");
    await require("./browser.cjs").selectPaintPanel(page, "gradient");
    await page.locator('[data-picker-stop="1"]').click();
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintAlpha").fill("25"); await page.locator("#paintAlpha").press("Enter");
    await page.locator("#paintClose").click();
    await page.locator("[data-prop=opacity]").fill("60");
    await page.locator("[data-prop=blend]").selectOption("multiply");
    let gradient = await object();
    close(gradient.startAlpha, 0.75, "Start alpha");
    close(gradient.endAlpha, 0.25, "End alpha");
    close(gradient.opacity, 0.6, "Layer opacity");
    assert.equal(gradient.blend, "multiply");
    const appearance = await page.locator("[data-prop=blend]").boundingBox(),
      opacity = await page.locator("[data-prop=opacity]").boundingBox();
    assert(
      appearance.x + appearance.width <= opacity.x + 1 &&
        Math.abs(
          appearance.y +
            appearance.height / 2 -
            (opacity.y + opacity.height / 2),
        ) < 12,
      "Opacity must remain next to blend mode with aligned control centres",
    );
    const alpha = await page.evaluate(async () => {
      const c = makeCanvas(1080, 1350),
        before = p.carousel.objects,
        o = clone(before.find((o) => o.id === carouselSelection));
      Object.assign(o, {
        x: 0,
        y: 0,
        w: 1080,
        h: 1350,
        opacity: 0.6,
        blend: "source-over",
        kind: "linear",
        rotation: 0,
      });
      delete o.gradientStart;
      delete o.gradientEnd;
      p.carousel.objects = [o];
      try {
        await carouselPaint(c.getContext("2d"), 0, 1, true);
        return [
          c.getContext("2d").getImageData(0, 500, 1, 1).data[3],
          c.getContext("2d").getImageData(1079, 500, 1, 1).data[3],
        ];
      } finally {
        p.carousel.objects = before;
      }
    });
    assert(
      Math.abs(alpha[0] - 115) <= 2 && Math.abs(alpha[1] - 38) <= 2,
      "Rendered/exported colours must use both stop alphas and layer opacity",
    );
    const restored = await page.evaluate(async () => {
      await restore(JSON.parse(JSON.stringify(snapshot())));
      const o = p.carousel.objects.find((o) => o.id === carouselSelection);
      return {
        start: o.startAlpha,
        end: o.endAlpha,
        opacity: o.opacity,
        blend: o.blend,
      };
    });
    assert.deepEqual(
      restored,
      { start: 0.75, end: 0.25, opacity: 0.6, blend: "multiply" },
      "Saved settings must survive project restore",
    );
    await page.locator("[data-paint-channel=fill]").click();
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintAlpha").fill("100"); await page.locator("#paintAlpha").press("Enter");
    await page.locator("#paintClose").click();
    gradient = await object();
    close(gradient.startAlpha, 1, "Opaque start");
    // The protected logo stays in front, even when a new opaque object is sent to front.
    const logoId = await page.evaluate(
      () => p.carousel.objects.find((o) => o.type === "logo").id,
    );
    await page.evaluate(() => {
      carouselObject("gradient", {
        x: 0,
        y: 0,
        w: 2160,
        h: 1350,
        color: "#ff0000",
        endColor: "#ff0000",
        startAlpha: 1,
        endAlpha: 1,
      });
      carouselLayerOrder("front");
    });
    assert.equal(
      await page.locator(".carousel-layer").first().getAttribute("data-layer"),
      logoId,
    );
    assert(
      await page
        .locator(`[data-layer="${logoId}"] [data-action=up]`)
        .isDisabled(),
    );
    assert(
      await page
        .locator(`[data-layer="${logoId}"] [data-action=down]`)
        .isDisabled(),
    );
    const logoPixel = await page.evaluate(async () => {
      const logo = p.carousel.objects.find((o) => o.type === "logo"),
        mask = makeCanvas(Math.ceil(logo.w), Math.ceil(logo.h));
      mask
        .getContext("2d")
        .drawImage(await image("mkw-logo-bold-neg.svg"), 0, 0, logo.w, logo.h);
      const data = mask
        .getContext("2d")
        .getImageData(0, 0, mask.width, mask.height).data;
      let pos = 0;
      while (pos < data.length && data[pos + 3] < 250) pos += 4;
      const x = (pos / 4) % mask.width,
        y = Math.floor(pos / 4 / mask.width),
        c = makeCanvas(1080, 1350);
      await carouselPaint(c.getContext("2d"), 0);
      return Array.from(
        c.getContext("2d").getImageData(logo.x + x, logo.y + y, 1, 1).data,
      );
    });
    assert(
      logoPixel[0] > 245 && logoPixel[1] > 245 && logoPixel[2] > 245,
      "MKW logo must paint above the opaque foreground",
    );
    await page.evaluate(() =>
      carouselObject("angle", { x: 230, y: 350, w: 300, h: 600 }),
    );
    // New objects use W01; explicit legacy values are covered in angle-fill.test.js.
    assert.equal((await object()).thickness, 220);
    const photo = page.locator('#carouselProperties .photo-inspector');
    const place = photo.getByRole("button", { name: /Bild (platzieren|ersetzen)/ });
    assert(await place.isVisible());
    assert(await place.evaluate((button) => button.classList.contains("primary")));
    const order = await page.locator('#carouselProperties').evaluate((panel) => {
      const angle = panel.querySelector(".angle-inspector");
      const photo = panel.querySelector(".photo-inspector");
      const place = photo.querySelector("#carouselReplace");
      const controls = photo.querySelector(".photo-inspector-tools");
      const before = (a, b) =>
        !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { angleFirst: before(angle, photo), primaryFirst: before(place, controls) };
    });
    assert.deepEqual(order, { angleFirst: true, primaryFirst: true },
      "Basic angle controls come first and place/replace remains the first image action");
    for (const direction of ["left", "up", "down"]) {
      await page.locator("[data-prop=direction]").selectOption(direction);
      await page.locator("[data-prop=x]").fill("430");
      await page.locator("[data-prop=y]").fill("325");
      await page.locator("[data-prop=y]").press("Enter");
      const angle = await object();
      close(angle.x, 430, `${direction} x position`);
      close(angle.y, 325, `${direction} y position`);
    }
    await page.evaluate(() => {
      const o = carouselSelected()[0];
      Object.assign(o, { direction: "right", x: 180, y: 220, w: 500, h: 700 });
      carouselUI.snap = false;
      carouselRefresh();
    });
    const anglePoint = await page.evaluate(() => {
        const o = carouselSelected()[0],
          tip = carouselAngleTip(o);
        return { x: tip.x - 50, y: tip.y };
      }),
      startAngle = await object();
    await drag(
      await point(anglePoint.x, anglePoint.y),
      await point(anglePoint.x + 58, anglePoint.y + 25),
    );
    const movedAngle = await object();
    const pointerTolerance = await page.evaluate(() => 1 / carouselZoom + 0.01);
    assert(
      Math.abs(movedAngle.x - startAngle.x - 58) <= pointerTolerance,
      "Free angle x follows the pointer within one screen pixel",
    );
    assert(
      Math.abs(movedAngle.y - startAngle.y - 25) <= pointerTolerance,
      "Free angle y follows the pointer within one screen pixel",
    );
    const zoomBox = await page.locator("#carouselZoomIn").boundingBox(),
      editor = await page.locator("#carouselEditor").boundingBox();
    assert(
      zoomBox.y > editor.y + editor.height - 40 &&
        zoomBox.x > editor.x + editor.width - 100,
      "Zoom must be bottom right",
    );
    const vp = await page.locator("#carouselViewport").boundingBox(),
      z = await page.evaluate(() => carouselZoom);
    await page.mouse.move(vp.x + vp.width / 2, vp.y + vp.height / 2);
    await page.keyboard.down("Alt");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Alt");
    await page.waitForTimeout(100);
    assert(
      (await page.evaluate(() => carouselZoom)) > z * 1.2,
      "Option/Alt scroll must zoom",
    );
    const legacy = await page.evaluate(async () => {
      const q = snapshot();
      const angle = q.carousel.objects.find((o) => o.type === "angle");
      angle.thickness = 75;
      for (const o of q.carousel.objects) delete o.startAlpha;
      await restore(q);
      return p.carousel.objects.find((o) => o.type === "angle").thickness;
    });
    assert.equal(legacy, 75, "Existing angles keep their chosen leg width");
    await page.locator("#carouselFit").click();
    await page.screenshot({
      path: require("./browser.cjs").artifact("mkw-alignment-angle.png"),
    });
    await page.evaluate(() =>
      carouselSelect([
        p.carousel.objects.find((o) => o.type === "gradient").id,
      ]),
    );
    await page.screenshot({
      path: require("./browser.cjs").artifact("mkw-alignment-gradient.png"),
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS create/move/resize snapping for image, text and gradients; feedback guides; stop transparency and export alpha; opacity beside blend; topmost logo; 220 px default; free angle placement and optional tip guides; prominent image action; bottom-right zoom and Alt scroll; legacy restore",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
