const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Rechnen im Feld");
    await page.locator("#cn").fill("1 + 1");
    await page.locator("#cw").fill("360 × 3");
    await page.locator("#ch").fill("2700 ÷ 2");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    assert.deepEqual(
      await page.evaluate(() => [p.boards.length, p.boards[0].w, p.boards[0].h]),
      [2, 1080, 1350],
    );
    await page.evaluate(() =>
      carouselObject("gradient", {
        id: "arithmetic-frame",
        x: 150,
        y: 220,
        w: 420,
        h: 360,
      }),
    );
    const value = (key) => page.evaluate((k) => carouselSelected()[0][k], key);
    const w = page.locator("[data-prop=w]");
    const x = page.locator("[data-prop=x]");
    await w.fill("");
    await w.pressSequentially("800/0");
    assert.equal(await value("w"), 420, "Digit drafts are not committed");
    await w.press("Escape");
    assert.equal(await w.inputValue(), "420");
    assert.equal(await value("w"), 420);
    await w.fill("1200 ÷ 3");
    assert.equal(
      await value("w"),
      420,
      "An unfinished expression is not applied",
    );
    await w.press("Enter");
    assert.equal(await value("w"), 400);
    assert.equal(await w.inputValue(), "400");
    await x.fill("(150 - 50) * 2 + 0,5");
    await x.press("Tab");
    assert.equal(await value("x"), 200.5);
    assert.equal(await x.inputValue(), "200.5");
    await w.fill("400 / 0");
    await w.press("Enter");
    assert.equal(await w.getAttribute("aria-invalid"), "true");
    assert.equal(await value("w"), 400);
    await w.fill("100000 + 1");
    await w.press("Enter");
    assert.equal(await w.getAttribute("aria-invalid"), "true");
    assert.equal(await value("w"), 400);
    await w.fill("400 + 10");
    await w.press("Enter");
    assert.equal(await w.getAttribute("aria-invalid"), null);
    assert.equal(await value("w"), 410);
    await page.evaluate(() => undo());
    assert.equal(await value("w"), 400);
    await page.evaluate(() => carouselSlideSelect(0));
    await page.locator("#spreadNewRow").click();
    await page.locator(".pages-board-menu").last().click();
    await page.locator("[data-active-row-action=format]").click();
    const dialog = page.locator("#spreadRowFormatDialog");
    const rowWidth = dialog.locator("[data-row-format=w]");
    const apply = dialog.locator("[data-row-apply]");
    await rowWidth.fill("1000 / 3");
    assert(
      await apply.isDisabled(),
      "Whole-pixel format still rejects fractional results",
    );
    await rowWidth.fill("900 * 2");
    await rowWidth.press("Enter");
    assert.equal(await rowWidth.inputValue(), "1800");
    await apply.click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(
      await page.evaluate(() => p.carousel.artboards.at(-1).w),
      1800,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS object position/size calculation, Enter/Tab, invalid and range recovery, undo and row-size arithmetic",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
