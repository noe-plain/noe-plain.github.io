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
    page.on("dialog", (d) => d.accept());
    await page.goto(process.env.STUDIO_URL);
    await require("./browser.cjs").openLegacyFD(page, "Export im Überblick");
    await page.waitForFunction(
      () => !busy && !document.querySelector("#projectSetup").open,
    );
    await page.evaluate(async () => {
      const c = makeCanvas(600, 750),
        ctx = exportContext(c);
      ctx.fillStyle = "#477885";
      ctx.fillRect(0, 0, 600, 750);
      const data = c.toDataURL(),
        im = {
          id: uid(),
          name: "Testbild.png",
          width: 600,
          height: 750,
          data,
          original: data,
        };
      p.images = [im];
      p.boards = [
        [600, 750],
        [600, 600],
        [800, 600],
      ].map(([w, h]) => {
        const b = basicBoard(im, w, h);
        b.safe = { top: 50, bottom: 100, left: 50, right: 50 };
        return b;
      });
      changed();
      await autosave();
    });
    await page.addScriptTag({ content: require("axe-core").source });
    const fits = async () => {
      const actual = await page.locator("#exportDialog").evaluate((el) => {
        const r = el.getBoundingClientRect(),
          b = el.querySelector("#zip").getBoundingClientRect(),
          footer = el
            .querySelector(".export-task-footer")
            .getBoundingClientRect(),
          body = el.querySelector(".export-layout");
        return {
          overflow:
            el.scrollWidth > el.clientWidth + 1 ||
            body.scrollWidth > body.clientWidth + 1,
          button: b.bottom <= r.bottom && b.top >= r.top,
          footer: footer.bottom <= r.bottom + 1,
          bodyHeight: body.getBoundingClientRect().height,
        };
      });
      assert(!actual.overflow, JSON.stringify(actual));
      assert(actual.button && actual.footer, JSON.stringify(actual));
      assert(actual.bodyHeight > 30, JSON.stringify(actual));
    };
    for (const mode of ["post", "carousel"]) {
      if (mode === "carousel") {
        await page.locator("#newproject").click();
        await page.locator("[data-project-mode=carousel]").click();
        await page.locator("#setupName").fill("Designer Export");
        await page.locator("#cn").fill("2");
        await page.locator("#createProject").click();
        await page.waitForFunction(
          () =>
            p.carousel &&
            !busy &&
            !document.querySelector("#projectSetup").open,
        );
      }
      await page
        .locator(mode === "post" ? "#export" : "#carouselExport")
        .click();
      if (mode === "post") {
        const guide = page.getByRole("link", { name: "Hilfe zum Export", exact: true });
        const help = page.locator("#studioHelpDialog");
        const selectedBefore = await page.locator("[data-export-id]:checked").count();
        await guide.click();
        await help.waitFor();
        await page.waitForFunction(() =>
          document.querySelector("#studioHelpFrame").contentWindow.location.hash === "#export",
        );
        await page.locator("#closeStudioHelp").click();
        await help.waitFor({ state: "hidden" });
        assert(await page.locator("#exportDialog").isVisible());
        await page.waitForFunction(() =>
          document.activeElement?.dataset.studioHelpAnchor === "export",
        );
        assert.equal(await page.locator("[data-export-id]:checked").count(), selectedBefore);
        const preset = page.locator("#exportPreset");
        await preset.selectOption("quick-instagram");
        assert.equal(await guide.isVisible(), false);
        await page.getByRole("link", { name: "Hilfe zum Schnellexport" }).click();
        await page.waitForFunction(() =>
          document.querySelector("#studioHelpFrame").contentWindow.location.hash === "#schnellexport",
        );
        await page.locator("#closeStudioHelp").click();
        await help.waitFor({ state: "hidden" });
        assert.equal(await preset.inputValue(), "quick-instagram");
        await preset.selectOption("custom");
      }
      assert.equal(
        await page.locator(".export-selection h3").innerText(),
        mode === "post" ? "Bilder auswählen" : "Slides auswählen",
      );
      assert.equal(
        await page
          .locator("#exportDialog > .export-task-footer #exportProgress")
          .count(),
        1,
      );
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => studioSetTheme(t), theme);
        await page.emulateMedia({ reducedMotion: "reduce" });
        for (const size of [
          { width: 1500, height: 1050 },
          { width: 1024, height: 768 },
          { width: 700, height: 500 },
          { width: 390, height: 844 },
        ]) {
          await page.setViewportSize(size);
          await fits();
        }
        await page.setViewportSize({ width: 1500, height: 1050 });
        await page.waitForTimeout(150);
        const axe = await page.evaluate(async () =>
          (
            await axe.run("#exportDialog", {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21aa"],
              },
            })
          ).violations.map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
            })),
          })),
        );
        assert.deepEqual(axe, []);
        await page.screenshot({
          path: artifact(`export-panel-${mode}-${theme}.png`),
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: artifact(`export-panel-${mode}-mobile.png`),
      });
      await page.setViewportSize({ width: 1500, height: 1050 });
      await page
        .locator("#exportFields")
        .evaluate((el) => (el.closest("details").open = true));
      await page.locator("#deselectAllExports").click();
      assert(await page.locator("#zip").isDisabled());
      assert.match(
        await page.locator("#exportStatus").textContent(),
        /mindestens/,
      );
      await page.locator("#selectAllExports").click();
      await page.locator("#date").fill("151126");
      assert(!(await page.locator("#zip").isDisabled()));
      const calendarToggle = page.locator(
        "#exportDialog .studio-calendar-toggle",
      );
      const viewport = page.viewportSize();
      if (mode === "carousel")
        await page.setViewportSize({ width: 820, height: 560 });
      await calendarToggle.press("Enter");
      const calendarGrid = page.locator("#dateCalendar .studio-calendar-grid");
      assert(
        await calendarGrid.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth;
        }),
        "The docked calendar fits the short editor viewport",
      );
      assert.equal(
        await page
          .locator('#dateCalendar [aria-selected="true"] button')
          .textContent(),
        "15",
      );
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Space");
      assert.equal(await page.locator("#date").inputValue(), "16.11.2026");
      assert(
        await calendarToggle.evaluate((el) => el === document.activeElement),
      );
      if (mode === "carousel") await page.setViewportSize(viewport);
      await page.locator("#date").fill("");
      assert(!(await page.locator("#zip").isDisabled()));
      await page.locator("[data-export-format=png]").click();
      await page.locator("#png8").check();
      await page.locator("#pngColours").selectOption("16");
      assert(await page.locator("#pngColoursField").isVisible());
      await page.locator("#exportTransparent").check();
      await page.locator("[data-export-format=webp]").click();
      assert(await page.locator("#qualityField").isVisible());
      await page.locator("#exportQuality").fill("75");
      assert.equal(await page.locator("#qualityValue").innerText(), "75 %");
      if (mode === "carousel") {
        await page.locator("[data-export-format=pdf]").click();
        await page.locator("#exportPreset").selectOption("linkedin");
        assert(await page.locator("#pdfExportSettings").isVisible());
        assert(!(await page.locator("#qualityField").isVisible()));
        assert.equal(
          await page.locator("#zip").innerText(),
          "PDF herunterladen",
        );
      }
      if (mode === "carousel") {
        await page.setViewportSize({ width: 761, height: 520 });
        await page.locator("[data-export-format=webp]").click();
        await page.locator(".export-settings-scroll").evaluate((el) => {
          el.scrollTop = 0;
        });
        const visible = await page.locator("#exportDialog").evaluate((el) => {
          const list = el.querySelector("#exportNames");
          const quality = el.querySelector("#exportQuality");
          const footer = el.querySelector(".export-task-footer");
          const check = list.querySelector("[data-export-id]");
          return (
            list.clientHeight >= 100 &&
            list.getBoundingClientRect().bottom >=
              check.getBoundingClientRect().bottom &&
            quality.getBoundingClientRect().bottom <=
              footer.getBoundingClientRect().top
          );
        });
        assert(
          visible,
          "Selection and quality are usable in the supported short window",
        );
        await page.locator("#exportQuality").focus();
        const start = Number(await page.locator("#exportQuality").inputValue());
        await page.keyboard.press("ArrowLeft");
        assert.equal(
          Number(await page.locator("#exportQuality").inputValue()),
          start - 1,
        );
        await page.locator("#deselectAllExports").click();
        const first = page.locator("[data-export-id]").first();
        await first.focus();
        await page.keyboard.press("Space");
        assert(await first.isChecked());
        assert.equal(await page.locator("[data-export-id]:checked").count(), 1);
        assert(await page.locator("#exportProgress").isHidden());
        await page.evaluate(() => {
          const progress = document.getElementById("downloadProgress");
          const text = document.getElementById("progressText");
          window.exportProgressSamples = [];
          new MutationObserver(() =>
            window.exportProgressSamples.push([
              progress.value,
              progress.max,
              text.textContent,
              text.classList.contains("studio-loading"),
            ]),
          ).observe(progress, { attributes: true });
        });
        const download = page.waitForEvent("download");
        await page.locator("#zip").click();
        assert.match((await download).suggestedFilename(), /\.zip$/i);
        await page.locator("#exportProgress").waitFor();
        assert.equal(
          await page.locator("#progressPercent").innerText(),
          "100 %",
        );
        const samples = await page.evaluate(() => window.exportProgressSamples);
        assert(
          samples.length >= 3,
          "The actual export exposes its completed work",
        );
        const total = samples.at(-1)[1];
        assert(
          samples.every(
            ([value, max, text, spinner], i) =>
              max === total &&
              value >= (samples[i - 1]?.[0] || 0) &&
              !spinner &&
              (!/zusammengestellt/.test(text) || value < max),
          ),
          "The progress is monotonic, with a fixed total and no second spinner",
        );
        assert(
          samples.some(
            ([value, max, text]) =>
              /ZIP wird zusammengestellt/.test(text) && value === max - 1,
          ),
        );
        assert.equal(samples.at(-1)[0], total);
        await fits();
      }
      await page.locator("#closeExport").click();
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS unified export sections, persistent full-width progress/download, desktop/mobile short-window geometry, both editors/themes, axe, selection/date/PNG8/transparency/WebP/PDF presets",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
