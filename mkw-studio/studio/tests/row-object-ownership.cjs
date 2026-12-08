const assert = require("node:assert/strict"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1600, height: 1200 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Reihen-Zugehörigkeit");
    await page.locator("#cw").fill("800");
    await page.locator("#ch").fill("500");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const frames = await page.evaluate(() => {
      MKWSpreadUI.commit({ type: "enable" });
      MKWSpreadUI.commit({ type: "add", count: 1, spread: true });
      carouselUI.snap = false;
      carouselFit();
      return p.carousel.artboards.map((a) => ({ ...a }));
    });
    const [upper, lower] = frames;
    assert(lower.y > upper.y + upper.h);
    async function screen(x, y) {
      return page.evaluate(
        ({ x, y }) => {
          const r = carouselOrigin();
          return { x: r.left + x * carouselZoom, y: r.top + y * carouselZoom };
        },
        { x, y },
      );
    }
    async function drag(from, to, release = true) {
      const a = await screen(...from),
        b = await screen(...to);
      assert(
        a.x > 0 &&
          b.x > 0 &&
          a.x < 1600 &&
          b.x < 1600 &&
          a.y > 0 &&
          b.y > 0 &&
          a.y < 1200 &&
          b.y < 1200,
        JSON.stringify({ a, b }),
      );
      assert(
        await page.evaluate(
          ({ x, y }) =>
            !!document.elementFromPoint(x, y)?.closest("#carouselViewport"),
          a,
        ),
        "Drawing starts inside the actual workspace: " +
          JSON.stringify({ a, b }),
      );
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 10 });
      if (release) await page.mouse.up();
    }
    async function exportHashes() {
      return page.evaluate(async () => {
        const values = [];
        for (const b of p.boards) {
          const { blob } = await encodedBoard(b, {
            format: "png",
            quality: 95,
            transparent: false,
            png8: false,
          });
          values.push(
            Array.from(
              new Uint8Array(
                await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
              ),
            ).join(),
          );
        }
        return values;
      });
    }
    const beforeAngle = await exportHashes();
    await page.locator('[data-tool="angle"]').click();
    await drag([lower.x + 600, lower.y + 350], [upper.x + 250, upper.y + 100]);
    const angle = await page.evaluate(() => {
      const o = carouselSelected()[0];
      return {
        id: o.id,
        pageId: o.pageId,
        type: o.type,
        w: o.w,
        h: o.h,
        t: o.thickness,
      };
    });
    assert.equal(angle.type, "angle");
    assert(
      angle.w >= angle.h / 2 + angle.t * Math.SQRT2,
      "A tall narrow left angle retains both full-length arms and the chosen stroke",
    );
    assert.equal(
      angle.pageId,
      lower.id,
      "Reverse-drawn oversized angle belongs to the pointer-down row",
    );
    await page.locator('[data-paint-channel="fill"]').first().click();
    await page.locator("#paintMode").selectOption("solid");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#257547");
    await page.locator("#paintHex").press("Tab");
    await page.locator("#paintClose").click();
    const afterAngle = await exportHashes();
    assert.equal(
      afterAngle[0],
      beforeAngle[0],
      "Previous row export remains pixel-identical",
    );
    assert.notEqual(
      afterAngle[1],
      beforeAngle[1],
      "Angle is rendered in its starting row",
    );
    await page.locator('[data-tool="shape"]').click();
    await drag([lower.x + 450, lower.y + 350], [upper.x + 100, upper.y + 100]);
    const shape = await page.evaluate(() => {
      const o = carouselSelected()[0];
      return { id: o.id, pageId: o.pageId };
    });
    assert.equal(
      shape.pageId,
      lower.id,
      "Shape preview and committed owner agree",
    );
    await page.evaluate(() => {
      carouselUI.tool = "select";
      carouselToolUI();
    });
    await drag([lower.x + 200, lower.y + 100], [lower.x + 240, lower.y + 80]);
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      lower.id,
      "Overlap during ordinary movement retains the row",
    );
    await page.evaluate(() => studioSetTheme("dark"));
    const beforeDrop = await page.evaluate(() =>
      JSON.stringify({ document: snapshot(), history, future, revision }),
    );
    await drag(
      [lower.x + 240, lower.y + 80],
      [upper.x + 400, upper.y + 250],
      false,
    );
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      lower.id,
      "No transfer before release",
    );
    assert(await page.locator(".carousel-row-drop-hint").isVisible());
    await page.screenshot({ path: artifact("row-drop-target-dark.png") });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      lower.id,
      "Cancelling does not transfer the selection",
    );
    assert.equal(await page.locator(".carousel-row-drop-hint").count(), 0);
    assert.equal(
      await page.evaluate(() =>
        JSON.stringify({ document: snapshot(), history, future, revision }),
      ),
      beforeDrop,
      "Cancelled drop restores the exact document and history",
    );
    await page.keyboard.down("Alt");
    await drag(
      [lower.x + 240, lower.y + 80],
      [lower.x + 270, lower.y + 90],
      false,
    );
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.keyboard.up("Alt");
    assert.equal(
      await page.evaluate(() =>
        JSON.stringify({ document: snapshot(), history, future, revision }),
      ),
      beforeDrop,
      "Cancelled duplication leaves no copy or history entry",
    );
    await drag(
      [lower.x + 240, lower.y + 80],
      [upper.x + 400, upper.y + 250],
      false,
    );
    await page.mouse.up();
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      upper.id,
      "Explicit pointer drop transfers to the destination row",
    );
    assert.equal(await page.locator(".carousel-row-drop-hint").count(), 0);
    await page.evaluate(() => undo());
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      lower.id,
    );
    await page.evaluate(() => redo());
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      upper.id,
    );
    await page.locator('#carouselSidebar [data-prop="h"]').fill("1400");
    await page.locator('#carouselSidebar [data-prop="h"]').press("Tab");
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      upper.id,
      "Resizing never transfers ownership",
    );
    await page
      .locator('#carouselSidebar [data-prop="y"]')
      .fill(String(lower.y + 30));
    await page.locator('#carouselSidebar [data-prop="y"]').press("Tab");
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      upper.id,
      "Numeric repositioning never transfers ownership",
    );
    await page
      .locator('#carouselSidebar [data-prop="y"]')
      .fill(String(upper.y + 30));
    await page.locator('#carouselSidebar [data-prop="y"]').press("Tab");
    const picker = page.locator("[data-object-row]");
    await picker.focus();
    assert(await picker.evaluate((el) => el === document.activeElement));
    await picker.selectOption(lower.id);
    await page.waitForFunction(
      ({ id, pageId }) =>
        p.carousel.objects.find((o) => o.id === id).pageId === pageId,
      { id: shape.id, pageId: lower.id },
    );
    const relocated = await page.evaluate(
      (id) => p.carousel.objects.find((o) => o.id === id).y,
      shape.id,
    );
    assert.equal(
      relocated,
      lower.y + 30,
      "Native row selection preserves the position within its row",
    );
    await page.evaluate(() => undo());
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).pageId,
        shape.id,
      ),
      upper.id,
    );
    await page.evaluate(() => redo());
    const round = await page.evaluate(async () => {
      const q = MKWProjectAssets.hydrate(
        await MKWProjectFile.decode(await MKWProjectFile.encodeZip(snapshot())),
      );
      validate(q);
      validateCarousel(q);
      return q.carousel.objects.map((o) => [o.id, o.pageId]);
    });
    assert.equal(new Map(round).get(shape.id), lower.id);
    assert.equal(new Map(round).get(angle.id), lower.id);
    await page.screenshot({ path: artifact("row-object-ownership.png") });
    assert.deepEqual(errors, []);
    console.log(
      "PASS oversized reverse drawing, shape preview, row-scoped PNG exports, ordinary movement, explicit canvas drop, numeric positioning, undo/redo and MKW ownership",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
