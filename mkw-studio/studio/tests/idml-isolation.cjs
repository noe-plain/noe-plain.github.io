const assert = require("node:assert/strict");
const { launch, startTestProject } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1450, height: 1000 },
    });
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    const lazy = "**/static/studio-idml.mjs?*";
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "IDML-Isolation", { slides: 1 });
    assert(
      !requests.some((u) => /studio-idml\.mjs|idml-pack-worker\.js/.test(u)),
      "No IDML network activity during normal use",
    );
    const dialog = page.locator("#saveDialog"),
      trigger = page.locator("#saveIDML"),
      note = page.locator("#idmlBetaStatus"),
      regular = page.locator("#saveProject"),
      psd = page.locator("#savePSD");
    await page.locator("#save").click();
    assert.match(
      await trigger.textContent(),
      /IDML – für Designer Apps exportieren.*Beta/,
    );
    let release;
    let waiting;
    const routed = new Promise((resolve) => {
      waiting = resolve;
    });
    // Hold the optional module, then let the real application reject that
    // request. While waiting, PSD and MKW must retain their normal state.
    await page.route(lazy, async (route) => {
      await new Promise((resolve) => {
        release = resolve;
        waiting();
      });
      await route.abort("failed");
    });
    await trigger.click();
    await routed;
    assert(await regular.isEnabled());
    assert(await psd.isEnabled());
    assert(!(await page.evaluate(() => busy)));
    release();
    await note.getByText(/IDML fehlgeschlagen/).waitFor();
    assert(await regular.isEnabled());
    assert(await psd.isEnabled());
    assert(!(await page.evaluate(() => busy)));
    const fallback = page.waitForEvent("download");
    await regular.click();
    assert.match((await fallback).suggestedFilename(), /\.mkw$/);
    await dialog.waitFor({ state: "hidden" });

    // A failed import is cached per page load by the browser. A fresh tab
    // checks that closing the dialog cancels an actual in-flight PDF/MKW-safe
    // IDML job without surprise downloads.
    const fresh = await browser.newPage({
      viewport: { width: 1450, height: 1000 },
    });
    await fresh.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await fresh.goto(process.env.STUDIO_URL);
    await startTestProject(fresh, "carousel", "IDML-Abbruch", { slides: 1 });
    await fresh.locator("#save").click();
    let proceed, observed;
    const received = new Promise((resolve) => {
      observed = resolve;
    });
    await fresh.route(lazy, async (route) => {
      await new Promise((resolve) => {
        proceed = resolve;
        observed();
      });
      await route.continue();
    });
    const downloaded = [];
    fresh.on("download", (file) => downloaded.push(file.suggestedFilename()));
    await fresh.locator("#saveIDML").click();
    await received;
    await fresh.locator("#saveOpenExport").click();
    await fresh.locator("#exportDialog").waitFor();
    proceed();
    await fresh.waitForFunction(() => typeof busy === "boolean" && !busy);
    await fresh.locator("#exportDialog").press("Escape");
    await fresh.locator("#save").click();
    await fresh.locator("#saveIDML").click();
    await fresh
      .locator("#idmlBetaStatus")
      .getByText(/IDML heruntergeladen/)
      .waitFor();
    assert.equal(downloaded.filter((x) => x.endsWith(".idml")).length, 1);
    console.log(
      "PASS lazy IDML module, failure isolation, MKW after failure, close/cancel, PDF opens during IDML, and successful retry",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
