const assert = require("node:assert/strict");
const fs = require("node:fs");
const { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1100 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        /Content[- ]Security[- ]Policy/i.test(message.text())
      )
        errors.push(message.text());
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "connection", {
        value: { saveData: true },
        configurable: true,
      }),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(new URL("hilfe/", process.env.STUDIO_URL).href);
    assert.match(
      await page
        .locator('meta[http-equiv="Content-Security-Policy"]')
        .getAttribute("content"),
      /script-src 'self'/,
    );
    const entries = page.locator(".help-entry");
    assert.deepEqual(await entries.locator("h2").allTextContents(), [
      "Gestaltung",
      "Tool",
    ]);
    assert.equal(
      await entries
        .last()
        .getByRole("link", { name: "Im Designer starten", includeHidden: true })
        .getAttribute("href"),
      "#erster-social-post",
    );
    const mode = (name) => page.locator(`#helpModes [data-help-mode=${name}]`);
    assert.equal(await mode("learn").getAttribute("aria-current"), "page");
    assert(await entries.first().isVisible());
    assert(await entries.last().isHidden());
    assert(await page.locator("#schnellstart").isHidden());
    assert(await page.locator("#design-beispiele").isVisible());
    assert(await page.locator("#design-uebung").isVisible());
    assert(await page.locator("#grundlagen").isVisible());
    assert(await page.locator("#export").isHidden());
    const sharedSearch = page.locator("#helpSearch");
    assert(await sharedSearch.isVisible());
    await sharedSearch.fill("MKW");
    assert(await page.locator("#grundlagen").isVisible());
    assert(await page.locator("#schnellstart").isVisible());
    await sharedSearch.press("Escape");
    assert(await page.locator("#grundlagen").isVisible());
    assert(await page.locator("#schnellstart").isHidden());
    await sharedSearch.fill("Schnellexport");
    const fromDesign = page.locator(
      '#helpQuickResults a[href="#schnellexport"]',
    );
    assert.match(await fromDesign.innerText(), /Tool/);
    await fromDesign.click();
    assert.equal(await mode("lookup").getAttribute("aria-current"), "page");
    assert.equal(new URL(page.url()).hash, "#schnellexport");
    await sharedSearch.fill("So gestalten wir beim MKW");
    const fromTool = page.locator(
      '#helpQuickResults a[href="#grundlagen-hilfe-so-gestalten-wir-beim-mkw"]',
    );
    assert.match(await fromTool.innerText(), /Gestaltung/);
    await fromTool.click();
    assert.equal(await mode("learn").getAttribute("aria-current"), "page");
    assert(await page.locator("#grundlagen").isVisible());
    assert.equal(await sharedSearch.inputValue(), "");
    const marks = page.getByRole("navigation", {
      name: "Kapitelmarken: Gestaltungsgrundlagen",
    });
    assert.equal(await marks.getByRole("link").count(), 6);
    const design = page.locator("#grundlagen");
    assert(
      await design
        .getByRole("heading", { name: "So gestalten wir beim MKW" })
        .isVisible(),
    );
    assert.match(
      await design.locator("p").first().textContent(),
      /MKW – Konzertauftakt/,
    );
    assert(
      await design.getByText("GROSSE MUSIK.", { exact: false }).isVisible(),
    );
    await marks.getByRole("link", { name: "Gut zu wissen" }).press("Enter");
    await page.waitForURL("**/#grundlagen-gut-zu-wissen");
    assert(
      await design.getByRole("heading", { name: "Gut zu wissen" }).isVisible(),
    );
    assert(
      await design.evaluate(
        (node) =>
          !!(
            node
              .querySelector("#grafik-hierarchie")
              .compareDocumentPosition(
                node.querySelector("#grundlagen-gut-zu-wissen"),
              ) & Node.DOCUMENT_POSITION_FOLLOWING
          ),
      ),
    );
    const contrastMark = marks.getByRole("link", {
      name: "Kontrast & Lesbarkeit",
    });
    await contrastMark.press("Enter");
    await page.waitForURL(
      "**/#grundlagen-hilfe-2-der-text-braucht-einen-ruhigen-hintergrund",
    );
    assert(
      await page
        .getByRole("heading", { name: "Kontrast & Lesbarkeit" })
        .isVisible(),
    );
    for (const id of [
      "grafik-hierarchie",
      "grafik-kontrast",
      "grafik-abstaende",
    ]) {
      const example = page.locator("#" + id);
      assert(await example.isVisible(), id + " is visible without expanding");
      assert.equal(
        await example.evaluate((el) => !!el.closest("details")),
        false,
      );
    }
    assert.equal(
      await page.locator("#grundlagen .wiki-design-sources a").count(),
      4,
    );
    await page.locator("#grundlagen").screenshot({
      path: artifact("Wiki-Gestaltungsgrundlagen-und-Kapitelmarken.png"),
      animations: "disabled",
    });
    await mode("learn").press("Enter");
    await page.screenshot({
      path: artifact("wiki-erste-schritte.png"),
      animations: "disabled",
    });
    await mode("lookup").press("Enter");
    assert.equal(await mode("lookup").getAttribute("aria-current"), "page");
    assert(await entries.last().isVisible());
    assert(await page.locator("#export").isVisible());
    assert(await page.locator("#grundlagen").isHidden());
    assert(await page.locator("#helpSearch").isVisible());
    const fdMarks = page.getByRole("navigation", {
      name: "Kapitelmarken: FD-Kampagnen",
    });
    await fdMarks.getByRole("link", { name: "Bildkommentare" }).press("Enter");
    await page.waitForURL("**/#bildkommentare");
    assert(await page.locator("#bildkommentare").isVisible());
    await mode("lookup").press("Enter");
    await page.screenshot({
      path: artifact("wiki-nachschlagen.png"),
      animations: "disabled",
    });
    const search = page.locator("#helpSearch");
    await entries
      .last()
      .getByRole("link", { name: "Anleitung suchen" })
      .press("Enter");
    assert(await search.evaluate((el) => el === document.activeElement));
    for (const [query, hash] of [
      ["Future Demand", "#erster-konzertpost"],
      ["Schnellexport", "#schnellexport"],
      ["LinkedIn Schnellexport", "#schnellexport"],
      ["Undo", "#tastatur"],
    ]) {
      await search.fill(query);
      const hits = await page
        .locator("#helpQuickResults a")
        .evaluateAll((links) => links.map((link) => link.hash));
      if (hash === "#tastatur")
        assert(
          hits.some((hit) => hit.startsWith(hash)),
          query,
        );
      else assert.equal(hits[0], hash, query);
    }
    // A completed search cannot clear the next query via a delayed hashchange.
    for (let round = 0; round < 3; round++) {
      for (const [query, target] of [
        ["Future Demand", "erster-konzertpost"],
        ["Schnellexport", "schnellexport"],
      ]) {
        await mode("lookup").press("Enter");
        await search.fill(query);
        await search.press("Enter");
        assert.equal(await mode("lookup").getAttribute("aria-current"), "page");
        assert.equal(
          await page.evaluate(() => document.activeElement.id),
          target,
        );
        assert.equal(new URL(page.url()).hash, "#" + target);
        assert.equal(await search.inputValue(), "");
        assert(await search.isVisible());
      }
    }
    assert.match(
      await page.locator("#schnellexport + ol + p").textContent(),
      /vollständige bearbeitbare\s+\.mkw/,
    );
    assert.equal(await search.inputValue(), "");
    assert(await page.locator("#helpSearchClear").isHidden());
    const legacy = page.locator("#fd-umwandlung-hilfe");
    assert.equal(await legacy.evaluate((el) => el.open), false);
    assert.equal(await page.locator("main section").count(), 12);
    assert.equal(await page.locator("#helpChapters a").count(), 12);
    assert(await page.locator("#texte #text-direkt-bearbeiten").count());
    // A search must reveal a result even when its instructions are folded away.
    await page.locator("#helpSearch").fill("Prompt kopieren");
    assert.equal(await legacy.evaluate((el) => el.open), true);
    await page.locator("#helpSearchClear").click();
    assert.equal(await legacy.evaluate((el) => el.open), false);
    // Preserve a reader's manually opened reference after search is cleared.
    await legacy.locator("summary").focus();
    await page.keyboard.press("Space");
    await page.locator("#helpSearch").fill("keinpassendeskapitel");
    await page.locator("#helpSearchClear").click();
    assert.equal(await legacy.evaluate((el) => el.open), true);
    await legacy.locator("summary").click();
    await page.goto(
      new URL("hilfe/#mkw-umwandlungsfehler", process.env.STUDIO_URL).href,
    );
    await page.waitForFunction(
      () => document.querySelector("#fd-umwandlung-hilfe").open,
    );
    assert(await page.locator("#mkw-umwandlungsfehler").isVisible());
    for (const [id, name] of [
      ["grundlagen", "learn"],
      ["schnellexport", "lookup"],
      ["erster-social-post", "lookup"],
      ["mkw-setup", "lookup"],
      ["grundlagen", "learn"],
      ["textvorgaben", "lookup"],
      ["grundlagen", "learn"],
    ]) {
      await page.evaluate((id) => {
        history.replaceState(null, "", "#" + id);
        window.dispatchEvent(new Event("hashchange"));
      }, id);
      assert.equal(await mode(name).getAttribute("aria-current"), "page");
      assert(await page.locator("#" + id).isVisible());
    }
    const noScript = await browser.newPage({ javaScriptEnabled: false });
    await noScript.goto(
      new URL("hilfe/#wiki-nachschlagen", process.env.STUDIO_URL).href,
    );
    assert(await noScript.locator("#wiki-nachschlagen").isVisible());
    assert(await noScript.locator("#grundlagen").isVisible());
    assert(await noScript.locator("#schnellexport").isVisible());
    await noScript.close();
    await page.evaluate(require("axe-core").source);
    const violations = await page.evaluate(async () =>
      (
        await axe.run("main", {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    );
    assert.deepEqual(violations, []);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(new URL("hilfe/", process.env.STUDIO_URL).href);
    const topics = page.locator("#helpChaptersToggle");
    const nav = page.locator("#helpChapters");
    assert.equal(await topics.getAttribute("aria-expanded"), "false");
    assert.equal(await nav.isVisible(), false);
    assert(
      await page.locator("main .intro h1").evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= innerHeight;
      }),
      "Compact handbook puts its heading before the fold",
    );
    await topics.focus();
    await page.keyboard.press("Space");
    assert.equal(await topics.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement.hash),
      "#grundlagen",
    );
    await mode("lookup").press("Enter");
    await nav.locator('a[href="#texte"]').press("Enter");
    await page.waitForURL("**/#texte");
    await page.locator("#helpSearch").fill("Textgrösse");
    assert.equal(await topics.isVisible(), false);
    await page.locator("#helpSearchClear").click();
    assert.equal(await topics.getAttribute("aria-expanded"), "true");
    await page.setViewportSize({ width: 1500, height: 1100 });
    await topics.waitFor({ state: "hidden" });
    assert(await nav.isVisible());
    for (const width of [390, 700, 1500]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(
        await page
          .locator("html")
          .evaluate((el) => el.scrollWidth <= innerWidth),
      );
      assert(
        await page
          .locator(".wiki-demo-title")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
    }
    await page.setViewportSize({ width: 1500, height: 1100 });
    await page.locator("html").evaluate((el) => (el.style.zoom = "2"));
    assert(
      await page.locator("html").evaluate((el) => el.scrollWidth <= innerWidth),
    );
    await page.screenshot({ path: artifact("wiki-training-enlarged.png") });
    await page.locator("html").evaluate((el) => (el.style.zoom = ""));
    // Follow the actual introductory lesson through the normal UI. Only the photo
    // pixels are synthetic; project creation, title fields, save and export are real.
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview").click();
    await page.locator("#setupName").fill("Mein erster Konzertpost");
    const formats = page.locator("[data-format-enabled]");
    for (let i = 0; i < (await formats.count()); i++) {
      const useFormat = await formats.nth(i).evaluate((el) => {
        const row = el.closest("fieldset"),
          w = +row.querySelector('[data-format-key="w"]').value,
          h = +row.querySelector('[data-format-key="h"]').value;
        return w === h || w * 16 === h * 9;
      });
      await formats.nth(i).setChecked(useFormat);
    }
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const fixture = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 600;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#34596b";
      ctx.fillRect(0, 0, 600, 600);
      return canvas.toDataURL().split(",")[1];
    });
    await page.locator("#files").setInputFiles({
      name: "Konzertfoto.png",
      mimeType: "image/png",
      buffer: Buffer.from(fixture, "base64"),
    });
    await page.waitForFunction(() => !busy && p.campaign.rows.length === 1);
    const title = page.locator("[data-campaign-title=title]");
    if (!(await title.isVisible()))
      await page.locator(".campaign-card summary").first().click();
    await title.fill("Konzert");
    await title.press("Tab");
    await page.waitForFunction(() =>
      p.carousel.objects.some(
        (o) => o.campaignRole === "titles" && o.text === "Konzert",
      ),
    );
    if (await page.locator(".campaign-card-popover:visible").count())
      await page.locator("[data-card-close]").click();
    assert.equal(await page.evaluate(() => p.boards.length), 2);
    await page.locator("#save").click();
    // Exercise the download branch available in Firefox and Chromium; an automated
    // browser cannot pick a real user folder through the OS save dialog.
    await page.evaluate(() => (window.showSaveFilePicker = undefined));
    const saving = page.waitForEvent("download");
    await page.locator("#saveProject").click();
    const saved = await saving,
      projectFile = artifact("wiki-training.mkw");
    await saved.saveAs(projectFile);
    assert.equal(
      fs.readFileSync(projectFile).subarray(0, 4).toString("hex"),
      "504b0304",
    );
    if (await page.locator("#saveDialog").isVisible())
      await page.keyboard.press("Escape");
    await page.locator("#carouselExport").click();
    await page.locator("[data-export-format=jpg]").click();
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    assert(
      await page.locator("#reviewImage").evaluate((el) => el.naturalWidth > 0),
    );
    await page.screenshot({ path: artifact("wiki-training-jpg-preview.png") });
    const exporting = page.waitForEvent("download");
    await page.locator("#zip").click();
    const output = await exporting;
    assert(/\.(zip|jpg)$/i.test(output.suggestedFilename()));
    await output.saveAs(artifact(output.suggestedFilename()));
    assert.deepEqual(errors, []);
    console.log(
      "PASS training chapter navigation, collapsed reference search/deep links, axe, narrow layout and real FD lesson through title, MKW download and JPG preview/export",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
