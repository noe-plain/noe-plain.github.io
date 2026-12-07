const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 900, height: 620 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Material 3 – Seitenaktionen");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.locator("#spreadNewRow").click();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const row = page.locator(".pages-board-menu").first();
    const thumbs = page.locator(".pages-thumb-menu").first();
    const state = () =>
      page.evaluate(() => {
        const { zoom, scrollX, scrollY, ...artwork } = p.carousel;
        return {
          doc: JSON.stringify(artwork),
          revision,
          history: history.length,
        };
      });
    const baseline = await state();
    const inspect = async (id, fields) => {
      const dialog = page.locator(id);
      await dialog.waitFor();
      await dialog.locator(".studio-floating-control").first().waitFor();
      await page.mouse.move(1, 1);
      return dialog.evaluate((element, selector) => {
        const style = (field) => {
          const s = getComputedStyle(field);
          return [
            s.borderTopWidth,
            s.borderTopLeftRadius,
            s.borderTopColor,
            s.color,
            s.backgroundColor,
            s.fontSize,
            field.getBoundingClientRect().height,
          ];
        };
        const r = element.getBoundingClientRect();
        document.activeElement.blur();
        return {
          shell: [
            getComputedStyle(element).borderRadius,
            getComputedStyle(element).backgroundColor,
          ],
          fields: [...element.querySelectorAll(selector)].map(style),
          fits:
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            r.width <= innerWidth &&
            element.scrollWidth <= element.clientWidth + 1,
          labelled: !!document.getElementById(
            element.getAttribute("aria-labelledby"),
          ),
        };
      }, fields);
    };
    const rowAction = async (action) => {
      await row.click();
      await page.locator(`[data-active-row-action=${action}]`).click();
    };
    const close = async (id) => {
      await page.keyboard.press("Escape");
      await page.locator(id).waitFor({ state: "detached" });
    };
    const errorState = async (selector, draft) => {
      const field = page.locator(selector);
      await field.fill(draft);
      await field.evaluate((f) => f.focus());
      assert(
        await field.evaluate((f) => {
          const s = getComputedStyle(f);
          const ids = (f.getAttribute("aria-describedby") || "").split(" ");
          return (
            f.getAttribute("aria-invalid") === "true" &&
            ids.some((id) => document.getElementById(id)?.textContent.trim()) &&
            s.boxShadow.includes(s.borderTopColor)
          );
        }),
        `${selector}: invalid draft has a visible and associated focused error`,
      );
    };
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => studioSetTheme(value), theme);
      await rowAction("rename");
      const rename = await inspect(
        "#artboardRenameDialog",
        "#artboardNameInput",
      );
      const name = page.locator("#artboardNameInput");
      await name.fill(" ");
      await name.press("Enter");
      assert.equal(await name.getAttribute("aria-invalid"), "true");
      await close("#artboardRenameDialog");

      await rowAction("format");
      const format = await inspect(
        "#spreadRowFormatDialog",
        "select, [data-row-format]",
      );
      await errorState("[data-row-format=w]", "12");
      await page.locator("[data-row-format=w]").fill("1080");
      assert.notEqual(
        await page.locator("[data-row-format=w]").getAttribute("aria-invalid"),
        "true",
      );
      await close("#spreadRowFormatDialog");

      await rowAction("edit");
      const edit = await inspect(
        "#spreadEditDialog",
        "[data-bogen=count], [data-bogen=x], [data-bogen=y]",
      );
      await errorState("[data-bogen=count]", "21");
      await page.locator("[data-bogen=count]").fill("2");
      assert.notEqual(
        await page.locator("[data-bogen=count]").getAttribute("aria-invalid"),
        "true",
      );
      await page.locator("#spreadUniform").check();
      const expanded = await inspect("#spreadEditDialog", "[data-bogen]");
      await page.locator("[data-bogen-cancel]").scrollIntoViewIfNeeded();
      assert(await page.locator("[data-bogen-cancel]").isVisible());
      await close("#spreadEditDialog");

      await page.locator(".pages-thumb").first().click();
      await thumbs.click();
      await page
        .getByRole("menuitem", { name: "Verschieben nach …", exact: true })
        .click();
      const move = await inspect("#movePagesDialog", "select:not(:disabled)");
      await close("#movePagesDialog");

      const shapes = [
        ...rename.fields,
        ...format.fields,
        ...edit.fields,
        ...expanded.fields,
        ...move.fields,
      ];
      assert(shapes.length >= 18);
      assert.deepEqual(shapes[0].slice(0, 2), ["1px", "8px"]);
      for (const fields of shapes) assert.deepEqual(fields, shapes[0], theme);
      for (const dlg of [rename, format, edit, expanded, move]) {
        assert(dlg.fits && dlg.labelled, theme);
        assert.deepEqual(dlg.shell, rename.shell);
      }
      await rowAction("delete");
      assert.equal(
        await page
          .locator("#spreadDeleteDialog [data-choice=cancel]")
          .evaluate((el) => el === document.activeElement),
        true,
      );
      assert.deepEqual(
        await page.evaluate(async () =>
          (await axe.run("#spreadDeleteDialog")).violations.map((v) => [
            v.id,
            v.nodes.map((n) => [n.target, n.failureSummary]),
          ]),
        ),
        [],
      );
      await close("#spreadDeleteDialog");
      assert.deepEqual(await state(), baseline);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS shared page dialog fields and states in light/dark, short viewport, and Escape with unchanged project",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
