const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { launch, waitForProjectReady, artifact } = require("./browser.cjs");

const svg = (content, attrs = 'viewBox="0 0 120 70"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${content}</svg>`;
const file = (name, xml, mimeType = "image/svg+xml") => ({
  name,
  mimeType,
  buffer: Buffer.from(xml),
});
const red = svg(
  '<defs><linearGradient id="colour"><stop stop-color="#f02010"/><stop offset="1" stop-color="#f02010"/></linearGradient></defs><rect x="10" y="10" width="72" height="40" fill="url(#colour)"/>',
);
const green = svg(
  '<rect x="10" y="10" width="72" height="40" style="fill: #20e050"/>',
  'width="1.25in" height="70px" viewBox="0 0 120 70"',
);
const unsupported = svg("<text x='5' y='26'>Text needs outlines</text>");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1450, height: 950 },
    });
    page.setDefaultTimeout(15000);
    const pageErrors = [],
      unexpected = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("request", (req) => {
      if (req.url().includes("svg-reference.test")) unexpected.push(req.url());
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("SVG Bildimport");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page
      .locator("#files")
      .setInputFiles(file("Formen.SVG", red, "application/octet-stream"));
    await page.waitForFunction(
      () => !busy && p.images.some((item) => item.name === "Formen.SVG"),
    );
    const targetId = await page.evaluate(() => {
      const asset = p.images.find((item) => item.name === "Formen.SVG");
      return p.carousel.objects.find(
        (candidate) => candidate.imageId === asset.id,
      ).id;
    });
    const read = () =>
      page.evaluate(async (id) => {
        const object = p.carousel.objects.find(
          (candidate) => candidate.id === id,
        );
        const asset = p.images.find((item) => item.id === object.imageId);
        const source = await image(asset.data);
        const canvas = makeCanvas(asset.width, asset.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(source, 0, 0);
        return {
          id: object.id,
          imageId: object.imageId,
          width: asset.width,
          height: asset.height,
          frame: [object.x, object.y, object.w, object.h],
          pixel: Array.from(ctx.getImageData(20, 20, 1, 1).data),
          transparent: Array.from(ctx.getImageData(0, 0, 1, 1).data),
          normalized:
            MKWProjectAssets.sourcePrefix(asset.data).startsWith(
              "data:image/png;base64,",
            ) &&
            MKWProjectAssets.sourcePrefix(asset.original).startsWith(
              "data:image/png;base64,",
            ),
          history: history.length,
          revision,
        };
      }, targetId);
    const initial = await read();
    assert.deepEqual([initial.width, initial.height], [120, 70]);
    assert.deepEqual(initial.pixel, [240, 32, 16, 255]);
    assert.deepEqual(initial.transparent, [0, 0, 0, 0]);
    assert(initial.normalized);
    const replace = async (payload) => {
      const waiting = page.waitForEvent("filechooser");
      await page.locator("#carouselReplace").click();
      await (await waiting).setFiles(payload);
    };
    await replace(file("Text.svg", unsupported));
    await page.waitForFunction(
      () =>
        !busy &&
        /Nur statische/.test(document.querySelector("#status").textContent),
    );
    assert.deepEqual(
      await read(),
      initial,
      "rejected replacement does not change project, canvas or undo",
    );
    await replace(file("Integral.svg", green));
    await page.waitForFunction(
      () => !busy && p.images.some((item) => item.name === "Integral.svg"),
    );
    const replaced = await read();
    assert.equal(replaced.id, initial.id);
    assert.notEqual(replaced.imageId, initial.imageId);
    assert.deepEqual(replaced.frame, initial.frame);
    assert.deepEqual([replaced.width, replaced.height], [120, 70]);
    assert.deepEqual(replaced.pixel, [32, 224, 80, 255]);
    assert.deepEqual(replaced.transparent, [0, 0, 0, 0]);
    const unsupportedXml = [
      svg(
        '<image href="https://svg-reference.test/logo.png" width="20" height="20"/>',
      ),
      svg('<rect width="1" height="1" fill="url(#unavailable)"/>'),
      svg('<rect width="1" height="1"/>', 'viewBox="0 0 0 10"'),
      svg('<path d="M 0 0 L 10 10"/>', 'width="9000" height="10"'),
      svg('<circle r="5"/>', ""),
      svg('<path d="M 0,0"'),
    ];
    const rejected = await page.evaluate(async (inputs) => {
      const results = [];
      for (const [i, text] of inputs.entries()) {
        try {
          await api(
            "/api/import",
            new File([text], "Beispiel-" + i + ".svg", {
              type: "image/svg+xml",
            }),
          );
        } catch (e) {
          results.push(e.message);
        }
      }
      return results;
    }, unsupportedXml);
    assert.equal(rejected.length, unsupportedXml.length);
    assert(rejected.every((message) => /^SVG:/.test(message)));
    await page.evaluate(() => (window.showSaveFilePicker = undefined));
    await page.locator("#save").click();
    const download = page.waitForEvent("download");
    await page.locator("#saveProject").click();
    const saved = artifact("svg-image-project.mkw");
    await (await download).saveAs(saved);
    await page.locator("#projectFile").setInputFiles(saved);
    await waitForProjectReady(page);
    const roundtrip = await read();
    assert.deepEqual(roundtrip.pixel, replaced.pixel);
    assert.deepEqual(roundtrip.transparent, replaced.transparent);
    assert(roundtrip.normalized);
    await page.locator("#carouselExport").click();
    await page.locator("[data-export-format=png]").click();
    await page
      .locator(".export-preview img")
      .first()
      .waitFor({ state: "visible" });
    const zip = page.waitForEvent("download");
    await page.locator("#zip").click();
    const exportPath = artifact("svg-image-png-export.zip");
    await (await zip).saveAs(exportPath);
    const encoded = execFileSync("python3", [
      "-c",
      "import base64,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); p,=[n for n in z.namelist() if n.endswith('.png')]; assert z.testzip() is None; print(base64.b64encode(z.read(p)).decode())",
      exportPath,
    ])
      .toString()
      .trim();
    assert(
      await page.evaluate(async (base64) => {
        const bitmap = await image("data:image/png;base64," + base64);
        const canvas = makeCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            pixels[i] === 32 &&
            pixels[i + 1] === 224 &&
            pixels[i + 2] === 80 &&
            pixels[i + 3] === 255
          )
            return true;
        }
        return false;
      }, encoded),
      "downloaded PNG contains the placed SVG's green pixels",
    );
    const campaign = await browser.newPage({
      viewport: { width: 1450, height: 950 },
    });
    await campaign.goto(process.env.STUDIO_URL);
    await campaign.locator("#startCampaignPreview").click();
    await campaign.locator("#setupName").fill("SVG in FD");
    await campaign.locator("#createProject").click();
    await waitForProjectReady(campaign);
    await campaign.locator("#files").setInputFiles(file("FD-Grafik.svg", red));
    await campaign.waitForFunction(() => !busy && p.campaign.rows.length === 1);
    assert(
      await campaign.evaluate(() =>
        Boolean(
          p.images.find(
            (item) =>
              item.name === "FD-Grafik.svg" &&
              item.width === 120 &&
              item.data.startsWith("data:image/png;base64,"),
          ),
        ),
      ),
    );
    await campaign.close();
    assert.deepEqual(unexpected, []);
    assert.deepEqual(pageErrors, []);
    console.log(
      "PASS SVG Designer placement/replacement, bounds, transparency, safe rejection, unchanged invalid undo and MKW round trip, actual PNG ZIP and FD import",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
