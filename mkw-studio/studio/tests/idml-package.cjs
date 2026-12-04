const assert = require("node:assert/strict"),
  { createHash } = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
const { launch, waitForProjectReady } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("IDML ohne Projektänderung");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    const combined = require("./fixtures/idml-batch-test.json");
    const result = await page.evaluate((combinedModel) => {
      const before = JSON.stringify(snapshot()),
        revisionBefore = revision,
        undo = history.length,
        redo = future.length,
        bytes = MKWIDML.emptyPage({ w: 800, h: 1000, name: "MKW & <Test> 🎶" });
      const textFrame = MKWIDML.oneTextFrame({
        w: 800,
        h: 1000,
        name: "MKW IDML Textrahmen Test",
        text: "Grüezi & willkommen im MKW-Studio!",
      });
      const pages = MKWIDML.textFramePerPage({
        name: "MKW IDML Mehrseitentest",
        pages: [
          { w: 800, h: 1000, text: "Seite 1: Hochformat" },
          { w: 1080, h: 720, text: "Seite 2: Querformat" },
        ],
      });
      const combinedBytes = MKWIDML.textFramePerPage(combinedModel);
      let rejected = false;
      try {
        MKWIDML.emptyPage({ w: 0, h: 750 });
      } catch {
        rejected = true;
      }
      return {
        bytes: [...bytes],
        textFrame: [...textFrame],
        pages: [...pages],
        combinedBytes: [...combinedBytes],
        rejected,
        same:
          before === JSON.stringify(snapshot()) &&
          revisionBefore === revision &&
          undo === history.length &&
          redo === future.length,
        psdAvailable: !document.querySelector("#savePSD").hidden,
      };
    }, combined);
    assert(result.same);
    assert(result.rejected);
    assert(result.psdAvailable);
    const bytes = Buffer.from(result.bytes);
    assert.deepEqual(
      bytes,
      fs.readFileSync(path.join(__dirname, "../examples/idml-empty-page.idml")),
    );
    const parsed = JSON.parse(
      execFileSync(
        "python3",
        [path.join(__dirname, "verify-idml-package.py")],
        { input: bytes },
      ).toString(),
    );
    assert.deepEqual(
      [parsed.width, parsed.height, parsed.pages],
      [600, 750, 1],
    );
    const textBytes = Buffer.from(result.textFrame);
    assert.equal(
      createHash("sha256").update(textBytes).digest("hex"),
      "3ae3fc0b61f07ec1e63156baa2269e38b8586da47c2b2317b677bf45e314bab2",
      "Browser output must remain byte-identical with the natively accepted F01 fixture",
    );
    const textReport = JSON.parse(
      execFileSync(
        "python3",
        [path.join(__dirname, "verify-idml-package.py")],
        { input: textBytes },
      ).toString(),
    );
    assert.deepEqual(
      [
        textReport.width,
        textReport.height,
        textReport.pages,
        textReport.font,
        textReport.text,
      ],
      [600, 750, 1, "Arial", "Grüezi & willkommen im MKW-Studio!"],
    );
    assert.equal(
      createHash("sha256").update(Buffer.from(result.pages)).digest("hex"),
      "1fe4725b523d1b66193f480e4a36db91441f333d589b142ff58f8e02e46497a3",
      "Multi-page fixture bytes match the file prepared for native testing",
    );
    const report = JSON.parse(
      execFileSync(
        "python3",
        [path.join(__dirname, "verify-idml-package.py")],
        { input: Buffer.from(result.pages) },
      ).toString(),
    );
    assert.equal(report.spreads, 2);
    assert.deepEqual(
      report.records.map(({ width, height, text }) => [width, height, text]),
      [
        [600, 750, "Seite 1: Hochformat"],
        [810, 540, "Seite 2: Querformat"],
      ],
    );
    const batch = Buffer.from(result.combinedBytes);
    assert.equal(
      createHash("sha256").update(batch).digest("hex"),
      "641dffa87da1607d879dda323d548ccbe378fc7ac3f244793eb239c793a49530",
    );
    const batchReport = JSON.parse(
      execFileSync(
        "python3",
        [path.join(__dirname, "verify-idml-package.py")],
        { input: batch },
      ).toString(),
    );
    assert.deepEqual(
      batchReport.records.map(({ style, size }) => [style, size]),
      [
        ["Regular", 18],
        ["Bold", 26],
      ],
    );
    assert.deepEqual(
      batchReport.records[1].graphic.matrix,
      [1.2, 0, 0, 1.2, -70, -35],
    );
    console.log(
      "PASS browser-generated empty and F01 IDML match native-tested examples; multi-page ZIP/XML retains sizes and isolated stories; project/history unchanged and PSD retained",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
