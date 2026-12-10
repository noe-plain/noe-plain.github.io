const assert = require("node:assert/strict");
const { launch, waitForProjectReady } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const open = async (surface) => {
      await surface.locator("#startTemplates").click();
      await surface.locator("#templateSearch").fill("FD-Kampagne");
      await surface.locator('[data-template-id="mkw-fd-kampagne"]').click();
      await surface.locator("#templateCampaignName").waitFor();
    };
    const saved = (surface) =>
      surface.waitForFunction(() =>
        document
          .querySelector("#templateCampaignDraftStatus")
          .textContent.includes("Entwurf in diesem Browser gespeichert."),
      );
    const data = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 180;
      canvas.height = 100;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#315bcc";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL().split(",")[1];
    });
    const photos = ["Bühne.png", "Orchester.png"].map((name) => ({
      name,
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    }));
    await page.goto(process.env.STUDIO_URL);
    await open(page);
    await page.locator("#templateCampaignName").fill("Lokaler Entwurf");
    await page.locator("#templateCampaignCode").fill("FD");
    await page.locator("#templateCampaignDate").fill("KONZERT");
    await page.locator("#templateCampaignTitle").fill("Im Stadthaus");
    await page.locator("#templateCampaignSubtitle").fill("SA – 19.00 UHR");
    await page.locator("#templateCampaignPhoto").setInputFiles(photos);
    await page.locator(".fd-crop-strip button").first().waitFor();
    await page.locator("#templateCampaignCredit").fill("© Test");
    await page.locator('[data-fd-crop="zoom"]').fill("135");
    await page.locator(".fd-crop-strip button").nth(1).click();
    await page.locator('[data-fd-crop="zoom"]').fill("170");
    await saved(page);
    await page.locator("#templateCampaignTitle").fill("Vor dem Schliessen");
    await page.locator("#closeTemplateGallery").click();
    await open(page);
    assert.equal(
      await page.locator("#templateCampaignTitle").inputValue(),
      "Vor dem Schliessen",
    );
    await page.reload();
    await open(page);
    for (const [id, expected] of Object.entries({
      Name: "Lokaler Entwurf",
      Code: "FD",
      Date: "KONZERT",
      Title: "Vor dem Schliessen",
      Subtitle: "SA – 19.00 UHR",
      Credit: "© Test",
    }))
      assert.equal(
        await page.locator("#templateCampaign" + id).inputValue(),
        expected,
        id,
      );
    assert.match(
      await page.locator("#templateCampaignFiles").textContent(),
      /2 Bilder ausgewählt – 4 Ausgaben/,
    );
    assert.match(
      await page.locator("#templateCampaignPicture").textContent(),
      /1:1.*Bühne/,
    );
    assert.equal(
      await page.locator('[data-fd-crop="zoom"]').inputValue(),
      "170",
    );
    await page.locator(".fd-crop-strip button").first().click();
    assert.equal(
      await page.locator('[data-fd-crop="zoom"]').inputValue(),
      "135",
    );
    await page.locator(".fd-crop-image").evaluate((img) => img.decode());
    const secondary = await context.newPage();
    await secondary.goto(process.env.STUDIO_URL);
    await saved(page);
    await open(secondary);
    await page.locator("#templateCampaignTitle").fill("Frischer Stand");
    await saved(page);
    await secondary.locator("#templateCampaignTitle").fill("Veralteter Tab");
    await secondary.waitForFunction(() =>
      document
        .querySelector("#templateCampaignDraftStatus")
        .textContent.includes("anderen Tab"),
    );
    await secondary.close();
    assert.equal(
      await page.evaluate(
        async () => (await MKWTemplateCampaignDraft.load()).fields.title,
      ),
      "Frischer Stand",
    );
    await page.locator('#templateCampaign button[type="submit"]').click();
    await waitForProjectReady(page);
    await page.waitForFunction(
      async () => !(await MKWTemplateCampaignDraft.load()),
    );
    assert(await page.evaluate(() => p.campaign.rows.length === 2));
    await page.reload();
    await open(page);
    await page.locator("#templateCampaignTitle").fill("Zum Verwerfen");
    await saved(page);
    await page.locator("#templateCampaignDraftDiscard").click();
    await page.locator("[data-feedback-confirm]").click();
    await page
      .locator("#templateCampaignDraftDiscard")
      .waitFor({ state: "hidden" });
    assert.equal(await page.locator("#templateCampaignTitle").inputValue(), "");
    assert.equal(
      await page.evaluate(() => MKWTemplateCampaignDraft.load()),
      null,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS local draft images, two crops, texts, credits, close/reload, tab conflicts, conversion and discard",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
