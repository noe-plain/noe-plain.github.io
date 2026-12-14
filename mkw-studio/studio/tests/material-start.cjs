const assert = require("node:assert/strict");
const { launch, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1450, height: 1000 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // This suite builds its own empty-library/start-image fixture.
    await page.route("**/MKW-Studio.mkwsetup?*", (route) =>
      route.fulfill({ status: 404 }),
    );
    await page.goto(process.env.STUDIO_URL);
    await page.waitForFunction(
      () => !document.querySelector("#startCampaignPreview").disabled,
    );
    assert.match(
      await page.locator("#startDesigner").textContent(),
      /Karussell mit 20 Slides/,
    );
    assert.match(
      await page.locator("#startCampaignPreview").textContent(),
      /Future Demand.*im selben Design und in verschiedenen Formaten/,
    );
    const routes = [
      { title: "Bilder für Future Demand", mode: "preview" },
      { title: "Social-Media-Posts gestalten", mode: "carousel" },
    ];
    for (const viewport of [
      { width: 820, height: 560 },
      { width: 761, height: 520 },
    ]) {
      await page.setViewportSize(viewport);
      if (viewport.width === 761)
        await page.screenshot({
          path: artifact("Startscreen-Future-Demand-und-Designer.png"),
          animations: "disabled",
        });
      const access = await page.locator("#startDialog").evaluate((dialog) => {
        const bounds = dialog.getBoundingClientRect();
        return [
          "#startCampaignPreview",
          "#startDesigner",
          "#startTemplates",
          "#startOpen",
          "#startHelp",
        ].map((selector) => {
          const action = dialog.querySelector(selector);
          const box = action.getBoundingClientRect();
          return [
            selector,
            box.width > 0 &&
              box.height > 0 &&
              box.top >= bounds.top &&
              box.bottom <= bounds.bottom &&
              box.left >= bounds.left &&
              box.right <= bounds.right,
          ];
        });
      });
      assert(
        access.every(([, visible]) => visible),
        JSON.stringify({ viewport, access }),
      );
      for (const route of routes) {
        const card = page.getByRole("button", {
          name: new RegExp(route.title),
        });
        assert(await card.isVisible(), route.title);
        assert.equal(await card.locator("strong").textContent(), route.title);
        await card.press("Enter");
        assert.equal(
          await page
            .locator(`[data-project-mode="${route.mode}"]`)
            .getAttribute("aria-pressed"),
          "true",
        );
        await page.locator("#cancelSetup").click();
      }
    }
    await page.screenshot({ path: artifact("mkw-start-short-window.png") });
    await page.setViewportSize({ width: 1450, height: 1000 });
    const brand = page.getByRole("link", {
      name: "MKW Studio – zur Tool-Übersicht",
    });
    assert.equal(await brand.getAttribute("href"), "../");
    assert(await page.getByText("Dein kreativer Arbeitsplatz").isVisible());
    assert(
      await page.locator("#startDialog").evaluate((dialog) => {
        const rect = dialog.getBoundingClientRect();
        return (
          rect.x === 0 &&
          rect.y === 0 &&
          rect.width === innerWidth &&
          rect.height === innerHeight &&
          getComputedStyle(dialog).backgroundImage.startsWith("linear-gradient")
        );
      }),
      "The image-free home fills the window like the tools hub",
    );
    const startBackground = () =>
      page
        .locator("#startDialog")
        .evaluate((el) => getComputedStyle(el, "::backdrop").backgroundColor);
    const originalBackground = await startBackground();
    await page.evaluate(() => studioSetPrimaryColour("#6f3e91"));
    assert.notEqual(
      await startBackground(),
      originalBackground,
      "default start background follows the chosen main colour",
    );
    await page.evaluate(() => studioSetPrimaryColour("#315bcc"));
    const before = await page.evaluate(() => ({
      document: JSON.stringify({ ...p, projectId: undefined }),
      revision,
      undo: history.length,
    }));
    await page.locator("#startSettings").click();
    assert(await page.locator("#settingsDialog").isVisible());
    assert(await page.locator("#startDialog").evaluate((el) => el.open));
    await page.keyboard.press("Escape");
    assert(
      await page
        .locator("#startSettings")
        .evaluate((el) => el === document.activeElement),
    );
    const shortcut = page.locator("#startBackgroundShortcut"),
      frame = page.locator(".settings-start-background-preview"),
      wide = page.locator('[data-start-preview="wide"]'),
      narrow = page.locator('[data-start-preview="narrow"]'),
      current = page.locator('[data-start-preview="current"]'),
      preview = page.locator("#startBackgroundPreview");
    assert.equal(await shortcut.textContent(), "Startbild wählen");
    await shortcut.focus();
    await page.keyboard.press("Enter");
    assert(await page.locator("#settings-panel-general").isVisible());
    assert(
      await page
        .locator("#chooseStartBackground")
        .evaluate((el) => el === document.activeElement),
      "startbild shortcut focuses the actual chooser without a pointer",
    );
    assert(await page.locator("#startBackgroundDefault").isVisible());
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 3000;
      c.height = 1500;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#e7b054";
      ctx.fillRect(0, 0, c.width, c.height);
      for (let y = 0; y < c.height; y += 100)
        for (let x = 0; x < c.width; x += 100) {
          ctx.fillStyle = (x + y) % 200 ? "#ffffff" : "#111111";
          ctx.fillRect(x, y, 100, 100);
        }
      return c.toDataURL().split(",")[1];
    });
    await page.locator("#startBackgroundFile").setInputFiles({
      name: "Start.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    await page.waitForFunction(
      () =>
        document.querySelector("#startBackgroundStatus").textContent ===
        "Startbild gespeichert.",
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#startBackgroundPreview").naturalWidth === 2560,
    );
    assert.equal(
      await page
        .locator("#startBackgroundPreview")
        .evaluate((el) => el.naturalHeight),
      1280,
    );
    assert.equal(await frame.getAttribute("data-preview-mode"), "current");
    assert.equal(
      await preview.evaluate((el) => getComputedStyle(el).objectFit),
      "cover",
    );
    assert.match(
      await page.locator("#startBackgroundCaption").textContent(),
      /Ausschnitt des Startbilds.*2560 × 1280 px/,
    );
    const checkPreviewSize = async () => {
      await page.waitForFunction(() => {
        const preview = document
          .querySelector(".settings-start-background-preview")
          .getBoundingClientRect();
        const image = document
          .querySelector(".start-home-image")
          .getBoundingClientRect();
        return (
          preview.width > 0 &&
          image.width > 0 &&
          Math.abs(
            preview.width / preview.height - image.width / image.height,
          ) < 0.03
        );
      });
    };
    await checkPreviewSize();
    await wide.focus();
    await page.keyboard.press("Space");
    assert.equal(await frame.getAttribute("data-preview-mode"), "wide");
    assert.equal(await wide.getAttribute("aria-pressed"), "true");
    assert(await page.locator("#startFocusImage").isVisible());
    assert.equal(
      await page.locator("#startFocus details, #startFocus summary").count(),
      0,
    );
    await current.click();
    await page.setViewportSize({ width: 360, height: 760 });
    await checkPreviewSize();
    assert(
      await frame.evaluate(
        (el) => el.getBoundingClientRect().right <= window.innerWidth,
      ),
      "portrait preview stays within the narrow window",
    );
    await frame.screenshot({
      path: artifact("start-image-preview-portrait.png"),
    });
    await page.setViewportSize({ width: 1450, height: 1000 });
    await checkPreviewSize();
    const focus = page.locator("#startFocus");
    assert(await focus.isVisible());
    const map = page.locator("#startFocusImage");
    await map.scrollIntoViewIfNeeded();
    const mapBounds = await map.boundingBox();
    await page.mouse.move(
      mapBounds.x + mapBounds.width * 0.48,
      mapBounds.y + mapBounds.height * 0.32,
    );
    await page.mouse.down();
    await page.mouse.move(
      mapBounds.x + mapBounds.width * 0.88,
      mapBounds.y + mapBounds.height * 0.22,
    );
    await page.mouse.up();
    assert.equal(await page.locator("#startFocusX").inputValue(), "88");
    assert.equal(await page.locator("#startFocusY").inputValue(), "22");
    await page.locator("#startFocusY").focus();
    await page.keyboard.press("ArrowRight");
    await page.evaluate(() => MKWStartScreen.settled());
    assert.deepEqual(
      await page.evaluate(() => MKWSetupStore.backgroundFocus()),
      { x: 88, y: 23 },
    );
    const focusPosition = async (node) =>
      (await node.evaluate((el) => getComputedStyle(el).objectPosition))
        .split(" ")
        .map(parseFloat);
    await wide.click();
    const widePosition = await focusPosition(preview);
    await narrow.click();
    const narrowPosition = await focusPosition(preview);
    assert(widePosition[0] > 80 && widePosition[1] === 50);
    assert(narrowPosition[0] === 50 && narrowPosition[1] < 25);
    await current.click();
    await page
      .locator(".settings-start-background")
      .screenshot({
        path: artifact("settings-start-focus-open.png"),
        animations: "disabled",
      });
    await page.addScriptTag({ content: require("axe-core").source });
    assert.deepEqual(
      await page.evaluate(async () =>
        (await axe.run("#startFocus")).violations.map((v) => v.id),
      ),
      [],
    );
    const portable = await page.evaluate(async () => {
      const s = await MKWSetupSession.capture();
      const blob = await MKWProjectFile.encodeDocument(s, {
        assetCollections: ["fonts", "logos", "backgrounds"],
      });
      return MKWSetupModel.validate(await MKWProjectFile.decode(blob));
    });
    assert.equal(portable.backgrounds.length, 1);
    assert.equal(portable.backgrounds[0].id, "start-background");
    assert.deepEqual(portable.backgrounds[0].focus, { x: 88, y: 23 });
    await page.locator("#startFocusReset").click();
    await page.evaluate(() => MKWStartScreen.settled());
    assert.deepEqual(
      await page.evaluate(() => MKWSetupStore.backgroundFocus()),
      { x: 50, y: 50 },
    );
    await page.evaluate(async ({ backgrounds }) => {
      await MKWStartScreen.replace(backgrounds);
      await MKWStartScreen.refresh(true);
    }, portable);
    assert.equal(await page.locator("#startFocusX").inputValue(), "88");
    await page.keyboard.press("Escape");
    await page.reload();
    await page.waitForFunction(() =>
      document
        .querySelector("#startDialog")
        .classList.contains("has-start-image"),
    );
    assert.equal(
      await page
        .locator(".start-home-image")
        .evaluate(
          (el) => getComputedStyle(el).backgroundPosition.split(",")[0],
        ),
      "100% 50%",
    );
    await page.locator("#startSettings").click();
    await page.locator("#startFocusReset").click();
    await page.evaluate(() => MKWStartScreen.settled());
    assert(
      await page.evaluate(
        () =>
          !localStorage
            .getItem("mkw-studio-preferences")
            .includes("data:image"),
      ),
    );
    await page.keyboard.press("Escape");
    await page.waitForFunction(() =>
      document
        .querySelector("#startDialog")
        .style.getPropertyValue("--studio-start-image")
        .includes("blob:"),
    );
    assert.equal(await shortcut.textContent(), "Startbild ändern");
    const imageURL = await page
      .locator("#startDialog")
      .evaluate((el) => el.style.getPropertyValue("--studio-start-image"));
    await page.locator("#startSettings").click();
    await page.keyboard.press("Escape");
    assert.equal(
      await page
        .locator("#startDialog")
        .evaluate((el) => el.style.getPropertyValue("--studio-start-image")),
      imageURL,
      "opening/closing settings reuses the decoded start image",
    );
    for (const [trigger, popup] of [
      ["#startDesigner", "#projectSetup"],
      ["#startOpen", "#projectLibrary"],
      ["#startTemplates", "#templateGallery"],
      ["#startHelp", "#studioHelpDialog"],
      ["#startSettings", "#settingsDialog"],
    ]) {
      await page.locator(trigger).click();
      const open = page.locator(popup + ":modal");
      await open.waitFor({ state: "visible" });
      const scrim = await open.evaluate(
        (el) => getComputedStyle(el, "::backdrop").backgroundColor,
      );
      assert.equal(scrim, "rgba(12, 19, 34, 0.45)");
      assert(await brand.isVisible());
      assert(await page.locator(".start-home-image").isVisible());
      assert(await page.locator(".start-home-content").isVisible());
      assert(
        await open.evaluate((el) => {
          document.getElementById("startDesigner").focus();
          return el.contains(document.activeElement);
        }),
        "A modal blocks keyboard focus on the visible start page",
      );
      if (trigger === "#startDesigner") {
        await page.screenshot({
          path: artifact("start-popup-with-background.png"),
          animations: "disabled",
        });
        await page.locator("#cancelSetup").click();
      } else {
        await page.keyboard.press("Escape");
      }
      await open.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (sel) => document.activeElement.matches(sel),
        trigger,
      );
    }
    const testLayout = async (width, height, stacked) => {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const image = document.querySelector(".start-home-image"),
          dialog = document.querySelector("#startDialog"),
          card = document.querySelector("#startCampaignPreview"),
          settings = document.querySelector("#startSettings"),
          visual = image.getBoundingClientRect(),
          primary = card.getBoundingClientRect(),
          header = settings.getBoundingClientRect(),
          panel = dialog.getBoundingClientRect(),
          css = getComputedStyle(image);
        return {
          visual: visual.toJSON(),
          primary: primary.toJSON(),
          header: header.toJSON(),
          fit: css.backgroundSize,
          position: css.backgroundPosition,
          photo: css.backgroundImage,
          backdrop: getComputedStyle(dialog, "::backdrop").backgroundImage,
          panel: panel.toJSON(),
          scrollFits: dialog.scrollWidth <= dialog.clientWidth + 1,
        };
      });
      const { visual, header, primary, panel } = layout;
      assert(layout.scrollFits);
      assert.equal(layout.fit.split(",")[0], "cover");
      assert.equal(layout.position.split(",")[0], "50% 50%");
      assert.match(layout.photo, /blob:/);
      assert.doesNotMatch(layout.backdrop, /blob:/);
      assert(visual.width > 100 && visual.height > 100);
      assert.equal(panel.left, 0);
      assert.equal(panel.top, 0);
      assert.equal(panel.width, width);
      assert.equal(panel.height, height);
      assert(visual.right >= width - 1);
      if (stacked) {
        assert.equal(visual.left, 0);
        assert(visual.top >= header.bottom && visual.bottom <= primary.top);
        assert(
          primary.top + 44 < panel.bottom,
          "first action remains usable on compact screens",
        );
      } else {
        assert.equal(visual.top, 0);
        assert.equal(visual.bottom, height);
        assert(visual.width >= 330 && primary.right < visual.left);
        assert(visual.top < primary.top && visual.bottom > primary.bottom);
      }
      await page.screenshot({
        path: artifact(`start-image-layout-${width}.png`),
      });
    };
    await testLayout(1450, 1000, false);
    assert(await brand.isVisible());
    assert.equal(await brand.getAttribute("href"), "../");
    assert(await page.getByText("Dein kreativer Arbeitsplatz").isHidden());
    await testLayout(1280, 720, false);
    await testLayout(834, 1194, true);
    await testLayout(360, 760, true);
    await testLayout(1450, 1000, false);
    // The keyboard hint must stay readable in the customised start layout.
    await page.locator("#startDesigner").focus();
    await page.locator("#startSettings").focus();
    const hint = page.locator("#startDialog #studioTooltip");
    await hint.waitFor({ state: "visible" });
    assert.equal(
      await hint.evaluate((el) => getComputedStyle(el).opacity),
      "1",
    );
    await page.addScriptTag({ content: require("axe-core").source });
    assert.deepEqual(
      await page.evaluate(async () =>
        (await axe.run("#startDialog")).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      ),
      [],
    );
    assert.equal(
      await page
        .locator("#startDialog")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      await page
        .locator("header")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      "The content stays on an opaque themed surface over a busy image",
    );
    await page.screenshot({ path: artifact("material-start-image-light.png") });
    await page.evaluate(() => studioSetTheme("dark"));
    await page.screenshot({ path: artifact("material-start-image-dark.png") });
    await page.reload();
    await page.waitForFunction(
      () => !document.querySelector("#startCampaignPreview").disabled,
    );
    await page.waitForFunction(() =>
      document
        .querySelector("#startDialog")
        .style.getPropertyValue("--studio-start-image")
        .includes("blob:"),
    );
    assert.equal(
      await preview.getAttribute("src"),
      null,
      "settings image remains unmounted on home",
    );
    await page.locator("#startSettings").click();
    assert.match(await preview.getAttribute("src"), /^blob:/);
    await page.locator("#removeStartBackground").click();
    await page.waitForFunction(() =>
      document
        .querySelector("#startBackgroundStatus")
        .textContent.includes("Standardhintergrund"),
    );
    assert.equal(
      await page.evaluate(() => MKWSetupStore.background()),
      undefined,
    );
    assert.deepEqual(
      (await page.evaluate(() => MKWSetupSession.capture())).backgrounds,
      [],
    );
    // Explicit setup imports restore the image; legacy setups preserve local personalisation.
    await page.evaluate(async (s) => {
      const b = await MKWProjectFile.encodeDocument(s, {
        assetCollections: ["fonts", "logos", "backgrounds"],
      });
      await MKWSetupSession.importFile(new File([b], "Team.mkwsetup"));
    }, portable);
    assert(
      await page.evaluate(async () => !!(await MKWSetupStore.background())),
    );
    await page.evaluate(async (s) => {
      delete s.backgrounds;
      const b = await MKWProjectFile.encodeDocument(s, {
        assetCollections: ["fonts", "logos"],
      });
      await MKWSetupSession.importFile(new File([b], "Alt.mkwsetup"));
    }, portable);
    assert(
      await page.evaluate(async () => !!(await MKWSetupStore.background())),
    );
    const rollback = await page.evaluate(async () => {
      const old = await MKWStartScreen.capture(),
        next = await MKWSetupSession.capture();
      next.backgrounds = [];
      const finish = MKWSetupStore.finish;
      let once = true;
      MKWSetupStore.finish = (...args) => {
        if (once) {
          once = false;
          return Promise.reject(Error("simulierter Schreibfehler"));
        }
        return finish(...args);
      };
      let rejected = false;
      try {
        const b = await MKWProjectFile.encodeDocument(next, {
          assetCollections: ["fonts", "logos", "backgrounds"],
        });
        await MKWSetupSession.importFile(new File([b], "Fehler.mkwsetup"));
      } catch {
        rejected = true;
      } finally {
        MKWSetupStore.finish = finish;
      }
      return {
        rejected,
        same:
          JSON.stringify(old) ===
          JSON.stringify(await MKWStartScreen.capture()),
        pending: !!(await MKWSetupStore.pending()),
      };
    });
    assert.deepEqual(rollback, { rejected: true, same: true, pending: false });
    await page.locator("#startBackgroundFile").setInputFiles({
      name: "Defekt.png",
      mimeType: "image/png",
      buffer: Buffer.from("broken"),
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#startBackgroundStatus")
        .classList.contains("is-error"),
    );
    assert(
      await page.evaluate(async () => !!(await MKWSetupStore.background())),
    );
    // Quota failures must leave the previous single stored image intact.
    await page.evaluate(() => {
      window.realBackgroundWrite = MKWSetupStore.setBackground;
      MKWSetupStore.setBackground = () =>
        Promise.reject(Error("Speicher voll"));
    });
    await page.locator("#removeStartBackground").click();
    await page.waitForFunction(() =>
      document
        .querySelector("#startBackgroundStatus")
        .textContent.includes("Speicher voll"),
    );
    await page.evaluate(() => {
      MKWSetupStore.setBackground = window.realBackgroundWrite;
      delete window.realBackgroundWrite;
    });
    assert(
      await page.evaluate(async () => !!(await MKWSetupStore.background())),
    );
    await page.locator("#removeStartBackground").click();
    await page.waitForFunction(
      () => document.querySelector("#removeStartBackground").disabled,
    );
    await page.keyboard.press("Escape");
    for (const width of [1450, 360, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      const b = await page.evaluate(() =>
        [
          "startCampaignPreview",
          "startDesigner",
          "startTemplates",
          "startOpen",
        ].map((id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        }),
      );
      assert(b.every((r) => r.w >= 44 && r.h >= 44 && r.x >= 0));
      if (width > 600) {
        assert.equal(b[0].y, b[1].y);
        assert.equal(b[2].y, b[3].y);
        assert(Math.abs(b[0].w - b[1].w) < 1);
        assert(Math.abs(b[2].w - b[3].w) < 1);
        assert.equal(
          await page.locator("#startNew").count(),
          0,
          "No legacy project creation link",
        );
      } else {
        for (let i = 1; i < b.length; i++)
          assert(b[i].y >= b[i - 1].y + b[i - 1].h);
      }
      assert(
        await page
          .locator("#startDialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await page.screenshot({ path: artifact(`material-start-${width}.png`) });
    }
    // Reload keeps the empty document/undo state unchanged across tool personalisation.
    assert.deepEqual(
      await page.evaluate(() => ({
        document: JSON.stringify({ ...p, projectId: undefined }),
        revision,
        undo: history.length,
      })),
      before,
    );
    await page.locator("#startCampaignPreview").click();
    await page.waitForFunction(
      () =>
        !document
          .querySelector("#startDialog")
          .style.getPropertyValue("--studio-start-image"),
    );
    await page.locator("#cancelSetup").click();
    await require("./browser.cjs").openLegacyFD(
      page,
      "Montagefläche im Farbmodus",
    );
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => studioSetTheme(t), theme);
      assert.equal(
        await page
          .locator("#workspace")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        await page
          .locator("body > header")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
      );
    }
    await page.locator("#newproject").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Designer Montagefläche");
    await page.locator("#createProject").click();
    await page.locator("#carouselCanvas").waitFor();
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => studioSetTheme(t), theme);
      assert.equal(
        await page
          .locator("#carouselViewport")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        await page
          .locator("body > header")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS start settings/focus, mirrored action rows, bounded single image, dedicated centred start image, persistence, setup portability/legacy/rollback, invalid/quota protection, clean removal and document isolation",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
