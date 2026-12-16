const assert = require("node:assert/strict");
const { launch, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1050 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    // The startup task loads bundled fonts into the initial project before the
    // editor entry buttons are enabled. Snapshot only after that task settles.
    await page.locator("#startDesigner:enabled").waitFor({ state: "visible" });
    await page.locator("#startSettings").click();
    await page.addScriptTag({ content: require("axe-core").source });
    const dialog = page.locator("#settingsDialog");
    await dialog
      .getByRole("heading", { name: "Einstellungen", exact: true })
      .waitFor();
    const fixed = async () =>
      Promise.all(
        ["#settingsSearch", "#settingsDone", "#settings-tab-general"].map(
          (selector) => page.locator(selector).boundingBox(),
        ),
      );
    const positions = await fixed();
    const offset = await dialog
      .locator(".settings-content")
      .evaluate((panel) => {
        panel.scrollTop = panel.scrollHeight;
        return panel.scrollTop;
      });
    assert(offset > 0, "the content must scroll independently");
    assert.deepEqual(
      await fixed(),
      positions,
      "search, navigation and close action remain available",
    );
    await dialog
      .locator(".settings-content")
      .evaluate((panel) => (panel.scrollTop = 0));
    const before = await page.evaluate(() => JSON.stringify(p));
    const categories = [
      "general",
      "workflow",
      "guides",
      "fonts",
      "sponsors",
      "templates",
      "export",
    ];
    async function contained() {
      const overflow = await page
        .locator("#settingsDialog")
        .evaluate((dialog) => {
          const content = dialog.querySelector(".settings-content"),
            r = dialog.getBoundingClientRect();
          return {
            dialog: dialog.scrollWidth > dialog.clientWidth + 1,
            content: content.scrollWidth > content.clientWidth + 1,
            outside:
              r.left < 0 ||
              r.right > innerWidth + 1 ||
              r.top < 0 ||
              r.bottom > innerHeight + 1,
          };
        });
      assert.deepEqual(overflow, {
        dialog: false,
        content: false,
        outside: false,
      });
    }
    async function audit() {
      const violations = await page.evaluate(async () =>
        (
          await axe.run(
            { include: [["#settingsDialog"]] },
            {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
              },
            },
          )
        ).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      );
      assert.deepEqual(violations, []);
    }
    for (const theme of ["light", "dark"]) {
      await page.locator("#settings-tab-general").click();
      await page.locator(`[data-theme-choice=${theme}]`).click();
      for (const id of categories) {
        await page.locator(`#settings-tab-${id}`).click();
        if (id === "sponsors") await page.locator("#newSponsorGroup").waitFor();
        if (id === "templates")
          await page.locator("#templateLibraryList > *").first().waitFor();
        await page.waitForTimeout(230);
        assert.equal(
          await page.locator(".settings-tabs [aria-selected=true]").count(),
          1,
        );
        assert(await page.locator(`#settings-panel-${id}`).isVisible());
        await contained();
        await audit();
        await page.screenshot({
          path: artifact(`settings-new-${theme}-${id}.png`),
        });
      }
    }
    await page.locator("#settings-tab-fonts").click();
    const marken = page.locator(".settings-brand-fonts");
    assert.deepEqual(await marken.getByRole("heading").allTextContents(), [
      "Replica LL",
      "Harriet Text",
    ]);
    const replica = marken.getByRole("heading", { name: "Replica LL" });
    const harriet = marken.locator(".settings-harriet-specimen");
    assert.deepEqual(
      await marken.locator(".settings-brand-cuts li").allTextContents(),
      [
        "RegularStandard · Übertitel & Untertitel",
        "BoldHervorhebungen · Titel",
        "Light",
        "RegularV2 · Fliesstext",
        "Bold",
        "Bold Italic",
      ],
    );
    assert.deepEqual(
      await harriet
        .locator(":scope > *")
        .evaluateAll((nodes) => nodes.map((node) => node.tagName)),
      ["H3", "UL"],
      "no extra sample sentence",
    );
    assert.deepEqual(
      await marken.locator(".settings-brand-cut").evaluateAll((labels) =>
        Promise.all(
          labels.map(async (label) => {
            const css = getComputedStyle(label);
            const family = css.fontFamily.split(",")[0].replaceAll('"', "");
            const faces = await document.fonts.load(
              `${css.fontStyle} ${css.fontWeight} ${css.fontSize} "${family}"`,
              label.textContent,
            );
            return [
              family,
              css.fontWeight,
              css.fontStyle,
              faces.some(
                (face) =>
                  face.status === "loaded" &&
                  face.weight === css.fontWeight &&
                  face.style === css.fontStyle,
              ),
            ];
          }),
        ),
      ),
      [
        ["MKW UI", "400", "normal", true],
        ["MKW UI", "700", "normal", true],
        ["MKW Settings Replica", "300", "normal", true],
        ["MKW Editorial", "400", "normal", true],
        ["MKW Settings Harriet", "700", "normal", true],
        ["MKW Settings Harriet", "700", "italic", true],
      ],
    );
    await page.screenshot({ path: artifact("settings-harriet-desktop.png") });
    const [left, right] = await Promise.all([
      replica.boundingBox(),
      harriet.boundingBox(),
    ]);
    assert(right.x > left.x + left.width);
    assert(Math.abs(left.y - right.y) < 2);
    const search = page.locator("#settingsSearch");
    for (const [query, category, target] of [
      ["Farbe", "general", ".settings-colours"],
      ["Bedienelemente", "workflow", ".settings-controls"],
      ["Stege", "guides", ".settings-designer-grid"],
      ["Schriftgrössen", "fonts", ".settings-text-sizes"],
      ["Harriet", "fonts", ".settings-harriet-specimen"],
      ["Schrift grösser", "fonts", ".settings-text-sizes"],
      ["Standard PDF", "export", ".settings-pdf"],
      ["Sponsorgruppen", "sponsors", "#settings-panel-sponsors"],
      ["Vorlagen", "templates", "#settings-panel-templates"],
      ["Verknüpfen", "export", ".settings-setup"],
      ["Hintergrund", "general", ".settings-start-background"],
    ]) {
      await search.fill(query);
      const results = page.locator(".settings-result");
      const result = results.first();
      assert(await result.isVisible(), query);
      if (query === "Schrift grösser" || query === "Standard PDF")
        assert.equal(await results.count(), 1, query);
      await result.click();
      assert.equal(await search.inputValue(), "");
      assert.equal(
        await page
          .locator(`#settings-tab-${category}`)
          .getAttribute("aria-selected"),
        "true",
      );
      assert(await page.locator(target).isVisible());
      assert.equal(
        await page.evaluate(() => document.activeElement.tabIndex),
        -1,
      );
    }
    async function verifyScopes() {
      await page.locator("#settings-tab-fonts").click();
      await page.locator("#settings-panel-fonts").waitFor({ state: "visible" });
      assert.match(
        await page.locator("#settingsTextSizesHint").innerText(),
        /neu angelegte FD-Texte.*Bestehende Texte bleiben unverändert/,
      );
      assert.match(
        await page.locator("#settingsLeadingHint").innerText(),
        /neue Textfelder im Designer.*Bestehende Texte bleiben unverändert/,
      );
      await page.locator("#settings-tab-export").click();
      assert.match(
        await page.locator("#settingsSavingHint").innerText(),
        /Browsersicherung läuft unabhängig.*verknüpfte .mkw-Datei.*Firefox/,
      );
      assert.match(
        await page.locator("#settingsImageExportHint").innerText(),
        /Startformat.*einzelne Projekt/,
      );
      assert.match(
        await page.locator("#settingsPDFExportHint").innerText(),
        /Startvorgabe.*anderes Preset/,
      );
      assert.match(
        await page.locator(".settings-setup > p").first().innerText(),
        /[.]mkwsetup-Datei.*kein Projekt.*separat als [.]mkw/,
      );
      await contained();
    }
    await verifyScopes();
    await search.fill("NICHT-VORHANDEN-123");
    assert.match(
      await page.locator("#settingsSearchStatus").textContent(),
      /Keine Einstellung/,
    );
    await audit();
    await page.screenshot({ path: artifact("settings-new-empty-search.png") });
    await page.keyboard.press("Escape");
    assert(await page.locator("#settingsDialog").isVisible());
    assert.equal(await search.inputValue(), "");
    await search.fill("Zeilenabstand");
    await search.press("Enter");
    assert(await page.locator("#settings-panel-fonts").isVisible());
    await page.locator("#settings-tab-general").focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "settings-tab-workflow",
    );
    await page.keyboard.press("End");
    assert(await page.locator("#setupExport").isVisible());
    await page.keyboard.press("Home");
    assert(await page.locator("[data-theme-choice=light]").isVisible());
    await page.locator("[data-theme-choice=light]").click();
    // A failed preference write is visible, never silently described as saved.
    await page.evaluate(() => {
      window.settingsOriginalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "mkw-studio-preferences")
          throw new DOMException("Quota", "QuotaExceededError");
        return window.settingsOriginalSetItem.call(this, key, value);
      };
    });
    await page.locator("[data-colour-mode=triadic]").click();
    assert.equal(
      await page.locator("#settingsPreferenceStatus").getAttribute("role"),
      "alert",
    );
    assert.match(
      await page.locator("#settingsPreferenceStatus").textContent(),
      /Nicht im Browser gespeichert/,
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = window.settingsOriginalSetItem;
    });
    await page.locator("[data-colour-mode=normal]").click();
    assert.equal(
      await page.locator("#settingsPreferenceStatus").getAttribute("role"),
      "status",
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = function (key, value) {
        if (key === "mkw-studio-theme")
          throw new DOMException("Quota", "QuotaExceededError");
        return window.settingsOriginalSetItem.call(this, key, value);
      };
    });
    await page.locator("[data-theme-choice=dark]").click();
    await page.locator("[data-colour-mode=triadic]").click();
    assert.equal(
      await page.locator("#settingsPreferenceStatus").getAttribute("role"),
      "alert",
      "saving another key must not hide a failed theme write",
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = window.settingsOriginalSetItem;
    });
    await page.locator("[data-theme-choice=light]").click();
    await page.locator("[data-colour-mode=normal]").click();
    assert.equal(
      await page.locator("#settingsPreferenceStatus").getAttribute("role"),
      "status",
    );
    await page.setViewportSize({ width: 820, height: 560 });
    await verifyScopes();
    await page.locator("#settings-tab-export").click();
    await page.waitForTimeout(230);
    await page.screenshot({ path: artifact("settings-scopes-compact.png") });
    // Responsive labels, usable content and unchanged project data across every category.
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
      { width: 700, height: 500 },
    ]) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(
        () =>
          document
            .querySelector(".settings-tabs")
            .getAttribute("aria-orientation") ===
          (matchMedia("(max-width:700px)").matches ? "horizontal" : "vertical"),
      );
      assert.equal(
        await page.locator(".settings-tabs").getAttribute("aria-orientation"),
        viewport.width <= 700 ? "horizontal" : "vertical",
      );
      for (const id of categories) {
        await page.locator(`#settings-tab-${id}`).click();
        if (id === "sponsors") await page.locator("#newSponsorGroup").waitFor();
        await contained();
        assert(await page.locator(`#settings-tab-${id} span`).isVisible());
        if (viewport.width === 390) await audit();
      }
      if (viewport.width === 390) {
        const r = await dialog.boundingBox();
        assert.equal(r.x, 0);
        assert.equal(r.y, 0);
        assert.equal(r.width, viewport.width);
        assert.equal(r.height, viewport.height);
      }
      if (viewport.width === 390) {
        await page.locator("#settings-tab-fonts").click();
        const [left, right] = await Promise.all([
          replica.boundingBox(),
          harriet.boundingBox(),
        ]);
        assert(right.y > left.y + left.height);
        assert(Math.abs(left.x - right.x) < 2);
        await marken.screenshot({
          path: artifact("settings-harriet-compact.png"),
        });
      }
      await page.locator("#settings-tab-general").click();
      await page.waitForTimeout(230);
      await page.screenshot({
        path: artifact(`settings-new-${viewport.width}.png`),
      });
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#settings-tab-fonts").click();
    assert.equal(
      await page
        .locator("#settings-panel-fonts")
        .evaluate((el) => el.getAnimations().length),
      0,
    );
    assert.equal(
      await page.evaluate(() => JSON.stringify(p)),
      before,
      "settings UI never mutates project",
    );
    await page.setViewportSize({ width: 820, height: 560 });
    assert.equal(await page.locator("#studioHelpFrame").count(), 0);
    await page.locator("#settings-tab-export").click();
    const savingHelp = page.getByRole("link", { name: "Hilfe zum Speichern" }),
      wikiDialog = page.locator("#studioHelpDialog"),
      wikiFrame = page.locator("#studioHelpFrame").contentFrame();
    await savingHelp.click();
    await wikiDialog.waitFor();
    await wikiFrame.locator("#speichern").waitFor();
    assert.equal(
      await wikiFrame
        .locator('[data-help-mode="lookup"]')
        .getAttribute("aria-current"),
      "page",
    );
    await page.waitForFunction(() => {
      const frame = document.querySelector("#studioHelpFrame");
      const target = frame.contentDocument.getElementById("speichern");
      return (
        frame.contentWindow.location.hash === "#speichern" &&
        target.getBoundingClientRect().top < frame.clientHeight
      );
    });
    await wikiFrame.locator('[data-help-mode="learn"]').click();
    await wikiFrame.locator("#grundlagen").waitFor();
    assert.equal(await wikiFrame.locator("#speichern").isVisible(), false);
    await page.locator("#closeStudioHelp").click();
    await wikiDialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => document.activeElement?.dataset.studioHelpAnchor === "speichern",
    );
    assert(await page.locator("#settingsDialog").isVisible());
    assert.equal(
      await page.locator("#settings-tab-export").getAttribute("aria-selected"),
      "true",
    );
    const helpNavigation = [];
    page.on("framenavigated", (frame) => {
      if (frame.name() === "mkwHelp") helpNavigation.push(frame.url());
    });
    const setupHelp = page.getByRole("link", { name: "Hilfe zum MKW-Setup" });
    // Keep the keyboard action scoped to the actual link. The previous
    // dialog reports close and restores its old trigger asynchronously.
    await setupHelp.scrollIntoViewIfNeeded();
    await setupHelp.focus();
    await page.waitForFunction(
      () => document.activeElement?.dataset.studioHelpAnchor === "mkw-setup",
    );
    await page.keyboard.press("Enter");
    await wikiDialog.waitFor({ state: "visible" });
    try {
      await page.waitForFunction(() => {
        const frame = document.querySelector("#studioHelpFrame");
        const section = frame?.contentDocument
          ?.getElementById("mkw-setup")
          ?.closest("section");
        return (
          section &&
          frame.contentWindow.location.hash === "#mkw-setup" &&
          !section.hidden
        );
      });
    } catch (error) {
      const state = await page.evaluate(() => {
        const frame = document.querySelector("#studioHelpFrame");
        const doc = frame?.contentDocument;
        return {
          frameURL: doc?.URL,
          readyState: doc?.readyState,
          hidden: frame?.hidden,
          sectionHidden: doc?.getElementById("mkw-setup")?.closest("section")?.hidden,
          mode: doc?.querySelector("[data-help-mode][aria-current]")?.dataset.helpMode,
          popupAnchor: studioHelpPopup?.anchor,
          popupReady: studioHelpPopup?.ready,
          status: document.querySelector("#studioHelpStatus")?.textContent,
        };
      });
      console.error("Wiki deep-link state", { state, helpNavigation, errors });
      throw error;
    }
    assert.equal(
      await wikiFrame
        .locator('[data-help-mode="lookup"]')
        .getAttribute("aria-current"),
      "page",
    );
    await page.locator("#closeStudioHelp").click();
    await wikiDialog.waitFor({ state: "hidden" });
    await page.locator("#settingsDone").click();
    assert(!(await page.locator("#settingsDialog").isVisible()));
    assert(await page.locator("#startDialog").isVisible());
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "startSettings",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS all seven settings categories in light/dark, accessible search/deep links/empty/Escape, storage failure and recovery, keyboard navigation, responsive labels/overflow, reduced motion and untouched document",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
