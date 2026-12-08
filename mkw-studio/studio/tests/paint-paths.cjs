const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await require("./browser.cjs").launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1900, height: 1200 },
      }),
      errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error("BROWSER", e.message);
    });
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:8912/");
    await page.locator("#startDesigner").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Farben und Kurven");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await page.locator("#carouselCanvas").waitFor();
    await page.locator("#settings").click();
    await page.locator("#settings-tab-workflow").click();
    await page.locator("#closeSettings").click();
    const chosen = () => page.evaluate(() => clone(carouselSelected()[0])),
      point = async (x, y) =>
        page.evaluate(
          ([x, y]) => {
            const r = document
              .querySelector("#carouselCanvas")
              .getBoundingClientRect();
            return {
              x: r.left + x * carouselZoom,
              y: r.top + y * carouselZoom,
            };
          },
          [x, y],
        ),
      click = async (x, y) => {
        const p = await point(x, y);
        await page.mouse.click(p.x, p.y);
      },
      drag = async (a, b) => {
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        await page.mouse.move(b.x, b.y, { steps: 5 });
        await page.mouse.up();
      };
    await page.evaluate(() => {
      carouselSetZoom(0.6);
      carouselUI.snap = false;
    });
    const tools = await page
      .locator(".carousel-toolrail button")
      .evaluateAll((buttons) => buttons.map((b) => b.dataset.tool));
    assert.equal(tools.indexOf("curve"), tools.indexOf("path") + 1);
    assert.equal(
      await page
        .locator("[data-tool=builder] svg")
        .getAttribute("data-google-icon"),
      "shapes",
    );
    assert.equal(
      await page
        .locator("[data-tool=shape] svg")
        .getAttribute("data-google-icon"),
      "rectangle",
    );
    await page.keyboard.press("m");
    await drag(await point(150, 350), await point(750, 900));
    assert.equal((await chosen()).shapeKind, "rect");
    const rectId = (await chosen()).id;
    assert.equal(await page.locator("[data-shape-kind] svg").count(), 5);
    assert.deepEqual(
      await page.locator("[data-shape-kind]").allTextContents(),
      ["", "", "", "", ""],
    );
    await page.locator("[data-paint-channel=fill]").click();
    assert(await page.locator("#studioPaintPicker").isVisible());
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#d54837");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintAlpha").fill("75"); await page.locator("#paintAlpha").press("Enter");
    assert.equal((await chosen()).fill, "#d54837");
    assert.equal((await chosen()).fillAlpha, 0.75);
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintSV").focus();
    await page.keyboard.press("ArrowLeft");
    assert.notEqual((await chosen()).fill, "#d54837");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#d54837");
    await page.locator("#paintMode").selectOption("gradient");
    assert.equal((await chosen()).fillMode, "linear");
    const track = await page.locator("#paintGradientBar").boundingBox();
    await page.mouse.click(
      track.x + track.width * 0.5,
      track.y + track.height / 2,
    );
    assert.equal(await page.locator("[data-picker-stop]").count(), 3);
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#32b77b");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintAlpha").fill("40"); await page.locator("#paintAlpha").press("Enter");
    assert.equal((await chosen()).fillStops[1].alpha, 0.4);
    await require("./browser.cjs").selectPaintPanel(page, "gradient");
    await page.locator('[data-picker-stop="1"]').focus();
    await page.keyboard.press("ArrowRight");
    assert(Math.abs((await chosen()).fillStops[1].at - 0.51) < 0.001);
    await page.locator('[data-picker-stop="0"]').click();
    const mid = await page.locator('[data-picker-mid="0"]').boundingBox();
    await drag(
      { x: mid.x + mid.width / 2, y: mid.y + mid.height / 2 },
      { x: track.x + track.width * 0.15, y: mid.y + mid.height / 2 },
    );
    assert((await chosen()).fillStops[0].mid < 0.4);
    await page.screenshot({
      path: require("./browser.cjs").artifact("mkw-paint-picker.png"),
    });
    await page.locator("#paintClose").click();
    await page.locator("#toolStrokeColour").click();
    assert.equal(
      await page
        .locator("#toolStrokeColour")
        .evaluate((e) => e.classList.contains("is-front")),
      true,
    );
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#003399");
    await page.locator("#paintEnabled").click();
    assert.equal((await chosen()).strokeEnabled, false);
    await page.locator("#paintEnabled").click();
    assert.equal((await chosen()).strokeEnabled, true);
    await page.locator("#paintClose").click();
    const width = (await chosen()).strokeWidth;
    await page.locator("[data-paint-toggle=stroke]").click();
    assert.equal((await chosen()).strokeEnabled, false);
    assert.equal((await chosen()).strokeWidth, width);
    await page.locator("[data-paint-toggle=stroke]").click();
    // Preset geometry can immediately become a path without losing its appearance.
    await page.keyboard.press("p");
    assert.equal((await chosen()).type, "path");
    assert.equal(await page.locator("[data-vector-point]").count(), 4);
    const gradient = (await chosen()).fillStops;
    await click(450, 350);
    assert.equal((await chosen()).points.length, 5);
    const count = (await chosen()).points.length;
    await page.locator('[data-vector-point="1"]').click({ modifiers: ["Alt"] });
    assert.equal((await chosen()).points.length, count - 1);
    assert.deepEqual((await chosen()).fillStops, gradient);
    // Bend a straight edge directly; endpoints stay fixed.
    await page.evaluate(() => {
      carouselSelect([]);
      carouselObject("path", {
        x: 1200,
        y: 500,
        w: 600,
        h: 10,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        strokeWidth: 10,
      });
    });
    const lineId = (await chosen()).id;
    await page.keyboard.press("Shift+C");
    await drag(await point(1500, 500), await point(1500, 620));
    let nodes = await page.evaluate(() =>
      carouselPathWorld(carouselSelected()[0]),
    );
    assert(
      Math.abs(nodes[0].x - 1200) < 0.1 && Math.abs(nodes[0].y - 500) < 0.1,
    );
    assert(
      Math.abs(nodes[1].x - 1800) < 0.1 && Math.abs(nodes[1].y - 500) < 0.1,
    );
    assert(nodes[0].out && nodes[1].in);
    const midpoint = await page.evaluate(() => {
      const n = carouselPathWorld(carouselSelected()[0]);
      return carouselBezierPoint(n[0], n[1], 0.5);
    });
    assert(Math.abs(midpoint.y - 620) < 2);
    // Shift snaps a handle to 45 degrees; Control preserves the opposite length.
    await page.evaluate(() => {
      const o = carouselSelected()[0],
        n = carouselPathWorld(o);
      n[0].in = { x: n[0].x - 60, y: n[0].y };
      n[0].out = { x: n[0].x + 120, y: n[0].y };
      carouselSetPathGeometry(o, n);
      carouselUI.vectorNode = 0;
      carouselUI.vectorNodes = new Set([0]);
      carouselRefresh();
    });
    nodes = await page.evaluate(() => carouselPathWorld(carouselSelected()[0]));
    await page.keyboard.down("Shift");
    await page.keyboard.down("Control");
    await drag(
      await point(nodes[0].out.x, nodes[0].out.y),
      await point(nodes[0].x + 160, nodes[0].y + 90),
    );
    await page.keyboard.up("Control");
    await page.keyboard.up("Shift");
    nodes = await page.evaluate(() => carouselPathWorld(carouselSelected()[0]));
    const dx = nodes[0].out.x - nodes[0].x,
      dy = nodes[0].out.y - nodes[0].y;
    assert(Math.abs(dx - dy) < 0.1);
    assert(
      Math.abs(
        Math.hypot(nodes[0].in.x - nodes[0].x, nodes[0].in.y - nodes[0].y) - 60,
      ) < 0.1,
    );
    assert(
      Math.abs(
        (nodes[0].in.x - nodes[0].x) * dy - (nodes[0].in.y - nodes[0].y) * dx,
      ) < 0.1,
    );
    // Adding a point splits a Bezier segment without changing the curve.
    await page.keyboard.press("p");
    const before = await page.evaluate(() => {
      const n = carouselPathWorld(carouselSelected()[0]);
      return Array.from({ length: 21 }, (_, i) =>
        carouselBezierPoint(n[0], n[1], i / 20),
      );
    });
    const insert = await page.evaluate(() => {
      const n = carouselPathWorld(carouselSelected()[0]);
      return carouselBezierPoint(n[0], n[1], 0.5);
    });
    await page.evaluate(() => {
      window.testSplitParameter = null;
      window.testNativeInsert = carouselInsertPathPointAt;
      carouselInsertPathPointAt = (o, segment) => {
        testSplitParameter = segment.t;
        return testNativeInsert(o, segment);
      };
    });
    await click(insert.x, insert.y);
    await page.evaluate(() => {
      carouselInsertPathPointAt = testNativeInsert;
    });
    assert.equal((await chosen()).points.length, 3);
    const diff = await page.evaluate((expected) => {
      const n = carouselPathWorld(carouselSelected()[0]);
      return Math.max(
        ...expected.map((p, i) => {
          const t = i / 20,
            split = window.testSplitParameter,
            q =
              t <= split
                ? carouselBezierPoint(n[0], n[1], t / split)
                : carouselBezierPoint(n[1], n[2], (t - split) / (1 - split));
          return Math.hypot(q.x - p.x, q.y - p.y);
        }),
      );
    }, before);
    assert(
      diff < 0.1,
      `Subdivision must preserve the curve, maximum drift ${diff}`,
    );
    assert(
      Math.abs((await page.evaluate(() => testSplitParameter)) - 0.5) < 0.02,
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("l");
    await drag(await point(150, 1000), await point(450, 1250));
    assert.equal((await chosen()).shapeKind, "ellipse");
    await page.locator("#vectorShapePoints").click();
    assert.equal((await chosen()).type, "path");
    assert((await chosen()).points.some((p) => p.in && p.out));
    // Closing a path by dragging the first node sets its closing curve strength.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.keyboard.press("p");
    await click(1200, 950);
    await click(1700, 950);
    await click(1700, 1200);
    await page.keyboard.down("Shift");
    await drag(await point(1200, 950), await point(1290, 990));
    await page.keyboard.up("Shift");
    assert.equal((await chosen()).closed, true);
    nodes = await page.evaluate(() => carouselPathWorld(carouselSelected()[0]));
    assert(nodes[0].in && nodes[0].out);
    assert(
      Math.abs(nodes[0].out.x - nodes[0].x - (nodes[0].x - nodes[0].in.x)) <
        0.1,
    );
    await page.evaluate(() =>
      carouselObject("text", {
        x: 1200,
        y: 300,
        w: 600,
        h: 300,
        size: 50,
        text: "ERSTE ZEILE\nZWEITE ZEILE",
        textStyles: [{ leading: [80] }],
      }),
    );
    const textId = (await chosen()).id;
    await page.locator("#settings").click();
    await page.locator("#settings-tab-fonts").click();
    assert.equal(await page.locator("#defaultLineHeight").inputValue(), "95");
    await page.locator("#defaultLineHeight").fill("120");
    await page.locator("#defaultLineHeight").press("Tab");
    await page.locator("#closeSettings").click();
    assert.deepEqual(
      await page.evaluate(() =>
        carouselTextLayout(carouselSelected()[0]).lines.map((l) => l.leading),
      ),
      [80, 47.5],
    );
    assert.equal(
      await page.evaluate(() => carouselDefault("text").lineHeight),
      1.2,
    );
    await page.evaluate(() => autosave());
    const saved = await page.evaluate(() => JSON.stringify(p.carousel));
    await page.reload();
    await require("./browser.cjs").openLatestProject(page);
    await page.locator("#carouselCanvas").waitFor();
    assert.equal(await page.evaluate(() => JSON.stringify(p.carousel)), saved);
    assert.equal(await page.evaluate(() => studioPreferences.lineHeight), 120);
    await page.evaluate((id) => carouselSelect([id]), rectId);
    assert.deepEqual((await chosen()).fillStops, gradient);
    await page.locator("#settings").click();
    await page.locator("[data-theme-choice=dark]").click();
    await page.locator("#closeSettings").click();
    await page.locator("[data-paint-channel=fill]").click();
    await page.screenshot({
      path: require("./browser.cjs").artifact("mkw-paint-picker-dark.png"),
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS compact Google shape icons, tool order, M/L, custom HSV/alpha picker, gradient stops and midpoints, stroke visibility/front well, editable primitives, direct line bending, Shift/Control tangents, path add/remove, curve-preserving subdivision, curved closure, percent leading and saved projects",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
