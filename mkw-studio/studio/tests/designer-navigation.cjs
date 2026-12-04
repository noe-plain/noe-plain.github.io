const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { execFileSync } = require("node:child_process"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1400, height: 950 },
      }),
      errors = [];
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await page.goto(process.env.STUDIO_URL);
    async function enter(selector) {
      const button = page.locator(selector);
      await button.waitFor();
      await button.focus();
      await page.keyboard.press("Enter");
    }
    const setImage = async (selector, name, rgb) => {
      const bytes = await page.evaluate((color) => {
        const canvas = document.createElement("canvas");
        canvas.width = 220;
        canvas.height = 300;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 220, 300);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(28, 45, 110, 70);
        return canvas.toDataURL("image/png").split(",")[1];
      }, rgb);
      // Playwright supplies the chosen file in place of the operating-system picker.
      await page.locator(selector).setInputFiles({
        name,
        mimeType: "image/png",
        buffer: Buffer.from(bytes, "base64"),
      });
    };
    await page.locator("#startTemplates:enabled").waitFor();
    await enter("#startTemplates");
    await enter('[data-template-id="mkw-konzertauftakt"]');
    await page
      .locator("#templateProjectName:enabled")
      .waitFor({ state: "visible" });
    await page.locator("#templateProjectName").focus();
    await page.keyboard.type("Konzertpost mit Tastatur");
    assert.match(
      await page.locator("#templateProjectName").inputValue(),
      /Konzertpost/,
    );
    await setImage(
      '[data-template-upload][data-channel="image"]',
      "Startfoto.png",
      "#294c73",
    );
    await page.locator("#templateCreate:enabled").waitFor();
    await enter("#templateCreate");
    await page
      .waitForFunction(
        () =>
          !!p.carousel && !busy && !document.querySelector("#startDialog").open,
        null,
        { timeout: 6500 },
      )
      .catch(async (error) => {
        console.error(
          await page.evaluate(() => ({
            template: document.querySelector("#templateStatus")?.textContent,
            dialogs: [...document.querySelectorAll("dialog[open]")].map(
              (e) => e.id,
            ),
            busy,
            focus: document.activeElement?.id,
            hasProject: Boolean(p.carousel),
          })),
        );
        throw error;
      });
    const trigger = page.getByRole("button", {
      name: "Seiten und Ebenen",
      exact: true,
    });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("region", { name: "Seiten & Ebenen" }).waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const audit = await page.evaluate(async () => {
      const result = await axe.run("#designerNavigation", {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return result.violations.map((violation) => [
        violation.id,
        violation.nodes.map((node) => node.target),
      ]);
    });
    assert.deepEqual(audit, []);
    await page.screenshot({ path: artifact("designer-seiten-und-ebenen.png") });
    assert(
      await page
        .locator("#designerNavPage")
        .evaluate((el) => el === document.activeElement),
    );
    const before = await page.evaluate(() => ({
      rev: revision,
      undo: history.length,
    }));
    await page.keyboard.press("Tab");
    assert(
      await page
        .locator("#designerNavLayer")
        .evaluate((el) => el === document.activeElement),
    );
    const choices = await page
      .locator("#designerNavLayer option")
      .allTextContents();
    const imageIndex = choices.findIndex(
      (label) => label.includes("Bildwinkel") && !label.includes("gesperrt"),
    );
    const actualImageIndex =
      imageIndex > 0
        ? imageIndex
        : choices.findIndex(
            (label) =>
              label.includes("Bildrahmen") && !label.includes("gesperrt"),
          );
    const textIndex = choices.findIndex(
      (label) => label.includes(", Text,") && !label.includes("gesperrt"),
    );
    assert(actualImageIndex > 0 && textIndex > 0, choices.join(" | "));
    async function choose(index) {
      const picker = page.locator("#designerNavLayer");
      await picker.focus();
      await page.keyboard.press("Home");
      for (let i = 0; i < index; i++) await page.keyboard.press("ArrowDown");
      assert.equal(await picker.evaluate((el) => el.selectedIndex), index);
      assert.match(
        await page.locator("#designerNavStatus").textContent(),
        /Ausgewählt/,
      );
    }
    await choose(textIndex);
    assert.deepEqual(
      await page.evaluate(() => ({ rev: revision, undo: history.length })),
      before,
    );
    await enter("#designerNavEdit");
    const content = page.getByRole("textbox", {
      name: /Textinhalt.*Designer-Text eingeben/,
    });
    assert(await content.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText("FR 4. DEZEMBER\nNACHTKONZERT\n19.30 UHR");
    await page.keyboard.press("Tab");
    assert(
      await page.evaluate(() =>
        carouselSelected()[0].text.includes("NACHTKONZERT"),
      ),
    );
    await trigger.focus();
    await page.keyboard.press("Enter");
    await choose(actualImageIndex);
    assert.match(
      await page.locator("#designerNavEdit").textContent(),
      /Bild ersetzen/,
    );
    const chooser = page.waitForEvent("filechooser", { timeout: 12000 });
    await enter("#designerNavEdit");
    await chooser;
    await setImage("#carouselFile", "Ersatzfoto.png", "#875627");
    await waitForProjectReady(page);
    assert(
      await page.evaluate(() => {
        const o = carouselSelected()[0];
        return (
          p.images.find((a) => a.id === o.imageId)?.name === "Ersatzfoto.png"
        );
      }),
    );
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    assert(await trigger.evaluate((el) => el === document.activeElement));
    await enter("#carouselExport");
    await page.getByRole("dialog", { name: "Export" }).waitFor();
    await enter('button[data-export-format="png"]');
    const download = page.waitForEvent("download", { timeout: 12000 });
    await enter("#zip");
    const file = await download;
    const output = artifact("keyboard-concertpost.zip");
    await file.saveAs(output);
    assert(fs.statSync(output).size > 2000);
    const entries = execFileSync("python3", [
      "-c",
      "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.namelist()); assert any(z.read(n).startswith(bytes.fromhex('89504E47')) for n in z.namelist())",
      output,
    ]);
    assert.match(entries.toString(), /\.png/);
    await enter("#closeExport");
    // A multi-page project also works through the native controls; use the
    // existing model command to set up the second page after the export.
    await page.evaluate(() => MKWSpreadUI.addSpread());
    await trigger.focus();
    await page.keyboard.press("Enter");
    const picker = page.locator("#designerNavPage");
    assert.equal(await picker.locator("option").count(), 2);
    await page.keyboard.press("Home");
    const first = await page
      .locator("#designerNavLayer option")
      .allTextContents();
    await page.keyboard.press("End");
    assert.equal(await page.evaluate(() => carouselUI.slide), 1);
    assert.notDeepEqual(
      await page.locator("#designerNavLayer option").allTextContents(),
      first,
    );
    await page.keyboard.press("Escape");
    assert(await trigger.evaluate((el) => el === document.activeElement));
    assert.deepEqual(errors, []);
    console.log(
      "PASS keyboard from concert template through named layer selection, text edit, photograph replacement, focus return and real PNG ZIP",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
