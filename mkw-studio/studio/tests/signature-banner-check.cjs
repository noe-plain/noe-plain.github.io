const assert = require("node:assert/strict");
const { waitForProjectReady } = require("./browser.cjs");
module.exports = async (browser, base) => {
  const context = await browser.newContext({
    viewport: { width: 1500, height: 1050 },
  });
  try {
    const signature = await context.newPage();
    await signature.goto(base + "signaturgenerator/");
    const frame = signature.frameLocator("#preview");
    await frame.locator("#signature img").first().waitFor();
    const banner = frame.locator("#signature img").nth(1);
    assert.equal(await banner.count(), 0);
    const initialBanner = await signature.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 84;
      canvas.height = 36;
      canvas.getContext("2d").fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await signature.locator("#file").setInputFiles({
      name: "vorher.png",
      mimeType: "image/png",
      buffer: Buffer.from(initialBanner, "base64"),
    });
    await signature.waitForFunction(() =>
      document.getElementById("info").textContent.includes("vorher.png"),
    );
    await signature.locator("#url").fill("https://example.org/vorher");
    const previous = await banner.getAttribute("src");
    await signature.locator("#personSettings summary").click();
    await signature.locator("#personName").fill("Banner-Test");
    await signature.locator("#linkSettings summary").click();
    const popup = context.waitForEvent("page");
    await signature.locator("#designBanner").click();
    const designer = await popup;
    await designer
      .getByRole("heading", { name: "MKW – E-Mail-Signatur", exact: true })
      .waitFor({ timeout: 8000 })
      .catch(async (cause) => {
        throw new Error(
          (await designer.locator("#templateStatus").textContent()) ||
            "Vorlage nicht geöffnet",
          { cause },
        );
      });
    await designer.locator("#templateProjectName").fill("Winterkonzert");
    const photo = await designer.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 840;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#314b90";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await designer
      .locator("[data-template-upload][data-channel=image]")
      .setInputFiles({
        name: "testfoto.png",
        mimeType: "image/png",
        buffer: Buffer.from(photo, "base64"),
      });
    const toggle = designer.getByRole("checkbox", {
      name: "MKW-Logo anzeigen",
    });
    assert.equal(await toggle.isChecked(), true);
    await toggle.uncheck();
    assert.equal(await toggle.isChecked(), false);
    await toggle.check();
    const badge = designer.getByRole("checkbox", { name: "Störer anzeigen" });
    const badgeText = designer.getByRole("textbox", {
      name: "Text: Störertext",
    });
    assert.equal(await badge.isChecked(), false);
    assert.equal(await badgeText.isVisible(), false);
    await badge.check();
    await badgeText.fill("Neu");
    await badge.uncheck();
    assert.equal(await badgeText.isVisible(), false);
    await badge.check();
    assert.equal(await badgeText.inputValue(), "Neu");
    const credit = designer.getByRole("textbox", {
      name: "Text: Bildnachweis (optional)",
    });
    assert.equal(
      await credit.inputValue(),
      "",
      "credits must default to blank",
    );
    const formatSelect = designer.locator(
      '[data-template-layer="auftakt-5"] [data-template-format]',
    );
    await formatSelect.focus();
    const formats = await formatSelect.locator("option").allTextContents();
    assert.deepEqual(formats.slice(1, 4), ["Übertitel", "Titel", "Untertitel"]);
    await credit.fill("© Fotografin Beispiel");
    await designer.locator("#templateCreate").click();
    try {
      await designer
        .locator("#templateGallery:not([open])")
        .waitFor({ state: "attached", timeout: 8000 });
    } catch (error) {
      throw new Error(await designer.locator("#templateStatus").textContent(), {
        cause: error,
      });
    }
    await waitForProjectReady(designer);
    const titleFont = await designer.evaluate(
      () => p.carousel.objects.find(({ type }) => type === "text").font,
    );
    assert.equal(titleFont, "Replica LL Regular");
    assert.deepEqual(
      await designer.evaluate(() => {
        const objects = p.carousel.objects;
        const shape = objects.find(({ name }) => name === "Störer – Kreis");
        const text = objects.find(({ name }) => name === "Störertext");
        const main = objects.find(
          ({ name }) => name === "Übertitel, Konzerttitel und Termin",
        );
        return [
          p.carousel.folders.find(({ id }) => id === shape.folderId).visible,
          shape.visible,
          text.visible,
          shape.folderId === text.folderId,
          text.text,
          main.textStyles.map(({ size }) => size),
        ];
      }),
      [true, true, true, true, "Neu", [30, 60, 24]],
    );
    const authoredCredit = await designer.evaluate(
      () =>
        p.carousel.objects.find(
          ({ name }) => name === "Bildnachweis (optional)",
        )?.text,
    );
    assert.equal(authoredCredit, "© Fotografin Beispiel");
    const logo = await designer.evaluate(() => {
      const logo = p.carousel.objects.find(({ type }) => type === "logo");
      return (
        logo && [logo.name, logo.source, logo.x, logo.y, logo.artboardScoped]
      );
    });
    assert.deepEqual(logo, ["MKW-Logo", "white", 34, 24, true]);
    await designer.locator("#carouselExport").click();
    const downloadEvent = designer.waitForEvent("download");
    await designer.locator("#signatureBannerDownload").click();
    const download = await downloadEvent;
    if (process.env.MKW_TEST_OUTPUT)
      await download.saveAs(
        require("./browser.cjs").artifact("Konzertbanner.jpg"),
      );
    assert.match(download.suggestedFilename(), /-Konzertbanner\.jpg$/);
    assert.equal(
      await banner.getAttribute("src"),
      previous,
      "archive download must not replace banner",
    );
    await designer.locator("#signatureBannerSend").click();
    await designer
      .getByRole("status")
      .filter({ hasText: "Konzertbanner übernommen." })
      .waitFor();
    assert.equal(
      await signature.locator("#url").inputValue(),
      "https://example.org/vorher",
    );
    await designer
      .getByText("Konzert-URL beibehalten.", { exact: false })
      .waitFor();
    assert.equal(
      await signature.locator("#personName").inputValue(),
      "Banner-Test",
    );
    assert.notEqual(await banner.getAttribute("src"), previous);
    assert.match(await banner.getAttribute("src"), /^data:image\/jpeg/);
    assert.equal(await banner.evaluate((img) => img.naturalWidth), 840);
    const whiteLogoPixels = await banner.evaluate(async (img) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(34, 24, 232, 44).data;
      let white = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 235 && pixels[i + 1] > 235 && pixels[i + 2] > 235)
          white++;
      return white;
    });
    assert(
      whiteLogoPixels > 40,
      "the transferred JPEG contains the white logo",
    );
    const whiteCreditPixels = await banner.evaluate(async (img) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(420, 327, 386, 23).data;
      let white = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 225 && pixels[i + 1] > 225 && pixels[i + 2] > 225)
          white++;
      return white;
    });
    assert(
      whiteCreditPixels > 20,
      "the transferred JPEG contains the supplied credit",
    );
    await signature
      .locator("#url")
      .fill("https://www.musikkollegium.ch/programm");
    assert.equal(
      await banner.evaluate((img) => img.closest("a")?.href),
      "https://www.musikkollegium.ch/programm",
    );
    await signature.close();
    await designer.locator("#signatureBannerSend").click();
    await designer
      .getByText("Der Signatur-Tab antwortet nicht.", { exact: false })
      .waitFor();
    assert(await designer.locator("#signatureBannerDownload").isEnabled());
    console.log(
      "PASS Designer banner template: direct transfer, URL preserved, independent JPEG, closed receiver fallback",
    );
  } finally {
    await context.close();
  }
};

if (require.main === module) {
  const { launch } = require("./browser.cjs");
  (async () => {
    const browser = await launch();
    try {
      await module.exports(
        browser,
        new URL("../", process.env.STUDIO_URL).href,
      );
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
