const assert = require("node:assert/strict");
const {
  launch,
  artifact,
  canvasTextRange,
  waitForProjectReady,
  selectTextScope,
} = require("./browser.cjs");
const longText = Array.from(
  { length: 20 },
  (_, index) => `${index + 1}. ${"LangesWort".repeat(8)} schöner Klang`,
).join("\n");

async function checkSingleScroll(page, mode) {
  await page.setViewportSize({ width: 1180, height: 620 });
  const properties = page.locator("#carouselProperties");
  const paragraphs = properties.locator("[data-paragraph-selection]");
  const lines = properties.locator("[data-line-selection]");
  const expand = (kind) => properties.locator(`[data-scope-expand=${kind}]`);
  const visibleRows = (list) => list.locator(".scope-option:visible");
  const scrollState = () =>
    properties.evaluate((el) => ({
      panel: el.scrollTop,
      outer: el.closest(".inspector-context-pane").scrollTop,
      sidebar: el.closest("#carouselSidebar").scrollTop,
      canvas: [
        document.querySelector("#carouselViewport").scrollLeft,
        document.querySelector("#carouselViewport").scrollTop,
      ],
      layers: document.querySelector(".carousel-layers-panel").scrollTop,
      window: window.scrollY,
    }));
  const noNested = () =>
    properties.evaluate((el) =>
      [...el.querySelectorAll("*")]
        .filter(
          (node) =>
            node.getClientRects().length &&
            /^(auto|scroll)$/.test(getComputedStyle(node).overflowY) &&
            node.scrollHeight > node.clientHeight + 1,
        )
        .map((node) => node.id || node.className || node.tagName),
    );
  await properties.locator("[data-scope-picker=paragraph] summary").click();
  assert.equal(await visibleRows(paragraphs).count(), 6);
  await properties.locator("[data-scope-picker=line] summary").click();
  assert.equal(await visibleRows(lines).count(), 6);
  const stable = () =>
    page.evaluate(() => ({
      text: carouselSelected()[0].text,
      history: history.length,
      revision,
    }));
  const model = await stable();
  for (const width of [300, 450]) {
    await page.evaluate((w) => {
      studioPreferences.inspectorWidth = w;
      studioApplyPreferences();
    }, width);
    for (const kind of ["paragraph", "line"]) {
      const details = properties.locator(`[data-scope-picker=${kind}]`);
      const summary = details.locator("summary");
      const button = expand(kind);
      // Reach the disclosure the way a keyboard user does: Tab forward
      // from its own summary, not a jump straight into an offscreen list.
      await summary.scrollIntoViewIfNeeded();
      assert(
        await details.evaluate((el) => el.open),
        `${mode}: ${kind} details open`,
      );
      await summary.press("Tab");
      const selectAll = details.locator(
        kind === "paragraph" ? "[data-paragraph-all]" : "[data-lines-all]",
      );
      if (await selectAll.isEnabled()) {
        assert(await selectAll.evaluate((el) => el === document.activeElement));
        await page.keyboard.press("Tab");
      }
      assert(
        await button.evaluate(
          (el) =>
            el === document.activeElement &&
            el.getAttribute("aria-expanded") === "false",
        ),
        `${mode}, ${width}px: Tab reaches the collapsed ${kind} disclosure`,
      );
      await page.keyboard.press("Enter");
      await button.and(properties.locator('[aria-expanded="true"]')).waitFor();
    }
    assert.equal(await visibleRows(paragraphs).count(), 20);
    assert((await visibleRows(lines).count()) >= 20);
    assert.deepEqual(await noNested(), [], `${mode}, ${width}px`);
    assert(
      await properties.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      `${mode}: no horizontal overflow at ${width}px`,
    );
    const first = visibleRows(paragraphs).first();
    await first.scrollIntoViewIfNeeded();
    const target = await first.boundingBox(),
      pane = await properties.boundingBox(),
      before = await scrollState();
    await page.mouse.move(
      target.x + target.width / 2,
      Math.min(pane.y + pane.height - 2, target.y + target.height / 2),
    );
    await page.mouse.wheel(0, 130);
    await page.waitForFunction(
      (top) => document.querySelector("#carouselProperties").scrollTop > top,
      before.panel,
    );
    const after = await scrollState();
    assert.deepEqual(
      { ...after, panel: before.panel },
      before,
      `${mode}: wheel over a long list moves only the properties panel`,
    );
    const last = visibleRows(paragraphs).last().locator("input");
    await last.focus();
    await page.keyboard.press("Tab");
    assert(
      await properties
        .locator("[data-scope-picker=line] summary")
        .evaluate((summary) => document.activeElement === summary),
      `${mode}: keyboard goes from the last paragraph to the next section`,
    );
    for (const kind of ["paragraph", "line"]) {
      const button = expand(kind);
      await button.click();
      assert.equal(await button.getAttribute("aria-expanded"), "false");
    }
  }
  assert.deepEqual(await stable(), model);
  await canvasTextRange(page, 0, 0);
  await properties.evaluate((el) => (el.scrollTop = 0));
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const beforeCaret = await scrollState(),
    beforeCaretModel = await stable();
  await canvasTextRange(page, longText.lastIndexOf("schöner"), longText.length);
  assert.equal(
    await paragraphs.locator("[aria-current=true]").inputValue(),
    "19",
    `${mode}: a late Canvas paragraph stays available in the folded list`,
  );
  assert(await paragraphs.locator("[aria-current=true]").isVisible());
  await page.waitForFunction(() => {
    const pane = document
      .querySelector("#carouselProperties")
      .getBoundingClientRect();
    const row = document
      .querySelector("[data-paragraph-selection] [aria-current=true]")
      .closest(".scope-option")
      .getBoundingClientRect();
    return row.top >= pane.top && row.bottom <= pane.bottom + 1;
  });
  const afterCaret = await scrollState();
  assert(
    afterCaret.panel > beforeCaret.panel,
    "Offscreen Canvas selection is brought into view",
  );
  assert.deepEqual({ ...afterCaret, panel: beforeCaret.panel }, beforeCaret);
  await canvasTextRange(page, longText.length - 4, longText.length - 1);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(
    (await scrollState()).panel,
    afterCaret.panel,
    "Already visible selection doesn't move the inspector",
  );
  assert.deepEqual(await stable(), beforeCaretModel);
}

