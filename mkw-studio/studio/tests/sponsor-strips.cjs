const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1480, height: 1040 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    // The standard setup can replace the sponsor library during startup.
    await page.waitForFunction(() => {
      const designer = document.getElementById("startDesigner");
      return designer && !designer.disabled;
    });
    const fixture = await page.evaluate(async () => {
      const c = makeCanvas(100, 60);
      const ctx = exportContext(c);
      ctx.fillStyle = "#f35523";
      ctx.fillRect(0, 0, c.width, c.height);
      const logo = {
        id: uid(),
        name: "Beispiellogo",
        purpose: "sponsor",
        width: c.width,
        height: c.height,
        data: c.toDataURL(),
      };
      await MKWSponsorLibrary.save(
        [
          {
            id: uid(),
            name: "Kulturpartner",
            enabled: true,
            logos: [
              {
                id: logo.id,
                name: logo.name,
                width: logo.width,
                height: logo.height,
                density: 1,
                gray: false,
                complex: false,
                monochrome: true,
                mode: "auto",
                scale: 1,
                enabled: true,
              },
            ],
          },
        ],
        [logo],
      );
      // The standard setup also primes the in-memory sponsor catalogue.
      await sponsorLoadGroups(true);
      ctx.fillStyle = "#345678";
      ctx.fillRect(0, 0, c.width, c.height);
      return c.toDataURL().split(",")[1];
    });
    await page.locator("#startDesigner").click();
    await page.locator('[data-designer-layout="free"]').click();
    await page.locator("#setupName").fill("Designer Sponsor");
    await page.locator("#cw").fill("600");
    await page.locator("#ch").fill("750");
    await page.locator("#cn").fill("3");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.evaluate(() => {
      carouselSlideSelect(1);
      const a = p.carousel.artboards[1];
      a.bg = "#345678";
      changed();
    });
    const sponsor = page.getByRole("button", {
      name: "Sponsorenleiste",
      exact: true,
    });
    const dialog = page.getByRole("dialog", {
      name: "Sponsorenleiste",
      exact: true,
    });
    assert.equal(await sponsor.getAttribute("aria-keyshortcuts"), "S");
    const viewport = page.locator("#carouselViewport");
    await viewport.focus();
    await page.keyboard.press("Alt+s");
    assert(await dialog.isHidden());
    await page.keyboard.press("s");
    await dialog.waitFor({ state: "visible" });
    assert.match(
      await dialog.locator("[data-scope]").textContent(),
      /Seite.*2/,
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.locator("#designerSponsors:focus").waitFor();
    await page.evaluate(() => {
      const o = carouselObject("text", {
        text: "Text",
        x: 850,
        y: 100,
        w: 250,
        h: 90,
      });
      carouselSelect([o.id]);
    });
    await page.locator("#carouselZoom").press("s");
    assert(await dialog.isHidden());
    await require("./browser.cjs").canvasTextRange(page, 4, 4);
    await page.keyboard.press("s");
    assert.equal(
      await page.evaluate(() => carouselSelected()[0].text),
      "Texts",
    );
    assert(await dialog.isHidden());
    await page.evaluate(() => {
      carouselEndText();
      carouselSlideSelect(1);
    });
    const icon = sponsor.locator('svg[data-google-icon="handshake"] use');
    assert(
      await icon.evaluate(async (use) => {
        const [url, id] = use.getAttribute("href").split("#");
        const response = await fetch(url);
        const svg = new DOMParser().parseFromString(
          await response.text(),
          "image/svg+xml",
        );
        return (
          response.ok &&
          id === "handshake" &&
          !!svg.querySelector('symbol[id="handshake"] path[d]')
        );
      }),
      "The sponsor button loads the local Material handshake symbol",
    );
    for (const width of [1480, 820]) {
      await page.setViewportSize({ width, height: width === 820 ? 560 : 780 });
      assert(
        await sponsor.evaluate((button) => {
          const group = button.closest(
            ".studio-tool-surface .studio-tool-group",
          );
          const sibling = group?.querySelector(
            'button[data-tool][aria-pressed="false"]',
          );
          const action = button
            .closest("nav")
            ?.querySelector(".studio-bar-actions #carouselExport");
          if (!sibling || !action) return false;
          const a = getComputedStyle(button);
          const b = getComputedStyle(sibling);
          return ["height", "borderRadius", "padding", "color", "gap"].every(
            (key) => a[key] === b[key],
          );
        }),
        "Sponsor control shares the pill and styling of the inactive tools; export stays separate",
      );
      await sponsor.scrollIntoViewIfNeeded();
      await sponsor.focus();
      await page.keyboard.press("Enter");
      await dialog.waitFor({ state: "visible" });
      await dialog.locator(".studio-floating-caption").first().waitFor();
      assert(
        await dialog
          .getByRole("switch", { name: "Transparenter Balken" })
          .isVisible(),
      );
      assert(
        await dialog.getByRole("heading", { name: "Darstellung" }).isVisible(),
      );
      assert(
        await dialog.evaluate((el) => {
          const body = el.querySelector(".sponsor-strip-body"),
            actions = el.querySelector(".sponsor-strip-actions"),
            pane = el.getBoundingClientRect(),
            footer = actions.getBoundingClientRect(),
            controls = [...el.querySelectorAll("select,input[data-height]")],
            style = (field) => getComputedStyle(field);
          return (
            getComputedStyle(el).borderRadius === "28px" &&
            getComputedStyle(body).overflowY === "auto" &&
            body.scrollWidth <= body.clientWidth + 1 &&
            footer.top >= pane.top &&
            footer.bottom <= pane.bottom + 1 &&
            controls.every(
              (field) =>
                style(field).borderTopWidth === "1px" &&
                style(field).borderTopLeftRadius === "8px",
            )
          );
        }),
        "Material fields with one scrolling body and visible dialog actions",
      );
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await page.locator("#designerSponsors:focus").waitFor();
      assert(await page.locator("#carouselExport").isVisible());
    }
    await page.setViewportSize({ width: 1480, height: 1040 });
    await sponsor.click();
    await dialog.waitFor({ state: "visible" });
    assert.match(
      await dialog.locator("[data-scope]").textContent(),
      /^Gilt nur für diese Seite: .*2/,
    );
    assert.equal(
      await dialog.getAttribute("aria-describedby"),
      "sponsorStripScope",
    );
    assert.equal(await dialog.locator("#sponsorStripScope").count(), 1);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => studioSetTheme(value), theme);
      await dialog.locator(".studio-floating-caption").first().waitFor();
      await dialog.evaluate(async (panel) => {
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        await Promise.allSettled(
          panel
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished),
        );
      });
      const ratios = await dialog.evaluate((panel) => {
        const luminance = (colour) => {
          const channels = colour.match(/\d+(?:\.\d+)?/g).slice(0, 3);
          return channels
            .map((channel) => {
              const value = Number(channel) / 255;
              return value <= 0.04045
                ? value / 12.92
                : ((value + 0.055) / 1.055) ** 2.4;
            })
            .reduce(
              (sum, value, index) =>
                sum + value * [0.2126, 0.7152, 0.0722][index],
              0,
            );
        };
        return [...panel.querySelectorAll("select")].flatMap((select) => {
          const field = getComputedStyle(select);
          const caption = select.parentElement.querySelector(
            ".studio-floating-caption",
          );
          const background = luminance(field.backgroundColor);
          return [field.color, getComputedStyle(caption).color].map(
            (colour) => {
              const foreground = luminance(colour);
              return (
                (Math.max(background, foreground) + 0.05) /
                (Math.min(background, foreground) + 0.05)
              );
            },
          );
        });
      });
      assert.equal(ratios.length, 4);
      assert(
        ratios.every((ratio) => ratio >= 4.5),
        `${theme} sponsor field contrast: ${ratios}`,
      );
    }
    await page.evaluate(() => studioSetTheme("light"));
    async function apply(edge, transparent, mode) {
      await dialog
        .getByRole("switch", { name: "Sponsorenleiste anzeigen" })
        .check();
      await dialog.getByRole("combobox", { name: "Kante" }).selectOption(edge);
      await dialog.locator("[data-transparent]").setChecked(transparent);
      assert.equal(
        await dialog.locator("[data-colour]").isDisabled(),
        transparent,
      );
      await dialog
        .getByRole("combobox", { name: "Logos und Gruppenüberschriften" })
        .selectOption(mode);
      await dialog.getByText("Kulturpartner", { exact: true }).check();
      await dialog.getByRole("button", { name: "Übernehmen" }).click();
      await dialog.waitFor({ state: "detached" });
    }
    await apply("left", true, "white");
    const checkBoard = (index) =>
      page.evaluate(async (i) => {
        const b = p.boards[i],
          f = MKWCarouselPolicy.frame(p.carousel, i);
        const strip = MKWSponsors.layout(b);
        const canvas = makeCanvas(f.w, f.h),
          ctx = exportContext(canvas);
        await carouselPaint(ctx, i);
        const pixels = (x, y) => [
          ...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data,
        ];
        const l = strip.groups[0].logos[0],
          x = l.x + l.w / 2,
          y = l.y + l.h / 2;
        const mark = strip.vertical
          ? pixels(strip.x + y, b.h - x)
          : pixels(strip.x + x, strip.y + y);
        return {
          edge: strip.edge,
          mark,
          bar: pixels(strip.x + 2, strip.y + 2),
          logoCount: p.logos.filter((logo) => logo.purpose === "sponsor")
            .length,
        };
      }, index);
    assert.deepEqual(await checkBoard(1), {
      edge: "left",
      mark: [255, 255, 255, 255],
      bar: [52, 86, 120, 255],
      logoCount: 1,
    });
    assert.equal(await page.evaluate(() => p.boards[0].sponsors), undefined);
    const portable = await page.evaluate(async () => {
      const result = await MKWProjectFile.decode(
        await MKWProjectFile.encodeZip(snapshot()),
      );
      return [
        result.boards[1].sponsors?.edge,
        result.boards[1].sponsors?.transparent,
        result.boards[1].sponsors?.logoMode,
        result.boards[0].sponsors,
      ];
    });
    assert.deepEqual(portable, ["left", true, "white", undefined]);
    const psd = await page.evaluate(async () => {
      const data = (await loadPSDLibrary()).readPsd(
        await (await buildCarouselPSD()).arrayBuffer(),
        {
          skipLayerImageData: true,
          skipCompositeImageData: true,
          skipThumbnail: true,
        },
      );
      const group = data.children[0].children.find(
        (child) => child.name === "Sponsorenleiste",
      );
      return group.children.map((child) => child.name);
    });
    assert.deepEqual(psd, ["Kulturpartner"]);

    await sponsor.click();
    const picks = dialog.getByRole("group", { name: "Auf Slides anwenden" });
    const slide = (n) =>
      picks.getByRole("checkbox", {
        name: new RegExp(`^Slide ${n}(?:$|[:,]|\\s)`),
      });
    const selectAll = picks.getByRole("checkbox", {
      name: "Alle Slides auswählen",
    });
    assert(await slide(2).isChecked());
    assert(!(await slide(1).isChecked()));
    assert(await picks.getByText("Sichtbar", { exact: true }).isVisible());
    await slide(2).uncheck();
    assert(
      await dialog.getByRole("button", { name: "Übernehmen" }).isDisabled(),
    );
    await selectAll.check();
    assert(
      (await slide(1).isChecked()) &&
        (await slide(2).isChecked()) &&
        (await slide(3).isChecked()),
    );
    await slide(2).uncheck();
    assert.equal(
      await dialog.locator("[data-scope]").textContent(),
      "Gilt für 2 ausgewählte Slides.",
    );
    await apply("bottom", false, "black");
    const visibility = () =>
      page.evaluate(() =>
        p.boards.map((b) => (b.sponsors?.enabled ? b.sponsors.edge : null)),
      );
    assert.deepEqual(await visibility(), ["bottom", "left", "bottom"]);
    const perSlide = await page.evaluate(async () => {
      const saved = await MKWProjectFile.decode(
        await MKWProjectFile.encodeZip(snapshot()),
      );
      return saved.boards.map((b) => b.sponsors?.edge);
    });
    assert.deepEqual(perSlide, ["bottom", "left", "bottom"]);
    assert.equal((await checkBoard(0)).edge, "bottom");
    assert.equal((await checkBoard(2)).edge, "bottom");
    await sponsor.click();
    await slide(2).uncheck();
    await slide(1).check();
    await dialog.locator("[data-enabled]").uncheck();
    await dialog.getByRole("button", { name: "Übernehmen" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await visibility(), [null, "left", "bottom"]);
    assert.equal(
      await page.evaluate(() => p.boards[0].sponsors.edge),
      "bottom",
    );
    await page.locator("#designerSponsors").focus();
    await page.keyboard.press(
      process.platform === "darwin" ? "Meta+z" : "Control+z",
    );
    await page.waitForFunction(() => p.boards[0].sponsors?.enabled);
    assert.deepEqual(await visibility(), ["bottom", "left", "bottom"]);

    // Hiding the strip does not require valid appearance inputs or the library.
    await page.evaluate(() => {
      window.sponsorLibraryBeforeTest = sponsorLoadGroups;
      sponsorLoadGroups = async () => {
        throw new Error("offline fixture");
      };
    });
    await sponsor.click();
    assert.match(
      await dialog.locator("[data-error]").textContent(),
      /Ausblenden/,
    );
    await slide(2).uncheck();
    await dialog.locator("[data-height]").fill("40");
    await dialog
      .getByRole("button", { name: "Aktive Seite ausblenden" })
      .click();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await visibility(), ["bottom", null, "bottom"]);
    assert.equal(await page.evaluate(() => p.boards[1].sponsors.edge), "left");
    await page.evaluate(() => {
      sponsorLoadGroups = window.sponsorLibraryBeforeTest;
      delete window.sponsorLibraryBeforeTest;
      undo();
    });
    assert.deepEqual(await visibility(), ["bottom", "left", "bottom"]);
    const contrast = await page.evaluate(async () => {
      const results = [];
      for (let index = 0; index < 2; index++) {
        const frame = MKWCarouselPolicy.frame(p.carousel, index);
        const board = p.boards[index];
        const dark = index === 0;
        const artwork = dark ? "#141414" : "#f0f0f0";
        p.carousel.artboards[index].bg = dark ? "#ffffff" : "#000000";
        Object.assign(board.sponsors, {
          logoMode: "auto",
          edge: index === 0 ? "bottom" : "left",
          transparent: true,
        });
        const layout = MKWSponsors.layout(board);
        carouselSlideSelect(index);
        carouselObject("shape", {
          x: frame.x + layout.x,
          y: frame.y + layout.y,
          w: layout.vertical ? layout.thickness : frame.w,
          h: layout.vertical ? frame.h : layout.thickness,
          shapeKind: "rect",
          fill: artwork,
          fillEnabled: true,
          strokeWidth: 0,
        });
        const paintAt = async (mode, transparent = true) => {
          board.sponsors.logoMode = mode;
          board.sponsors.transparent = transparent;
          board.sponsors.colour = "#ffffff";
          const ctx = exportContext(makeCanvas(frame.w, frame.h));
          await carouselPaint(ctx, index);
          const logo = layout.groups[0].logos[0],
            u = logo.x + logo.w / 2,
            v = logo.y + logo.h / 2;
          const x = layout.vertical ? layout.x + v : layout.x + u,
            y = layout.vertical ? frame.h - u : layout.y + v;
          return [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data];
        };
        results.push({
          auto: await paintAt("auto"),
          fixed: await paintAt(dark ? "black" : "white"),
          opaque: await paintAt("auto", false),
          restored: await paintAt("auto"),
        });
      }
      const psd = (await loadPSDLibrary()).readPsd(
        await (await buildCarouselPSD()).arrayBuffer(),
        {
          skipLayerImageData: true,
          skipCompositeImageData: true,
          skipThumbnail: true,
        },
      );
      const labels = [];
      const visit = (node, inStrip = false) => {
        inStrip ||= node.name === "Sponsorenleiste";
        if (inStrip && node.text?.style?.fillColor)
          labels.push(node.text.style.fillColor);
        for (const child of node.children || []) visit(child, inStrip);
      };
      visit(psd);
      return { results, labels };
    });
    const black = [0, 0, 0, 255],
      white = [255, 255, 255, 255];
    assert.deepEqual(contrast.results, [
      { auto: white, fixed: black, opaque: black, restored: white },
      { auto: black, fixed: white, opaque: black, restored: black },
    ]);
    assert(
      contrast.labels.some(
        ({ r, g, b }) => r === 255 && g === 255 && b === 255,
      ),
      JSON.stringify(contrast.labels),
    );
    assert(
      contrast.labels.some(({ r, g, b }) => r === 0 && g === 0 && b === 0),
      JSON.stringify(contrast.labels),
    );

    // Named rows use one independent horizontal line of real checkbox controls.
    await page.evaluate(() => {
      carouselSlideSelect(0);
      MKWSpreadUI.addSpread();
    });
    await page.locator("#spreadPages[role=tree]").waitFor();
    if (
      (await page
        .locator(".pages-artboard")
        .first()
        .locator(".pages-thumb")
        .count()) < 2
    )
      await page
        .locator(".pages-artboard")
        .first()
        .locator(".pages-board-add")
        .click();
    const rowNames = await page.evaluate(() => {
      const { artboardInfo } = p.carousel.pageStructure;
      artboardInfo[0].name = "Sommerreihe";
      artboardInfo[1].name = "Winterreihe";
      changed();
      return artboardInfo.slice(0, 2).map(({ name }) => name);
    });
    assert.deepEqual(rowNames, ["Sommerreihe", "Winterreihe"]);
    await page.setViewportSize({ width: 820, height: 560 });
    await sponsor.click();
    const summer = dialog.getByRole("group", { name: "Sommerreihe" });
    const winter = dialog.getByRole("group", { name: "Winterreihe" });
    assert((await summer.isVisible()) && (await winter.isVisible()));
    for (const surface of [summer, winter]) {
      const layout = await surface.evaluate((el) => {
        const tiles = [...el.querySelectorAll(".sponsor-slide-tile")].map(
          (node) => node.getBoundingClientRect(),
        );
        return {
          count: tiles.length,
          sameRow: tiles.every((r) => r.top === tiles[0].top),
          width: tiles.every((r) => r.width >= 44),
        };
      });
      assert(
        layout.count && layout.sameRow && layout.width,
        JSON.stringify(layout),
      );
    }
    const tile = winter.getByRole("checkbox").first();
    const checked = await tile.isChecked();
    // Enter keyboard modality by actually tabbing from the opened dialog.
    // Programmatic focus directly after a pointer click is not equivalent.
    const focusedTile = tile.and(page.locator(":focus"));
    const focusableCount = await dialog
      .locator("button, input, select, textarea, a[href], [tabindex]")
      .count();
    for (
      let step = 0;
      step < focusableCount && !(await focusedTile.count());
      step++
    )
      await page.keyboard.press("Tab");
    assert(await tile.evaluate((el) => el === document.activeElement));
    const hasFocusRing = () =>
      tile.evaluate(
        (el) => getComputedStyle(el.parentElement).outlineStyle === "solid",
      );
    assert(
      await hasFocusRing(),
      "the tabbed-to slide has a visible focus ring",
    );
    await page.keyboard.press("Space");
    assert.equal(await tile.isChecked(), !checked);
    assert(await hasFocusRing(), "toggling the slide keeps its focus ring");
    await page.addScriptTag({ content: require("axe-core").source });
    const axe = () =>
      dialog.evaluate(async (el) =>
        (await window.axe.run(el)).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      );
    assert.deepEqual(await axe(), []);
    // Test settled theme colours without waiting for unrelated animations.
    const lightSurface = await dialog.evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--md-sys-color-surface").trim(),
    );
    assert(lightSurface, "the sponsor dialog uses the theme surface token");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => studioSetTheme("dark"));
    await page.waitForFunction(
      (previous) => {
        const el = document.getElementById("sponsorStripDialog");
        if (!el) return false;
        const surface = getComputedStyle(el)
          .getPropertyValue("--md-sys-color-surface")
          .trim();
        return Boolean(surface && surface !== previous);
      },
      lightSurface,
      { polling: 50, timeout: 5000 },
    );
    assert.deepEqual(await axe(), []);
    await page.evaluate(() => studioSetTheme("light"));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 1480, height: 1040 });

    await page.reload();
    await page.locator("#startCampaignPreview").click();
    await page.locator("#setupName").fill("FD Sponsor");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.locator("#files").setInputFiles(
      [1, 2].map((i) => ({
        name: `Foto-${i}.png`,
        mimeType: "image/png",
        buffer: Buffer.from(fixture, "base64"),
      })),
    );
    await page.waitForFunction(() => !busy && p.campaign.rows.length === 2);
    await page.locator(".campaign-card summary").first().click();
    await page
      .locator(
        ".campaign-card-popover:popover-open [data-campaign-action=sponsors]",
      )
      .click();
    assert.equal(
      await dialog.locator("[data-scope]").textContent(),
      "Gilt für alle Formate in Bildreihe 1.",
    );
    assert.equal(await dialog.locator("[data-slide-target]").count(), 0);
    await apply("top", false, "black");
    assert.deepEqual(await checkBoard(0), {
      edge: "top",
      mark: [0, 0, 0, 255],
      bar: [255, 255, 255, 255],
      logoCount: 1,
    });
    assert.deepEqual(
      await page.evaluate(() => p.boards.map((b) => b.sponsors?.edge)),
      ["top", "top", undefined, undefined],
    );
    const extracted = await page.evaluate(async () => {
      const target = p.carousel.artboards[1];
      const carousel = MKWRowScope.extract(
        p.carousel,
        target.id,
        carouselPaintBounds,
      );
      const psd = (await loadPSDLibrary()).readPsd(
        await (
          await buildCarouselPSD(() => {}, { ...p, carousel })
        ).arrayBuffer(),
        { skipLayerImageData: true, skipThumbnail: true, useImageData: true },
      );
      const group = psd.children[0].children.find(
        (child) => child.name === "Sponsorenleiste",
      );
      const { data } = psd.imageData;
      const selected = p.boards.find(
        (board) => board.campaignPage === target.id,
      );
      const strip = MKWSponsors.layout(selected);
      const logo = strip.groups[0].logos[0];
      const x = Math.round(strip.x + logo.x + logo.w / 2),
        y = Math.round(strip.y + logo.y + logo.h / 2);
      const offset = (y * psd.width + x) * 4;
      return {
        size: [psd.width, psd.height],
        expectedSize: [target.w, target.h],
        groups: group?.children.map((child) => child.name),
        compositeLogo: [...data.slice(offset, offset + 4)],
      };
    });
    assert.deepEqual(extracted.size, extracted.expectedSize);
    assert(extracted.groups?.includes("Kulturpartner"));
    assert.deepEqual(extracted.compositeLogo, [0, 0, 0, 255]);
    assert.deepEqual(errors, []);
    console.log(
      "PASS shared FD/Designer sponsor strip, edge, transparent paint, black/white, isolated pages/rows, MKW and native PSD structure",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
