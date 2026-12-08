const assert = require("node:assert/strict"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      requests = [],
      errors = [];
    page.on("request", (r) => requests.push(r.url()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Unverändertes Projekt");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.locator("#help").click();
    const help = page.frameLocator("#studioHelpFrame");
    await help.locator("#startBezier").waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const before = await page.evaluate(() =>
      JSON.stringify({ document: snapshot(), undo: history, redo: future }),
    );

    assert(!requests.some((u) => /bezier-(model|game|corridor)\.js/.test(u)));
    await page.route("**/hilfe/bezier-game.js*", (route) => route.abort());
    await help.locator("#startBezier").click();
    await page.waitForTimeout(100);
    await help
      .locator("#bezierLoadStatus")
      .filter({ hasText: "konnte nicht geladen" })
      .waitFor();
    assert(await help.locator("#startBezier").isEnabled());
    await page.unroute("**/hilfe/bezier-game.js*");
    await help.locator("#startBezier").click();
    const game = help.locator("#bezierHost");
    await game.locator(".bezier-stage").waitFor();
    const stage = game.locator("svg.bezier-stage"),
      feedback = game.locator("[data-feedback]");
    const canvasRect = await stage.boundingBox(),
      frameRect = await game.locator(".bezier-frame").boundingBox();
    assert(
      Math.abs(canvasRect.width - frameRect.width) <= 2 &&
        Math.abs(canvasRect.height - frameRect.height) <= 2,
      "The drawing field fills the outer frame behind overlay controls",
    );
    async function screenPoint(x, y) {
      const box = await stage.boundingBox(),
        offset = await stage.evaluate(
          (el, point) => {
            const screen = new DOMPoint(point.x, point.y).matrixTransform(
                el.getScreenCTM(),
              ),
              rect = el.getBoundingClientRect();
            return { x: screen.x - rect.left, y: screen.y - rect.top };
          },
          { x, y },
        );
      return { x: box.x + offset.x, y: box.y + offset.y };
    }
    async function clickPoint(x, y) {
      await stage.scrollIntoViewIfNeeded();
      const { x: px, y: py } = await screenPoint(x, y);
      await page.mouse.click(px, py);
      await stage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
    }
    async function dragPoint(a, b, key) {
      await stage.scrollIntoViewIfNeeded();
      const from = await screenPoint(a[0], a[1]),
        to = await screenPoint(b[0], b[1]);
      if (key) await page.keyboard.down(key);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      if (key) await page.keyboard.up(key);
      await stage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
    }
    async function openInfo() {
      if (await game.locator(".bezier-info").isHidden())
        await game.locator("[data-info-toggle]").click();
    }
    async function closeInfo() {
      if (await game.locator(".bezier-info").isVisible())
        await game.locator("[data-info-toggle]").click();
    }
    async function chooseLesson(value) {
      await openInfo();
      await game.locator("[data-lesson]").selectOption(value);
      await closeInfo();
    }
    async function key(value) {
      await stage.focus();
      await page.keyboard.press(value);
      await stage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
    }
    async function check(ok = true) {
      assert.equal(
        (await feedback.getAttribute("data-result")) === "success",
        ok,
        (await feedback.textContent()) +
          " · " +
          (await game.locator("[data-count]").textContent()) +
          " · " +
          JSON.stringify(
            await game
              .locator("[data-lines] path")
              .evaluateAll((xs) => xs.map((x) => x.getAttribute("d"))),
          ),
      );
    }
    assert.equal(
      await game.locator("button").count(),
      3,
      "Only previous/next/info buttons; drawing uses ordinary tools",
    );
    assert(await game.locator("[data-previous]").isDisabled());
    await game.locator("[data-next]").click();
    assert.equal(await game.locator("[data-lesson]").inputValue(), "1");
    await game.locator("[data-previous]").click();
    assert.equal(await game.locator("[data-lesson]").inputValue(), "0");
    await openInfo();
    assert.equal(
      await game.locator("[data-info-toggle]").getAttribute("aria-expanded"),
      "true",
    );
    await page.keyboard.press("Escape");
    assert(await game.locator(".bezier-info").isHidden());
    assert(await page.locator("#studioHelpDialog").isVisible());
    await key("c");
    assert.equal(
      await game.locator("[data-tool-choice]:checked").inputValue(),
      "edit",
    );
    await key("v");
    assert.equal(
      await game.locator("[data-tool-choice]:checked").inputValue(),
      "select",
    );
    await key("p");
    assert.equal(
      await game.locator("[data-tool-choice]:checked").inputValue(),
      "draw",
    );
    await game.locator('[data-tool-choice][value="edit"]').check();
    await game.locator('[data-tool-choice][value="draw"]').check();
    assert.equal(await game.locator(".bezier-tool svg use").count(), 3);
    assert.equal(
      await game.evaluate((el) => getComputedStyle(el).fontFamily),
      '"MKW UI", Arial, sans-serif',
    );
    await clickPoint(100, 270);
    assert.match(await game.locator("[data-count]").textContent(), /^1 Punkte/);
    await clickPoint(490, 300);
    assert.equal(
      await feedback.getAttribute("data-result"),
      "rollback",
      (await feedback.textContent()) +
        " · " +
        (await game.locator("[data-count]").textContent()),
    );
    assert.match(await game.locator("[data-count]").textContent(), /^1 Punkte/);
    await clickPoint(100, 90);
    assert.match(await game.locator("[data-count]").textContent(), /^2 Punkte/);
    await clickPoint(480, 90);
    assert.match(await game.locator("[data-count]").textContent(), /^3 Punkte/);
    await check(false);
    await stage.focus();
    await page.keyboard.press("Enter");
    await check();
    await key("Control+z");
    await check(false);
    await page.waitForTimeout(1400);
    assert.equal(
      await game.locator("[data-lesson]").inputValue(),
      "0",
      "Undo cancels pending advancement",
    );
    await key("Control+Shift+z");
    await check();
    await key("Control+z");
    await game.locator('[data-hit="0:2:node"]').dblclick();
    await check();
    await page.waitForFunction(
      () =>
        document
          .querySelector("#studioHelpFrame")
          ?.contentDocument?.querySelector("[data-lesson]")?.value === "1",
      null,
      { timeout: 5000 },
    );
    assert.match(await game.locator("[data-count]").textContent(), /^0 Punkte/);
    assert(await stage.evaluate((el) => document.activeElement === el));
    await dragPoint([110, 230], [110, 120]);
    await dragPoint([490, 230], [490, 340]);
    await key("Enter");
    await check();
    await chooseLesson("9");
    await page.waitForTimeout(1400);
    assert.equal(
      await game.locator("[data-lesson]").inputValue(),
      "9",
      "Manual choice cancels pending advancement; free practice stays free",
    );
    await chooseLesson("2");
    await dragPoint([365, 145], [370, 110], "Shift");
    await check();
    await openInfo();
    await game.locator("[data-energy]").check();
    // The curvature comb is painted on a scheduled animation frame.
    await game
      .locator("[data-comb] path")
      .first()
      .waitFor({ state: "attached" });
    assert(await game.locator("[data-comb] path").count());
    await game.locator("[data-energy]").uncheck();
    await closeInfo();
    await chooseLesson("3");
    await dragPoint([400, 180], [430, 180], "Control");
    await check();
    assert.equal(await game.locator('[data-value="in.x"]').inputValue(), "235");
    // A delayed capture-loss event from another pointer must not cancel this drag.
    await stage.evaluate((el) =>
      el.addEventListener(
        "pointerdown",
        (event) => (el.dataset.testPointer = event.pointerId),
        { capture: true, once: true },
      ),
    );
    await stage.scrollIntoViewIfNeeded();
    const captureStart = await screenPoint(430, 180),
      captureEnd = await screenPoint(435, 180);
    await page.keyboard.down("Control");
    await page.mouse.move(captureStart.x, captureStart.y);
    await page.mouse.down();
    assert(
      await stage.evaluate((el) =>
        el.hasPointerCapture(+el.dataset.testPointer),
      ),
    );
    await stage.evaluate((el) => {
      el.dispatchEvent(
        new PointerEvent("lostpointercapture", {
          pointerId: +el.dataset.testPointer + 100,
          bubbles: true,
        }),
      );
      el.dispatchEvent(
        new PointerEvent("lostpointercapture", {
          pointerId: +el.dataset.testPointer,
          bubbles: true,
        }),
      );
    });
    await page.mouse.move(captureEnd.x, captureEnd.y);
    await page.mouse.up();
    await page.keyboard.up("Control");
    assert(
      Math.abs(
        Number(await game.locator('[data-value="out.x"]').inputValue()) - 435,
      ) < 1,
    );
    await key("Control+z");
    await check();
    await openInfo();
    await game.locator(".bezier-numbers > summary").click();
    const handleBeforeInvalid = await game
      .locator('[data-value="out.x"]')
      .inputValue();
    await game.locator('[data-value="out.x"]').fill("1800");
    await game.locator('[data-value="out.x"]').press("Tab");
    assert.equal(
      await feedback.getAttribute("data-result"),
      "rollback",
      (await feedback.textContent()) +
        " · " +
        (await game.locator("[data-count]").textContent()),
    );
    assert.equal(
      await game.locator('[data-value="out.x"]').inputValue(),
      handleBeforeInvalid,
      "Rejected input restores the exact pre-edit handle, including subpixels",
    );
    await game.locator("[data-link]").selectOption("direction");
    const outgoing = game.locator('[data-value="out.x"]');
    await outgoing.fill("");
    await outgoing.pressSequentially("450/0");
    await outgoing.press("Escape");
    assert.equal(await outgoing.inputValue(), handleBeforeInvalid);
    assert.equal(await game.locator('[data-value="in.x"]').inputValue(), "235");
    await outgoing.fill("900 ÷ 2");
    await outgoing.press("Enter");
    assert.equal(await outgoing.inputValue(), "450");
    assert.equal(await game.locator('[data-value="in.x"]').inputValue(), "235");
    await key("Control+z");
    await check();
    // A true pointer cancellation leaves the path unchanged.
    const lineBefore = await game.locator("[data-lines]").innerHTML();
    await stage.scrollIntoViewIfNeeded();
    const cancelStart = await screenPoint(430, 180),
      cancelEnd = await screenPoint(450, 200);
    await page.mouse.move(cancelStart.x, cancelStart.y);
    await page.mouse.down();
    await page.mouse.move(cancelEnd.x, cancelEnd.y);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(50);
    assert.equal(await game.locator("[data-lines]").innerHTML(), lineBefore);
    assert(await page.locator("#studioHelpDialog").isVisible());
    await chooseLesson("4");
    await game.locator('[data-hit="0:1:node"]').focus();
    await page.keyboard.press("Enter");
    await game.locator('[data-hit="1:0:node"]').focus();
    await page.keyboard.press("Enter");
    await check();
    await key("Control+z");
    await key("Control+z");
    await clickPoint(240, 260);
    await clickPoint(360, 100);
    await check();
    await chooseLesson("5");
    await openInfo();
    if (!(await game.locator(".bezier-numbers").evaluate((el) => el.open)))
      await game.locator(".bezier-numbers > summary").click();
    for (const [x, y] of [
      [300, 55],
      [510, 180],
      [300, 305],
      [90, 180],
    ]) {
      await game.locator("[data-add] input[name=x]").fill(`${x * 2} ÷ 2`);
      await game.locator("[data-add] input[name=y]").fill(`${y + 5} − 5`);
      await game.locator("[data-add] input[name=y]").press("Enter");
    }
    await check(false);
    await game.locator('[data-hit="0:0:node"]').focus();
    await page.keyboard.press("Enter");
    await check();
    const extraLessons = require("../hilfe/bezier-model.js").lessons;
    for (let index = 6; index < extraLessons.length - 1; index++) {
      await page.waitForFunction(
        (value) =>
          document
            .querySelector("#studioHelpFrame")
            ?.contentDocument?.querySelector("[data-lesson]")?.value === value,
        String(index),
        { timeout: 5000 },
      );
      await game
        .locator(".bezier-frame")
        .screenshot({ path: artifact("lesson-" + index + ".png") });
      const target = extraLessons[index].target[0];
      for (const point of target.points) {
        if (point.out)
          await dragPoint(
            [point.x, point.y],
            [point.out.x, point.out.y],
            point.in ? undefined : "Alt",
          );
        else if (point.in) {
          const reflected = [
            2 * point.x - point.in.x,
            2 * point.y - point.in.y,
          ];
          await dragPoint([point.x, point.y], reflected);
          await key("c");
          await dragPoint(reflected, [point.x, point.y], "Alt");
          await key("p");
        } else await clickPoint(point.x, point.y);
      }
      await clickPoint(target.points[0].x, target.points[0].y);
      await check();
    }
    await page.waitForTimeout(1400);
    assert.equal(
      await game.locator("[data-lesson]").inputValue(),
      "8",
      "The final task remains visible with a completion message",
    );
    assert.match(await feedback.textContent(), /Letzte Aufgabe geschafft/);
    // Focusable SVG controls offer a real arrow-key alternative for fine correction.
    await stage.scrollIntoViewIfNeeded();
    const nodeBeforeNudge = Number(
      await game
        .locator('[data-hit="0:0:node"] .bezier-hit')
        .getAttribute("cx"),
    );
    await game.locator('[data-hit="0:0:node"]').focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(50);
    assert.equal(
      await game.locator("[data-value=x]").inputValue(),
      String(Math.round((nodeBeforeNudge + 1) * 100) / 100),
      "ArrowRight moves the actual drawn node by exactly one model unit",
    );
    await key("Control+z");
    await check();
    const frame = page.frames().find((f) => f.name() === "mkwHelp");
    await frame.evaluate(require("axe-core").source);
    const violations = await frame.evaluate(async () =>
      (
        await axe.run("#bezierHost", {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    );
    assert.deepEqual(violations, []);
    await openInfo();
    await game.locator(".bezier-numbers > summary").click();
    const fixedWindowAfter = await page.evaluate(() =>
      JSON.stringify({ document: snapshot(), undo: history, redo: future }),
    );
    assert(
      fixedWindowAfter === before,
      "The lesson must leave the complete project and history unchanged at a fixed viewport",
    );
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => studioSetTheme(t), theme);
      await openInfo();
      await game.locator("[data-hints]").check();
      await closeInfo();
      await stage.scrollIntoViewIfNeeded();
      await stage.screenshot({ path: artifact("bezier-" + theme + ".png") });
    }
    for (const width of [390, 700, 1500]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(
        await help
          .locator("html")
          .evaluate((el) => el.scrollWidth <= innerWidth),
      );
    }
    await page.setViewportSize({ width: 1500, height: 1100 });
    await help.locator("#closeBezier").click();
    assert(await help.locator("#bezierHost").isHidden());
    const loaded = requests.filter((u) =>
      /bezier-(model|game|corridor)\.js/.test(u),
    ).length;
    await help.locator("#startBezier").click();
    assert.equal(
      requests.filter((u) => /bezier-(model|game|corridor)\.js/.test(u)).length,
      loaded,
    );
    await help.locator("#closeBezier").click();
    await page.keyboard.press("Escape");
    const after = await page.evaluate(() =>
      JSON.stringify({ document: snapshot(), undo: history, redo: future }),
    );
    const differences = [];
    function compare(a, b, path = "root") {
      if (a === b) return;
      if (a && b && typeof a === "object" && typeof b === "object") {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
          compare(a[key], b[key], path + "." + key);
      } else differences.push(path);
    }
    const expected = JSON.parse(before),
      actual = JSON.parse(after);
    // Resizing the browser can clamp only the workspace pan position.
    for (const item of [expected, actual]) {
      delete item.document.carousel.scrollX;
      delete item.document.carousel.scrollY;
    }
    compare(expected, actual);
    assert.deepEqual(differences, []);
    const standalone = await browser.newPage({
      viewport: { width: 1400, height: 1000 },
    });
    await standalone.goto(
      new URL("hilfe/#bezier-lernen", process.env.STUDIO_URL).href,
    );
    await standalone.locator("#startBezier").click();
    await standalone.locator("#bezierHost .bezier-stage").waitFor();
    await standalone
      .locator("#bezierHost")
      .screenshot({ path: artifact("bezier-whole-lesson.png") });
    standalone.on("pageerror", (error) => errors.push(error.message));
    const standaloneStage = standalone.locator(".bezier-stage");
    for (const [x, y] of [
      [100, 270],
      [100, 90],
      [480, 90],
    ]) {
      await standaloneStage.scrollIntoViewIfNeeded();
      const screen = await standaloneStage.evaluate(
        (el, point) => {
          const at = new DOMPoint(point.x, point.y).matrixTransform(
            el.getScreenCTM(),
          );
          return { x: at.x, y: at.y };
        },
        { x, y },
      );
      await standalone.mouse.click(screen.x, screen.y);
    }
    await standaloneStage.press("Enter");
    assert.equal(
      await standalone.locator("[data-feedback]").getAttribute("data-result"),
      "success",
    );
    await standalone.locator("#closeBezier").click();
    await standalone.waitForTimeout(1400);
    assert(await standalone.locator("#bezierHost").isHidden());
    await standalone.locator("#startBezier").click();
    assert.equal(
      await standalone.locator("[data-lesson]").inputValue(),
      "0",
      "Closing cancels stale advancement before a new session",
    );
    await standalone.close();
    // Keep native mouse and touch streams in separate browser contexts. The
    // Firefox 146 test adapter stops emitting mouse PointerEvents after tap().
    const touch = await browser.newPage({
      viewport: { width: 1400, height: 1000 },
      hasTouch: true,
    });
    touch.on("pageerror", (error) => errors.push(error.message));
    await touch.goto(
      new URL("hilfe/#bezier-lernen", process.env.STUDIO_URL).href,
    );
    await touch.locator("#startBezier").tap();
    const touchStage = touch.locator(".bezier-stage"),
      touchFeedback = touch.locator("[data-feedback]"),
      touchCount = touch.locator("[data-count]");
    await touchStage.waitFor();
    async function tapPoint(x, y) {
      await touchStage.scrollIntoViewIfNeeded();
      const at = await touchStage.evaluate(
        (el, point) => {
          const screen = new DOMPoint(point.x, point.y).matrixTransform(
            el.getScreenCTM(),
          );
          return { x: screen.x, y: screen.y };
        },
        { x, y },
      );
      await touch.touchscreen.tap(at.x, at.y);
      await touchStage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      return at;
    }
    await tapPoint(100, 270);
    assert.match(await touchCount.textContent(), /^1 Punkte/);
    const firstTouchLine = await touch.locator("[data-lines]").innerHTML();
    const rejectedAt = await tapPoint(490, 300);
    assert.equal(await touchFeedback.getAttribute("data-result"), "rollback");
    if (browser.browserType().name() === "chromium") {
      // Retain hybrid-device coverage where the engine emits both streams.
      await touch.mouse.click(rejectedAt.x, rejectedAt.y);
      await touchStage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.equal(await touchFeedback.getAttribute("data-result"), "rollback");
    }
    assert.match(await touchCount.textContent(), /^1 Punkte/);
    assert.equal(
      await touch.locator("[data-lines]").innerHTML(),
      firstTouchLine,
    );
    await tapPoint(100, 90);
    assert.match(await touchCount.textContent(), /^2 Punkte/);
    await tapPoint(480, 90);
    assert.match(await touchCount.textContent(), /^3 Punkte/);
    await touchStage.press("Enter");
    assert.equal(await touchFeedback.getAttribute("data-result"), "success");
    await touchStage.press("Control+z");
    assert.notEqual(await touchFeedback.getAttribute("data-result"), "success");
    await touchStage.press("Control+Shift+z");
    assert.equal(await touchFeedback.getAttribute("data-result"), "success");
    await touch.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS nine actual lessons including circle/car/plane, framed navigation and info panel, automatic progression/cancellation, narrow corridor by mouse/touch/numeric/keyboard, Shift/Control rules, undo/redo/cancel, geometry feedback, axe, themes, narrow layout, lazy reusable game and unchanged Studio project",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
