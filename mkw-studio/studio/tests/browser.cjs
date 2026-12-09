const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const fs = require("node:fs");
// Existing narrow-viewport regression suites exercise the editor after a user
// chooses to continue. The compatibility suite opts out and tests the real gate.
function continueAtCompactSize() {
  const attach = () => {
    const overlay = document.getElementById("workspaceCompatibility");
    if (!overlay) return;
    untilMounted.disconnect();
    const proceed = () => {
      if (!overlay.open || overlay.dataset.reason !== "size") return;
      observer.disconnect();
      overlay.querySelector("button").click();
    };
    const observer = new MutationObserver(proceed);
    observer.observe(overlay, {
      attributes: true,
      attributeFilter: ["open", "data-reason"],
    });
    proceed();
  };
  const untilMounted = new MutationObserver(attach);
  untilMounted.observe(document, { subtree: true, childList: true });
  attach();
}
async function launch({ observeCompatibility = false } = {}) {
  const engine = process.env.MKW_TEST_BROWSER || "chromium";
  if (!["chromium", "firefox", "webkit"].includes(engine))
    throw Error("Unknown test browser: " + engine);
  const localChrome =
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    executablePath =
      process.env.CHROME_PATH ||
      (process.platform === "darwin" && fs.existsSync(localChrome)
        ? localChrome
        : undefined);
  const browser = await playwright[engine].launch({
    headless: engine === "chromium" || !process.env.MKW_TEST_HEADED,
    ...(engine === "chromium" && executablePath ? { executablePath } : {}),
  });
  if (!observeCompatibility) {
    for (const method of ["newPage", "newContext"]) {
      const create = browser[method].bind(browser);
      browser[method] = async (...args) => {
        const surface = await create(...args);
        await surface.addInitScript(continueAtCompactSize);
        return surface;
      };
    }
  }
  return browser;
}
// Isolate tests for an explicitly chosen setting from changes to the initial
// profile. Tests of the bundled defaults deliberately do not use this helper.
async function seedStudioPreferences(page, preferences) {
  await page.addInitScript(
    ({ origin, preferences }) => {
      if (origin ? location.origin !== origin : location.hostname !== "127.0.0.1")
        return;
      const key = "mkw-studio-preferences";
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(preferences));
    },
    {
      origin: process.env.STUDIO_URL ? new URL(process.env.STUDIO_URL).origin : null,
      preferences,
    },
  );
}
const path = require("node:path"),
  os = require("node:os");
