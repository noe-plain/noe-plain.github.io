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
    const open = async (id) => {
      await page.evaluate((id) => carouselSelect([id]), id);
      await page.locator("[data-paint-channel=fill]").first().click();
      await page.locator("#paintRowPalette > summary").click();
      await page.waitForFunction(
        () =>
          Array.from(
            document.querySelectorAll(".row-palette-field input"),
          ).every((f) => !f.disabled) && !$("#paintRowAnalyze").disabled,
      );
    };
    const status = page.locator("#paintRowPaletteStatus");
    const values = () =>
      page
        .locator(".row-palette-field input")
        .evaluateAll((nodes) => nodes.map((n) => n.value));
    await open(ids[0]);
    const before = await colours();
    assert.deepEqual(
      new Set(await values()),
      new Set(["#F01414", "#14F014", "#1414F0", "#E1E114", "#E114E1"]),
    );
    assert.deepEqual(await colours(), before);
    const first = page.getByRole("textbox", { name: "Vorschlag 1 als HEX" });
    const apply = page.getByRole("button", { name: "Farbe 1 übernehmen" });
    await first.fill("wrong");
    assert(await apply.isDisabled());
    await first.fill("#DDAA99");
    assert.deepEqual(await colours(), before);
    await apply.click();
    const after = await colours();
    assert.deepEqual(after.values, ["#ddaa99", "#335577", "#335577"]);
    assert.equal(after.undo, before.undo + 1);
    assert.match(await status.textContent(), /Farbe übernommen/);
    await page.locator("#paintClose").click();
    await open(ids[1]);
    assert.deepEqual(await values(), ["#2AB7BE", "", "", "", ""]);
    assert.deepEqual(await colours(), after);
    await page.locator("#paintClose").click();
    await open(ids[2]);
    assert.deepEqual(await values(), ["", "", "", "", ""]);
    assert.match(await status.textContent(), /Keine geeigneten/);
    assert.deepEqual(await colours(), after);
    assert.deepEqual(errors, []);
    console.log(
      "PASS five editable fields, transparent and large sources, active row isolation, invalid HEX, no automatic styling and explicit one-step apply",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
