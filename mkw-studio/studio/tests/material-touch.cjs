const assert = require("node:assert/strict");
const { launch, selectPaintPanel, startTestProject } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      hasTouch: true,
      viewport: { width: 1024, height: 768 },
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Touch", { slides: 1 });
    await page.evaluate(() => {
      carouselObject("shape", {
        id: "touch-shape",
        x: 90,
        y: 120,
        w: 500,
        h: 400,
        fill: "#3b7a71",
      });
      carouselRefresh();
    });
    const button = page
      .locator(
        ".studio-commandbar button[data-tool-hint][data-tool]:visible:enabled",
      )
      .first();
    await button.waitFor();
    // Dispatch portable pointer input for the recognizer; Chromium also checks
    // measured coarse layout (Firefox does not emulate pointer media here).
    const send = (name, x = 22) =>
      button.dispatchEvent(name, {
        pointerId: 41,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: 22,
        button: 0,
        bubbles: true,
        cancelable: true,
      });
    const hint = page.locator("#studioTooltip[data-tool-hint]");
    await send("pointerdown");
    await send("pointermove", 58);
    await page.waitForTimeout(550);
    assert.equal(await hint.isVisible(), false, "A swipe never becomes a hint");
    await send("pointerdown");
    await hint.waitFor();
    assert.equal(
      await hint.locator(".studio-tool-hint-description").textContent(),
      await button.getAttribute("data-tool-hint"),
    );
    await send("pointerup");
    await button.evaluate((el) => {
      el.dataset.testClicks = 0;
      el.addEventListener("click", () => el.dataset.testClicks++);
    });
    const clicks = () => button.getAttribute("data-test-clicks");
    await button.dispatchEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
    });
    assert.equal(
      await clicks(),
      "0",
      "A release after holding must not activate the tool",
    );
    await send("pointerdown");
    await send("pointerup");
    await button.dispatchEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
    });
    assert.equal(
      await clicks(),
      "1",
      "A subsequent deliberate tap activates the tool",
    );
    await page.keyboard.press("Escape");
    await hint.waitFor({ state: "hidden" });
    if ((process.env.MKW_TEST_BROWSER || "chromium") === "chromium") {
      const rect = await button.boundingBox();
      const cdp = await page.context().newCDPSession(page);
      const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point],
      });
      await hint.waitFor();
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      assert.equal(
        await clicks(),
        "1",
        "Native Chromium touch release does not choose a tool",
      );
      await button.tap();
      assert.equal(
        await clicks(),
        "2",
        "Native Chromium tap still chooses a tool",
      );
      await cdp.detach();
    }
    const picker = page.locator("#toolPaintPicker");
    await picker.click();
    await selectPaintPanel(page, "custom");
    if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
      const geometry = await page.evaluate(() => {
        const rect = (selector) =>
          document.querySelector(selector).getBoundingClientRect();
        const hue = rect("#paintHue"),
          colour = rect("#paintSV"),
          alpha = rect("#paintAlphaSlider");
        const y = hue.top + hue.height / 2;
        const sidetarget = (r) =>
          [r.left + 2, r.right - 2].map(
            (x) => document.elementFromPoint(x, y)?.id,
          );
        return {
          widths: [hue.width, alpha.width],
          gaps: [colour.left - hue.right, alpha.left - colour.right],
          hits: [sidetarget(hue), sidetarget(alpha)],
          sampler: rect("#paintArtworkSample").height,
        };
      });
      assert(
        geometry.widths.every((width) => width >= 48),
        JSON.stringify(geometry),
      );
      assert(geometry.gaps.every((gap) => gap >= 0));
      assert.deepEqual(geometry.hits, [
        ["paintHue", "paintHue"],
        ["paintAlphaSlider", "paintAlphaSlider"],
      ]);
      assert(geometry.sampler >= 48);
    }
    const alphaInput = page.locator("#paintAlphaSlider");
    assert.match(await alphaInput.getAttribute("aria-label"), /Deckkraft –/);
    console.log(
      "PASS touch hint, swallowed hold click, slider hit areas without overlap and accessible alpha label",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
