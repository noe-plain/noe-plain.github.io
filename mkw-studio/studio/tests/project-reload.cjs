const assert = require("node:assert/strict");
const { launch, startTestProject } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 820, height: 640 },
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Projekt für Neustart", {
      slides: 1,
    });
    const id = await page.evaluate(async () => {
      const other = MKWProjectAssets.capture(p);
      other.projectId = crypto.randomUUID();
      other.meta.title = "Anderes Projekt";
      await MKWProjectStore.save(other);
      p.meta.title = "Letzte Änderung";
      carouselObject("text", { text: "Grüezi aus dem Entwurf", w: 400, h: 70 });
      assertPending();
      function assertPending() {
        if (savedRevision === revision)
          throw Error("The fixture must be unsaved");
      }
      return p.projectId;
    });
    const reload = page.getByRole("button", {
      name: "Projekt neu laden",
      exact: true,
    });
    await reload.waitFor();
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      reload.click(),
    ]);
    await page.waitForFunction(
      (expected) =>
        typeof p !== "undefined" &&
        p.projectId === expected &&
        !document.querySelector("#startDialog").open,
      id,
    );
    assert.equal(await page.evaluate(() => p.meta.title), "Letzte Änderung");
    assert.equal(
      await page.evaluate(() =>
        p.carousel.objects.some((o) => o.text === "Grüezi aus dem Entwurf"),
      ),
      true,
    );
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("mkw-studio-reload")),
      null,
    );

    // Exercise a rejected save, and the tab-storage fallback, together.
    await page.evaluate(() => {
      MKWProjectStore.save = async () => {
        throw Error("Test: Speicherung nicht möglich");
      };
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, val) {
        if (key === "mkw-studio-reload")
          throw Error("Test: kein Session-Speicher");
        return set.call(this, key, val);
      };
      p.meta.title = "Absichtlich ungesichert";
      changed();
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      reload.click(),
    ]);
    await page.waitForFunction(
      (expected) =>
        typeof p !== "undefined" &&
        p.projectId === expected &&
        !document.querySelector("#startDialog").open,
      id,
    );
    assert.equal(await page.evaluate(() => p.meta.title), "Letzte Änderung");
    await page
      .locator("#studioSnackbar")
      .filter({
        hasText:
          "Die letzten Änderungen konnten vor dem Neuladen nicht sicher gespeichert werden.",
      })
      .waitFor();
    assert.equal(new URL(page.url()).hash, "");

    // An unavailable database must not leave the button spinning forever.
    await page.evaluate(() => {
      MKWProjectStore.save = () => new Promise(() => {});
      p.meta.title = "Sicherung reagiert nicht";
      changed();
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 11000 }),
      reload.click(),
    ]);
    await page.waitForFunction(
      (expected) =>
        typeof p !== "undefined" &&
        p.projectId === expected &&
        !document.querySelector("#startDialog").open,
      id,
    );
    await page.locator("#studioSnackbar").waitFor();
    assert.equal(await page.evaluate(() => p.meta.title), "Letzte Änderung");

    // Remove the existing copy: a forced reload must show an actionable
    // warning on the start screen, not reopen the unrelated project.
    await page.evaluate(async () => {
      await MKWProjectStore.remove(p.projectId);
      MKWProjectStore.save = async () => {
        throw Error("Test: kein gespeichertes Projekt");
      };
      p.meta.title = "Ohne Sicherung";
      changed();
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      reload.click(),
    ]);
    await page.locator("#startDialog[open]").waitFor();
    await page
      .locator("#startStatus")
      .filter({
        hasText: "Das letzte Projekt konnte nicht automatisch geöffnet werden.",
      })
      .waitFor();
    assert.notEqual(await page.evaluate(() => p.projectId), id);
    assert.deepEqual(errors, []);
    console.log(
      "PASS actual reload: exact project, unsaved edit, save failure and timeout, session-storage fallback and missing-project notice",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
