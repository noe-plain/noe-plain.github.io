const assert = require("node:assert/strict");
const { launch, waitForProjectReady, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1050 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    const field = (selector) => page.locator(selector);
    const caption = (selector) =>
      field(selector).evaluate((el) => {
        const label = el.labels[0],
          host = el.closest(".studio-floating-field"),
          caption = host?.querySelector(".studio-floating-caption");
        if (label && caption) {
          const { transform, transitionDuration, color } =
            getComputedStyle(caption);
          const matrix = new DOMMatrixReadOnly(
            transform === "none" ? "" : transform,
          );
          return {
            floated: matrix.a < 0.9,
            text: caption.textContent.trim(),
            label: label.tagName,
            color,
            transitionDuration,
            width: el.getBoundingClientRect().width,
            height: el.getBoundingClientRect().height,
          };
        }
        throw Error("No native label or floating caption for " + el.outerHTML);
      });

    await field("#startDesigner").click();
    const name = field("#setupCode");
    await name.fill("");
    await name.blur();
    const empty = await caption("#setupCode");
    assert.equal(empty.text, "Kürzel");
    assert.equal(empty.label, "LABEL");
    assert.equal(empty.floated, false);
    await name.focus();
    assert.equal((await caption("#setupCode")).floated, true);
    await name.fill("E2");
    await name.blur();
    const filled = await caption("#setupCode");
    assert.equal(filled.floated, true);
    assert.equal(filled.width, empty.width);
    assert.equal(filled.height, empty.height);
    assert.equal(await name.getAttribute("placeholder"), "E2");
    assert.equal(filled.transitionDuration, "0s");
    await field("#setupName").fill("Konzertprobe");
    const zero = field("#cl");
    await zero.evaluate((el) => {
      el.value = "0";
    });
    assert.equal(
      (await caption("#cl")).floated,
      true,
      "programmatic zero is not empty",
    );
    assert.equal(await zero.getAttribute("type"), "text");
    assert.equal(await zero.getAttribute("data-arithmetic"), "");
    await zero.fill("12−12");
    await zero.press("Tab");
    assert.equal(await zero.inputValue(), "0");
    assert.equal((await caption("#cl")).floated, true);
    assert.equal((await caption("#cn")).text, "Anzahl Slides");

    await field("#createProject").click();
    await waitForProjectReady(page);
    await field("#save").click();
    assert.equal((await caption("#saveName")).text, "Dateiname");
    assert.equal((await caption("#saveDate")).text, "Konzertdatum");
    await field("#closeSave").click();
    await field("#settings").click();
    await field("#settingsSearch").blur();
    assert.equal((await caption("#settingsSearch")).floated, false);
    await field("#settingsSearch").fill("Schrift");
    assert.equal((await caption("#settingsSearch")).floated, true);
    await field("#settingsSearchClear").click();
    await field("#closeSettings").click();

    await page.evaluate(() => {
      const form = document.createElement("dialog");
      form.id = "floatingProbe";
      form.innerHTML = `<label>Notiz<textarea rows="3"></textarea></label>
        <label for="floatDate">Datum</label><input id="floatDate" type="date">
        <label>Auswahl<select><option value="">Bitte wählen</option><option value="test">Vorgabe</option></select></label>
        <label>Zahl <span><input type="number" min="0" max="100" value="0"><span>%</span></span></label>
        <label>Fix<input type="text" value="Plan" readonly></label>
        <label>Aus<input type="text" disabled></label>
        <label>Farbe<input type="color"></label>
        <label>Ebene<input class="layer-name-editor" aria-label="Ebene umbenennen"></label>`;
      document.body.append(form);
      form.showModal();
    });
    const prefix = "#floatingProbe ";
    const notes = field(prefix + "textarea");
    await notes.blur();
    assert.equal((await caption(prefix + "textarea")).floated, false);
    await notes.fill("Erste Zeile\nZweite Zeile");
    await notes.blur();
    assert.equal((await caption(prefix + "textarea")).floated, true);
    assert.equal(
      (await caption("#floatDate")).floated,
      true,
      "date segments leave the label room",
    );
    const select = field(prefix + "select");
    assert.equal(await select.inputValue(), "");
    const emptySelect = await caption(prefix + "select");
    assert.equal(emptySelect.floated, true, "empty selects stay floated");
    assert.equal(emptySelect.text, "Auswahl");
    assert.equal(
      await select.evaluate((el) => getComputedStyle(el).color),
      await select.evaluate((el) => getComputedStyle(el.options[0]).color),
      "a named empty option remains visible",
    );
    await select.focus();
    assert.equal((await caption(prefix + "select")).floated, true);
    await select.selectOption("test");
    await select.blur();
    assert.equal((await caption(prefix + "select")).floated, true);
    await select.selectOption("");
    await select.evaluate((el) => (el.disabled = true));
    assert.equal((await caption(prefix + "select")).floated, true);
    const num = field(prefix + '[type="number"]');
    assert.equal((await caption(prefix + '[type="number"]')).floated, true);
    await num.fill("101");
    await num.blur();
    assert.equal(await num.evaluate((el) => el.validity.rangeOverflow), true);
    assert.equal((await caption(prefix + '[type="number"]')).floated, true);
    assert.equal((await caption(prefix + "[readonly]")).floated, true);
    assert.equal((await caption(prefix + "input[disabled]")).floated, false);
    assert.equal(
      await field(
        prefix +
          'input:is([type="color"],.layer-name-editor).studio-floating-control',
      ).count(),
      0,
    );
    await page.evaluate(() => {
      const draft = document.createElement("input");
      draft.id = "floatingFocusedDraft";
      draft.setAttribute("aria-label", "Entwurf");
      draft.value = "Noch in Bearbeitung";
      document.querySelector("#floatingProbe").prepend(draft);
      draft.focus();
    });
    const draft = field("#floatingFocusedDraft");
    assert(await draft.evaluate((el) => el === document.activeElement));
    assert.equal(await draft.evaluate((el) => el.labels.length), 0);
    assert.equal(await draft.inputValue(), "Noch in Bearbeitung");
    await draft.blur();
    assert.equal((await caption("#floatingFocusedDraft")).text, "Entwurf");
    const light = (await caption(prefix + "input[disabled]")).color;
    await page.evaluate(() => studioSetTheme("dark"));
    assert.notEqual((await caption(prefix + "input[disabled]")).color, light);
    await page.screenshot({ path: artifact("floating-labels-dark.png") });
    assert.deepEqual(errors, []);
    console.log(
      "PASS native floating labels in setup, save, settings and dynamic controls, including zero, invalid, readonly, disabled and reduced motion",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