function artifact(name) {
  const directory = process.env.MKW_TEST_OUTPUT || os.tmpdir();
  fs.mkdirSync(directory, { recursive: true });
  return path.join(directory, name);
}
async function waitForProjectReady(page) {
  await page.waitForFunction(
    () =>
      typeof busy !== "undefined" &&
      !busy &&
      !document.querySelector("#projectSetup")?.open &&
      !document.querySelector("#startDialog")?.open,
  );
}
async function openLatestProject(page) {
  await page.locator("#startOpen").click();
  await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
  const rows = page.locator("#projectLibraryList [data-project-id]");
  if (!(await rows.count()))
    throw Error(
      "No browser project available: " +
        (await page.locator("#projectOpenStatus").textContent()),
    );
  await rows.first().click();
  await waitForProjectReady(page);
}
// Import the actual portable file captured from the pre-retirement editor.
// Only test metadata/format variants are changed outside the application.
async function openLegacyFD(page, title, { code = "", formats } = {}) {
  const fixture = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "fixtures/fd-legacy-empty.mkw"),
      "utf8",
    ),
  );
  fixture.meta.title = title;
  fixture.meta.code = code;
  if (formats) fixture.formats = formats;
  fixture.projectId = require("node:crypto").randomUUID();
  // Legacy rendering tests deliberately open an in-memory fixture. Public
  // file and library opening use the current migration flow instead.
  await page.locator("#startOpen:enabled").waitFor({ state: "attached" });
  await page.evaluate(async (fixture) => {
    await MKWProjects.startDocument(fixture);
    document.querySelector("#startDialog").close();
    document.querySelector("#projectLibrary")?.close();
  }, fixture);
  await waitForProjectReady(page);
}
async function reopenLegacyReference(page) {
  await page.locator("#startOpen:enabled").waitFor({ state: "attached" });
  await page.evaluate(async () => {
    const record = await MKWProjectStore.last();
    if (!record || !MKWCampaignMigration.isLegacy(record.project))
      throw Error("The test needs a retained legacy reference.");
    await restore(record.project);
    await MKWProjects.attach(record);
    revision = savedRevision = 0;
    document.querySelector("#startDialog").close();
    busy = false;
  });
  await waitForProjectReady(page);
}
async function startTestProject(page, mode, title, { slides } = {}) {
  if (mode === "post") return openLegacyFD(page, title);
  await page
    .locator(mode === "carousel" ? "#startDesigner" : "#startCampaignPreview")
    .click();
  await page.locator("#setupName").fill(title);
  if (slides !== undefined && mode === "carousel")
    await page.locator("#cn").fill(String(slides));
  await page.locator("#createProject").click();
  await waitForProjectReady(page);
}
async function selectTextScope(page, selector, values) {
  if (
    selector === "[data-paragraph-selection]" &&
    (await page.locator("[data-typo-all]").isVisible())
  )
    await page.locator("[data-typo-all]").click();
  await page.locator(selector).evaluate((el) => {
    const picker = el.closest("details");
    if (picker) picker.open = true;
  });
  const kind = selector === "[data-paragraph-selection]" ? "paragraph" : "line",
    more = page.locator(
      `[data-scope-expand="${kind}"][aria-expanded="false"]:visible`,
    );
  if (await more.count()) await more.click();
  const desired = new Set(
      (Array.isArray(values) ? values : [values]).map(String),
    ),
    inputs = page.locator(selector).locator('input[type="checkbox"]');
  for (let i = 0; i < (await inputs.count()); i++) {
    const input = inputs.nth(i),
      value = await input.inputValue();
    await input.setChecked(desired.has(value));
  }
}
async function ensureCanvasTextEditing(page) {
  const active = await page.evaluate(() =>
    p.carousel
      ? carouselUI.editing?.id === carouselSelected()[0]?.id
      : editingText?.boardId === selected && editingText?.key === layer,
  );
  if (!active) await page.locator("[data-text-edit-action]").click();
  await page.waitForFunction(() =>
    p.carousel
      ? carouselUI.editing?.id === carouselSelected()[0]?.id
      : editingText?.boardId === selected && editingText?.key === layer,
  );
  await page.evaluate(() =>
    MKWInlineText.focus(p.carousel ? carouselUI.editing.el : editingText.el),
  );
}
async function canvasTextRange(page, start, end) {
  await ensureCanvasTextEditing(page);
  await page.evaluate(
    ({ start, end }) => {
      const el = p.carousel ? carouselUI.editing.el : editingText.el,
        o = p.carousel ? carouselSelected()[0] : board().elements[layer];
      MKWTypography.restoreSelection(el, { start, end });
      MKWTypography.track(o, start, end);
    },
    { start, end },
  );
}
async function fillCanvasText(page, value) {
  const length = await page.evaluate(() => {
    const o = p.carousel ? carouselSelected()[0] : board().elements[layer];
    return o.text.length;
  });
  await canvasTextRange(page, 0, length);
  await page.keyboard.press("Backspace");
  const parts = value.split(/([\n\u2028])/);
  for (const part of parts) {
    if (part === "\n") await page.keyboard.press("Enter");
    else if (part === "\u2028") await page.keyboard.press("Shift+Enter");
    else if (part) await page.keyboard.insertText(part);
  }
  await page.waitForFunction(
    (value) =>
      (p.carousel ? carouselSelected()[0] : board().elements[layer]).text ===
      value,
    value,
  );
  await page.locator("[data-text-edit-action]").click();
}
async function verifyPhotoPresets(page, targetId) {
  const assert = require("node:assert/strict");
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.evaluate(() => studioSetTheme("light"));
  await page.evaluate((id) => {
    const object = p.carousel.objects.find((o) => o.id === id);
    carouselSlideSelect(
      Math.max(
        0,
        p.carousel.artboards?.findIndex((a) => a.id === object.pageId) ?? 0,
      ),
    );
    carouselSelect([id]);
    Object.assign(object, {
      imageAngle: 37,
      panX: 40,
      panY: -20,
      flipX: -1,
      flipY: 1,
      scale: 1.8,
    });
    changed(false);
    carouselPanel();
  }, targetId);
  const inspect = () =>
    page.evaluate((id) => {
      const o = p.carousel.objects.find((o) => o.id === id);
      const source = p.images.find((im) => im.id === o.imageId);
      return {
        frame: [o.x, o.y, o.w, o.h, o.pageId, o.angle, o.imageId],
        others: JSON.stringify(
          p.carousel.objects.filter((item) => item.id !== id),
        ),
        crop: [o.scale, o.panX, o.panY, o.imageAngle, o.flipX, o.flipY],
        absolute: MKWPhotoTransform.geometry(o, source).scale,
        contained: MKWPhotoTransform.corners(o, source).every(
          (pt) =>
            pt.x >= -1e-7 &&
            pt.y >= -1e-7 &&
            pt.x <= o.w + 1e-7 &&
            pt.y <= o.h + 1e-7,
        ),
        history: history.length,
        revision,
      };
    }, targetId);
  const before = await inspect();
  const scale = page.locator("[data-prop=scale]");
  assert.equal(await scale.inputValue(), "180");
  await scale.fill("251 ÷ 2");
  await scale.press("Tab");
  const sized = await inspect();
  assert.deepEqual(sized.crop, [1.255, 40, -20, 37, -1, 1]);
  assert.deepEqual(sized.frame, before.frame);
  assert.equal(sized.others, before.others);
  await scale.scrollIntoViewIfNeeded();
  const editor = await page.evaluate(() => (p.campaign ? "fd" : "designer"));
  await page.screenshot({ path: artifact(`image-scale-${editor}-light.png`) });
  await scale.fill("125.5");
  await scale.press("Tab");
  assert.equal((await inspect()).revision, sized.revision);
  assert.equal((await inspect()).history, sized.history);
  await scale.fill("0");
  await scale.press("Enter");
  assert.equal(await scale.getAttribute("aria-invalid"), "true");
  assert.deepEqual((await inspect()).crop, sized.crop);
  assert.equal((await inspect()).revision, sized.revision);
  await scale.fill("10001");
  assert.deepEqual((await inspect()).crop, sized.crop);
  await scale.fill("180");
  await scale.press("Tab");
  assert.deepEqual((await inspect()).crop, before.crop);
  await page.locator("#undo").click();
  assert.deepEqual((await inspect()).crop, sized.crop);
  await page.locator("#redo").click();
  assert.deepEqual((await inspect()).crop, before.crop);
  const action = (mode) => page.locator(`[data-photo-preset="${mode}"]`);
  await action("center").click();
  assert.deepEqual((await inspect()).crop, [1.8, 0, 0, 37, -1, 1]);
  const centered = await inspect();
  await action("center").click();
  const repeated = await inspect();
  assert.equal(
    repeated.history,
    centered.history,
    "A repeated preset is a no-op",
  );
  assert.equal(repeated.revision, centered.revision);
  await action("contain").press("Enter");
  assert((await inspect()).contained);
  assert.deepEqual((await inspect()).crop.slice(1), [0, 0, 37, -1, 1]);
  await action("original").click();
  const original = await inspect();
  assert(Math.abs(original.absolute - 1) < 1e-12);
  await action("reset").click();
  const reset = await inspect();
  assert.deepEqual(reset.crop, [1, 0, 0, 0, 1, 1]);
  assert.deepEqual(reset.frame, before.frame);
  assert.equal(reset.others, before.others);
  await page.locator("#undo").click();
  assert.deepEqual((await inspect()).crop, original.crop);
  await page.locator("#redo").click();
  assert.deepEqual((await inspect()).crop, reset.crop);
  const packet = await page.evaluate(async (id) => {
    const copy = MKWProjectAssets.hydrate(
      await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())),
    );
    validate(copy);
    validateCarousel(copy);
    const o = copy.carousel.objects.find((item) => item.id === id);
    return [o.scale, o.panX, o.panY, o.imageAngle, o.flipX, o.flipY];
  }, targetId);
  assert.deepEqual(packet, reset.crop);
  const mode = await page.evaluate(() => (p.campaign ? "fd" : "designer"));
  await page.screenshot({ path: artifact(`photo-presets-${mode}-light.png`) });
  await page.setViewportSize({ width: 1133, height: 820 });
  await page.evaluate((id) => {
    const o = p.carousel.objects.find((item) => item.id === id);
    checkpoint();
    o.name = "Sehr lange Bildbezeichnung für eine besondere Konzertproduktion";
    o.locked = true;
    changed(false);
    studioSetTheme("dark");
    carouselPanel();
  }, targetId);
  await action("reset").scrollIntoViewIfNeeded();
  assert(await action("reset").isDisabled());
  assert(await scale.isDisabled());
  await scale.scrollIntoViewIfNeeded();
  await page.screenshot({ path: artifact(`image-scale-${mode}-dark.png`) });
  await action("reset").scrollIntoViewIfNeeded();
  const group = page.locator('[aria-label="Bildausschnitt anpassen"]');
  assert(await group.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await page.screenshot({ path: artifact(`photo-presets-${mode}-dark.png`) });
  await page.locator("#undo").click();
  await page.waitForFunction((id) => {
    const object = p.carousel.objects.find((o) => o.id === id);
    return !busy && object && !carouselObjectLocked(object);
  }, targetId);
  await page.evaluate((id) => {
    carouselSelect([id]);
    carouselPanel();
  }, targetId);
  assert(!(await action("reset").isDisabled()));
}
async function selectPaintPanel(page, name) {
  const point = page.locator(`#paintStopActions [data-stop-view=${name}]`);
  if (["custom", "suggest"].includes(name) && await point.isVisible()) {
    if ((await point.getAttribute("aria-pressed")) !== "true") await point.click();
    await page.locator("#paintGradientColour").waitFor();
    return;
  }
  const tab = page.locator(`#paintTab-${name}`);
  if (await tab.isVisible()) {
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
  }
  await page.locator(`#paintView-${name}`).waitFor();
}

module.exports = {
  seedStudioPreferences,
  selectPaintPanel,
  verifyPhotoPresets,
  ensureCanvasTextEditing,
  fillCanvasText,
  canvasTextRange,
  launch,
  artifact,
  waitForProjectReady,
  openLatestProject,
  openLegacyFD,
  reopenLegacyReference,
  startTestProject,
  selectTextScope,
};
