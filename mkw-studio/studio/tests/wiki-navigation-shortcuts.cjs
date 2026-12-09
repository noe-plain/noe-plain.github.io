const assert = require("node:assert/strict"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Wiki-Navigation");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.locator("#help").click();
    const help = page.frameLocator("#studioHelpFrame");
    await help.locator("#helpSearch").waitFor();
    const entries = help.locator(".help-entry");
    await help.locator('[data-help-mode="learn"]').click();
    assert.deepEqual(await entries.locator("h2").allTextContents(), [
      "Erste Schritte",
      "Nachschlagen",
    ]);
    const lesson = entries.first().getByRole("link", { name: /Future Demand/ });
    assert.equal(await lesson.getAttribute("href"), "#erster-konzertpost");
    await lesson.click();
    assert(
      await help
        .locator("#erster-konzertpost + p + .wiki-lesson kbd")
        .allTextContents()
        .then((keys) => keys.includes("Z") && keys.includes("S")),
      "Save and undo shortcuts are visible directly in the first-post exercise",
    );
    await help.locator('[data-help-mode="lookup"]').click();
    async function read(id) {
      await help
        .locator("#" + id)
        .evaluate((el) =>
          window.scrollTo(0, el.getBoundingClientRect().top + scrollY + 60),
        );
      await help
        .locator(`nav a[href="#${id}"][aria-current=location]`)
        .waitFor();
      const nav = page.frames().find((frame) => frame.name() === "mkwHelp");
      await nav.waitForFunction(
        (chapter) => {
          const a = document.querySelector(
              `nav a[href="#${chapter}"][aria-current=location]`,
            ),
            i = document.querySelector("nav .wiki-nav-indicator");
          if (!a || !i || i.hidden) return false;
          const x = a.getBoundingClientRect(),
            y = i.getBoundingClientRect();
          return (
            Math.max(
              Math.abs(x.x - y.x),
              Math.abs(x.y - y.y),
              Math.abs(x.width - y.width),
              Math.abs(x.height - y.height),
            ) < 2
          );
        },
        id,
        { timeout: 3000 },
      );
    }
    for (const id of ["speichern", "texte", "carousels", "tastatur"])
      await read(id);
    assert.equal(await help.locator(".wiki-nav-indicator").count(), 1);
    assert.notEqual(
      await help
        .locator(".wiki-nav-indicator")
        .evaluate((el) => getComputedStyle(el).transitionDuration),
      "0s",
    );
    await help.locator("#shortcutScope").selectOption("shortcuts-werkzeuge");
    assert.equal(
      await help.locator(".shortcut-entry:not([hidden])").count(),
      16,
    );
    await help.locator("#shortcutSearch").fill("W");
    assert.equal(
      await help.locator(".shortcut-entry:not([hidden])").count(),
      1,
    );
    assert.match(
      await help.locator(".shortcut-entry:not([hidden])").innerText(),
      /Bildwinkel/,
    );
    await help.locator("#shortcutSearch").fill("S");
    assert.match(
      await help.locator(".shortcut-entry:not([hidden])").innerText(),
      /Sponsorenleiste/,
    );
    await help.locator("#shortcutReset").click();
    await help.locator("#shortcutSearch").fill("strg + shift + s");
    assert.equal(
      await help.locator(".shortcut-entry:not([hidden])").count(),
      1,
    );
    assert.match(
      await help.locator(".shortcut-entry:not([hidden])").innerText(),
      /Speichern unter/,
    );
    await help.locator("#shortcutSearch").fill("xyz-kein-treffer");
    assert(await help.locator("#shortcutEmpty").isVisible());
    await help.locator("#shortcutSearch").press("Escape");
    assert(await page.locator("#studioHelpDialog").isVisible());
    assert.equal(await help.locator("#shortcutSearch").inputValue(), "");
    assert.equal(
      await help.locator(".shortcut-entry:not([hidden])").count(),
      123,
    );
    const f = page.frames().find((f) => f.name() === "mkwHelp");
    await f.evaluate(require("axe-core").source);
    const violations = await f.evaluate(async () =>
      (
        await axe.run("#tastatur", {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    );
    assert.deepEqual(violations, []);
    await page.screenshot({ path: artifact("wiki-shortcuts-desktop.png") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await help
        .locator(".wiki-nav-indicator")
        .evaluate((el) => getComputedStyle(el).transitionDuration),
      "0s",
    );
    for (const width of [390, 700, 1500]) {
      await page.setViewportSize({ width, height: 1000 });
      if (width <= 700) {
        const topics = help.locator("#helpChaptersToggle");
        await topics.waitFor();
        if ((await topics.getAttribute("aria-expanded")) === "false")
          await topics.click();
      }
      await read("tastatur");
      if (width === 390)
        await page.screenshot({ path: artifact("wiki-shortcuts-mobile.png") });
      assert(
        await help
          .locator("html")
          .evaluate((el) => el.scrollWidth <= innerWidth),
      );
    }
    await page.setViewportSize({ width: 1500, height: 1100 });
    for (const query of [
      "Wie kann ich ein Bild zuschneiden",
      "Textgrösse",
      "Safezone",
    ]) {
      await help.locator("#helpSearch").fill(query);
      const matches = help.locator("#helpQuickResults a");
      assert((await matches.count()) > 0, "Task and synonym search: " + query);
      assert((await matches.count()) <= 6);
    }
    const target = await help
      .locator("#helpQuickResults a")
      .first()
      .getAttribute("href");
    await help.locator("#helpSearch").press("Enter");
    assert(
      await help
        .locator(target)
        .evaluate((el) => document.activeElement === el),
    );
    if (
      await help
        .locator('[data-help-mode="learn"]')
        .getAttribute("aria-current")
    ) {
      assert.equal(await help.locator("#helpSearch").inputValue(), "");
      assert(await help.locator("#helpSearch").isHidden());
      await help.locator('[data-help-mode="lookup"]').click();
    } else await help.locator("#helpSearchClear").click();
    assert(await help.locator("#helpQuickResults").isHidden());
    await help.locator("#helpSearch").fill("Rahmenpunkte");
    await help.locator('#carousels a[href="#advanced-typografie"]').click();
    await help.locator('nav a[href="#texte"][aria-current]').waitFor();
    await page.locator("#closeStudioHelp").click();
    await page.locator("#studioHelpDialog").waitFor({ state: "hidden" });
    // Test the documented shifted bracket key through an actual keyboard event.
    const ids = await page.evaluate(() => {
      const items = [0, 1, 2].map((i) =>
        carouselObject("shape", {
          kind: "rect",
          x: 100 + i * 100,
          y: 300,
          w: 80,
          h: 80,
        }),
      );
      carouselSelect([items[0].id]);
      return items.map((o) => o.id);
    });
    await page.locator("#carouselViewport").focus();
    await page.keyboard.press("Shift+BracketRight");
    assert.equal(
      await page.evaluate(
        () => p.carousel.objects.filter((o) => o.type === "shape").at(-1).id,
      ),
      ids[0],
    );
    await page.keyboard.press("Shift+BracketLeft");
    assert.equal(
      await page.evaluate(
        () => p.carousel.objects.filter((o) => o.type === "shape")[0].id,
      ),
      ids[0],
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS scroll-synced animated Wiki indicator, reduced motion, 123 contextual shortcuts, all tool keys/filter/reset/keyboard/axe, mobile layout and real shifted-bracket ordering",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
