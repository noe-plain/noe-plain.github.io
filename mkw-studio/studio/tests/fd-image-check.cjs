const assert = require("node:assert/strict");
const { launch } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.addInitScript(() => {
      window.fdTests = { waiting: [], release: null };
      const paused = new Promise((resolve) => { window.fdTests.release = resolve; });
      const decode = window.createImageBitmap.bind(window);
      window.createImageBitmap = async (file, ...opts) => {
        if (file?.name?.startsWith("Wartet")) {
          window.fdTests.waiting.push(file.name);
          await paused;
        }
        return decode(file, ...opts);
      };
    });
    await page.goto(process.env.STUDIO_URL);
    async function openTemplate() {
      await page.locator("#startTemplates").click();
      await page.locator('[data-template-id="mkw-fd-kampagne"]').click();
      await page.locator("#templateCampaignName").waitFor();
    }
    await openTemplate();
    await page.locator("#templateCampaignName").fill("Bildprüfung");
    await page.locator("#templateCampaignTitle").fill("Probe");
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1800;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#75698a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
      const transfer = new DataTransfer();
      for (const name of ["Erstes.png", "Wartet 2.png", "Wartet 3.png", "Wartet 4.png"])
        transfer.items.add(new File([blob], name, { type: "image/png" }));
      const input = document.querySelector("#templateCampaignPhoto");
      input.files = transfer.files;
      input.dispatchEvent(new Event("change"));
    });
    await page.waitForFunction(() => window.fdTests.waiting.length >= 1);
    const crop = page.locator(".fd-crop-image");
    await page.waitForFunction(() => document.querySelector(".fd-crop-image").naturalWidth === 1280);
    assert.match(await page.locator("#templateCampaignPicture").textContent(), /Erstes\.png/);
    assert(await page.locator("#templateCampaign button[type=submit]").isDisabled());
    assert((await page.evaluate(() => window.fdTests.waiting.length)) <= 2);
    await page.locator("#templateCampaignCredit").fill("© Probe");
    await page.evaluate(() => window.fdTests.release());
    await page.waitForFunction(() => document.querySelector("#templateCampaignFiles").textContent.startsWith("4 Bilder"));
    assert.deepEqual(
      (await page.locator(".fd-crop-all li button").allTextContents()).filter((_, i) => i % 2 === 0).map(x => x.split(" – ").at(-1)),
      ["Erstes.png", "Wartet 2.png", "Wartet 3.png", "Wartet 4.png"],
    );
    assert.equal(await page.locator("#templateCampaignCredit").inputValue(), "© Probe");
    await page.waitForFunction(() => document.querySelector("#templateCampaignDraftStatus").textContent.includes("gespeichert"));
    await page.reload();
    await openTemplate();
    await page.waitForFunction(() => document.querySelector(".fd-crop-image").naturalWidth === 2400);
    assert.equal(await crop.evaluate(el => el.naturalWidth), 2400);
    assert.equal(await page.locator("#templateCampaignCredit").inputValue(), "© Probe");
    const navigation = await page.evaluate(() => {
      const strip = document.querySelector(".fd-crop-strip"),
        list = document.querySelector(".fd-crop-all ul");
      const observer = new MutationObserver(() => {});
      for (const node of [strip, list])
        observer.observe(node, { subtree: true, attributes: true, childList: true });
      strip.children[1].click();
      const changes = observer.takeRecords();
      observer.disconnect();
      return {
        count: changes.length,
        touchedUnchangedSlots: changes.some(({ target }) =>
          [...Array.from(strip.children).slice(2), ...Array.from(list.children).slice(2)]
            .some((slot) => slot.contains(target)),
        ),
        selection: [...strip.children].map((item) => item.getAttribute("aria-pressed")),
        listSelection: [...list.querySelectorAll("button")].map((item) => item.getAttribute("aria-current")),
        tabStops: [...strip.children].map((item) => item.tabIndex),
      };
    });
    assert.equal(navigation.count, 6);
    assert.equal(navigation.touchedUnchangedSlots, false);
    assert.deepEqual(navigation.selection, ["false", "true", ...Array(6).fill("false")]);
    assert.deepEqual(navigation.listSelection, navigation.selection);
    assert.deepEqual(navigation.tabStops, [-1, 0, ...Array(6).fill(-1)]);
    console.log("PASS early preview while other files are still decoding, ordered batch and original pixels in saved draft.");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
