const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1410, height: 880 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Farbauswahl mit drei Reitern");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const object = await page.evaluate(
      () =>
        carouselObject("shape", {
          x: 150,
          y: 260,
          w: 530,
          h: 380,
          fill: "#244d75",
          strokeWidth: 6,
          stroke: "#c33a6a",
        }).id,
    );
    const state = () =>
      page.evaluate(
        (id) => ({
          geometry: p.carousel.objects.find((o) => o.id === id),
          revision,
          history: history.length,
        }),
        object,
      );
    const before = await state();
    const trigger = page.locator("[data-paint-channel=fill]");
    const tabs = page.getByRole("tablist", { name: "Farbauswahl" });
    const suggestions = tabs.getByRole("tab", { name: "Vorschläge" });
    const custom = tabs.getByRole("tab", { name: "Eigene Farbe" });
    const gradients = tabs.getByRole("tab", { name: "Verlauf" });
    await trigger.click();
    await page
      .locator("#paintRowPalette .row-palette-swatch")
      .first()
      .waitFor();
    assert.equal(await suggestions.getAttribute("aria-selected"), "true");
    assert(await page.locator("#paintHue").isHidden());
    assert(await page.locator("#paintGradientPanel").isHidden());
    assert(await suggestions.evaluate((e) => e === document.activeElement));
    assert.deepEqual(await state(), before);
    assert(
      await tabs.evaluate((el) => {
        const selected = el.querySelector("[aria-selected=true]");
        const other = el.querySelector("[aria-selected=false]:not([hidden])");
        return (
          getComputedStyle(el).gap === "4px" &&
          getComputedStyle(selected).borderTopLeftRadius === "24px" &&
          getComputedStyle(other).borderTopLeftRadius === "8px"
        );
      }),
      "The selected segment is a pill and inactive segments are separated",
    );
    await suggestions.press("ArrowRight");
    assert.equal(await custom.getAttribute("aria-selected"), "true");
    assert(await page.locator("#paintHex").isVisible());
    assert(await page.locator("#paintRowPalette").isHidden());
    await custom.press("End");
    assert.equal(await gradients.getAttribute("aria-selected"), "true");
    assert(
      await page
        .getByRole("button", { name: "Verlauf hinzufügen" })
        .isVisible(),
    );
    assert.deepEqual(
      await state(),
      before,
      "Tab navigation never converts paint",
    );
    await page.getByRole("button", { name: "Verlauf hinzufügen" }).click();
    assert.equal(await page.evaluate(() => studioPicker.value.kind), "linear");
    await page.locator('[data-picker-stop="1"]').click();
    const suggestedColour = page.locator(
      "#paintGradientColour .row-palette-primary .row-palette-swatch",
    ).first();
    await suggestedColour.waitFor();
    const rgb = await suggestedColour.locator("span").evaluate((el) => el.style.backgroundColor);
    const hex = "#" + rgb.match(/\d+/g).map((part) => Number(part).toString(16).padStart(2, "0")).join("");
    assert(await page.locator("#paintGradientPanel").evaluate((el) => {
      const top = (selector) => el.querySelector(selector).getBoundingClientRect().top;
      return top("#paintGradientTrack") < top("#paintStopActions") &&
        top("#paintStopActions") < top("#paintRowPalette") &&
        top("#paintRowPalette") < top("#paintGradientDetails");
    }), "preview and simple colours precede the precision fields");
    const precision = page.locator("#paintGradientDetails");
    assert(await page.locator("#paintStopPosition").isHidden());
    await precision.locator("summary").press("Enter");
    assert(await page.locator("#paintStopPosition").isVisible());
    await precision.locator("summary").press("Enter");
    await suggestedColour.press("Enter");
    assert.equal((await state()).geometry.fillStops[1].colour, hex);
    assert.equal((await state()).geometry.fillStops[0].colour, before.geometry.fill);
    await page.locator('[data-picker-stop="1"]').press("Enter");
    assert(await tabs.isHidden(), "active gradients use only the colour choices in the gradient editor");
    assert(await page.locator("#paintGradientTrack").isVisible());
    assert(await page.locator("#paintGradientColour #paintHex").isVisible());
    assert(
      await page
        .locator("#paintHex")
        .evaluate((el) => el === document.activeElement),
    );
    assert.match(await page.locator("#paintPointContext").textContent(), /2/);
    await page.locator("#paintHex").fill("#f4a562");
    const after = (await state()).geometry;
    assert.equal(after.fillStops[1].colour, "#f4a562");
    assert.equal(after.fillStops[0].colour, before.geometry.fill);
    assert.equal(after.stroke, before.geometry.stroke);
    const active = page.locator('[data-picker-stop="1"]');
    const b = await active.boundingBox(),
      track = await page.locator("#paintGradientBar").boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.72, b.y + b.height / 2, {
      steps: 5,
    });
    assert.equal(await active.getAttribute("aria-pressed"), "true");
    assert(
      Math.abs((await state()).geometry.fillStops[1].at - 0.72) < 0.025,
      "Artwork and selected handle move before release",
    );
    await page.mouse.up();
    await page.locator("#studioPaintPicker").screenshot({
      path: require("./browser.cjs").artifact("mkw-gradient-custom.png"),
    });
    await page.keyboard.press("Escape");
    assert(await trigger.evaluate((e) => e === document.activeElement));
    await trigger.click();
    assert(await page.locator("#paintGradientHandles [aria-pressed=true]").evaluate(
      (el) => el === document.activeElement,
    ), "opening an existing gradient focuses the selected visible point");
    await page.locator("#studioPaintPicker").screenshot({
      path: require("./browser.cjs").artifact("mkw-gradient-suggest.png"),
    });
    await page.locator("#paintMode").selectOption("solid");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 820, height: 560 });
    await page.evaluate(() => studioSetTheme("dark"));
    await trigger.click();
    assert.equal(await suggestions.getAttribute("aria-selected"), "true");
    assert(
      await page
        .locator("#studioPaintPicker")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    assert(await page.locator("#paintClose").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS color B: suggestions first, segmented bars, keyboard, gradient stop isolation, cancel focus, short dark viewport",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
