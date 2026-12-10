const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { launch, waitForProjectReady, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1020 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startTemplates").click();
    await page.locator("#templateSearch").fill("FD-Kampagne");
    const template = page.locator('[data-template-id="mkw-fd-kampagne"]');
    assert.equal(await page.locator("[data-template-id]:visible").count(), 1);
    await template.click();
    await page.locator("#templateCampaignName").fill("Konzert im Stadthaus");
    await page.locator("#templateCampaignCode").fill("MKW");
    await page.locator("#templateCampaignDate").fill("ABO-KONZERT");
    await page
      .locator("#templateCampaignTitle")
      .fill("KONZERT IM\nSTADTHAUS".replace("\n", " "));
    await page
      .locator("#templateCampaignSubtitle")
      .fill("SA 19. DEZ – 19.00 UHR");
    const first = path.resolve("testbilder/260831_A1_Probe_c-noe-plain-4.jpg"),
      second = path.resolve("testbilder/260831_A1_Probe_c-noe-plain-5.jpg");
    const chooser = page.waitForEvent("filechooser");
    await page.locator("#templateCampaignPick").press("Enter");
    await (await chooser).setFiles(first);
    const firstCredit = page.locator("#templateCampaignCredit");
    await firstCredit.fill("© Noé Plain");
    await page.locator('[data-fd-crop="zoom"]').fill("125");
    const urlBefore = page.url();
    const dropResult = await page
      .locator("#templateCampaignDrop")
      .evaluate((zone, payload) => {
        const transfer = new DataTransfer();
        const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
        transfer.items.add(
          new File([bytes], "260831_A1_Probe_c-noe-plain-5.jpg", {
            type: "image/jpeg",
          }),
        );
        transfer.items.add(
          new File([bytes], "Vorübergehendes Foto.jpg", { type: "image/jpeg" }),
        );
        transfer.items.add(
          new File(["kein Bild"], "Dokument.txt", { type: "text/plain" }),
        );
        transfer.items.add(
          new File(["defekte Bilddaten"], "Kaputtes Bild.jpg", {
            type: "image/jpeg",
          }),
        );
        zone.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        const highlighted = zone.classList.contains("is-dragover");
        const accepted = !zone.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        return [highlighted, accepted, zone.classList.contains("is-dragover")];
      }, fs.readFileSync(second).toString("base64"));
    assert.deepEqual(dropResult, [true, true, false]);
    assert.equal(page.url(), urlBefore);
    const snackbar = page.locator("#templateGallery #studioSnackbar");
    await snackbar.waitFor();
    assert.match(await snackbar.textContent(), /Kaputtes Bild\.jpg.*nicht lesbar/);
    assert.equal(await snackbar.getAttribute("aria-hidden"), "true");
    const alert = page.locator("#templateCampaignFileError[role=alert]");
    assert.equal(await alert.textContent(), await snackbar.textContent());
    assert(!await page.locator("#templateCampaign button[type=submit]").isDisabled());
    assert.match(
      await page.locator("#templateCampaignFileError").textContent(),
      /1 nicht hinzugefügt/,
    );
    assert.match(
      await page.locator("#templateCampaignFiles").textContent(),
      /3 Bilder ausgewählt – 6 Ausgaben/,
    );
    assert.equal(await firstCredit.inputValue(), "© Noé Plain");
    assert.equal(
      await page.locator('[data-fd-crop="zoom"]').inputValue(),
      "125",
    );
    await page.locator(".fd-crop-strip button").nth(4).click();
    await page
      .getByRole("button", { name: "Bild entfernen", exact: true })
      .click();
    assert.match(
      await page.locator("#templateCampaignFiles").textContent(),
      /2 Bilder ausgewählt – 4 Ausgaben/,
    );
    await page.locator(".fd-crop-strip button").first().click();
    assert.equal(await firstCredit.inputValue(), "© Noé Plain");
    assert.equal(
      await page.locator('[data-fd-crop="zoom"]').inputValue(),
      "125",
    );
    const cropBox = page.locator(".fd-crop-window"),
      sliders = page.locator(".fd-crop-controls input"),
      strip = page.locator(".fd-crop-strip button"),
      credit = page.locator("#templateCampaignCredit"),
      next = page.getByRole("button", { name: "Nächste Ausgabe" });
    assert.deepEqual(await strip.locator("span").allTextContents(), [
      "9:16",
      "1:1",
      "9:16",
      "1:1",
    ]);
    assert.equal(await cropBox.getAttribute("data-format"), "9:16");
    const checkGrid = async (width, columns) => {
      await page.setViewportSize({ width, height: 1050 });
      const geometry = await sliders.evaluateAll((inputs) => {
        const grid = inputs[0]
          .closest(".fd-crop-controls")
          .getBoundingClientRect();
        return inputs.map((input) => {
          const box = input.getBoundingClientRect();
          return {
            left: box.left,
            right: box.right,
            top: box.top,
            gridLeft: grid.left,
            gridRight: grid.right,
          };
        });
      });
      assert.equal(
        new Set(geometry.map((item) => item.top)).size,
        columns === 3 ? 1 : 3,
      );
      assert(Math.abs(geometry[0].left - geometry[0].gridLeft) < 3);
      assert(Math.abs(geometry.at(-1).right - geometry.at(-1).gridRight) < 3);
    };
    await checkGrid(1440, 3);
    await checkGrid(390, 1);
    await page.setViewportSize({ width: 1440, height: 1800 });
    await credit.fill("© Noé Plain");
    await sliders.nth(0).fill("160");
    await cropBox.locator(".fd-crop-image").evaluate((img) => img.decode());
    await cropBox.scrollIntoViewIfNeeded();
    const beforeDrag = await cropBox.boundingBox();
    const { x, y, width, height } = beforeDrag;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 34, y + height / 2 - 22, {
      steps: 7,
    });
    await page.mouse.up();
    assert.deepEqual(await cropBox.boundingBox(), beforeDrag);
    assert(Number(await sliders.nth(1).inputValue()) < 50);
    await sliders.nth(1).fill("20");
    await strip.first().press("ArrowRight");
    assert.equal(await cropBox.getAttribute("data-format"), "1:1");
    assert.equal(await sliders.nth(0).inputValue(), "100");
    assert.equal(await credit.inputValue(), "© Noé Plain");
    await sliders.nth(0).fill("135");
    await sliders.nth(2).fill("80");
    await next.click();
    assert.match(
      await page.locator("#templateCampaignPicture").textContent(),
      /Bild 2 von 2 – 9:16/,
    );
    assert.equal(await credit.inputValue(), "");
    await credit.fill("© Noé Plain");
    await page.locator(".fd-crop-all summary").click();
    await page.locator(".fd-crop-all button").nth(1).click();
    assert.equal(await sliders.nth(2).inputValue(), "80");
    await strip.nth(1).press("ArrowLeft");
    assert.equal(await sliders.nth(0).inputValue(), "160");
    assert.equal(await sliders.nth(1).inputValue(), "20");
    assert(
      await page
        .locator("#templateCampaignTitle")
        .evaluate(
          (field) =>
            !!(
              field.compareDocumentPosition(
                document.querySelector("#templateCampaignGallery"),
              ) & Node.DOCUMENT_POSITION_FOLLOWING
            ),
        ),
    );
    const design = page.locator(".fd-crop-design");
    assert.equal(
      await design.locator('[data-fd-preview-text="title"]').textContent(),
      "KONZERT IM STADTHAUS",
    );
    assert.equal(
      await design.locator(".fd-crop-design-credit").textContent(),
      "© Noé Plain",
    );
    const guide = () =>
      design.evaluate((el) =>
        parseFloat(el.style.getPropertyValue("--fd-bottom")),
      );
    assert(Math.abs((await guide()) - (500 / 1920) * 100) < 1e-8);
    await strip.nth(1).click();
    assert(Math.abs((await guide()) - (100 / 1080) * 100) < 1e-8);
    await strip.first().click();
    const shownShade = await design
      .locator(".fd-crop-shade")
      .evaluate((el) =>
        ["start", "end", "opacity"].map((name) =>
          parseFloat(el.style.getPropertyValue("--fd-shade-" + name)),
        ),
      );
    assert.equal(shownShade[2], 0.37);
    const overlays = await design
      .locator(".fd-crop-logo, .fd-crop-design-texts, .fd-crop-design-credit")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const css = getComputedStyle(node);
          return [css.filter, css.textShadow, css.boxShadow];
        }),
      );
    assert.deepEqual(
      overlays,
      Array.from({ length: 3 }, () => ["none", "none", "none"]),
    );
    const gap = await page.locator(".fd-crop-stage").evaluate((stage) => {
      const main = stage
        .querySelector(".fd-crop-window")
        .getBoundingClientRect();
      return (
        stage.querySelector("[data-fd-peek-next]").getBoundingClientRect()
          .left - main.right
      );
    });
    assert(Math.abs(gap - 8) < 1);

    assert(shownShade[0] < shownShade[1]);
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#templateGallery").evaluate((el) => (el.scrollTop = 0));
    await page.locator("#templateGallery").screenshot({
      path: artifact("FD-Vorlage-Komplette-Eingabemaske.png"),
      animations: "disabled",
    });
    await page.getByRole("button", { name: "In FD-Kampagnen öffnen" }).click();
    try {
      await waitForProjectReady(page);
    } catch (error) {
      console.error(await page.locator("#templateStatus").textContent());
      throw error;
    }
    const result = await page.evaluate(async () => {
      const q = snapshot();
      validate(q);
      validateCarousel(q);
      const before = q.carousel.objects
        .filter((o) => o.campaignRole === "titles")
        .map((o) => MKWCampaignTitles.read(o));
      const file = await MKWProjectFile.encode(q);
      const restored = MKWProjectAssets.hydrate(
        await MKWProjectFile.decode(file),
      );
      validate(restored);
      validateCarousel(restored);
      const after = restored.carousel.objects
        .filter((o) => o.campaignRole === "titles")
        .map((o) => MKWCampaignTitles.read(o));
      return {
        before,
        after,
        rows: restored.campaign.rows.length,
        dimensions: restored.boards.map((b) => [b.w, b.h]),
        contrasts: restored.carousel.artboards.map((a) => {
          const list = restored.carousel.objects.filter(
            (o) => o.pageId === a.id,
          );
          const index = list.findIndex(
              (o) => o.campaignRole === "template-contrast",
            ),
            shade = list[index];
          return (
            shade && {
              fades: [shade.startAlpha, shade.endAlpha, shade.opacity],
              stops: [shade.gradientStart.y, shade.gradientEnd.y],
              betweenPhotoAndText:
                list[index - 1]?.campaignRole === "background" &&
                index < list.findIndex((o) => o.campaignRole === "titles"),
            }
          );
        }),
        credits: restored.boards.map((b) => b.elements.copyright.text),
        creditLayers: restored.carousel.objects
          .filter((o) => o.campaignRole === "copyright")
          .map((o) => o.text),
        crops: restored.carousel.artboards.map((a) => {
          const o = restored.carousel.objects.find(
            (item) =>
              item.pageId === a.id && item.campaignRole === "background",
          );
          return [o.scale, o.panX, o.panY];
        }),
        fonts: restored.carousel.objects
          .filter((o) => o.campaignRole === "titles")
          .map((o) => [
            ...new Set([o.font, ...o.characterStyles.map((run) => run.font)]),
          ]),
        safe: restored.boards.map((b) => b.safe),
        sizes: restored.carousel.objects
          .filter((o) => o.campaignRole === "titles")
          .map((o) => o.textStyles.map((style) => style.size)),
        logos: restored.carousel.objects.filter(
          (o) => o.campaignRole === "logo",
        ).length,
      };
    });
    const dimensions = [
      [1080, 1920],
      [1080, 1080],
    ];
    const safe = [
      { top: 200, bottom: 500, left: 100, right: 100 },
      { top: 100, bottom: 100, left: 100, right: 100 },
    ];
    assert.deepEqual(result.dimensions, [...dimensions, ...dimensions]);
    assert.equal(result.rows, 2);
    assert.equal(result.logos, 4);
    assert.deepEqual(
      result.fonts,
      Array.from({ length: 4 }, () => ["Replica LL"]),
    );
    assert.deepEqual(
      result.sizes,
      Array.from({ length: 4 }, () => [70, 120, 55]),
    );
    assert.deepEqual(result.safe, [...safe, ...safe]);
    const copyrights = [
      "© Noé Plain",
      "© Noé Plain",
      "© Noé Plain",
      "© Noé Plain",
    ];
    assert.deepEqual(result.credits, copyrights);
    assert.deepEqual(result.creditLayers, copyrights);
    assert(Math.abs(result.crops[0][0] - 1.6) < 1e-8);
    assert(result.crops[0][1] > 0);
    assert(Math.abs(result.crops[1][0] - 1.35) < 1e-8);
    assert(result.crops[1][2] < 0);
    assert(
      result.crops
        .slice(2)
        .every(
          ([scale, x, y]) =>
            Math.abs(scale - 1) < 1e-8 &&
            Math.abs(x) < 1e-8 &&
            Math.abs(y) < 1e-8,
        ),
    );
    assert.equal(result.before.length, 4);
    for (const title of result.before)
      assert.equal(title.title, "KONZERT IM STADTHAUS");
    assert.deepEqual(result.before, result.after);
    assert(result.contrasts.every((shade) => shade?.betweenPhotoAndText));
    for (const shade of result.contrasts) {
      assert.deepEqual(shade.fades, [0, 1, 0.37]);
      assert(shade.stops[0] < shade.stops[1]);
    }
    for (const i of [0, 1])
      assert(
        Math.abs(result.contrasts[0].stops[i] * 100 - shownShade[i]) < 1e-8,
      );
    const previews = await page.evaluate(async () =>
      Promise.all(
        p.boards.map(async (b) => {
          const canvas = makeCanvas(b.w, b.h);
          await paint(exportContext(canvas), b);
          return canvas.toDataURL("image/jpeg", 0.87).split(",")[1];
        }),
      ),
    );
    previews.forEach((data, i) =>
      fs.writeFileSync(
        artifact("FD-Format-" + i + ".jpg"),
        Buffer.from(data, "base64"),
      ),
    );
    await page.setViewportSize({ width: 1620, height: 1040 });
    await page.evaluate(() => {
      const v = document.querySelector("#carouselViewport");
      carouselSetZoom(0.22);
      const a = p.carousel.artboards[0],
        origin = carouselOrigin(),
        box = v.getBoundingClientRect();
      v.scrollLeft += origin.left + a.x * carouselZoom - (box.left + 275);
      v.scrollTop += origin.top + a.y * carouselZoom - (box.top + 124);
    });
    await page.locator(".campaign-card").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: artifact("FD-Vorlage-Kompletter-Editor.png"),
      animations: "disabled",
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS gallery search → real FD project with 2 photos × 2 editable output formats, logo and concert text → validated MKW round-trip and rendered artwork",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
