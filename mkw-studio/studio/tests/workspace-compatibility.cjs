const assert = require("node:assert/strict");
const { launch, artifact, startTestProject } = require("./browser.cjs");
(async () => {
  const browser = await launch({ observeCompatibility: true });
  try {
    const url = process.env.STUDIO_URL;
    const overlay = (page) =>
      page.getByRole("dialog", {
        name: /Fenster ist zu klein|Browser nicht unterstützt/i,
      });
    const acknowledge = (page) =>
      page.getByRole("button", {
        name: "Auf eigenes Risiko fortfahren",
      });
    const nominal = { width: 1280, height: 720 };
    const desktop = await browser.newPage({ viewport: nominal });
    const errors = [];
    desktop.on("pageerror", (error) => errors.push(error.message));
    await desktop.goto(url);
    await startTestProject(desktop, "carousel", "Entwurf bleibt bestehen", {
      slides: 1,
    });
    assert.equal(await overlay(desktop).isVisible(), false);
    const snapshot = () =>
      desktop.evaluate(() => ({
        id: p.projectId,
        title: p.meta.title,
        revision,
        entries: history.length,
      }));
    await desktop.setViewportSize({ width: 761, height: 520 });
    await desktop.locator("#carouselSidebar").waitFor({ state: "visible" });
    await desktop.locator("#carouselExport").click();
    const exportDialog = desktop.locator("#exportDialog");
    await exportDialog.waitFor({ state: "visible" });
    const exportBounds = await exportDialog.boundingBox();
    assert(exportBounds.x >= 0 && exportBounds.x + exportBounds.width <= 761);
    assert(exportBounds.y >= 0 && exportBounds.y + exportBounds.height <= 520);
    await desktop.keyboard.press("Escape");
    await exportDialog.waitFor({ state: "hidden" });
    // A resize intentionally dismisses tooltips. Finish the resize before
    // focusing the button so a late resize cannot dismiss the new tooltip.
    await desktop.evaluate(() => {
      window.testResizeSettled = new Promise((resolve) => {
        window.addEventListener(
          "resize",
          () => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          },
          { once: true },
        );
      });
    });
    await desktop.setViewportSize(nominal);
    await desktop.evaluate(() => window.testResizeSettled);
    await desktop.mouse.move(0, 0);
    const before = await snapshot();
    await desktop.locator("#settings").focus();
    const settingsHint = desktop.locator("header #studioTooltip");
    await settingsHint.waitFor({ state: "visible" });
    assert.equal(await settingsHint.textContent(), "Einstellungen");
    const compact = desktop.locator("#compactWorkspaceNote");
    await desktop.setViewportSize({ width: 720, height: 450 });
    await compact.waitFor();
    assert.equal(await acknowledge(desktop).isVisible(), false);
    assert.equal(
      await desktop.evaluate(() => document.activeElement.id),
      "settings",
    );
    await desktop.locator("#carouselExport").click();
    await exportDialog.waitFor();
    const zoomBounds = await exportDialog.boundingBox();
    assert(zoomBounds.x >= 0 && zoomBounds.x + zoomBounds.width <= 721);
    assert(zoomBounds.y >= 0 && zoomBounds.y + zoomBounds.height <= 451);
    await desktop.keyboard.press("Escape");
    await exportDialog.waitFor({ state: "hidden" });
    await desktop.setViewportSize({ width: 820, height: 560 });
    await compact.waitFor({ state: "hidden" });
    await desktop.setViewportSize({ width: 820, height: 519 });
    await compact.waitFor();
    assert.equal(await acknowledge(desktop).isVisible(), false);
    await desktop.setViewportSize({ width: 390, height: 700 });
    await desktop.waitForFunction(() => window.innerWidth === 390);
    await desktop.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(await acknowledge(desktop).isVisible(), false);
    assert.deepEqual(await snapshot(), before);
    await desktop.reload();
    await acknowledge(desktop).waitFor();
    await desktop.keyboard.press("Escape");
    assert(
      await acknowledge(desktop).isVisible(),
      "Initial small-screen warning still requires a deliberate choice",
    );
    assert.equal(
      await desktop.locator("#workspaceCompatibility img").getAttribute("alt"),
      "Musikkollegium Winterthur",
    );
    await desktop.screenshot({ path: artifact("mkw-size-warning.png") });
    await desktop.setViewportSize(nominal);
    await acknowledge(desktop).waitFor({ state: "hidden" });
    await desktop.locator("#startDesigner:enabled").waitFor();
    assert.deepEqual(errors, []);

    const safari = await browser.newPage({
      viewport: nominal,
      userAgent:
        "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15",
    });
    await safari.addInitScript(() =>
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: undefined,
      }),
    );
    await safari.goto(url);
    await safari
      .getByRole("heading", {
        name: "Leider wird dein Browser nicht unterstützt",
      })
      .waitFor();
    await safari.screenshot({ path: artifact("mkw-browser-warning.png") });
    await acknowledge(safari).click();
    await safari.locator("#startDesigner:enabled").waitFor();
    assert.equal(await overlay(safari).isVisible(), false);
    await safari.setViewportSize({ width: 620, height: 600 });
    assert.equal(await acknowledge(safari).isVisible(), false);
    await safari.reload();
    await acknowledge(safari).waitFor();
    console.log(
      "PASS desktop supported, non-modal width/height feedback on an open workspace, intact initial gate, preserved focus, reload, project isolation and Safari-like user agent",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
