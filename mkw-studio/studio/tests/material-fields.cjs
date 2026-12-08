const assert = require("node:assert/strict");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");
async function checkSidebarFields(browser, errors) {
  for (const mode of ["Designer", "FD"]) {
    const page = await browser.newPage({
      viewport: { width: 1180, height: 620 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page
      .locator(mode === "FD" ? "#startCampaignPreview" : "#startDesigner")
      .click();
    await page.locator("#setupName").fill(`${mode}: Felder und Dichte`);
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    if (mode === "FD") {
      const base64 = await page.evaluate(() => {
        const canvas = makeCanvas(240, 160);
        canvas.getContext("2d").fillRect(0, 0, 240, 160);
        return canvas.toDataURL().split(",")[1];
      });
      await page.locator("#files").setInputFiles({
        name: "Feldprüfung.png",
        mimeType: "image/png",
        buffer: Buffer.from(base64, "base64"),
      });
      await page.waitForFunction(() => !busy && p.campaign.rows.length === 1);
    }
    await page.evaluate(() => {
      const f = MKWCarouselPolicy.frame(p.carousel, 0);
      for (const [i, font] of ["Arial", "Replica LL"].entries())
        carouselObject("text", {
          id: "inspector-field-" + i,
          text: "Feldprüfung ohne Änderung",
          font,
          size: 35 + 20 * i,
          x: f.x + 50,
          y: f.y + 130 * i,
          w: 500,
          h: 110,
          color: "#303030",
        });
      carouselSelect(["inspector-field-0", "inspector-field-1"]);
    });
    const properties = page.locator("#carouselProperties");
    const mixedFont = properties.locator("[data-typo=font]");
    const mixedSize = properties.locator("[data-typo=size]");
    const measure = (field) =>
      field.evaluate((element) => {
        const style = getComputedStyle(element);
        const { height } = element.getBoundingClientRect();
        return {
          height,
          radius: parseFloat(style.borderTopLeftRadius),
          font: parseFloat(style.fontSize),
          line: style.lineHeight,
          nativeSelect: element.tagName === "SELECT",
        };
      });
    assert.equal(await mixedFont.inputValue(), "");
    assert.equal(
      await mixedFont.locator("option:checked").textContent(),
      "Gemischt",
    );
    assert.equal(await mixedSize.getAttribute("placeholder"), "Gemischt");
    const unchanged = () =>
      page.evaluate(() => ({
        objects: JSON.stringify(p.carousel.objects),
        history: history.length,
        future: future.length,
      }));
    const baseline = await unchanged();
    const flow = properties.locator("#sidebarFlowLabel");
    const error = properties.locator("#sidebarInvalidField");
    const short = properties.locator("#sidebarShortSelect");
    const disabled = properties.locator("#sidebarDisabledField");
    const metrics = (field) =>
      field.evaluate((el) => {
        const cap = el.parentElement.querySelector(".studio-floating-caption");
        const s = getComputedStyle(cap);
        return {
          position: s.position,
          wrap: s.whiteSpace,
          overflow: cap.scrollWidth > cap.clientWidth + 1,
          small:
            new DOMMatrixReadOnly(s.transform === "none" ? "" : s.transform).a <
            0.9,
          transition: s.transitionDuration,
        };
      });
    for (const [width, density, theme] of [
      [300, "comfortable", "light"],
      [450, "compact", "dark"],
    ]) {
      await page.evaluate(
        ([w, d, t]) => {
          studioPreferences.inspectorWidth = w;
          studioPreferences.density = d;
          studioApplyPreferences();
          studioSetTheme(t);
        },
        [width, density, theme],
      );
      await properties.evaluate((pane) => {
        pane.insertAdjacentHTML(
          "beforeend",
          `<section id="sidebarFieldProbe" class="carousel-property-section" aria-label="Test Beschriftung"><div class="carousel-fields">
          <label>Aussergewöhnlich langer deutscher Beschriftungstext für das ausgewählte Format
          <select id="sidebarFlowLabel"><option value="">Keine Auswahl</option></select></label>
          <label>Breite<input type="number" id="sidebarInvalidField" min="1" max="20" value="2"></label>
          <label>Kürzel<select id="sidebarShortSelect"><option value="">Keine Auswahl</option></select></label>
          <label>Schutzzone<input type="number" id="sidebarDisabledField" disabled value="0"></label>
          </div></section>`,
        );
      });
      await short.locator("..").locator(".studio-floating-caption").waitFor({
        timeout: 4000,
      });
      const [a, b, c] = await Promise.all([
        measure(mixedFont),
        measure(mixedSize),
        measure(short),
      ]);
      for (const field of [a, b, c]) {
        assert.equal(field.height, density === "compact" ? 36 : 48);
        assert.equal(field.radius, 8);
        assert.equal(field.font, density === "compact" ? 12 : 14);
        // Native Chromium selects may report their platform line box as
        // "normal" even with a specified CSS line-height.
        if (field.line !== "normal" || !field.nativeSelect)
          assert.equal(field.line, "20px");
      }
      assert(await disabled.isDisabled());
      assert.equal(await short.inputValue(), "");
      assert(
        (await metrics(short)).small,
        "Blank selects keep the small persistent label",
      );
      const long = await metrics(flow);
      assert.equal(long.position, "static");
      assert.equal(long.wrap, "normal");
      assert.equal(long.overflow, false);
      assert(
        !long.transition.split(",").some((value) => parseFloat(value) > 0),
      );
      await error.evaluate((el) => {
        MKWFields.error(
          el,
          "Die Breite ist ausserhalb des erlaubten Bereichs. Wähle einen Wert zwischen 1 und 20.",
        );
        el.focus({ preventScroll: true });
      });
      assert.equal(await error.getAttribute("aria-invalid"), "true");
      assert(
        await error.evaluate((el) => {
          const note = document.getElementById(
            el.getAttribute("aria-describedby"),
          );
          return (
            note &&
            note.textContent.includes("zwischen 1 und 20") &&
            note.scrollWidth <= note.clientWidth + 1 &&
            getComputedStyle(el).boxShadow !== "none"
          );
        }),
        "Focused invalid field keeps visible and associated feedback",
      );
      assert(
        await properties.evaluate(
          (pane) => pane.scrollWidth <= pane.clientWidth + 1,
        ),
        "Properties content fits horizontally",
      );
      await error.evaluate((el) => {
        MKWFields.clear(el);
        el.blur();
      });
      await properties
        .locator("#sidebarFieldProbe")
        .evaluate((el) => el.remove());
    }
    assert.deepEqual(
      await unchanged(),
      baseline,
      "Sidebar styling does not change objects or undo",
    );
    await page.close();
  }
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview").click();
    const snapshot = await page.evaluate(() => JSON.stringify(p));
    await page.locator("#createProject").click();
    const name = page.locator("#setupName");
    assert.equal(await name.getAttribute("aria-invalid"), "true");
    assert.equal(
      await name.evaluate((el) => el === document.activeElement),
      true,
    );
    assert.match(
      await name.getAttribute("aria-describedby"),
      /studioFieldFeedback/,
    );
    assert.match(await name.ariaSnapshot(), /textbox "Projektname"/);
    assert.equal(
      await name.evaluate((el) =>
        el
          .getAttribute("aria-describedby")
          .split(" ")
          .some(
            (id) =>
              document.getElementById(id)?.textContent ===
              "Bitte einen Wert eingeben.",
          ),
      ),
      true,
    );
    await name.fill("Musik im Herbst");
    assert.notEqual(await name.getAttribute("aria-invalid"), "true");
    assert.match(await name.ariaSnapshot(), /textbox "Projektname"/);
    const row = page.locator('[data-format="0"]'),
      top = page.locator('#setupSafeFields [data-format-key="top"]');
    await top.fill("1900");
    assert.match(
      await page.locator("#setupSafeFeedback").textContent(),
      /kleiner als die Höhe/,
    );
    assert.equal(await top.getAttribute("aria-invalid"), "true");
    assert.equal(
      await page.evaluate(() => JSON.stringify(p)),
      snapshot,
      "invalid setup never changes the document",
    );
    await top.fill("200");
    assert.equal(await page.locator("#setupSafeFeedback").textContent(), "");
    assert.notEqual(await top.getAttribute("aria-invalid"), "true");
    await page.locator('[data-project-mode="carousel"]').click();
    await page.locator("#cn").fill("21");
    await page.locator("#createProject").click();
    assert.match(
      await page.locator("#carouselCountFeedback").textContent(),
      /1 bis 20/,
    );
    assert.equal(
      await page.locator("#cn").getAttribute("aria-invalid"),
      "true",
    );
    await page.locator("#cn").fill("1");
    await page.locator("#cl").fill("1000");
    assert.match(
      await page.locator("#setupSafeFeedback").textContent(),
      /kleiner als die Breite/,
    );
    await page.locator("#cl").fill("100");
    assert.equal(await page.locator("#setupSafeFeedback").textContent(), "");
    await page.locator("#createProject").click();
    await page.waitForFunction(() => p.carousel && !busy);
    await page.evaluate(async () => {
      carouselObject("text", {
        id: "fields-text",
        x: 100,
        y: 220,
        w: 700,
        h: 500,
        text: "Musik im Herbst",
        size: 70,
      });
      await prepareLogo(p.boards[0]);
      await carouselWaitForPaint();
      await autosave();
    });
    const artwork = () =>
      page.evaluate(async () => {
        const b = p.boards[0],
          c = makeCanvas(b.w, b.h);
        await paint(exportContext(c), b, 1, { transparent: false });
        const state = {
          document: JSON.stringify(p),
          revision,
          undo: history.length,
          pixels: c.toDataURL(),
        };
        c.width = c.height = 1;
        return state;
      });
    const before = await artwork();
    await page.locator("#settings").click();
    await page.locator("#settings-tab-fonts").click();
    const size = page.locator('[data-default-text-size="title"]'),
      previous = await page.evaluate(() => studioPreferences.textSizes.title);
    await size.fill("6000");
    await size.press("Tab");
    assert.equal(
      await size.inputValue(),
      "6000",
      "invalid draft stays visible so it can be corrected",
    );
    assert.equal(await size.getAttribute("aria-invalid"), "true");
    assert.equal(
      await page.evaluate(() => studioPreferences.textSizes.title),
      previous,
      "invalid default is never persisted",
    );
    assert.match(
      await page.locator(".studio-field-feedback").textContent(),
      /zwischen 1 und 5000/,
    );
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => studioSetTheme(t), theme);
      await size.focus();
      await size.evaluate((el) =>
        Promise.allSettled(
          el.getAnimations().map((animation) => animation.finished),
        ),
      );
      await page.screenshot({ path: artifact(`material-fields-${theme}.png`) });
      const state = await size.evaluate((el) => {
        const s = getComputedStyle(el),
          hex = document.createElement("span");
        hex.style.color = "var(--md-sys-color-error)";
        el.parentElement.append(hex);
        const error = getComputedStyle(hex).color;
        hex.remove();
        return { border: s.borderTopColor, error, focus: s.boxShadow };
      });
      assert.equal(state.border, state.error);
      assert.notEqual(state.focus, "none");
    }
    await size.fill(String(previous));
    await size.press("Tab");
    assert.notEqual(await size.getAttribute("aria-invalid"), "true");
    assert.equal(await page.locator(".studio-field-feedback").count(), 0);
    await size.fill(String(previous + 0.5));
    await size.press("Tab");
    assert.equal(
      await page.evaluate(() => studioPreferences.textSizes.title),
      previous + 0.5,
      "valid fractional font defaults remain supported",
    );
    await size.fill(String(previous));
    await size.press("Tab");
    await page.locator("#settings-tab-guides").click();
    const columns = page.locator('[data-designer-grid="columns"]');
    await columns.fill("2.5");
    await columns.press("Tab");
    assert.equal(await columns.getAttribute("aria-invalid"), "true");
    await columns.fill("6");
    await columns.press("Tab");
    assert.notEqual(await columns.getAttribute("aria-invalid"), "true");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(
      await columns.evaluate((el) =>
        getComputedStyle(el)
          .transitionDuration.split(",")
          .every((s) => parseFloat(s) === 0),
      ),
      true,
    );
    await page.locator("#closeSettings").click();
    assert.deepEqual(
      await artwork(),
      before,
      "UI states and invalid preference drafts preserve document/history/export pixels",
    );
    await page.locator("#save").click();
    await page
      .locator(".save-project-details")
      .evaluate((el) => (el.open = true));
    await page.locator("#saveDate").fill("");
    await page.locator("#saveDate").press("Tab");
    assert.notEqual(
      await page.locator("#saveDate").getAttribute("aria-invalid"),
      "true",
      "concert date stays optional",
    );
    const saveDate = page.locator("#saveDate");
    const calendar = page.locator("#saveDateCalendar");
    const dateToggle = page.locator("#saveDialog .studio-calendar-toggle");
    await saveDate.fill("31.01.2028");
    await dateToggle.press("Enter");
    assert.equal(await dateToggle.getAttribute("aria-expanded"), "true");
    assert.equal(
      await calendar.locator('[aria-selected="true"] button').textContent(),
      "31",
    );
    await page.keyboard.press("PageDown");
    assert.equal(
      await calendar.locator("strong").textContent(),
      "Februar 2028",
    );
    assert.equal(
      await calendar.evaluate(
        (el) =>
          el.contains(document.activeElement) &&
          document.activeElement.textContent,
      ),
      "29",
    );
    await page.keyboard.press("Escape");
    assert(await page.locator("#saveDialog").isVisible());
    assert.equal(await calendar.isVisible(), false);
    assert(await dateToggle.evaluate((el) => el === document.activeElement));
    assert.equal(await saveDate.inputValue(), "31.01.2028");
    await dateToggle.press("Enter");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("Enter");
    assert.equal(await saveDate.inputValue(), "29.02.2028");
    assert.equal(await page.evaluate(() => p.meta.dateSource), "manual");
    assert(await dateToggle.evaluate((el) => el === document.activeElement));
    await dateToggle.press("Enter");
    await calendar.getByRole("button", { name: "Datum entfernen" }).click();
    assert.equal(await saveDate.inputValue(), "");
    assert.notEqual(await saveDate.getAttribute("aria-invalid"), "true");
    await saveDate.fill("31.02.2028");
    await dateToggle.press("Enter");
    assert.equal(await calendar.locator('[aria-selected="true"]').count(), 0);
    await calendar.getByRole("button", { name: "Abbrechen" }).click();
    assert.equal(await saveDate.inputValue(), "31.02.2028");
    assert.equal(await saveDate.getAttribute("aria-invalid"), "true");
    await saveDate.fill("");
    await page.locator("#closeSave").click();
    const beforeLibraryError = await artwork();
    await page.locator("#settings").click();
    await page.locator("#settings-tab-templates").click();
    await page.waitForFunction(
      () =>
        document.querySelector("#templateLibraryList").children.length > 0 &&
        !document.querySelector("#templateLibraryStatus").textContent,
    );
    await page.locator("#templateImportFile").setInputFiles({
      name: "Kaputte-Vorlage.mkw",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("not a project"),
    });
    await page.waitForFunction(
      () =>
        document
          .querySelector("#templateLibraryStatus")
          .classList.contains("is-error") &&
        !document.querySelector("#settingsTemplateImport").disabled,
    );
    assert.equal(
      await page.locator("#templateLibraryStatus").getAttribute("role"),
      "alert",
    );
    await page.locator("#settings-tab-general").click();
    await page.locator("#settings-tab-templates").click();
    await page.waitForFunction(
      () =>
        !document.querySelector("#templateLibraryStatus").textContent &&
        document.querySelector("#templateLibraryList").children.length > 0,
    );
    assert.equal(
      await page.locator("#templateLibraryStatus").getAttribute("role"),
      "status",
    );
    assert.equal(
      await page
        .locator("#templateLibraryStatus")
        .evaluate((el) => el.classList.contains("is-error")),
      false,
      "a successful reload clears the previous import error",
    );
    await page.locator("#closeSettings").click();
    assert.deepEqual(
      await artwork(),
      beforeLibraryError,
      "invalid template import and recovery preserve the current project",
    );
    // Native form submission must identify the first invalid field and preserve existing help IDs.
    await page.evaluate(() => {
      const dialog = document.createElement("dialog");
      dialog.id = "fieldTestDialog";
      dialog.innerHTML =
        '<form><label>Projekt<input id="fieldTestName" required aria-describedby="fieldTestHint"></label><small id="fieldTestHint">Bleibt erhalten</small><label>Kürzel<input required></label><button>Test</button></form>';
      document.body.append(dialog);
      dialog.showModal();
    });
    await page.locator("#fieldTestDialog button").click();
    await page
      .waitForFunction(
        () => document.activeElement.id === "fieldTestName",
        null,
        { timeout: 5000 },
      )
      .catch(async (error) => {
        console.error(
          await page.evaluate(() => ({
            active: document.activeElement.outerHTML,
            fields: [
              ...document.querySelectorAll("#fieldTestDialog input"),
            ].map((el) => ({
              value: el.value,
              invalid: el.getAttribute("aria-invalid"),
              error: el.dataset.fieldError,
              type: el.type,
            })),
            dialogs: [...document.querySelectorAll("dialog[open]")].map(
              (el) => el.id,
            ),
          })),
        );
        throw error;
      });
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "fieldTestName",
    );
    assert.match(
      await page.locator("#fieldTestName").getAttribute("aria-describedby"),
      /^fieldTestHint studioFieldFeedback/,
    );
    await page.locator("#fieldTestName").fill("Neues Projekt");
    assert.equal(
      await page.locator("#fieldTestName").getAttribute("aria-describedby"),
      "fieldTestHint",
    );
    await page.evaluate(() =>
      document.querySelector("#fieldTestDialog").close(),
    );
    await checkSidebarFields(browser, errors);
    assert.deepEqual(errors, []);
    console.log(
      "Material fields: setup, bounds/recovery, settings isolation, native forms, accessible feedback, themes and unchanged artwork verified.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
