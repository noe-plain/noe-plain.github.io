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
            bar = studioPicker.rail.getBoundingClientRect();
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
            width: innerWidth,
            height: innerHeight,
          };
        }),
      centered = (g) =>
        assert(
          Math.abs(g.picker.y + g.picker.h / 2 - g.height / 2) < 1,
          "Picker is vertically centered " + JSON.stringify(g),
        );
    await page.locator("[data-paint-channel=fill]").click();
    let g = await geometry();
    centered(g);
    assert(
      Math.abs(g.bar.left - g.picker.right - 20) < 1,
      "Context sidebar has exactly 20 px clearance",
    );
    await page.locator("#paintMode").selectOption("solid");
    g = await geometry();
    centered(g);
    await page.locator("#paintMode").selectOption("gradient");
    g = await geometry();
    centered(g);
    assert(Math.abs(g.bar.left - g.picker.right - 20) < 1);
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
    centered(g);
    assert(Math.abs(g.bar.left - g.picker.right - 20) < 1);
    await page.evaluate(() => $("#late-picker-content").remove());
    centered(await geometry());
    await page.locator("#paintClose").click();
    await page.locator("#settings").click();
    await page.locator("#settings-tab-workflow").click();
    await page.locator("#closeSettings").click();
    await page.locator("#toolFillColour").click();
    g = await geometry();
    centered(g);
    assert(
      g.picker.x >= 11 && g.picker.right <= g.width - 11,
      "Unified toolbar picker remains inside the viewport",
    );
    await page.locator("#paintMode").selectOption("image");
    g = await geometry();
    centered(g);
    assert(g.picker.x >= 11 && g.picker.right <= g.width - 11);
    const resized = async (width, height) => {
      await page.setViewportSize({ width, height });
      // Vertical centring is immediate in CSS; horizontal anchoring updates in
      // the browser's resize event. Wait for both, not the already-centred axis.
      await page.waitForFunction(() => {
        const r = document
          .querySelector("#studioPaintPicker")
          .getBoundingClientRect();
        return (
          Math.abs(r.y + r.height / 2 - innerHeight / 2) < 1 &&
          r.left >= 11 &&
          r.right <= innerWidth - 11 &&
          r.top >= 11 &&
          r.bottom <= innerHeight - 11
        );
      });
      const g = await geometry();
      centered(g);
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
      "PASS vertically centered picker, exact 20px gap beside context sidebar or left tool pill, recentering for colour/gradient/image and resize, small-screen containment",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
