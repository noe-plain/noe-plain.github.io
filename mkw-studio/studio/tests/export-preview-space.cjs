const checkAdditionalEdges = require("./export-motion-edges.cjs");
const assert = require("node:assert/strict"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1100 },
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Vorschauhöhe");
    await page.locator("#ch").fill("1920");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const waitForEstimates = () =>
      page.waitForFunction(() => {
        const sizes = document.querySelectorAll("#exportNames .export-size");
        return (
          sizes.length > 0 &&
          [...sizes].every((size) => size.hasAttribute("data-bytes"))
        );
      });
    await page.locator("#carouselExport").click();
    await waitForEstimates();
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    const geometry = await page.locator("#reviewImage").boundingBox();
    console.log("Portrait preview height:", geometry.height);
    if (!process.env.MKW_MEASURE_BASELINE)
      assert(geometry.height >= 500, JSON.stringify(geometry));
    const hero = page.getByRole("group", { name: "Exportvorschau der Sujets" });
    assert(await hero.isVisible());
    assert.equal(await hero.locator(".review-peek:visible").count(), 1);
    await hero
      .locator('.review-peek[data-position="nachher"] img:visible')
      .waitFor();
    const position = page.locator("#reviewPosition");
    assert.match(await position.innerText(), /^1 \/ 2/);
    const indicators = page.getByRole("group", {
      name: "Zu einem Sujet wechseln",
    });
    assert.equal(await indicators.getByRole("button").count(), 2);
    assert.equal(
      await indicators
        .getByRole("button", { name: "Sujet 1 von 2" })
        .getAttribute("aria-current"),
      "true",
    );
    assert(
      await page
        .locator('#reviewPrevious svg[data-google-icon="chevron_left"]')
        .count(),
    );
    assert(
      await page
        .locator('#reviewNext svg[data-google-icon="chevron_right"]')
        .count(),
    );
    const shown = hero.locator(".review-stage #reviewImage");
    await shown.evaluate((img) => img.decode());
    const frame = await hero.locator(".review-stage").boundingBox();
    const image = await shown.boundingBox();
    const side = await hero
      .locator('.review-peek[data-position="nachher"]')
      .boundingBox();
    assert(
      Math.abs(frame.width - image.width) <= 1 &&
        Math.abs(frame.height - image.height) <= 1,
      "the stage fits the image without a surrounding frame",
    );
    assert(
      Math.abs(side.height - image.height) <= 1 &&
        Math.abs(side.x - image.x - image.width - 8) <= 1,
      "the next card is aligned and sits 8px beside the image",
    );
    await page.evaluate(() => {
      const native = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = native.apply(this, args);
        if (this.classList.contains("review-motion-mask")) animation.pause();
        return animation;
      };
      window.restoreReviewAnimate = () => {
        Element.prototype.animate = native;
        delete window.restoreReviewAnimate;
      };
    });
    await hero.locator('.review-peek[data-position="nachher"]').click();
    assert.match(await position.innerText(), /^2 \/ 2/);
    const motion = hero.locator(".review-motion");
    await motion.waitFor();
    const transition = await motion.evaluate((layer) => {
      const masks = [...layer.querySelectorAll(".review-motion-mask")];
      const animations = masks.map((mask) => mask.getAnimations()[0]);
      const fromTo = animations.map(({ effect }) =>
        effect.getKeyframes().map(({ width }) => parseFloat(width)),
      );
      const durations = animations.map(
        ({ effect }) => effect.getTiming().duration,
      );
      animations.forEach((animation) => animation.finish());
      window.restoreReviewAnimate();
      return { fromTo, durations };
    });
    assert.equal(await motion.count(), 0);
    assert.deepEqual(transition.durations, [350, 350, 350]);
    assert.equal(transition.fromTo[2][0], 0);
    assert(
      transition.fromTo[2][1] > 0,
      "two-item next peek grows from its outer edge",
    );
    const [[leavingStart, leavingEnd], [incomingStart, incomingEnd]] =
      transition.fromTo;
    assert(leavingStart > leavingEnd && incomingStart < incomingEnd);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await indicators.getByRole("button", { name: "Sujet 1 von 2" }).click();
    assert.match(await position.innerText(), /^1 \/ 2/);
    await shown.waitFor({ state: "visible" });
    assert.equal(await motion.count(), 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });

    await page.locator("#reviewNext").press("ArrowRight");
    assert.match(await position.innerText(), /^2 \/ 2/);
    await page.locator("#reviewPrevious").press("ArrowLeft");
    assert.match(await position.innerText(), /^1 \/ 2/);
    const stage = hero.locator(".review-stage");
    for (const [kind, clientX] of [
      ["pointerdown", 250],
      ["pointerup", 110],
    ])
      await stage.dispatchEvent(kind, {
        pointerType: "touch",
        isPrimary: true,
        pointerId: 1,
        clientX,
        clientY: 100,
      });
    assert.match(await position.innerText(), /^2 \/ 2/);
    await page.locator("#reviewPixels").click();
    await stage.focus();
    await page.keyboard.press("ArrowLeft");
    assert.match(
      await position.innerText(),
      /^2 \/ 2/,
      "Arrow keys pan the full-resolution image rather than switching slides",
    );
    await page.locator("#reviewFit").click();
    await page.locator("#reviewPrevious").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    const previous = await page.locator("#reviewNext").boundingBox();
    await page.locator("#reviewNext").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    assert.deepEqual(await page.locator("#reviewNext").boundingBox(), previous);
    await page.evaluate(() => {
      // Overlap several renders, as when moving quickly through the carousel.
      for (const id of ["reviewPrevious", "reviewNext", "reviewPrevious"])
        document.getElementById(id).click();
    });
    assert.match(await position.innerText(), /^1 \/ 2/);
    await shown.waitFor({ state: "visible" });
    await shown.evaluate((img) => img.decode());
    assert.equal(await page.locator("#reviewMessage").textContent(), "");
    await page.locator("#reviewNext").click();
    await shown.waitFor({ state: "visible" });
    await page.screenshot({ path: artifact("export-taller-preview.png") });
    const sizes = [
      { width: 1500, height: 1100 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
      { width: 1500, height: 650 },
    ];
    const ready = () =>
      page.locator("#reviewImage").evaluate(async (image) => {
        await image.decode();
        // Compare the fitted image and stage after the viewport layout settles.
        const stage = image.closest(".review-stage").getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        return [
          stage.height,
          imageRect.height,
          imageRect.width,
          image.naturalWidth,
          image.naturalHeight,
        ];
      });
    const baseline = [];
    await page.locator("#reviewPrevious").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    for (const size of sizes) {
      await page.setViewportSize(size);
      baseline.push(await ready());
      assert(await page.locator("#reviewImage").isVisible());
      assert(await page.locator("#zip").isVisible());
      assert(
        await page
          .locator("#exportDialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
    }
    await page.setViewportSize(sizes[0]);
    await page.locator("#closeExport").click();
    await page.locator("#spreadEnable").click();
    await page.locator("#carouselExport").click();
    const scope = page.locator("#exportRowScope");
    assert(await scope.isVisible());
    await scope.selectOption("row");
    await waitForEstimates();
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    assert(
      !(await scope.isVisible()),
      "Row scope belongs in Selection, not above the preview",
    );
    for (const [i, size] of sizes.entries()) {
      await page.setViewportSize(size);
      const grouped = await ready();
      for (const [metric, value] of grouped.entries())
        assert(
          Math.abs(value - baseline[i][metric]) <= 1,
          `Row mode changes preview metric ${metric} at ${size.width}×${size.height}: ${grouped} vs. ${baseline[i]}`,
        );
    }
    await page.locator("#closeReview").click();
    assert(await scope.isVisible());
    assert.equal(await scope.inputValue(), "row");
    await checkAdditionalEdges(browser);
    await require("./export-queue-check.cjs")(browser);
    console.log(
      "PASS identical row/single fitted preview, row scope accessible in Selection, fixed navigation and bounded export at narrow/short sizes",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
