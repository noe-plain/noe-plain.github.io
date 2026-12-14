const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1100 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Ebenen auswählen");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const ids = await page.evaluate(() => {
      const ids = Array.from(
        { length: 7 },
        (_, i) =>
          carouselObject("shape", {
            name: `Testebene ${i + 1}`,
            x: i * 14 + 100,
            y: i * 15 + 100,
            w: 110,
            h: 140,
          }).id,
      );
      carouselSelect(ids.slice(2, 4));
      carouselCreateFolder();
      const folder = carouselUI.folder;
      const locked = p.carousel.objects.find((o) => o.id === ids[4]);
      locked.locked = true;
      locked.visible = false;
      carouselSelect([]);
      return { layers: ids, folder };
    });
    const list = page.locator("#carouselLayers"),
      row = (id) => list.locator(`[data-layer="${id}"] [data-action=select]`),
      visibleOrder = () =>
        list
          .locator("[data-layer]:not([hidden])")
          .evaluateAll(
            (nodes, ids) =>
              nodes
                .map((node) => node.dataset.layer)
                .filter((id) => ids.includes(id)),
            ids.layers,
          ),
      selection = () =>
        list
          .locator("[data-layer]:has([data-action=select][aria-pressed=true])")
          .evaluateAll((nodes) => nodes.map((node) => node.dataset.layer)),
      primary = () => page.evaluate(() => carouselSelection),
      snapshot = () =>
        page.evaluate(() => ({
          artwork: JSON.stringify(p.carousel.objects),
          revision,
          history: history.length,
        })),
      click = (id, modifiers = []) => row(id).click({ modifiers });
    const before = await snapshot();
    const order = await visibleOrder();
    assert.equal(order.length, 7);
    assert.notDeepEqual(
      order,
      ids.layers,
      "test uses visual, not creation order",
    );

    await click(order[1]);
    await click(order[5], ["Shift"]);
    assert.deepEqual(await selection(), order.slice(1, 6));
    assert.equal(await primary(), order[5]);
    assert(await row(order[5]).evaluate((el) => el === document.activeElement));

    // Keep the first anchor even when the range shrinks or changes direction.
    await click(order[3], ["Shift"]);
    assert.deepEqual(await selection(), order.slice(1, 4));
    await row(order[0]).press("Shift+Enter");
    assert.deepEqual(await selection(), order.slice(0, 2));
    assert.equal(await primary(), order[0]);

    await click(order[6], ["Meta"]);
    assert.deepEqual(await selection(), [order[0], order[1], order[6]]);
    await row(order[1]).press("Control+Space");
    assert.deepEqual(await selection(), [order[0], order[6]]);
    await click(order[3], [process.platform === "darwin" ? "Meta" : "Control", "Shift"]);
    assert.deepEqual(await selection(), [...order.slice(0, 4), order[6]]);

    // An outside selection establishes the next starting point.
    await page.evaluate((id) => carouselSelect([id]), order[5]);
    await click(order[3], ["Shift"]);
    assert.deepEqual(await selection(), order.slice(3, 6));
    assert.deepEqual(
      await snapshot(),
      before,
      "selection must not edit the project",
    );

    const folder = list.locator(`[data-folder="${ids.folder}"]`);
    await folder.locator("[data-folder-action=collapse]").click();
    const collapsed = await visibleOrder();
    assert.equal(collapsed.length, 5);
    await click(collapsed[0]);
    await click(collapsed.at(-1), ["Shift"]);
    assert.deepEqual(await selection(), collapsed);
    await folder.locator("[data-folder-action=select]").click();
    assert.deepEqual(
      await selection(),
      order.filter((id) => ids.layers.slice(2, 4).includes(id)),
      "folder selection still explicitly includes its collapsed children",
    );
    assert.equal(await page.evaluate(() => carouselUI.folder), ids.folder);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(errors, []);
    console.log(
      "PASS visual Shift range, Meta/Ctrl toggles, native keyboard, focus, visible folder rows and unchanged artwork",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
