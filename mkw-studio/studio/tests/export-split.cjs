const assert = require("node:assert/strict"),
  {
    launch,
    artifact,
    openLegacyFD,
    waitForProjectReady,
  } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1512, height: 982 },
      acceptDownloads: true,
    });
    const errors = [];
    let downloads = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("download", () => downloads++);
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Export · Vorschau");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const lead = page.locator("#carouselExport"),
      other = page.locator("#carouselEditor .studio-export-preset-trigger"),
      dialog = page.locator("#exportDialog"),
      menu = page.getByRole("menu", { name: "Schnellexport-Presets" }),
      preset = dialog.locator("#exportPreset");
    const [primaryBounds, arrowBounds, primaryStyle] = await Promise.all([
      lead.boundingBox(),
      other.boundingBox(),
      lead.evaluate((button) => {
        const style = getComputedStyle(button);
        return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
      }),
    ]);
    assert(primaryBounds && arrowBounds);
    assert(primaryBounds.width >= 58 && primaryBounds.width <= 60);
    assert(primaryBounds.height >= 44 && arrowBounds.height >= 44);
    assert.equal(arrowBounds.width, 44);
    assert(primaryBounds.x + primaryBounds.width <= arrowBounds.x);
    assert.deepEqual(primaryStyle, ["12px", "20px", "12px", "20px"]);
    assert.equal((await lead.textContent()).trim(), "");
    assert.equal(await lead.locator("svg").count(), 1);
    assert.equal(await lead.getAttribute("aria-label"), "Export");
    assert.equal(await lead.getAttribute("aria-haspopup"), "dialog");
    await page.locator("#carouselEditor .studio-export-split").screenshot({
      path: artifact("export-split-nur-icon.png"),
      animations: "disabled",
    });
    await lead.focus();
    await page.keyboard.press("Enter");
    assert(await dialog.isVisible());
    assert(!/^quick-/.test(await preset.inputValue()));
    await dialog.locator("#closeExport").click();
    await other.click();
    await menu.waitFor();
    assert(!(await dialog.isVisible()));
    assert.equal(await other.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), [
      "Instagram – JPG",
      "LinkedIn – PDF",
    ]);
    await page.screenshot({
      path: artifact("mkw-split-menu.png"),
      animations: "disabled",
    });
    await other.click();
    await menu.waitFor({ state: "hidden" });
    await other.click();
    await menu.waitFor();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    assert(await other.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("ArrowUp");
    await menu.waitFor();
    assert(
      await menu
        .getByRole("menuitem", { name: "LinkedIn – PDF" })
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Enter");
    await dialog.waitFor();
    assert.equal(await preset.inputValue(), "quick-linkedin");
    assert.equal(downloads, 0);
    await page.screenshot({
      path: artifact("mkw-split-linkedin.png"),
      animations: "disabled",
    });
    await dialog.locator("#closeExport").click();
    await other.click();
    await menu.getByRole("menuitem", { name: "Instagram – JPG" }).click();
    await dialog.waitFor();
    assert.equal(await preset.inputValue(), "quick-instagram");
    assert.equal(downloads, 0);
    await dialog.locator("#closeExport").click();
    await lead.click();
    assert(!/^quick-/.test(await preset.inputValue()));
    await dialog.locator("#closeExport").click();
    await page.setViewportSize({ width: 834, height: 720 });
    await other.click();
    await menu.waitFor();
    const onScreen = await menu.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.left >= 0 &&
        r.right <= innerWidth &&
        r.top >= 0 &&
        r.bottom <= innerHeight
      );
    });
    assert(onScreen);
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      studioPreferences.advanced = true;
      studioApplyPreferences();
    });
    await other.click();
    await menu.waitFor();
    await page.keyboard.press("Escape");
    await page.reload();
    await openLegacyFD(page, "Einzelpost mit Schnellexport");
    await waitForProjectReady(page);
    const legacyButton = page.locator(".dock .studio-export-preset-trigger");
    assert(await legacyButton.isDisabled());
    await page.evaluate(() => {
      const canvas = makeCanvas(64, 64);
      canvas.getContext("2d").fillRect(0, 0, 64, 64);
      const data = canvas.toDataURL();
      const im = {
        id: uid(),
        name: "Test.png",
        width: 64,
        height: 64,
        data,
        original: data,
      };
      p.images = [im];
      p.boards = [createBoard(im, 480, 600)];
      selected = p.boards[0].id;
      render();
    });
    await legacyButton.click();
    await menu.getByRole("menuitem", { name: "LinkedIn – PDF" }).click();
    await dialog.waitFor();
    assert.equal(await preset.inputValue(), "quick-linkedin");
    assert.equal(downloads, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS split main vs presets, menu semantics and keyboard, both preset routes, close/reset, no automatic download, compact and advanced controls.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
