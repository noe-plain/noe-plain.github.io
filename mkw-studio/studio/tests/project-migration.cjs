const assert = require("node:assert/strict");
(async () => {
  const browser = await require("./browser.cjs").launch();
  try {
    const page = await browser.newPage(),
      errors = [],
      url = process.env.STUDIO_URL || "http://127.0.0.1:8912/";
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/storage-seed.html", (route) =>
      route.fulfill({ contentType: "text/html", body: "Migration test" }),
    );
    await page.goto(new URL("storage-seed.html", url).href);
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open("mkw-studio:/", 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore("projects");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result,
              transaction = db.transaction("projects", "readwrite");
            transaction
              .objectStore("projects")
              .put(
                {
                  version: 1,
                  meta: {
                    date: "",
                    code: "ALT",
                    title: "Alte Browsersicherung",
                    start: 1,
                    concert: "",
                    headline: "",
                    subtitle: "",
                  },
                  images: [],
                  boards: [],
                  fonts: [],
                  logos: [],
                },
                "autosave",
              );
            transaction.oncomplete = () => {
              db.close();
              resolve();
            };
          };
        }),
    );
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
      window.showOpenFilePicker = undefined;
    });
    await page.goto(url);
    await require("./browser.cjs").openLatestProject(page);
    await page.waitForFunction(() => !busy);
    assert.equal(
      await page.evaluate(() => p.meta.title),
      "Alte Browsersicherung · Kopie",
    );
    assert(await page.evaluate(() => !!p.campaign));
    assert.equal(
      await page.evaluate(async () => (await MKWProjectStore.list()).length),
      2,
    );
    // Real separate assets: removal releases one blob and retains assets owned by another project.
    const gc = await page.evaluate(async () => {
      const a = fresh(),
        b = fresh(),
        image = (colour) => {
          const c = makeCanvas(20, 20);
          c.getContext("2d").fillStyle = colour;
          c.getContext("2d").fillRect(0, 0, 20, 20);
          const data = c.toDataURL();
          return {
            id: uid(),
            name: colour,
            data,
            original: data,
            width: 20,
            height: 20,
          };
        };
      a.images = [image("#ff0000"), image("#00ff00")];
      a.boards = a.images.map((im) => basicBoard(im));
      b.images = [a.images[0]];
      b.boards = [basicBoard(b.images[0])];
      const count = () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open("mkw-studio:/", 2);
          request.onsuccess = () => {
            const db = request.result,
              tx = db.transaction("assets"),
              get = tx.objectStore("assets").count();
            get.onsuccess = () => {
              resolve(get.result);
              db.close();
            };
          };
          request.onerror = () => reject(request.error);
        });
      const baseline = await count();
      const first = await MKWProjectStore.save(a);
      await MKWProjectStore.save(b);
      const before = await count();
      a.boards = [];
      a.images = [];
      await MKWProjectStore.save(a, first.version);
      return {
        baseline,
        before,
        after: await count(),
        retained: (await MKWProjectStore.open(b.projectId)).project.images
          .length,
      };
    });
    assert.equal(gc.before, gc.baseline + 2);
    assert.equal(gc.after, gc.baseline + 1);
    assert.equal(gc.retained, 1);
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.evaluate(async () => {
      p.meta.title = "Fallback bleibt im Browser";
      touchMeta();
      await autosave();
    });
    assert.equal(downloads, 0);
    await page.locator("#save").click();
    assert.match(
      await page.locator("#saveLocationHint").textContent(),
      /Download.*Browser-Einstellung/,
    );
    assert.equal(
      await page.locator("#saveProject strong").textContent(),
      "MKW-Datei herunterladen",
    );
    const downloading = page.waitForEvent("download");
    await page.locator("#saveProject").click();
    assert((await downloading).suggestedFilename().endsWith(".mkw"));
    assert.equal(downloads, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS legacy autosave migration, cross-project binary deduplication and garbage collection, unsupported-browser autosave without downloads and explicit MKW download",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
