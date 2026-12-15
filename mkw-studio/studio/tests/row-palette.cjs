const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview").click();
    await page.locator("#setupName").fill("Farben pro Bildreihe");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const sources = await page.evaluate(() => {
      const colours = [
        ["#f01414", "#14f014", "#1414f0", "#e1e114", "#e114e1"],
        ["#2ab7be"],
        [],
      ];
      return colours.map((fill, index) => {
        const canvas = makeCanvas(index === 0 ? 2400 : 300, 300);
        const ctx = canvas.getContext("2d");
        const w = canvas.width / (fill.length + 1);
        fill.forEach((hex, i) => {
          ctx.fillStyle = hex;
          ctx.fillRect(i * w, 0, w, canvas.height);
        });
        return canvas.toDataURL().split(",")[1];
      });
    });
    await page.locator("#files").setInputFiles(
      sources.map((source, i) => ({
        name: `Reihe-${i + 1}.png`,
        mimeType: "image/png",
        buffer: Buffer.from(source, "base64"),
      })),
    );
    await page.waitForFunction(() => !busy && p.campaign.rows.length === 3);
    const ids = await page.evaluate(() =>
      p.campaign.rows.map((row) => {
        const board = p.carousel.artboards.find((a) => a.id === row.pages[0]);
        return carouselObject("shape", {
          x: board.x + 100,
          y: board.y + 170,
          w: 150,
          h: 110,
          fill: "#335577",
          strokeWidth: 0,
        }).id;
      }),
    );
    const colours = () =>
      page.evaluate(
        (ids) => ({
          values: ids.map(
            (id) =>
              studioPaintRead(
                p.carousel.objects.find((o) => o.id === id),
                "fill",
              ).colour,
          ),
          undo: history.length,
        }),
        ids,
      );
    const suggestion = page.locator("#paintRowPalette");
    const fromImage = suggestion.getByText("Passt zu deinem Sujet");
    const neutral = suggestion.getByText("Neutrale Vorschläge");
    const primary = suggestion.locator(".row-palette-primary");
    const options = suggestion.locator("#paintRowAlternatives");
    const accent = primary.getByRole("button", { name: /^(Farbe aus dem Sujet|Neutralgrau) verwenden$/ });
    const open = async (id, expected = fromImage) => {
      await page.evaluate((id) => carouselSelect([id]), id);
      await page.locator("[data-paint-channel=fill]").first().click();
      await expected.waitFor({state: "visible"});
      await accent.waitFor({state: "visible"});
    };
    const values = () => primary.locator("button span").evaluateAll(
      (nodes) => nodes.map((n) => n.style.backgroundColor),
    );
    const asHex = (rgb) => "#" + rgb.match(/\d+/g).map(
      (n) => Number(n).toString(16).padStart(2, "0"),
    ).join("");
    const bold = suggestion.getByRole("group", { name: "Akzente" });
    const boldValues = () => bold.locator("button span").evaluateAll(
      (nodes) => nodes.map((node) => node.style.backgroundColor),
    );
    await open(ids[0]);
    const before = await colours();
    const first = await values();
    const vivid = await boldValues();
    assert.equal(new Set(vivid).size, 5);
    assert(await bold.getByRole("button", { name: /Komplementärfarbe verwenden/ }).first().isVisible());
    assert.equal(new Set(first).size, 3);
    assert.deepEqual(first.slice(0, 2).map(asHex), ["#ffffff", "#000000"]);
    assert.equal(await options.isVisible(), false);
    assert.equal(await suggestion.locator("input").count(), 0);
    assert.doesNotMatch(await suggestion.innerText(), /#[a-f0-9]{6}/i);
    assert(await page.locator("#paintHex").isHidden());
    assert.equal(await page.locator("#paintTab-suggest").getAttribute("aria-selected"), "true");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    assert(await page.locator("#paintHex").isVisible());
    await require("./browser.cjs").selectPaintPanel(page, "suggest");
    assert(await suggestion.evaluate((node) => {
      const shell = getComputedStyle(node);
      const chips = [...node.querySelectorAll(".row-palette-swatch span")].filter((chip) => chip.getClientRects().length);
      return shell.borderTopWidth === "0px" &&
        shell.backgroundColor === "rgba(0, 0, 0, 0)" &&
        !node.querySelector(".row-palette-preview") &&
        chips.length === 8 &&
        chips.every((chip) => {
          const bounds = chip.getBoundingClientRect();
          return bounds.width === bounds.height && getComputedStyle(chip).borderRadius === "50%";
        });
    }), "suggestions sit directly in the picker as eight circular swatches");
    const height = await suggestion.boundingBox();
    assert(height.height <= 115, "default suggestions stay compact without a card");
    const picker = page.locator("#studioPaintPicker");
    assert(await picker.evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
      "solid picker does not require scrolling at the desktop test size");
    await picker.screenshot({path: require("./browser.cjs").artifact("mkw-compact-colours.png")});
    assert.deepEqual(await colours(), before);
    const more = suggestion.getByRole("button", { name: "Weitere" });
    await more.click();
    assert.equal(await options.getByRole("button").count(), 6);
    await suggestion.getByRole("button", { name: "Weniger" }).click();
    await accent.focus();
    await page.keyboard.press("Enter");
    const after = await colours();
    assert.deepEqual(after.values, [asHex(first[2]), "#335577", "#335577"]);
    assert.equal(after.undo, before.undo + 1);
    assert.match(await suggestion.locator("[role=status]").textContent(), /Farbe aus dem Sujet übernommen/);
    await accent.click();
    assert.deepEqual(await colours(), after, "applying the current colour is a no-op");
    await page.locator("#paintClose").click();
    await open(ids[0]);
    assert.deepEqual(await values(), first, "quiet palette is not randomized");
    assert.notDeepEqual(await boldValues(), vivid, "reopening refreshes bold accents");
    assert.deepEqual(await colours(), after);
    await page.locator("#paintClose").click();
    await open(ids[1]);
    const one = await values();
    assert.notDeepEqual(one, first);
    assert.equal(asHex(one[2]), "#2ab7be");
    assert.deepEqual(await colours(), after);
    // A replacement image can race a click while the previous recommendation
    // is still visible. The stale swatch must not affect the active object.
    await page.evaluate(() => {
      const source = p.images.find((asset) => asset.id === p.campaign.rows[1].imageId);
      const canvas = makeCanvas(80, 80);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#da9b40";
      ctx.fillRect(0, 0, 80, 80);
      source.data = canvas.toDataURL();
      document.querySelector(".row-palette-primary button:last-child").click();
    });
    assert.deepEqual(await colours(), after);
    await page.waitForFunction(
      (previous) => {
        const swatch = document.querySelector(".row-palette-primary button:last-child span");
        return swatch && swatch.style.backgroundColor !== previous;
      }, one[2],
    );
    await page.locator("#paintClose").click();
    await open(ids[2], neutral);
    assert.notDeepEqual(await values(), one);
    assert.deepEqual((await values()).map(asHex), ["#ffffff", "#000000", "#767676"]);
    assert.deepEqual(await colours(), after);
    await page.locator("#paintClose").click();

    await page.reload();
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Farben im Designer");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const designer = await page.evaluate(() => {
      const frame = p.carousel.artboards?.[0] || { x: 0, y: 0 };
      const object = carouselObject("shape", {
        x: frame.x + 80, y: frame.y + 100, w: 155, h: 90,
        fill: "#335577", stroke: "#111111", strokeWidth: 4,
      });
      carouselSelect([object.id]);
      return object.id;
    });
    const paints = () => page.evaluate((id) => {
      const object = p.carousel.objects.find((o) => o.id === id);
      return {
        fill: studioPaintRead(object, "fill"),
        stroke: studioPaintRead(object, "stroke"),
        undo: history.length,
      };
    }, designer);
    await open(designer, neutral);
    const plain = await paints();
    await page.locator('[data-picker-channel="stroke"]').click();
    await accent.click();
    const stroke = await paints();
    assert.deepEqual(stroke.fill, plain.fill);
    assert.notEqual(stroke.stroke.colour, plain.stroke.colour);
    assert.equal(stroke.undo, plain.undo + 1);
    await page.locator('[data-picker-channel="fill"]').click();
    await page.locator("#paintMode").selectOption("gradient");
    await page.locator('[data-picker-stop="1"]').click();
    const gradient = await paints();
    await page.getByRole("button", { name: "Farbvorschläge", exact: true }).click();
    await accent.click();
    const applied = await paints();
    assert.deepEqual(applied.stroke, gradient.stroke);
    assert.deepEqual(applied.fill.stops[0], gradient.fill.stops[0]);
    assert.notEqual(applied.fill.stops[1].colour, gradient.fill.stops[1].colour);
    assert.equal(applied.undo, gradient.undo + 1);
    const visibleBold = await boldValues();
    const square = bold.getByRole("button", {name: "Akzent: Quadrat verwenden"});
    await square.focus();
    await page.keyboard.press("Enter");
    const withBold = await paints();
    assert.deepEqual(withBold.stroke, applied.stroke);
    assert.deepEqual(withBold.fill.stops[0], applied.fill.stops[0]);
    assert.equal(withBold.fill.stops[1].colour, asHex(visibleBold[4]));
    assert.equal(withBold.undo, applied.undo + 1);
    assert.deepEqual(await boldValues(), visibleBold, "applying does not reshuffle");
    assert.deepEqual(errors, []);
    console.log(
      "PASS automatic palettes, softer subject-led accents, optional alternatives, no codes, FD row isolation, neutral Designer fallback, fill/stroke/gradient targeting and keyboard single-step undo",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
