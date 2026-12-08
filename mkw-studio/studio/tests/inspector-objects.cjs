const assert = require("node:assert/strict");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");

async function testInspectorObjects(page) {
  await page.setViewportSize({ width: 1340, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(process.env.STUDIO_URL);
  await page.locator("#startDesigner").click();
  await page.locator("#setupName").fill("Werkzeugkontexte prüfen");
  await page.locator("#createProject").click();
  await waitForProjectReady(page);
  await page.evaluate(() => {
    studioPreferences.inspectorWidth = 300;
    studioApplyPreferences();
    const canvas = makeCanvas(80, 120),
      ctx = canvas.getContext("2d");
    ctx.fillStyle = "#e6543d";
    ctx.fillRect(0, 0, 40, 120);
    ctx.fillStyle = "#2c62ca";
    ctx.fillRect(40, 0, 40, 120);
    const data = canvas.toDataURL();
    p.images.push({
      id: "object-photo",
      name: "Testfoto",
      original: data,
      data,
      width: 80,
      height: 120,
    });
    carouselObject("image", {
      id: "source-image",
      name: "Hintergrund für das Familienkonzert",
      imageId: "object-photo",
      w: 400,
      h: 550,
    });
    carouselObject("angle", {
      id: "inspector-angle",
      imageId: "object-photo",
      imageSourceId: "source-image",
      w: 300,
      h: 600,
    });
    carouselObject("path", {
      id: "short-path",
      w: 300,
      h: 500,
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    });
    carouselObject("gradient", { id: "inspector-gradient" });
    carouselObject("shape", {
      id: "first-shape",
      x: 90,
      y: 260,
      w: 400,
      h: 400,
    });
    carouselObject("shape", {
      id: "second-shape",
      x: 340,
      y: 460,
      w: 250,
      h: 250,
    });
  });
  const model = () =>
    page.evaluate(() => ({
      history: history.length,
      future: future.length,
      artwork: JSON.stringify(p.carousel.objects),
    }));
  const select = (...ids) =>
    page.evaluate((items) => {
      carouselTool("select");
      carouselSelect(items);
    }, ids);
  const side = page.locator("#carouselProperties");
  const scrollers = () =>
    side.evaluate((el) => [
      el.scrollWidth - el.clientWidth,
      ...[...el.querySelectorAll("*")]
        .filter((node) => {
          const type = getComputedStyle(node).overflowY;
          return (
            node.getClientRects().length &&
            ["auto", "scroll"].includes(type) &&
            node.scrollHeight > node.clientHeight + 1
          );
        })
        .map((node) => node.tagName + "." + node.className),
    ]);

  await select("source-image");
  const imagePanel = side.locator(".photo-inspector");
  const beforeMode = await model();
  assert(
    await imagePanel
      .locator(".photo-inspector-primary #carouselReplace")
      .isVisible(),
  );
  assert(
    await imagePanel
      .locator(".photo-inspector-primary #carouselContentEdit")
      .isVisible(),
  );
  assert.deepEqual(
    await imagePanel
      .locator(".photo-inspector-tools .carousel-fields")
      .first()
      .locator("button")
      .allTextContents(),
    ["Rahmen füllen", "Bild einpassen"],
  );
  await imagePanel.locator("#carouselContentEdit").click();
  assert.equal(
    await imagePanel
      .locator("#carouselContentEdit")
      .getAttribute("aria-pressed"),
    "true",
  );
  await imagePanel.locator("#carouselContentEdit").press("Enter");
  assert.equal(
    await imagePanel
      .locator("#carouselContentEdit")
      .getAttribute("aria-pressed"),
    "false",
  );
  assert.deepEqual(
    await model(),
    beforeMode,
    "Crop/Frame switch must be navigation only",
  );
  await imagePanel.locator("[data-photo-preset=contain]").click();
  assert(await page.evaluate(() => carouselSelected()[0].scale < 1));
  await imagePanel.locator("[data-photo-preset=reset]").click();
  assert.equal(await page.evaluate(() => carouselSelected()[0].scale), 1);
  assert.deepEqual(await scrollers(), [0]);
  await page.screenshot({ path: artifact("object-inspector-photo.png") });

  await select("inspector-angle");
  const angle = side.locator(".angle-inspector");
  assert(await angle.locator("[data-prop=direction]").isVisible());
  assert(await angle.locator("[data-prop=thickness]").isVisible());
  assert(
    await angle.getByRole("button", { name: /Winkelfüllung/ }).isVisible(),
  );
  assert(
    (
      await side.locator(".photo-inspector .carousel-linked-source").innerText()
    ).includes("Hintergrund für das Familienkonzert"),
  );
  const glow = side.locator(".angle-glow-inspector");
  const beforeGlow = await model();
  assert(!(await glow.locator("[data-prop=glow]").isVisible()));
  await glow.locator("summary").press("Enter");
  assert(await glow.locator("[data-prop=glow]").isVisible());
  assert.deepEqual(
    await model(),
    beforeGlow,
    "Disclosure must not change artwork or history",
  );
  await glow.locator("#carouselAngleGlowColour").click();
  assert.equal(
    await page.evaluate(() => studioPicker.adapter.label),
    "Scheinfarbe",
  );
  await require("./browser.cjs").selectPaintPanel(page, "custom");
  await page.locator("#paintHex").fill("#221144");
  await page.locator("#paintHex").press("Tab");
  await page.locator("#paintClose").click();
  assert.equal(
    await page.evaluate(() => carouselSelected()[0].glowColor),
    "#221144",
  );
  assert.equal(
    await page.evaluate(() => carouselSelected()[0].imageSourceId),
    "source-image",
  );
  assert.deepEqual(await scrollers(), [0]);

  await select("inspector-gradient");
  const gradient = side.locator(".gradient-inspector");
  const beforeGradient = await model();
  assert(
    await gradient
      .getByRole("button", { name: /Verlauf der Fläche.*Linearer Verlauf/ })
      .isVisible(),
  );
  await gradient.locator("#carouselGradientEdit").click();
  assert.equal(await page.evaluate(() => carouselUI.tool), "gradient");
  assert.deepEqual(
    await model(),
    beforeGradient,
    "Activating a canvas tool must be navigation only",
  );
  await gradient.locator("[data-paint-channel=fill]").click();
  await page.locator("#paintMode").selectOption("solid");
  await page.locator("#paintClose").click();
  assert(!(await gradient.locator("#carouselGradientEdit").isVisible()));
  await gradient.locator("[data-paint-channel=fill]").click();
  await page.locator("#paintMode").selectOption("gradient");
  await page.locator("#paintClose").click();
  assert(await gradient.locator("#carouselGradientEdit").isVisible());

  await select("short-path");
  await side.locator("#vectorEditPoints").press("Enter");
  assert(await side.locator("#vectorAddPoint").isVisible());
  assert.equal(await side.locator("#vectorRemovePoint").count(), 0);
  assert.equal(await side.locator("[data-vector-key=closed]").count(), 0);
  await side.locator("#vectorAddPoint").click();
  assert(await side.locator("#vectorRemovePoint").isVisible());
  await side.locator("[data-vector-key=closed]").check();
  assert.equal(await side.locator("#vectorRemovePoint").count(), 0);
  const stroke = side
    .locator(".vector-section")
    .filter({ has: page.locator(".paint-inspector") });
  assert(
    await stroke
      .getByRole("button", { name: /Kontur/ })
      .first()
      .isVisible(),
  );
  assert(await stroke.locator("[data-vector-key=strokeWidth]").isVisible());
  assert(!(await stroke.locator("[data-vector-key=dash]").isVisible()));
  await stroke.locator("summary").press("Enter");
  assert(await stroke.locator("[data-vector-key=dash]").isVisible());
  const strokeWidth = stroke.locator("[data-vector-key=strokeWidth]");
  await strokeWidth.fill("24 ÷ 2");
  assert.equal(await page.evaluate(() => carouselSelected()[0].strokeWidth), 8);
  await strokeWidth.press("Enter");
  assert.equal(await strokeWidth.inputValue(), "12");
  assert.equal(
    await page.evaluate(() => carouselSelected()[0].strokeWidth),
    12,
  );
  assert.equal(await stroke.locator(".inspector-line-ends").count(), 0);
  assert.deepEqual(await scrollers(), [0]);
  await page.screenshot({ path: artifact("object-inspector-path.png") });

  await select("first-shape");
  await page.locator("[data-tool=builder]").click();
  const builder = side.locator(".constructor-inspector");
  assert((await builder.innerText()).includes("mindestens zwei"));
  assert.equal(await builder.locator("[data-boolean]").count(), 0);
  await select("first-shape", "second-shape");
  await page.locator("[data-tool=builder]").click();
  assert.equal(await builder.locator("[data-boolean]").count(), 4);
  const resultIcons = builder.locator(".constructor-result-icon");
  assert.equal(await resultIcons.count(), 4);
  assert.equal(
    await resultIcons.evaluateAll(
      (icons) =>
        new Set(
          icons.map((icon) =>
            icon.querySelector("[fill=currentColor]").getAttribute("d"),
          ),
        ).size,
    ),
    4,
  );
  assert(
    await resultIcons.evaluateAll((icons) =>
      icons.every(
        (icon) =>
          icon.getAttribute("aria-hidden") === "true" &&
          icon.getBoundingClientRect().width === 24,
      ),
    ),
  );
  assert.deepEqual(await scrollers(), [0]);
  await builder.screenshot({
    path: artifact("mkw-shape-result-icons-light.png"),
  });
  const operations = [
    ["Vereinen", 192500, [true, true, true]],
    ["Abziehen", 130000, [true, false, false]],
    ["Schnittmenge", 30000, [false, true, false]],
    ["Ausschliessen", 162500, [true, false, true]],
  ];
  for (const [name, expectedArea, retained] of operations) {
    await select("first-shape", "second-shape");
    await page.locator("[data-tool=builder]").click();
    await builder.getByRole("button", { name, exact: true }).press("Enter");
    const result = await page.evaluate(() => {
      const object = carouselSelected()[0];
      const item = object && carouselPaperItem(object);
      return {
        type: object?.type,
        area:
          item &&
          (item.children || [item]).reduce(
            (sum, path) => sum + Math.abs(path.area),
            0,
          ),
        retained:
          item &&
          [
            [125, 305],
            [410, 520],
            [550, 545],
          ].map((point) =>
            item.contains(new (carouselPaper().Point)(...point)),
          ),
      };
    });
    assert.equal(result.type, "path");
    assert(
      Math.abs(result.area - expectedArea) < 0.1,
      `${name}: actual retained area (${result.area})`,
    );
    assert.deepEqual(
      result.retained,
      retained,
      `${name}: left, overlap and right`,
    );
    await page.keyboard.press("Control+z");
    assert(
      await page.evaluate(() =>
        ["first-shape", "second-shape"].every((id) =>
          p.carousel.objects.some((object) => object.id === id),
        ),
      ),
    );
  }

  await select("source-image");
  await page.evaluate(() => {
    studioSetTheme("dark");
    studioPreferences.density = "compact";
    studioPreferences.inspectorWidth = 450;
    studioApplyPreferences();
  });
  assert.deepEqual(await scrollers(), [0]);
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  assert.deepEqual(
    await page.evaluate(async () =>
      (await axe.run("#carouselSidebar")).violations.map((v) => v.id),
    ),
    [],
  );
  await page.screenshot({
    path: artifact("object-inspector-photo-compact.png"),
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS grouped crop and frame controls, linked angle + glow picker, gradient type modes, valid point/outline commands, builder prerequisites, no inner scrollers and Axe",
  );
}

module.exports = { testInspectorObjects };

if (require.main === module) {
  (async () => {
    const browser = await launch();
    try {
      await testInspectorObjects(await browser.newPage());
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