async function checkNavigation(page) {
  const nav = page.locator("#carouselSidebar .inspector-navigation");
  const design = nav.locator("[data-inspector-jump=style]");
  const position = nav.locator("[data-inspector-jump=layout]");
  const layers = nav.locator("[data-inspector-jump=layers]");
  await design.focus();
  await page.keyboard.press("Enter");
  const id = await design.getAttribute("aria-controls"),
    anchor = page.locator(`#${id}`);
  const original = await anchor.textContent();
  assert.equal(original, "Schrift & Farbe");
  assert(await anchor.evaluate((el) => el === document.activeElement));
  assert(await anchor.evaluate((el) => el.dataset.inspectorAnchor === "style"));
  await anchor.evaluate((el) => {
    el.textContent =
      "Neu formulierte Überschrift ohne die bisherigen Schlüsselwörter";
    carouselPresentInspector();
  });
  assert.equal(await design.getAttribute("aria-controls"), id);
  await anchor.evaluate((el, name) => (el.textContent = name), original);
  await position.focus();
  await page.keyboard.press("Enter");
  const layoutTarget = page.locator(
    `#${await position.getAttribute("aria-controls")}`,
  );
  assert(await layoutTarget.evaluate((el) => el === document.activeElement));
  await design.focus();
  const scroller = page.locator("#carouselProperties");
  const initialSection = await scroller.evaluate((el) => {
    el.scrollTop = 0;
    const first = el.querySelector(
      "[data-inspector-section],[data-inspector-anchor]",
    );
    return first.dataset.inspectorAnchor || first.dataset.inspectorSection;
  });
  const firstActive = nav.locator(
    `[data-inspector-jump=${initialSection}][aria-current=true]`,
  );
  await firstActive.waitFor();
  await scroller.evaluate(
    (el) => (el.scrollTop = el.scrollHeight - el.clientHeight),
  );
  await page.waitForFunction(
    (initial) =>
      document.querySelector(
        "#carouselSidebar [aria-current=true][data-inspector-jump]",
      )?.dataset.inspectorJump !== initial,
    initialSection,
  );
  assert(
    await design.evaluate((el) => el === document.activeElement),
    "Scrolling never steals focus",
  );
  assert.equal(await nav.locator("[aria-current=true]").count(), 1);
  await layers.focus();
  await page.keyboard.press("Enter");
  assert(
    await page
      .locator(".carousel-layers-panel")
      .evaluate((el) => el.contains(document.activeElement)),
    "Layers jumps to the independent layer panel",
  );
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.stack));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Textpanel UX");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.evaluate(() =>
      carouselObject("text", {
        text: "Erster Absatz mit mehreren Wörtern\nZweiter Absatz\nDritter Absatz",
        x: 100,
        y: 300,
        w: 650,
        h: 700,
        size: 50,
        color: "#202020",
      }),
    );
    await checkNavigation(page);
    const stable = () =>
      page.evaluate(() => ({
        objects: JSON.stringify(p.carousel.objects),
        history: history.length,
        revision,
      }));
    const before = await stable();
    const paragraph = page.locator("[data-scope-picker=paragraph]"),
      line = page.locator("[data-scope-picker=line]");
    assert(!(await paragraph.evaluate((el) => el.open)));
    assert(!(await line.evaluate((el) => el.open)));
    await paragraph.locator("summary").focus();
    await page.keyboard.press("Enter");
    assert(await paragraph.evaluate((el) => el.open));
    assert(await page.locator("[data-paragraph-selection]").isVisible());
    await selectTextScope(page, "[data-paragraph-selection]", ["0", "2"]);
    assert.match(
      await page.locator("[data-paragraph-count]").textContent(),
      /^2 von 3$/,
    );
    await paragraph.locator("summary").click();
    assert(!(await paragraph.evaluate((el) => el.open)));
    await line.locator("summary").focus();
    await page.keyboard.press("Space");
    assert(await line.evaluate((el) => el.open));
    await selectTextScope(page, "[data-line-selection]", ["0:0"]);
    await line.locator("summary").click();
    assert.deepEqual(
      await stable(),
      before,
      "Opening, selecting and closing a scope changes no document/history",
    );
    await require("./browser.cjs").canvasTextRange(page, 0, 5);
    assert.match(
      await page.locator("[data-typo-scope]").textContent(),
      /5 Zeichen/,
    );
    assert(await page.locator("[data-typo=font]").isEnabled());
    assert(await page.locator("[data-typo-align=right]").isDisabled());
    await page.locator("[data-typo-all]").click();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    assert.equal(
      await page.evaluate(() => MKWTypography.range(carouselSelected()[0])),
      undefined,
    );
    for (const width of [300, 450]) {
      await page.evaluate((w) => {
        studioPreferences.inspectorWidth = w;
        studioApplyPreferences();
      }, width);
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => studioSetTheme(t), theme);
        await page
          .locator("#carouselSidebar [data-inspector-jump=style]")
          .click();
        const pane = await page.locator("#carouselProperties").boundingBox();
        for (const selector of [
          "[data-typo=font]",
          "[data-typo=size]",
          "[data-typo-colour]",
        ]) {
          const r = await page.locator(selector).boundingBox();
          assert(
            r.y >= pane.y && r.y + r.height <= pane.y + pane.height + 1,
            "Common control fits without extra scrolling at " +
              width +
              ": " +
              selector,
          );
        }
        assert(
          await page
            .locator(".typography-inspector")
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await page.screenshot({
          path: artifact("text-panel-ux-" + width + "-" + theme + ".png"),
        });
      }
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.evaluate(() => {
      studioPreferences.inspectorWidth = 300;
      studioApplyPreferences();
      studioSetTheme("light");
    });
    await page.locator("#carouselSidebar [data-inspector-jump=style]").click();
    const pane = await page.locator("#carouselProperties").boundingBox();
    const colour = await page.locator("[data-typo-colour]").boundingBox();
    await page.screenshot({ path: artifact("text-panel-ux-ipad.png") });
    assert(
      colour.y + colour.height <= pane.y + pane.height + 1,
      "Font/size/colour stay in reach on iPad-size view: " +
        JSON.stringify({ pane, colour }),
    );
    for (const [width, height] of [
      [761, 520],
      [820, 560],
    ]) {
      await page.setViewportSize({ width, height });
      const original = await stable();
      const jump = page.locator("#carouselSidebar [data-inspector-jump=style]");
      await jump.focus();
      await page.keyboard.press("Enter");
      const heading = page.getByRole("heading", {
        name: "Schrift & Farbe",
        exact: true,
      });
      assert(await heading.evaluate((el) => el === document.activeElement));
      const pane = await page.locator("#carouselProperties").boundingBox();
      for (const selector of ["[data-typo=font]", "[data-typo=size]"]) {
        const r = await page.locator(selector).boundingBox();
        assert(
          r.y >= pane.y && r.y + r.height <= pane.y + pane.height + 1,
          "Design reaches both font fields at " + width + "x" + height,
        );
      }
      assert.deepEqual(
        await stable(),
        original,
        "Navigating changes neither project nor undo",
      );
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    await paragraph.locator("summary").click();
    await line.locator("summary").click();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    assert.deepEqual(
      await page.evaluate(async () =>
        (await axe.run("#carouselSidebar")).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      ),
      [],
    );
    const blank = await browser.newPage({
      viewport: { width: 820, height: 560 },
    });
    await blank.goto(process.env.STUDIO_URL);
    await blank.locator("#startDesigner").click();
    await blank.locator("#setupName").fill("Text ohne Vorlage");
    await blank.locator("#cn").fill("1");
    await blank.locator("#createProject").click();
    await waitForProjectReady(blank);
    const canvas = await blank.locator("#carouselViewport").boundingBox();
    const create = async (background, expected, y) => {
      // Seed only the solid page background; draw and type through the editor.
      await blank.evaluate(async (colour) => {
        p.carousel.bg = colour;
        if (p.carousel.artboards?.length) p.carousel.artboards[0].bg = colour;
        await carouselWaitForPaint();
      }, background);
      await blank.keyboard.press("v");
      await blank.mouse.click(
        canvas.x + canvas.width * 0.42,
        canvas.y + canvas.height * y,
      );
      await blank.keyboard.press("t");
      await blank.mouse.move(
        canvas.x + canvas.width * 0.42,
        canvas.y + canvas.height * y,
      );
      await blank.mouse.down();
      await blank.mouse.move(
        canvas.x + canvas.width * 0.71,
        canvas.y + canvas.height * (y + 0.15),
        { steps: 10 },
      );
      await blank.mouse.up();
      const editable = blank.locator('[contenteditable="true"]:visible');
      await editable.waitFor({ timeout: 5000 });
      await blank.keyboard.type("Gut lesbarer Text");
      assert.equal(
        await blank.evaluate(() => carouselSelected().at(-1).color),
        expected,
      );
      await blank.keyboard.press("Escape");
    };
    await create("#ffffff", "#000000", 0.44);
    await create("#202020", "#ffffff", 0.29);
    assert.deepEqual(
      await blank.evaluate(() =>
        p.carousel.objects.filter((o) => o.type === "text").map((o) => o.color),
      ),
      ["#000000", "#ffffff"],
      "Changing the background never recolours existing text",
    );
    await blank.close();
    for (const mode of ["Designer", "FD"]) {
      const test = await browser.newPage({
        viewport: { width: 1180, height: 620 },
      });
      test.on("pageerror", (error) => errors.push(error.stack));
      await test.addInitScript(() =>
        Object.defineProperty(navigator, "connection", {
          value: { saveData: true },
          configurable: true,
        }),
      );
      await test.goto(process.env.STUDIO_URL);
      await test
        .locator(mode === "FD" ? "#startCampaignPreview" : "#startDesigner")
        .click();
      await test.locator("#setupName").fill(`${mode}: eine Scrollfläche`);
      await test.locator("#createProject").click();
      await waitForProjectReady(test);
      if (mode === "FD") {
        const data = await test.evaluate(() => {
          const canvas = makeCanvas(400, 300);
          canvas.getContext("2d").fillRect(0, 0, 400, 300);
          return canvas.toDataURL().split(",")[1];
        });
        await test.locator("#files").setInputFiles({
          name: "Testbild.png",
          mimeType: "image/png",
          buffer: Buffer.from(data, "base64"),
        });
        await test.waitForFunction(() => !busy && p.campaign.rows.length === 1);
      }
      await test.evaluate((value) => {
        const frame = MKWCarouselPolicy.frame(p.carousel, 0);
        carouselObject("text", {
          text: value,
          x: frame.x + 100,
          y: frame.y + 200,
          w: 600,
          h: 600,
          size: 35,
          color: "#202020",
        });
      }, longText);
      await checkSingleScroll(test, mode);
      await test.close();
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS compact default scope, real disclosure keyboard/mouse, source selection priority, unchanged document/history, primary control reach at 300/450px and iPad, light/dark and expanded axe",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
