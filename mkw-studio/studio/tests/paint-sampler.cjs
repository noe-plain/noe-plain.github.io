const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    for (const mode of ["designer", "campaign"]) {
      const page = await browser.newPage({
        viewport: { width: 1500, height: 1050 },
        deviceScaleFactor: 2,
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        Object.defineProperty(window, "EyeDropper", {
          configurable: true,
          writable: true,
          value: undefined,
        });
      });
      await page.goto(process.env.STUDIO_URL);
      await page
        .locator(
          mode === "designer" ? "#startDesigner" : "#startCampaignPreview",
        )
        .click();
      await page.locator("#setupName").fill("Pipettentest");
      if (mode === "designer") await page.locator("#cn").fill("1");
      await page.locator("#createProject").click();
      await waitForProjectReady(page);
      if (mode === "campaign") {
        const png = await page.evaluate(() => {
          const source = makeCanvas(400, 300);
          const ctx = source.getContext("2d");
          ctx.fillStyle = "#12a4d9";
          ctx.fillRect(0, 0, source.width, source.height);
          return source.toDataURL().split(",")[1];
        });
        await page.locator("#files").setInputFiles({
          name: "Pipette.png",
          mimeType: "image/png",
          buffer: Buffer.from(png, "base64"),
        });
        await page.waitForFunction(() => !busy && p.campaign.rows.length === 1);
      }
      const targetId = await page.evaluate(async (mode) => {
        const board = p.carousel.artboards?.[0] || { x: 0, y: 0 };
        if (mode === "designer") {
          carouselObject("shape", {
            x: board.x + 30,
            y: board.y + 30,
            w: 860,
            h: 870,
            fill: "#12a4d9",
            strokeWidth: 0,
          });
        }
        const target = carouselObject("shape", {
          x: board.x + 100,
          y: board.y + 170,
          w: 155,
          h: 105,
          fill: "#a03766",
          strokeWidth: 0,
        });
        carouselSelect([target.id]);
        carouselPanel();
        carouselFit();
        await carouselWaitForPaint();
        return target.id;
      }, mode);
      const state = () =>
        page.evaluate(
          (id) => ({
            colour: studioPaintRead(
              p.carousel.objects.find((o) => o.id === id),
              "fill",
            ).colour,
            undo: history.length,
            selection: carouselSelection,
          }),
          targetId,
        );
      const open = () =>
        page.locator("[data-paint-channel=fill]").first().click();
      await open();
      assert.equal(await page.locator("#paintScreenSample").isVisible(), false);
      const sample = page.locator("#paintArtworkSample");
      assert.equal(
        await sample.locator('[data-google-icon="colorize"]').count(),
        1,
      );
      await sample.click();
      assert.equal(await sample.getAttribute("aria-pressed"), "true");
      const previous = await state();
      await page.keyboard.press("Escape");
      assert.equal(await sample.getAttribute("aria-pressed"), "false");
      assert(
        await sample.evaluate((button) => document.activeElement === button),
      );
      assert.deepEqual(await state(), previous);

      await sample.click();
      const point = await page.evaluate(async () => {
        const v = $("#carouselViewport"),
          canvas = $("#carouselCanvas");
        const before = canvas.getBoundingClientRect();
        carouselSetZoom(carouselZoom * 1.24);
        v.scrollLeft += 97;
        v.scrollTop += 67;
        carouselRefresh();
        await carouselWaitForPaint();
        const r = canvas.getBoundingClientRect(),
          clip = v.getBoundingClientRect();
        if (r.left === before.left && r.width === before.width)
          throw Error("Zoom/scroll did not affect the painted canvas");
        const ctx = canvas.getContext("2d");
        for (
          let y = Math.ceil(Math.max(clip.top, r.top) + 32);
          y < Math.min(clip.bottom, r.bottom) - 16;
          y += 19
        )
          for (
            let x = Math.ceil(Math.max(clip.left, r.left) + 32);
            x < Math.min(clip.right, r.right) - 16;
            x += 19
          ) {
            const el = document.elementFromPoint(x, y);
            if (
              !el?.closest("#carouselArtwork") ||
              el.closest("button,input,textarea,[contenteditable='true']")
            )
              continue;
            const px = ~~(((x - r.left) * canvas.width) / r.width);
            const py = ~~(((y - r.top) * canvas.height) / r.height);
            if (
              ctx
                .getImageData(px - 2, py - 2, 5, 5)
                .data.every((v, i) => v === [18, 164, 217, 255][i % 4])
            )
              return { x, y };
          }
        throw Error("No visible source colour on the zoomed artwork");
      });
      const lens = page.locator("#paintPixelLoupe");
      await page.mouse.move(point.x, point.y);
      await lens.waitFor({ state: "visible" });
      assert.equal(await lens.getAttribute("data-pixel-hex"), "#12a4d9");
      assert.equal(
        await lens.evaluate((node) => getComputedStyle(node).borderRadius),
        "50%",
      );
      await page.keyboard.press("Escape");
      assert.equal(await lens.count(), 0);
      await sample.click();
      if (mode === "designer") {
        await page.evaluate(({ x, y }) => {
          const canvas = $("#carouselCanvas"),
            rect = canvas.getBoundingClientRect();
          const px = Math.floor(((x - rect.left) * canvas.width) / rect.width);
          const py = Math.floor(((y - rect.top) * canvas.height) / rect.height);
          const ctx = canvas.getContext("2d");
          window.restoreLoupePixel = () => ctx.putImageData(original, px, py);
          const original = ctx.getImageData(px, py, 1, 1);
          ctx.clearRect(px, py, 1, 1);
        }, point);
        await page.mouse.move(point.x, point.y);
        await page.waitForFunction(() =>
          $("#paintPixelLoupe").classList.contains("is-transparent"),
        );
        await page.keyboard.down("Shift");
        await page.mouse.click(point.x, point.y);
        await page.keyboard.up("Shift");
        assert.deepEqual(await state(), previous);
        assert.equal(await sample.getAttribute("aria-pressed"), "true");
        await page.evaluate(() => {
          window.restoreLoupePixel();
          $("#carouselCanvas").dispatchEvent(new Event("mkw-artwork-frame"));
        });
      }
      await page.mouse.move(point.x, point.y);
      await page.waitForFunction(
        () => $("#paintPixelLoupe").dataset.pixelHex === "#12a4d9",
      );
      await lens.waitFor({ state: "visible" });
      await page.keyboard.down("Shift");
      await page.mouse.click(point.x, point.y);
      await page.keyboard.up("Shift");
      assert.equal(await lens.count(), 0);
      const picked = await state();
      assert.equal(picked.colour, "#12a4d9");
      assert.equal(picked.selection, previous.selection);
      assert.equal(picked.undo, previous.undo + 1);
      assert.equal(await sample.getAttribute("aria-pressed"), "false");

      // The browser-owned chooser is not automated; test its supported
      // resolution and a stale result arriving after the picker has closed.
      await page.locator("#paintClose").click();
      await page.locator("#undo").click();
      await page.waitForFunction(
        (id) =>
          studioPaintRead(
            p.carousel.objects.find((o) => o.id === id),
            "fill",
          ).colour === "#a03766",
        targetId,
      );
      if (mode === "designer") {
        const fixture = await page.evaluate(async (id) => {
          const target = p.carousel.objects.find((item) => item.id === id);
          const source = p.carousel.objects.find(
            (item) => item.type === "shape" && item !== target,
          );
          const gradient = [
            { at: 0, colour: "#8c1254", alpha: 0.83, mid: 0.34 },
            { at: 1, colour: "#26c45d", alpha: 1, mid: 0.5 },
          ];
          studioPaintWrite(source, "fill", {
            kind: "linear",
            colour: gradient[0].colour,
            alpha: gradient[0].alpha,
            enabled: true,
            angle: 42,
            stops: gradient,
          });
          source.stroke = "#412f86";
          source.strokeWidth = 19;
          source.strokeEnabled = true;
          source.locked = true;
          changed(false);
          await carouselWaitForPaint();
          return {
            id: source.id,
            snapshot: JSON.stringify(source),
            gradient,
            undo: history.length,
          };
        }, targetId);
        await open();
        await sample.click();
        await page.mouse.click(point.x, point.y);
        assert.equal(await lens.count(), 0);
        const applied = await page.evaluate(
          ({ targetId, sourceId }) => {
            const target = p.carousel.objects.find(
              (item) => item.id === targetId,
            );
            const source = p.carousel.objects.find(
              (item) => item.id === sourceId,
            );
            return {
              fill: studioPaintRead(target, "fill"),
              stroke: studioPaintRead(target, "stroke"),
              width: target.strokeWidth,
              original: JSON.stringify(source),
              undo: history.length,
              independent: target.fillStops !== source.fillStops,
            };
          },
          { targetId, sourceId: fixture.id },
        );
        assert.equal(applied.fill.kind, "linear");
        assert.equal(applied.fill.angle, 42);
        assert.deepEqual(applied.fill.stops, fixture.gradient);
        assert.equal(applied.stroke.colour, "#412f86");
        assert.equal(applied.width, 19);
        assert.equal(applied.original, fixture.snapshot);
        assert.equal(applied.undo, fixture.undo + 1);
        assert(applied.independent);
        await page.locator("#paintClose").click();
        await page.locator("#undo").click();
        await page.waitForFunction(
          (id) =>
            studioPaintRead(
              p.carousel.objects.find((o) => o.id === id),
              "fill",
            ).kind === "solid",
          targetId,
        );
      }
      await page.evaluate(() => {
        window.EyeDropper = class {
          open({ signal }) {
            window.testEyeSignal = signal;
            return new Promise((resolve) => {
              window.testEyeResult = resolve;
            });
          }
        };
      });
      await open();
      assert.equal(
        await page
          .locator('#paintScreenSample [data-google-icon="colorize"]')
          .count(),
        1,
      );
      await page.locator("#paintScreenSample").click();
      await page.evaluate(() => window.testEyeResult({ sRGBHex: "#f3a24b" }));
      await page.waitForFunction(() => $("#paintHex").value === "#F3A24B");
      assert.equal((await state()).colour, "#f3a24b");
      await page.locator("#paintScreenSample").click();
      await page.locator("#paintClose").click();
      await page.evaluate(() => {
        if (!window.testEyeSignal.aborted)
          throw Error("Stale signal not aborted");
        window.testEyeResult({ sRGBHex: "#222222" });
      });
      assert.equal((await state()).colour, "#f3a24b");
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(
      "PASS icons, round loupe, Shift pixel, editable gradient and stroke, zoom/scroll, cancellation, undo and native chooser contract",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
