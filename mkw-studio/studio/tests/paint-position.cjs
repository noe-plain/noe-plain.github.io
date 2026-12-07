const assert = require("node:assert/strict");
(async () => {
  const browser = await require("./browser.cjs").launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1900, height: 1200 },
      }),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:8912/");
    await page.locator("#startDesigner").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Farbfeld-Position");
    await page.locator("#createProject").click();
    await page.waitForFunction(() => p.carousel && !busy);
    await page.evaluate(() =>
      carouselObject("gradient", { x: 150, y: 450, w: 600, h: 400 }),
    );
    const geometry = () =>
        page.evaluate(() => {
          const pick = $("#studioPaintPicker").getBoundingClientRect(),
            bar = studioPicker.rail.getBoundingClientRect(),
            anchor = studioPicker.anchor.getBoundingClientRect();
          return {
            picker: {
              x: pick.x,
              y: pick.y,
              w: pick.width,
              h: pick.height,
              right: pick.right,
              bottom: pick.bottom,
            },
            bar: { left: bar.left, right: bar.right },
            anchor: { left: anchor.left, top: anchor.top, bottom: anchor.bottom, width: anchor.width },
            width: innerWidth,
            height: innerHeight,
          };
        }),
      anchored = (g) => {
        const beside = [g.bar.left - g.picker.w - 20, g.bar.right + 20]
          .some((x) => x >= 12 && x + g.picker.w <= g.width - 12);
        const naturalTop = beside ? g.anchor.top : g.anchor.bottom + 8;
        const expected = Math.min(Math.max(naturalTop, 12), g.height - g.picker.h - 12);
        assert(Math.abs(g.picker.y - expected) < 1, "Picker follows the source and fits " + JSON.stringify(g));
      };
    await page.locator("[data-paint-channel=fill]").click();
    let g = await geometry();
    anchored(g);
    assert(
      Math.abs(g.bar.left - g.picker.right - 20) < 1,
      "Context sidebar has exactly 20 px clearance",
    );
    await page.locator("#paintMode").selectOption("solid");
    g = await geometry();
    anchored(g);
    await page.locator("#paintMode").selectOption("gradient");
    g = await geometry();
    anchored(g);
    assert(Math.abs(g.bar.left - g.picker.right - 20) < 1);
    const previousY = g.picker.y;
    // A later layout change must not depend on another explicit positioning call.
    const previousHeight = g.picker.h;
    await page.evaluate(() => {
      const block = document.createElement("div");
      block.id = "late-picker-content";
      block.style.height = "80px";
      $("#studioPaintPicker").append(block);
    });
    g = await geometry();
    assert(g.picker.h > previousHeight);
    anchored(g);
    if (g.picker.bottom < g.height - 13) assert.equal(g.picker.y, previousY);
    assert(Math.abs(g.bar.left - g.picker.right - 20) < 1);
    await page.evaluate(() => $("#late-picker-content").remove());
    anchored(await geometry());
    await page.locator("#paintClose").click();
    await page.locator("#settings").click();
    await page.locator("#settings-tab-workflow").click();
    await page.locator("#closeSettings").click();
    await page.locator("#toolFillColour").click();
    g = await geometry();
    anchored(g);
    assert(
      g.picker.x >= 11 && g.picker.right <= g.width - 11,
      "Unified toolbar picker remains inside the viewport",
    );
    await page.locator("#paintMode").selectOption("image");
    g = await geometry();
    anchored(g);
    assert(g.picker.x >= 11 && g.picker.right <= g.width - 11);
    const resized = async (width, height) => {
      await page.setViewportSize({ width, height });
      // Wait for the resized popup to fit on both axes.
      await page.waitForFunction(() => {
        const r = document
          .querySelector("#studioPaintPicker")
          .getBoundingClientRect();
        return (
          r.left >= 11 &&
          r.right <= innerWidth - 11 &&
          r.top >= 11 &&
          r.bottom <= innerHeight - 11
        );
      });
      const g = await geometry();
      anchored(g);
      assert(
        g.picker.x >= 11 &&
          g.picker.right <= width - 11 &&
          g.picker.y >= 11 &&
          g.picker.bottom <= height - 11,
        JSON.stringify(g),
      );
    };
    await resized(640, 850);
    await resized(360, 600);
    await page.screenshot({
      path: require("./browser.cjs").artifact("mkw-picker-small-screen.png"),
    });
    await page.locator("#paintClose").click();
    assert.deepEqual(errors, []);
    console.log(
      "PASS anchored picker, exact sidebar clearance, stable top as content changes, colour/gradient/image, resize and small-screen containment",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
