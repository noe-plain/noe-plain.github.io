const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");

const root = resolve(__dirname, "../..");
const prefix = "/dossier-editor/app/";
const mime = { html: "text/html", css: "text/css", mjs: "text/javascript" };
async function openDetails(page, selector) {
  const details = page.locator(selector);
  if ((await details.getAttribute("open")) === null)
    await details.locator(":scope > summary").click();
}
async function showRail(page, side) {
  const button = page.locator(side === "left" ? "#toggle-outline" : "#toggle-output");
  if (await button.getAttribute("aria-expanded") !== "true") await button.click();
}
async function openPalette(page) {
  if (!(await page.locator("#element-picker").evaluate(picker => picker.open)))
    await page.locator('.block-dock [data-category=""]').click();
}
async function fileAction(page, id) {
  await openDetails(page, "#file-menu");
  await page.locator("#" + id).click();
}
async function blockAction(card, name) {
  await card.locator(".block-menu > summary").click();
  await card.getByRole("button", { name, exact: true }).click();
}
async function downloadProject(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    fileAction(page, "save"),
  ]);
  return download;
}
async function addTool(page, type) {
  // Most legacy assertions check the final card. Use the actual append affordance;
  // the separate outline/palette spec covers contextual insertion.
  await page.locator("#insert-end").click();
  await page.locator(`[data-block-tool="${type}"]`).click();
}
(async () => {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (
        !/^\/(dossier-editor\/app\/[a-z.-]+\.(html|mjs|css)|studio\/static\/mkw-zip\/[a-z0-9-]+\.mjs)$/.test(
          path,
        )
      )
        return res.writeHead(404).end();
      const bytes = await readFile(resolve(root, "." + path));
      res
        .writeHead(200, { "Content-Type": mime[path.split(".").at(-1)] })
        .end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await playwright[
      process.env.MKW_TEST_BROWSER || "chromium"
    ].launch({ executablePath: process.env.BROWSER_PATH });
    const origin = "http://127.0.0.1:" + server.address().port;
    // Keep both endpoints on screen for the pointer test with visible page-flow fields.
    const arrange = await browser.newPage({ viewport: { width: 1800, height: 2400 } });
    const arrangeErrors = [];
    arrange.on("pageerror", (error) => arrangeErrors.push(error.message));
    await arrange.goto(origin + prefix + "index.html");
    await arrange.getByRole("button", { name: /^Leeres Dossier/ }).click();
    const cards = arrange.locator("#blocks > li");
    const tool = (type) => arrange.locator(`[data-block-tool="${type}"]`);
    async function drag(source, target, offsetY = 22) {
      await target.scrollIntoViewIfNeeded();
      await source.scrollIntoViewIfNeeded();
      const from = await source.boundingBox(), into = await target.boundingBox();
      const x = from.x + from.width / 2, y = from.y + from.height / 2;
      await arrange.mouse.move(x, y);
      await arrange.mouse.down();
      await arrange.mouse.move(x + 8, y, { steps: 4 });
      await arrange.mouse.move(into.x + 25, into.y + offsetY, { steps: 12 });
      await arrange.mouse.move(into.x + 26, into.y + offsetY);
      await arrange.mouse.up();
    }
    const cover = cards.first();
    assert.equal(await cover.getAttribute("data-block-type"), "cover");
    const firstCoverID = await cover.getAttribute("data-block-id");
    assert.equal(await cover.locator("[data-block-grip]").count(), 0);
    await openPalette(arrange);
    await drag(tool("heading"), cover);
    assert.equal(await cards.count(), 2);
    await addTool(arrange, "paragraph");
    const headings = () => cards.locator("h3").allTextContents();
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Überschrift", "3. Absatz"]);
    await cards.last().getByLabel("Text", { exact: true }).fill("Dieser Inhalt bleibt erhalten.");
    await cards.last().getByLabel("Text", { exact: true }).press("Tab");
    await openPalette(arrange);
    await drag(tool("quote"), cards.nth(1));
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Zitat", "3. Überschrift", "4. Absatz"]);
    const firstBodyID = await cards.nth(1).getAttribute("data-block-id");
    await drag(cards.last().locator("[data-block-grip]"), cards.nth(1));
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Absatz", "3. Zitat", "4. Überschrift"]);
    assert.equal(await cards.nth(1).getByLabel("Text", { exact: true }).inputValue(), "Dieser Inhalt bleibt erhalten.");
    assert.equal(await cards.nth(2).getAttribute("data-block-id"), firstBodyID);
    await arrange.getByRole("button", { name: "Rückgängig" }).click();
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Zitat", "3. Überschrift", "4. Absatz"]);
    await arrange.getByRole("button", { name: "Wiederholen" }).click();
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Absatz", "3. Zitat", "4. Überschrift"]);
    await arrange.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    await arrange.reload();
    await arrange.getByText("Letzter Entwurf aus diesem Browser geöffnet.").waitFor();
    assert.deepEqual(await headings(), ["1. Titelseite", "2. Absatz", "3. Zitat", "4. Überschrift"]);
    assert.equal(await cover.getAttribute("data-block-id"), firstCoverID);
    for (const width of [1280, 820, 390]) {
      await arrange.setViewportSize({ width, height: 850 });
      await arrange.waitForFunction(expected => document.querySelector("#workspace").dataset.layout === expected, width < 912 ? "tabs" : "overlay");
      const extent = await arrange.evaluate(() => document.documentElement.scrollWidth);
      if (extent !== width) console.error(await arrange.evaluate(() => Array.from(document.querySelectorAll("body *"))
        .filter(el => el.getBoundingClientRect().right > innerWidth)
        .slice(0, 12).map(el => [el.tagName, el.id, el.className, el.getBoundingClientRect().right])));
      assert.equal(extent, width);
    }
    // Files can create a native image block, or replace a picture without creating a second card.
    await arrange.setViewportSize({width:1280,height:1000});
    async function dropFile(selector, color) {
      await arrange.evaluate(async ({ selector, color }) => {
        const node = document.querySelector(selector);
        node.scrollIntoView({ block: "center" });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 48;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 48, 48);
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], "Drop-Prüfung.png", { type: "image/png" }));
        const clientY = node.getBoundingClientRect().top + 26;
        for (const event of ["dragover", "drop"])
          node.dispatchEvent(new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer: transfer, clientY }));
      }, { selector, color });
    }
    await dropFile("#blocks", "#254d49");
    const picture = cards.last();
    await picture.locator("img").waitFor();
    assert.equal(await picture.getAttribute("data-block-type"), "image");
    const beforeSrc = await picture.locator("img").getAttribute("src");
    const beforeID = await picture.getAttribute("data-block-id");
    const beforeCount = await cards.count();
    await dropFile("#block-" + beforeID + " .image-tools", "#ab5034");
    await arrange.waitForFunction(({ id, src }) => {
      const next = document.querySelector("#block-" + id + " img")?.getAttribute("src");
      return Boolean(next && next !== src);
    }, {id:beforeID,src:beforeSrc});
    assert.equal(await cards.count(), beforeCount);
    assert.equal(await picture.getAttribute("data-block-id"), beforeID);

    assert.deepEqual(arrangeErrors, []);
    await arrange.setViewportSize({ width: 1380, height: 910 });
    await arrange.evaluate(() => window.scrollTo(0, 0));
    if (process.env.DOSSIER_UI_SCREENSHOT)
      await arrange.screenshot({ path: process.env.DOSSIER_UI_SCREENSHOT });
    await fileAction(arrange, "new");
    await arrange.locator("#confirm-new").click();
    await arrange.getByRole("button", { name: /^Kurzdossier/ }).click();
    await cards.first().getByLabel("Titel", { exact: true }).fill("Titelseite bleibt");
    await cards.first().getByLabel("Titel", { exact: true }).press("Tab");
    const coverID = await cards.first().getAttribute("data-block-id");
    assert.equal(await cards.first().locator("[data-block-grip]").count(), 0);
    for (const name of ["Titelseite nach oben verschieben", "Titelseite nach unten verschieben", "Titelseite duplizieren", "Titelseite entfernen"])
      assert.equal(await cards.first().getByRole("button", { name, exact: true }).count(), 0);
    const initialBody = cards.nth(1);
    await initialBody.locator(".block-menu > summary").click();
    assert.equal(await initialBody.getByRole("button", { name: "Projektkurzbeschrieb nach oben verschieben", exact: true }).isDisabled(), true);
    await initialBody.locator(".block-menu > summary").press("Escape");
    assert.equal(await initialBody.locator(".block-menu").getAttribute("open"), null);
    await arrange.setViewportSize({ width: 1800, height: 1900 });
    await openPalette(arrange);
    await drag(tool("quote"), cards.first());
    assert.deepEqual((await headings()).slice(0, 3), ["1. Titelseite", "2. Zitat", "3. Projektkurzbeschrieb"]);
    await arrange.getByRole("button", { name: "Rückgängig" }).click();
    assert.deepEqual((await headings()).slice(0, 2), ["1. Titelseite", "2. Projektkurzbeschrieb"]);
    await arrange.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    await arrange.reload();
    await arrange.getByText("Letzter Entwurf aus diesem Browser geöffnet.").waitFor();
    assert.equal(await cards.first().getAttribute("data-block-id"), coverID);
    await arrange.close();
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 390, height: 800 },
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + prefix + "index.html");
    await page.getByRole("button", { name: /^Kurzdossier/ }).click();
    await page.getByRole("textbox", { name: "Projektname", exact: true }).fill("Spendenprojekt");
    await page.locator("#title").press("Tab");
    assert.equal(await page.locator("#blocks li").count(), 4, errors.join("\n"));
    await addTool(page, "paragraph");
    const last = page.locator("#blocks li").last();
    await last
      .getByLabel("Text", { exact: true })
      .fill("<img src=x>\nZweite Zeile");
    await last.getByLabel("Text", { exact: true }).press("Tab");
    assert.equal(await page.locator("#outline img").count(), 0);
    assert.match(
      await page.locator("#outline li").last().textContent(),
      /<img src=x>/,
    );
    await showRail(page, "left");
    const currentOutline = page.locator("#outline .outline-edit").last();
    assert.equal(await currentOutline.getAttribute("aria-current"), "location");
    await currentOutline.click();
    assert.ok(await last.getByLabel("Text", { exact: true }).evaluate(field => field === document.activeElement));
    assert.equal(await page.locator("#toggle-outline").getAttribute("aria-expanded"), "false");
    await blockAction(last, "Absatz nach oben verschieben");
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /Absatz/,
    );
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.match(
      await page.locator("#outline li").last().textContent(),
      /Absatz/,
    );
    await page.getByRole("button", { name: "Wiederholen" }).click();
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /Absatz/,
    );
    await blockAction(page.locator("#blocks > li").nth(3), "Absatz entfernen");
    assert.equal(await page.locator("#blocks li").count(), 4, errors.join("\n"));
    await page.getByRole("button", { name: "Rückgängig" }).click();
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    const download = await downloadProject(page);
    assert.equal(download.suggestedFilename(), "Spendenprojekt.dossier");
    const file = await download.path();
    await page.reload();
    await page
      .getByText("Letzter Entwurf aus diesem Browser geöffnet.")
      .waitFor();
    assert.equal(await page.locator("#title").inputValue(), "Spendenprojekt");
    await fileAction(page, "new");
    await page.getByRole("button", { name: "Neues Dossier wählen" }).click();
    await page.getByRole("button", { name: /^Vollständiges Dossier/ }).click();
    await page.waitForFunction(() => document.querySelectorAll("#blocks > li").length === 13);
    assert.equal(await page.locator("#blocks > li").count(), 13);
    const summary = page.locator("#blocks > li").nth(1);
    assert.equal(await summary.getByLabel("Titel", { exact: true }).inputValue(), "Management Summary");
    assert.equal(await summary.getByRole("table").count(), 1);
    assert.equal(await summary.getByLabel("Kopfzeile im PDF").isChecked(), false);
    await summary.getByLabel("Spalte 1", { exact: true }).fill("Stichwort bearbeitet");
    await summary.getByLabel("Spalte 1", { exact: true }).press("Tab");
    await summary.getByRole("button", { name: "Spalte hinzufügen", exact: true }).click();
    assert.equal(await summary.getByRole("columnheader").count(), 4);
    await summary.getByRole("button", { name: "Spalte 3 entfernen", exact: true }).click();
    await summary.getByRole("button", { name: "Zeile hinzufügen", exact: true }).click();
    assert.equal(await summary.locator("tbody tr").count(), 7);
    await summary.getByRole("button", { name: "Zeile 7 entfernen", exact: true }).click();
    assert.equal(await summary.locator("tbody tr").count(), 6);
    const multiline = summary.getByLabel("Zeile 1, Spalte 2", { exact: true });
    const longRow = "Schulklassen aus Winterthur erleben die Musik aus nächster Nähe und besuchen eine Probe mit dem Orchester.";
    await multiline.fill(longRow);
    assert.ok(await multiline.evaluate(n=>n.clientHeight>50&&n.scrollHeight<=n.clientHeight+2));
    await multiline.press("End"); await multiline.press("Enter"); await multiline.press("X"); await multiline.press("Tab");
    assert.equal(await multiline.inputValue(),longRow+"\nX");
    assert.ok(await multiline.evaluate(n=>n.clientHeight>55&&n.scrollHeight<=n.clientHeight+2));
    await page.setViewportSize({ width: 1680, height: 940 });
    await page.waitForFunction(() => document.querySelector("#workspace").dataset.layout === "single");
    assert.equal(await page.locator("#right-rail").isVisible(), false);
    assert.equal(await page.locator("#left-rail").isVisible(), true);
    await page.setViewportSize({ width: 1800, height: 940 });
    await page.waitForFunction(() => document.querySelector("#workspace").dataset.layout === "wide");
    assert.ok(await page.locator("#pdf-panel").isVisible());
    const layout = await page.evaluate(() =>
      [".element-rail", ".editor-content", "#pdf-panel", ".output-tools"].map(selector => {
        const { left, width } = document.querySelector(selector).getBoundingClientRect();
        return { left, width };
      }));
    assert.deepEqual([layout[0].width, layout[3].width], [390,0]);
    assert.ok(Math.abs(layout[1].width-layout[2].width) < 0.1);
    assert.ok(layout[1].left < layout[2].left && layout[2].left < layout[0].left);
    await page.setViewportSize({ width: 390, height: 780 });
    await page.waitForFunction(() => document.querySelector("#workspace").dataset.layout === "tabs");
    assert.equal(await page.locator("#pdf-panel").isVisible(), false);
    await page.locator("#show-pdf").click();
    assert.equal(await page.locator("#pdf-panel").isVisible(), true);
    assert.equal(await page.locator("#editor-content").isVisible(), false);
    await page.locator("#show-editor").click();
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(file);
    await page.waitForFunction(
      () => document.querySelector("#title").value === "Spendenprojekt",
    );
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "Spendenprojekt");
    assert.match(
      await page.locator("#outline li").nth(3).textContent(),
      /<img src=x>/,
    );
    const excerpt = page
      .locator("#blocks li")
      .filter({ has: page.getByRole("heading", { name: /\. Absatz$/ }) });
    const rich = excerpt.getByLabel("Text", { exact: true });
    await rich.fill("Orchester und Publikum");
    await rich.evaluate((field) => {
      field.setSelectionRange(0, 9);
      field.dispatchEvent(new Event("select"));
    });
    await excerpt.getByRole("button", { name: "Fett", exact: true }).click();
    await excerpt.getByRole("button", { name: "Link", exact: true }).click();
    await excerpt.getByLabel("Linkadresse").fill("javascript:alert(1)");
    await excerpt
      .getByRole("button", { name: "Übernehmen", exact: true })
      .click();
    await page.getByText("Nur Web- und E-Mail-Links sind erlaubt.").waitFor();
    await excerpt.getByLabel("Linkadresse").fill("https://example.org/");
    await excerpt
      .getByRole("button", { name: "Übernehmen", exact: true })
      .click();
    // End scrolls the document on macOS. Place the caret at the end on all systems.
    await rich.evaluate(field => field.setSelectionRange(field.value.length, field.value.length));
    await rich.press("Shift+Enter");
    await rich.pressSequentially("Nachklang");
    await rich.press("Enter");
    await rich.pressSequentially("Neuer Absatz");
    await rich.press("Tab");
    assert.equal(
      await excerpt.locator(".preview-run.is-bold.is-link").textContent(),
      "Orchester",
    );

    await addTool(page, "bullets");
    const list = page.locator("#blocks > li").last();
    await list.getByRole("button", { name: "Eintrag hinzufügen" }).click();
    await list.getByLabel("Eintrag 1", { exact: true }).fill("Konzertbesuch");
    await list.getByLabel("Eintrag 1", { exact: true }).press("Tab");
    await addTool(page, "budget");
    const budget = page.locator("#blocks > li").last();
    const expenses = budget.getByRole("group", {
      name: "Ausgaben",
      exact: true,
    });
    await expenses.getByRole("button", { name: "Position hinzufügen" }).click();
    await expenses
      .getByLabel("Position 1 – Ausgaben", { exact: true })
      .fill("Proben");
    await expenses.getByLabel("Betrag CHF 1 – Ausgaben").fill("1’200");
    const amount = expenses.getByLabel("Betrag CHF 1 – Ausgaben", { exact: true });
    await amount.press("Tab");
    assert.equal(await amount.inputValue(), "1’200.00");
    await amount.fill("1’200.xyz");
    await amount.press("Tab");
    assert.equal(await amount.getAttribute("aria-invalid"), "true");
    const inlineError = await amount.getAttribute("aria-describedby");
    assert.match(await budget.locator(`[id=${JSON.stringify(inlineError)}]`).textContent(), /CHF|Betrag/);
    await showRail(page, "right");
    await openDetails(page, "#preflight-panel");
    await page.getByRole("button", { name: "Betrag CHF 1 – Ausgaben: Ungültiger Betrag.", exact: true }).click();
    assert.equal(await amount.evaluate(field => field === document.activeElement), true);
    assert.equal(await amount.inputValue(), "1’200.xyz");
    await amount.press("Escape");
    assert.equal(await amount.getAttribute("aria-invalid"), null);
    assert.equal(await amount.inputValue(), "1’200.00");
    if (await page.locator("#toggle-output").getAttribute("aria-expanded") === "true")
      await page.locator('[data-close-rail="right"]').click();
    const income = budget.getByRole("group", {
      name: "Einnahmen",
      exact: true,
    });
    await income.getByText("Aus Excel einfügen").click();
    await income
      .getByLabel("Position und Betrag aus zwei Spalten – Einnahmen")
      .fill("Position\tBetrag CHF\nTickets\t200.50");
    await income.getByRole("button", { name: "Positionen übernehmen" }).click();
    await budget.getByLabel("Beantragter Förderbetrag (CHF)").fill("900");
    await budget.getByLabel("Beantragter Förderbetrag (CHF)").press("Tab");
    assert.match(
      await budget.locator(".budget-summary").textContent(),
      /CHF 999.50/,
    );
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    // Word protection persists in the project without visible markup in the authored text.
    await rich.evaluate((field) => {
      field.focus();
      field.setSelectionRange(0, 9);
      field.dispatchEvent(new Event("select", { bubbles: true }));
    });
    const protect = excerpt.getByRole("button", { name:"Wort schützen",exact:true });
    await protect.click();
    await excerpt.getByRole("button", { name:"Wortschutz entfernen",exact:true }).waitFor();
    assert.ok((await rich.inputValue()).startsWith("Orchester"));
    const richDownload = await downloadProject(page);
    const richPath = await richDownload.path();
    await page.reload();
    await page
      .getByText("Letzter Entwurf aus diesem Browser geöffnet.")
      .waitFor();
    assert.equal(
      await excerpt.locator(".preview-run.is-bold.is-link").textContent(),
      "Orchester",
    );
    assert.equal(
      await budget.getByLabel("Betrag CHF 1 – Ausgaben").inputValue(),
      "1’200.00",
    );
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(richPath);
    await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
    const savedProject = await page.evaluate(
      async (prefix) =>
        (await (await import(prefix + "dossier-drafts.mjs")).loadDraft()).model,
      prefix,
    );
    const authored = savedProject.blocks;
    assert.deepEqual(savedProject.settings.hyphenation.exceptions, [{ word:"Orchester", boundaries:[] }]);
    const paragraph = authored.find(({ type }) => type === "paragraph");
    assert.deepEqual(
      paragraph.runs.filter((r) => r.break),
      [{ break: "soft" }, { break: "paragraph" }],
    );
    assert.deepEqual(paragraph.runs[0], {
      text: "Orchester",
      bold: true,
      href: "https://example.org/",
    });
    assert.deepEqual(authored.find(({ type }) => type === "bullets").items, [
      [{ text: "Konzertbesuch" }],
    ]);
    assert.deepEqual(authored.find(({ type }) => type === "budget").finance, {
      income: [{ label: "Tickets", cents: 20050 }],
      expenses: [{ label: "Proben", cents: 120000 }],
      requested: 90000,
    });
    await showRail(page, "right");
    await openDetails(page, "#preflight-panel");
    await page.locator("#preflight-counts").getByText("Bei diesen Prüfungen sind keine Probleme aufgefallen.").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#right-rail").isVisible(), false);
    assert.ok(await page.locator("#toggle-output").evaluate(n => n === document.activeElement));
    await addTool(page, "image");
    await showRail(page, "right");
    await openDetails(page, "#preflight-panel");
    const checkImage = page.getByRole("button", { name: "Füge ein Bild hinzu oder entferne den leeren Bildplatz." });
    await checkImage.click();
    const imageBlock = page.locator("#blocks li").last();
    assert.equal(await imageBlock.evaluate((el) => el.contains(document.activeElement)), true);
    if (await page.locator("#toggle-output").getAttribute("aria-expanded") === "true")
      await page.locator('[data-close-rail="right"]').click();
    await blockAction(imageBlock, "Bild entfernen");
    await showRail(page, "right");
    await openDetails(page, "#preflight-panel");
    await checkImage.waitFor({ state: "hidden" });
    assert.match(await page.locator("#preflight-counts").textContent(), /keine Probleme/);
    await page.locator('[data-close-rail="right"]').click();
    const { decodeDossier } = await import("./dossier-file.mjs");
    const read = async (download) =>
      (await decodeDossier(new Blob([await readFile(await download.path())]))).model;
    const original = await read(richDownload);
    await fileAction(page, "project-options");
    await page.getByLabel("Dateiname", { exact: true }).fill("Archiv.dossier");
    const [named] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Speichern unter" }).click(),
    ]);
    assert.equal(named.suggestedFilename(), "Archiv.dossier");
    assert.deepEqual(await read(named), original);
    await fileAction(page, "project-options");
    await page.getByLabel("Dateiname", { exact: true }).fill("Dossier für den Herbst");
    const [copy] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Dossier duplizieren" }).click(),
    ]);
    const copied = await read(copy);
    assert.equal(copy.suggestedFilename(), "Dossier für den Herbst.dossier");
    assert.notEqual(copied.id, original.id);
    assert.equal(copied.title, "Dossier für den Herbst");
    assert.deepEqual(copied.blocks, original.blocks);
    assert.equal(await page.locator("#title").inputValue(), original.title);
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(await copy.path());
    await page.waitForFunction(() => document.querySelector("#title").value === "Dossier für den Herbst");

    const find = page.getByRole("dialog", { name: "Suchen und ersetzen" });
    await blockAction(excerpt, "Absatz duplizieren");
    assert.equal(await excerpt.count(), 2);
    assert.notEqual(await excerpt.first().getAttribute("id"), await excerpt.last().getAttribute("id"));
    assert.equal(await excerpt.last().locator(".preview-run.is-bold.is-link").textContent(), "Orchester");
    await page.getByRole("button", { name: "Suchen und ersetzen" }).click();
    await find.getByLabel("Suchen nach").fill("Orchester und");
    await find.getByText(/2 Treffer.*Formatgrenzen/).waitFor();
    assert.equal(await find.getByRole("button", { name: "Alle im Suchbereich ersetzen" }).isDisabled(), true);
    await find.getByLabel("Suchen nach").fill("orchester");
    await find.getByText("2 Treffer.", { exact: true }).waitFor();
    await find.getByRole("button", { name: "Zum Text" }).first().click();
    await excerpt.first().getByLabel("Text", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.selectionEnd === 9 && document.activeElement?.id.endsWith("-runs"));
    assert.deepEqual(await excerpt.first().getByLabel("Text", { exact: true }).evaluate((field) => [
      field === document.activeElement, field.value.slice(field.selectionStart, field.selectionEnd),
    ]), [true, "Orchester"]);

    await page.getByRole("button", { name: "Suchen und ersetzen" }).click();
    const copiedBlock = (await excerpt.last().getAttribute("id")).slice(6);
    await find.getByLabel("Suchbereich").selectOption(copiedBlock);
    await find.getByText("1 Treffer.", { exact: true }).waitFor();
    await find.getByLabel("Ersetzen durch").fill("Ensemble");
    await find.getByRole("button", { name: "Alle im Suchbereich ersetzen" }).click();
    await find.getByRole("button", { name: "Abbrechen" }).click();
    assert.equal(await excerpt.last().locator(".preview-run.is-bold.is-link").textContent(), "Orchester");
    await find.getByRole("button", { name: "Alle im Suchbereich ersetzen" }).click();
    await find.getByRole("button", { name: "Bestätigen" }).click();
    await find.getByText(/1 Stelle ersetzt/).waitFor();
    await find.getByRole("button", { name: "Schliessen" }).click();
    assert.equal(await excerpt.first().locator(".preview-run.is-bold.is-link").textContent(), "Orchester");
    assert.equal(await excerpt.last().locator(".preview-run.is-bold.is-link").textContent(), "Ensemble");
    const editedDownload = await downloadProject(page);
    const edited = (await read(editedDownload)).blocks.find((block) => block.id === copiedBlock);
    assert.deepEqual(edited.runs, [{ ...paragraph.runs[0], text: "Ensemble" }, ...paragraph.runs.slice(1)]);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.equal(await excerpt.last().locator(".preview-run.is-bold.is-link").textContent(), "Orchester");
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.equal(await excerpt.count(), 1);
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(await editedDownload.path());
    await excerpt.last().getByText("Ensemble", { exact: true }).waitFor();
    assert.equal(await excerpt.count(), 2);

    const clip = (target, html, plain) => target.evaluate((control, data) => {
      control.focus();
      // Only the transport is simulated. The production handler, parser,
      // selection, persistence and Undo still run. Firefox strips access to
      // data in a synthetic ClipboardEvent; the real Chromium paste below is
      // a separate check and continues to use the OS browser clipboard.
      const event = new Event("paste", { bubbles:true, cancelable:true });
      Object.defineProperty(event, "clipboardData", {
        value: { getData: (mime) => mime === "text/html" ? data.html ?? "" : mime === "text/plain" ? data.plain : "" },
      });
      return control.dispatchEvent(event);
    }, {html, plain});
    const inText = excerpt.first().getByLabel("Text", { exact: true });
    const beforePaste = await inText.inputValue();
    await inText.evaluate((field) => field.setSelectionRange(0, 9));
    const seen = [];
    page.on("request", (event) => {
      if (event.url().includes("clipboard-image")) seen.push(event.url());
    });
    const article = '<p class="MsoNormal" style="font-family:serif;color:red"><span style="font-weight:700">Konzert</span> <a href="https://example.org/konzert">Details</a><br><i>Programm</i></p>' +
      '<p>Nächster Absatz <a href="#not-a-web-address">Hinweis</a><span hidden>Nicht sichtbar</span>' +
      '<img src="https://example.org/clipboard-image.png"></p>';
    assert.equal(await clip(inText, article, "Konzert Details\nProgramm\nNächster Absatz Hinweis"), false);
    assert.match(await inText.inputValue(), /^Konzert Details\nProgramm\nNächster Absatz Hinweis und Publikum/);
    assert.equal(await excerpt.first().getByText("Konzert", { exact: true }).getAttribute("class"), "preview-run is-bold");
    assert.equal(await excerpt.first().getByText("Programm", { exact: true }).getAttribute("class"), "preview-run is-italic");
    assert.equal(await excerpt.first().getByText(/Nächster Absatz Hinweis und Publikum/).getAttribute("class"), "preview-run");
    assert.equal(await excerpt.first().locator(".rich-preview img, .rich-preview [style]").count(), 0);
    const clipDownload = await downloadProject(page);
    const firstClip = (await read(clipDownload)).blocks.find((b) => b.type === "paragraph");
    assert.deepEqual(firstClip.runs.slice(0, 8), [
      {text:"Konzert", bold:true}, {text:" "}, {text:"Details", href:"https://example.org/konzert"},
      {break:"soft"}, {text:"Programm", italic:true}, {break:"paragraph"}, {text:"Nächster Absatz Hinweis und Publikum"},
      {break:"soft"},
    ]);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.equal(await inText.inputValue(), beforePaste);
    const total = await page.locator("#blocks > li").count();
    await page.getByRole("button", { name: "Abschnitte aus Zwischenablage" }).click();
    const paste = page.getByRole("dialog", { name: "Abschnitte einfügen" });
    await clip(paste.getByLabel("Text aus der Zwischenablage"), "<h1>Repertoire</h1><ol><li>Chor</li><li><b>Solo</b></li></ol><blockquote>Aus dem Programm</blockquote>", "Repertoire\n1. Chor\n2. Solo\nAus dem Programm");
    await paste.getByText(/1 × Überschrift.*1 × Nummerierte Liste.*1 × Zitat/).waitFor();
    assert.equal(await page.locator("#blocks > li").count(), total);
    await paste.getByRole("button", { name: "Ans Ende einfügen" }).click();
    await page.locator("#blocks > li").nth(total).getByRole("heading", { name: /Überschrift/ }).waitFor();
    assert.equal(await page.locator("#blocks > li").count(), total + 3);
    assert.equal(await page.locator("#blocks > li").nth(total + 1).getByLabel("Eintrag 2", { exact: true }).inputValue(), "Solo");
    assert.deepEqual(seen, []);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    assert.equal(await page.locator("#blocks > li").count(), total);

    if ((process.env.MKW_TEST_BROWSER || "chromium") === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"], {origin});
      await page.evaluate(() => navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob(["Native Zwischenablage"], {type:"text/plain"}),
        "text/html": new Blob(["<strong>Native Zwischenablage</strong>"], {type:"text/html"}),
      })]));
      await inText.evaluate((field) => { field.focus(); field.setSelectionRange(0, 9); });
      await inText.press("ControlOrMeta+v");
      await excerpt.first().locator(".preview-run.is-bold").filter({hasText: /^Native Zwischenablage$/}).waitFor();
      await page.getByRole("button", { name: "Rückgängig" }).click();
      assert.equal(await inText.inputValue(), beforePaste);
    }

    const unsafe = await browser.newContext({ acceptDownloads: true });
    await unsafe.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
    const offline = await unsafe.newPage();
    await offline.goto(origin + prefix + "index.html");
    await offline.getByText("Der Browserentwurf konnte nicht geöffnet werden.", { exact: false }).waitFor();
    const warns = (tab) => tab.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(await warns(offline), false);
    await offline.locator("#file").setInputFiles(await named.path());
    await offline.waitForFunction((title) => document.querySelector("#title").value === title, original.title);
    assert.equal(await warns(offline), false, "opening a durable file isn't an edit");
    await offline.locator("#title").fill("Nicht abgesichert");
    assert.equal(await warns(offline), true);
    const backup = await downloadProject(offline);
    assert.equal((await read(backup)).title, "Nicht abgesichert");
    assert.equal(await warns(offline), true, "download initiation does not confirm durable storage");
    await unsafe.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS recipes, plain text, document outline, move/remove/duplicate/search/replace/undo/redo, mobile width, office clipboard / semantic blocks, rich text / both breaks, list, budget, download/reopen and restore",
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
