const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1000 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Verlaufsformen");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const id = await page.evaluate(
      () =>
        carouselObject("shape", {
          x: 120,
          y: 340,
          w: 400,
          h: 400,
          strokeWidth: 0,
          fill: "#ff0000",
          fillEnd: "#0000ff",
          fillAngle: 0,
        }).id,
    );
    await page.locator("[data-paint-channel=fill]").click();
    await page.setViewportSize({ width: 761, height: 520 });
    await page.locator("#paintMode").selectOption("gradient");
    const picker = page.locator("#studioPaintPicker");
    const position = await picker.evaluate((root) => {
      const limits = root.getBoundingClientRect();
      const type = root
        .querySelector("[data-gradient-kind=pointMesh]")
        .getBoundingClientRect();
      const mode = root.querySelector("#paintMode").getBoundingClientRect();
      return {
        visible: type.top >= mode.bottom && type.bottom < limits.bottom,
        top: root.scrollTop,
      };
    });
    assert(position.visible && position.top === 0);
    await page.locator("[data-gradient-kind=pointMesh]").click();
    assert(await page.locator("#paintPointContext").isVisible());
    await picker.evaluate((root) => {
      root.scrollTop = root.scrollHeight;
    });
    assert(
      await picker.evaluate((root) => {
        const close = root.querySelector("#paintClose").getBoundingClientRect();
        const bounds = root.getBoundingClientRect();
        return close.top >= bounds.top && close.bottom <= bounds.bottom;
      }),
    );
    await page.keyboard.press("Escape");
    assert(await picker.isHidden());
    await page.setViewportSize({ width: 1500, height: 1000 });
    await page.locator("[data-paint-channel=fill]").click();
    const setKind = async (kind) => {
      await page.locator(`[data-gradient-kind=${kind}]`).click();
      assert.equal(
        await page
          .locator(`[data-gradient-kind=${kind}]`)
          .getAttribute("aria-pressed"),
        "true",
      );
    };
    await page.locator("#paintMode").selectOption("gradient");
    await setKind("radial");
    await page.locator("#paintGradientDetails summary").click();
    const centreGroup = page.getByRole("group", { name: "Zentrum", exact: true });
    const centre = centreGroup.locator("#paintCentreX");
    const centreY = centreGroup.locator("#paintCentreY");
    const [x, y] = await Promise.all([centre.boundingBox(), centreY.boundingBox()]);
    assert(x && y && Math.abs(x.y - y.y) < 1 && x.x < y.x);
    assert(await page.getByRole("group", { name: "Aktiver Farbpunkt", exact: true }).isVisible());
    assert(await page.locator("#paintAngleGroup").isHidden());
    await centre.fill("");
    await centre.pressSequentially("80/0");
    assert.equal(await page.evaluate(() => studioPicker.value.centre?.x ?? 0.5), 0.5);
    await centre.press("Escape");
    assert.equal(await centre.inputValue(), "50");
    await page.locator("#paintCentreX").fill("100 ÷ 4");
    await page.locator("#paintCentreX").press("Enter");
    await page.locator("#paintCentreY").fill("75"); await page.locator("#paintCentreY").press("Enter");
    assert(!(await page.locator("#paintSpacing").isVisible()));
    assert.deepEqual(
      await page.evaluate(() => carouselSelected().at(-1).fillCentre),
      { x: 0.25, y: 0.75 },
    );
    await setKind("angular");
    assert(await centreGroup.isVisible());
    assert(await page.getByRole("group", { name: "Ausrichtung", exact: true }).isVisible());
    await page.locator("#paintAngle").fill("100 − 10");
    await page.locator("#paintAngle").press("Enter");
    await setKind("pointMesh");
    assert(await page.locator("#paintCentreGroup").isHidden());
    assert(!(await page.locator("#paintSpacing").isVisible()));
    assert(!(await page.locator("#paintGradientBar").isVisible()));
    await page.locator("#paintAddPoint").click();
    await page.locator("#paintPointRadius").fill("80"); await page.locator("#paintPointRadius").press("Enter");
    await page.locator("#paintPointX").fill("9 × 6");
    await page.locator("#paintPointX").press("Enter");
    await page.locator("#paintPointY").fill("69"); await page.locator("#paintPointY").press("Enter");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#00ff00");
    await require("./browser.cjs").selectPaintPanel(page, "gradient");
    const active = page.locator("#paintMeshPreview [aria-pressed=true]");
    const beforeDrag = await active.boundingBox();
    await page.mouse.move(beforeDrag.x + 12, beforeDrag.y + 12);
    await page.mouse.down();
    await page.mouse.move(beforeDrag.x + 33, beforeDrag.y - 8, { steps: 4 });
    await page.mouse.up();
    const points = await page.evaluate(
      () => carouselSelected().at(-1).fillMesh.points,
    );
    assert(points.length >= 3);
    assert.equal(points.at(-1).colour, "#00ff00");
    assert.equal(points.at(-1).radius, 0.8);
    assert(points.at(-1).x > 0.54 && points.at(-1).y < 0.69);

    await setKind("gridMesh");
    assert.equal(await page.locator("#paintMeshPreview button").count(), 4);
    await page.locator("#paintAddCol").click();
    await page.locator("#paintAddRow").click();
    assert.equal(await page.locator("#paintMeshPreview button").count(), 9);
    await page
      .getByRole("button", { name: "Kreuzung 2, 2", exact: true })
      .click();
    await page.locator("#paintGridX").fill("38"); await page.locator("#paintGridX").press("Enter");
    await page.locator("#paintGridY").fill("81 − 19");
    await page.locator("#paintGridY").press("Enter");
    await require("./browser.cjs").selectPaintPanel(page, "custom");
    await page.locator("#paintHex").fill("#00ff00");
    const mesh = await page.evaluate(() => carouselSelected().at(-1).fillMesh);
    assert.deepEqual(mesh.cols, [0, 0.38, 1]);
    assert.deepEqual(mesh.rows, [0, 0.62, 1]);
    assert.equal(mesh.nodes[4].colour, "#00ff00");
    await require("./browser.cjs").selectPaintPanel(page, "gradient");
    const crossing = page.getByRole("button", {
      name: "Kreuzung 2, 2",
      exact: true,
    });
    await crossing.press("ArrowRight");
    assert.equal(
      await page
        .getByRole("button", { name: "Kreuzung 2, 3", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page
      .getByRole("button", { name: "Kreuzung 2, 3", exact: true })
      .press("ArrowLeft");
    assert.equal(await crossing.getAttribute("aria-pressed"), "true");
    await page.locator("#paintClose").click();
    const evidence = await page.evaluate(async (id) => {
      const selected = p.carousel.objects.find((o) => o.id === id);
      const base = {
        ...selected,
        x: 0,
        y: 0,
        w: 200,
        h: 200,
        fillAngle: 0,
        fillCentre: { x: 0.25, y: 0.75 },
        fillSpacing: 0.25,
        fillStops: [
          { at: 0, colour: "#ff0000", alpha: 1, mid: 0.5 },
          { at: 1, colour: "#0000ff", alpha: 1, mid: 0.5 },
        ],
      };
      const canvas = makeCanvas(200, 200),
        ctx = canvas.getContext("2d");
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      const render = async (fillMode) => {
        ctx.clearRect(0, 0, 200, 200);
        await carouselPaintVector(ctx, { ...base, fillMode });
      };
      await render("radial");
      const radial = [pixel(50, 150), pixel(148, 150)];
      await render("angular");
      const angle = [pixel(50, 170), pixel(50, 125)];
      await render("dots");
      const dots = [pixel(25, 25), pixel(75, 25), pixel(4, 4), pixel(6, 16)];
      await render("grid");
      const grid = [pixel(25, 25), pixel(75, 25), pixel(4, 4), pixel(6, 16)];
      ctx.clearRect(0, 0, 200, 200);
      await carouselPaintVector(ctx, {
        ...base,
        fillMode: "gridMesh",
        fillMesh: selected.fillMesh,
      });
      const gridMesh = [
        pixel(76, 124),
        pixel(1, 15),
        pixel(195, 15),
        pixel(40, 74),
      ];
      ctx.clearRect(0, 0, 200, 200);
      const pointMesh = {
        points: [
          { x: 0.25, y: 0.25, radius: 0.2, colour: "#ff0000", alpha: 1 },
          { x: 0.75, y: 0.75, radius: 0.65, colour: "#00ff00", alpha: 1 },
        ],
      };
      await carouselPaintVector(ctx, {
        ...base,
        fillMode: "pointMesh",
        fillMesh: pointMesh,
      });
      const pointSamples = [
        pixel(50, 50),
        pixel(150, 150),
        pixel(100, 100),
        pixel(101, 101),
      ];
      const standalone = carouselDefault("gradient", {
        x: 0,
        y: 0,
        w: 200,
        h: 200,
      });
      studioPaintWrite(
        standalone,
        "fill",
        studioPaintRead({ ...base, fillMode: "angular" }),
      );
      ctx.clearRect(0, 0, 200, 200);
      ctx.fillStyle = await studioCanvasPaint(ctx, standalone, "fill");
      ctx.fillRect(0, 0, 200, 200);
      const standaloneAngle = [pixel(50, 170), pixel(50, 125)];
      const source = clone(snapshot());
      const blob = await MKWProjectFile.encodeZip(source);
      const opened = await MKWProjectAssets.hydrate(
        await MKWProjectFile.decode(blob),
      );
      validateCarousel(opened);
      const properties = opened.carousel.objects.find((o) => o.id === id);
      const invalid = [];
      for (const values of [
        { fillCentre: { x: 2, y: 0 } },
        { strokeSpacing: 0 },
        { fillMode: "external" },
        { fillMesh: { ...properties.fillMesh, rows: [0, 0.99, 1] } },
        { fillMesh: undefined },
      ]) {
        try {
          studioValidatePaint({ ...properties, ...values });
          invalid.push(false);
        } catch {
          invalid.push(true);
        }
      }
      const png = await encodedBoard(clone(p.boards[0]), {
        format: "png",
        quality: 90,
        png8: false,
        colours: 256,
        transparent: false,
      });
      const bitmap = await createImageBitmap(png.blob),
        actual = makeCanvas(bitmap.width, bitmap.height),
        expected = makeCanvas(bitmap.width, bitmap.height),
        sample = (image) =>
          Array.from(
            image
              .getContext("2d")
              .getImageData(selected.x + 15, selected.y + 22, 1, 1).data,
          );
      actual.getContext("2d").drawImage(bitmap, 0, 0);
      await carouselPaint(exportContext(expected), 0);
      return {
        radial,
        angle,
        standaloneAngle,
        dots,
        grid,
        gridMesh,
        pointSamples,
        invalid,
        actual: sample(actual),
        expected: sample(expected),
        state: [
          properties.fillMode,
          properties.fillMesh,
          properties.fillAngle,
          properties.fillCentre,
        ],
      };
    }, id);
    assert(evidence.radial[0][0] > 246 && evidence.radial[1][2] > 240);
    assert(evidence.angle[0][0] > evidence.angle[1][0] + 90);
    assert.deepEqual(evidence.angle, evidence.standaloneAngle);
    for (const [center, repeated, corner] of [evidence.dots, evidence.grid]) {
      assert(center[0] > 230 && corner[2] > 200);
      assert.deepEqual(center, repeated);
    }
    assert.notDeepEqual(evidence.dots[3], evidence.grid[3]);
    assert.deepEqual(evidence.state, [
      "gridMesh",
      mesh,
      90,
      { x: 0.25, y: 0.75 },
    ]);
    assert(evidence.gridMesh[0][1] > 245, "mesh matches the crossing colour");
    assert(evidence.gridMesh[1][0] > 230 && evidence.gridMesh[2][2] > 230);
    assert(
      evidence.gridMesh[3][0] > 40 && evidence.gridMesh[3][1] > 40,
      "crossing colours interpolate inside the cell",
    );
    assert(
      evidence.pointSamples[0][0] > 245 && evidence.pointSamples[1][1] > 245,
    );
    assert(
      evidence.pointSamples[2][1] > evidence.pointSamples[2][0] * 3,
      "larger point influences more of the design",
    );
    assert(
      Math.abs(evidence.pointSamples[3][1] - evidence.pointSamples[2][1]) < 6,
      "continuous transitions",
    );
    assert(evidence.invalid.every(Boolean));
    assert.deepEqual(evidence.actual, evidence.expected);
    assert.deepEqual(errors, []);
    console.log(
      "PASS draggable gradient points, grid crossing colour and line placement, legacy patterns, MKW roundtrip and PNG parity",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
