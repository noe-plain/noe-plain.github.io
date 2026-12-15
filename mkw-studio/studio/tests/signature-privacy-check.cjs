const assert = require("node:assert/strict");
module.exports = async function checkPrivacy(browser, base) {
  const context = await browser.newContext({
      viewport: { width: 1100, height: 1000 },
    }),
    page = await context.newPage(),
    external = [],
    errors = [],
    key = "mkw-signature-person-v3";
  try {
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://**", (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(base + "signaturgenerator/");
    const preview = page.frameLocator("#preview");
    await preview.locator("#signature > table").waitFor();
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    assert(await page.locator("#resetPerson").isVisible());
    await page.locator("#personSettings > summary").click();
    await page.locator("#personName").fill("Datenschutz Test");
    await page.locator("#position").fill("Testfunktion");
    await page.locator("#phone0").fill("123456789");
    await page.evaluate(() =>
      localStorage.setItem("signature-unrelated-test", "retain"),
    );
    const stored = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      key,
    );
    assert.equal(stored.personName, "Datenschutz Test");
    assert.equal(stored.position, "Testfunktion");
    assert.equal(stored.phone0, "123456789");
    assert.match(
      await page.locator("#privacyStatus").textContent(),
      /Lokal im Browser gespeichert/,
    );
    await page.reload();
    await preview.locator("#signature > table").waitFor();
    assert.equal(
      await page.locator("#personName").inputValue(),
      "Datenschutz Test",
    );
    await page.locator("#personSettings > summary").click();
    const attack =
      '<img src="https://example.invalid/xss" onerror="window.signatureXSS=true"> & "Test"';
    await page.locator("#personName").fill(attack);
    assert(
      (await preview.locator("#signature").textContent()).includes(attack),
    );
    assert.equal(
      await preview.locator('img[src*="example.invalid"]').count(),
      0,
    );
    assert.equal(await page.evaluate(() => window.signatureXSS), undefined);
    await page.reload();
    await preview.locator("#signature > table").waitFor();
    assert(
      (await preview.locator("#signature").textContent()).includes(attack),
    );
    await page.locator("#linkSettings > summary").click();
    await page.locator("#hosted").fill("https://example.invalid/banner.png");
    assert(await page.locator("#save").isDisabled());
    await page.locator("#url").fill("https://example.invalid/konzert");
    await page.locator("#logoUrl").fill("https://example.invalid/logo.png");
    assert(await page.locator("#remotePreviewNotice").isVisible());
    assert.equal(await preview.locator('img[src^="https:"]').count(), 0);
    const downloadEvent = page.waitForEvent("download");
    await page.locator("#save").click();
    const download = await downloadEvent,
      chunks = [];
    for await (const chunk of await download.createReadStream())
      chunks.push(chunk);
    const exported = Buffer.concat(chunks).toString();
    assert(
      exported.includes("&lt;img src=&quot;https://example.invalid/xss&quot;"),
    );
    assert(exported.includes('src="https://example.invalid/banner.png"'));
    assert(exported.includes('src="https://example.invalid/logo.png"'));
    assert(
      exported.includes(
        'href="https://www.instagram.com/musikkollegiumwinterthur/"',
      ),
    );
    await page.evaluate(async () => {
      window.signatureViolations = [];
      document.addEventListener("securitypolicyviolation", (e) =>
        signatureViolations.push(e.violatedDirective),
      );
      const inline = document.createElement("script");
      inline.textContent = "window.signatureUnexpectedScript=true";
      document.body.append(inline);
      const remote = document.createElement("script");
      remote.src = "https://example.invalid/tracker.js";
      document.body.append(remote);
      await fetch("https://example.invalid/api").catch(() => {});
    });
    await page.waitForFunction(
      () =>
        signatureViolations.some((x) => x.startsWith("script-src")) &&
        signatureViolations.includes("connect-src"),
    );
    assert.equal(
      await page.evaluate(() => window.signatureUnexpectedScript),
      undefined,
    );
    assert.deepEqual(
      external,
      [],
      "No external requests from inputs, hosted previews, scripts or API probes",
    );
    const peer = await page.context().newPage();
    await peer.goto(base + "signaturgenerator/");
    await peer.frameLocator("#preview").locator("#signature > table").waitFor();
    assert.equal(await peer.locator("#personName").inputValue(), attack);
    await page.bringToFront();
    await page.locator("#resetPerson").click();
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("signature-unrelated-test"),
      ),
      "retain",
    );
    for (const id of [
      "personName",
      "position",
      "season",
      "greetingName",
      "phone0",
      "phone1",
      "phone2",
    ])
      assert.equal(await page.locator("#" + id).inputValue(), "");
    assert.match(
      await page.locator("#privacyStatus").textContent(),
      /gelöscht/,
    );
    await peer.bringToFront();
    await peer.waitForFunction(
      () => document.getElementById("personName").value === "",
    );
    await peer.close();
    await page.bringToFront();
    await page.reload();
    await preview.locator("#signature > table").waitFor();
    assert.equal(await page.locator("#personName").inputValue(), "");
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    await page.locator("#personSettings > summary").click();
    await page.evaluate(() => {
      window.originalStorageSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function () {
        throw new DOMException("Blocked", "SecurityError");
      };
    });
    await page.locator("#personName").fill("Nur im Fenster");
    assert.match(
      await page.locator("#privacyStatus").textContent(),
      /Speichern nicht möglich/,
    );
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = originalStorageSet;
    });
    await page.locator("#personName").fill("Löschprobe");
    await page.evaluate(() => {
      window.originalStorageRemove = Storage.prototype.removeItem;
      Storage.prototype.removeItem = function () {
        throw new DOMException("Blocked", "SecurityError");
      };
    });
    await page.locator("#resetPerson").click();
    assert.equal(await page.locator("#personName").inputValue(), "Löschprobe");
    assert.match(
      await page.locator("#privacyStatus").textContent(),
      /nicht gelöscht/,
    );
    assert.equal(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).personName,
        key,
      ),
      "Löschprobe",
    );
    await page.evaluate(() => {
      Storage.prototype.removeItem = originalStorageRemove;
    });
    await page.locator("#resetPerson").click();
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    await page.evaluate((key) => localStorage.setItem(key, "{"), key);
    await page.reload();
    await preview.locator("#signature > table").waitFor();
    assert.match(
      await page.locator("#privacyStatus").textContent(),
      /nicht gelesen/,
    );
    await page.locator("#resetPerson").click();
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), key),
      null,
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
};
