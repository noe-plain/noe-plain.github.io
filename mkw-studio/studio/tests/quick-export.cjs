const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { inflateRawSync } = require("node:zlib");
const { PDFDocument } = require("pdf-lib");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");

async function takeDownload(page, trigger) {
  const [file] = await Promise.all([page.waitForEvent("download"), trigger()]);
  assert.equal(await file.failure(), null);
  return {
    name: file.suggestedFilename(),
    bytes: await fs.readFile(await file.path()),
  };
}

async function jpegSize(page, bytes) {
  assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  return page.evaluate(async (value) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(atob(value), (c) => c.charCodeAt(0))], {
        type: "image/jpeg",
      }),
    );
    const size = [image.width, image.height];
    image.close();
    return size;
  }, bytes.toString("base64"));
}

function zipEntries(bytes) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(end >= 0, "A ZIP needs an end-of-central-directory record");
  const count = bytes.readUInt16LE(end + 10);
  let cursor = bytes.readUInt32LE(end + 16);
  return Array.from({ length: count }, () => {
    assert.equal(bytes.readUInt32LE(cursor), 0x02014b50);
    const compression = bytes.readUInt16LE(cursor + 10);
    const size = bytes.readUInt32LE(cursor + 20);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const local = bytes.readUInt32LE(cursor + 42);
    const name = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const start =
      local +
      30 +
      bytes.readUInt16LE(local + 26) +
      bytes.readUInt16LE(local + 28);
    cursor += 46 + nameLength + extraLength + commentLength;
    const payload = bytes.subarray(start, start + size);
    assert(
      [0, 8].includes(compression),
      "Expected a normal stored or deflated ZIP",
    );
    return {
      name,
      bytes: compression === 8 ? inflateRawSync(payload) : payload,
    };
  });
}

function projectAndOutputs(archive, extension, count) {
  assert.match(archive.name, /\.zip$/i);
  const entries = zipEntries(archive.bytes);
  const projects = entries.filter(({ name }) => /\.mkw$/i.test(name));
  assert.equal(projects.length, 1, "Include one portable project in every ZIP");
  assert.match(projects[0].name, /^Projekt\/[^/]+\.mkw$/i);
  assert.deepEqual([...projects[0].bytes.subarray(0, 4)], [0x50, 0x4b, 3, 4]);
  const outputs = entries.filter(({ name }) => name.endsWith(extension));
  assert.equal(outputs.length, count);
  assert.equal(
    entries.length,
    count + 1,
    "Only selected outputs and one project",
  );
  return { outputs, project: projects[0] };
}

async function verifyProject(page, entry, expected) {
  const reopened = await page.evaluate(async (data) => {
    const file = new File(
      [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
      "Export.mkw",
    );
    const document = await MKWProjectFile.decode(file);
    return {
      title: document.meta.title,
      artboards: document.boards.length,
      rows: document.carousel?.pageStructure?.groups.map((row) => row.length),
      campaignRows: document.campaign?.rows.map((row) => row.pages.length),
      images: document.images.length,
    };
  }, entry.bytes.toString("base64"));
  assert.deepEqual(
    reopened,
    expected,
    "MKW decodes as the complete original document",
  );
}

async function pdfSizes(bytes) {
  assert.match(bytes.subarray(0, 8).toString(), /^%PDF-/);
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((p) => [p.getWidth(), p.getHeight()]);
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 950 },
      acceptDownloads: true,
    });
    const errors = [];
    const foreign = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (request) => {
      if (
        /^https?:/.test(request.url()) &&
        new URL(request.url()).origin !== new URL(process.env.STUDIO_URL).origin
      )
        foreign.push(request.url());
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("[data-project-mode=carousel]").click();
    await page.locator("#setupName").fill("Schnellexport Prüfung");
    await page.locator("#cw").fill("1080");
    await page.locator("#ch").fill("1350");
    await page.locator("#cn").fill("2");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);

    const ordinary = page.locator("#carouselExport");
    const dialog = page.locator("#exportDialog");
    const preset = dialog.locator("#exportPreset");
    const download = dialog.locator("#zip");
    const snapshot = () =>
      page.evaluate(() =>
        JSON.stringify([
          p.boards,
          p.carousel,
          p.meta,
          studioPreferences,
          revision,
        ]),
      );
    const waitIdle = () => page.waitForFunction(() => !busy);
    await ordinary.waitFor();
    await page.locator(".pages-legacy-thumb").first().click();
    await page.locator("#spreadNewRow").click();
    assert.deepEqual(
      await page.evaluate(() =>
        p.carousel.pageStructure.groups.map((group) => group.length),
      ),
      [2, 1],
    );

    await page.evaluate(() => {
      // Synthetic solid and contrasting shapes keep the test local and exports cheap.
      for (let i = 0; i < 2; i++) {
        const board = p.carousel.artboards[i];
        carouselSlideSelect(i);
        carouselObject("shape", {
          x: board.x + 50,
          y: board.y + 100,
          w: board.w - 100,
          h: board.h - 200,
          fill: i ? "#315baa" : "#bd1c40",
          strokeWidth: 0,
        });
      }
    });

    async function select(indices, cardCount = 3) {
      const cards = dialog.locator("[data-export-id]");
      assert.equal(await cards.count(), cardCount);
      await dialog.locator("#deselectAllExports").click();
      for (const n of indices) await cards.nth(n).check();
    }

    let downloadEvents = 0;
    page.on("download", () => downloadEvents++);
    await ordinary.click();
    await dialog.waitFor();
    await select([]);
    const beforeEmpty = await snapshot();
    await preset.selectOption("quick-instagram");
    assert(
      await download.isDisabled(),
      "With no slides selected, Instagram cannot export",
    );
    await preset.selectOption("quick-linkedin");
    assert(
      await download.isDisabled(),
      "With no slides selected, LinkedIn cannot export",
    );
    assert.equal(await snapshot(), beforeEmpty);
    assert.equal(
      downloadEvents,
      0,
      "Selecting presets never starts a download",
    );

    await select([0]);
    await preset.selectOption("quick-instagram");
    assert.match(await download.textContent(), /ZIP mit Projekt/);
    await page.waitForFunction(() =>
      /zzgl. MKW-Projekt/.test(
        document.querySelector("#exportTotal").textContent,
      ),
    );
    await page.screenshot({ path: artifact("quick-export-project-zip.png") });
    const beforeOne = await snapshot();
    const file = await takeDownload(page, () => download.press("Enter"));
    const one = projectAndOutputs(file, ".jpg", 1);
    assert.deepEqual(await jpegSize(page, one.outputs[0].bytes), [1080, 1350]);
    await verifyProject(page, one.project, {
      title: "Schnellexport Prüfung",
      artboards: 3,
      rows: [2, 1],
      campaignRows: undefined,
      images: 1,
    });
    await waitIdle();
    assert.equal(await snapshot(), beforeOne);

    await select([0, 1]);
    const beforeUniform = await snapshot();
    const zip = await takeDownload(page, () => download.click());
    const { outputs: entries } = projectAndOutputs(zip, ".jpg", 2);
    assert.equal(new Set(entries.map((x) => x.name)).size, 2);
    for (const output of entries) {
      assert.match(output.name, /\.jpe?g$/i);
      assert.deepEqual(await jpegSize(page, output.bytes), [1080, 1350]);
    }
    await waitIdle();
    assert.equal(await snapshot(), beforeUniform);

    await preset.selectOption("quick-linkedin");
    const choice = dialog.locator("#quickExportSize");
    assert(await choice.isHidden(), "Identical formats need no extra choice");
    const uniform = await takeDownload(page, () => download.press("Enter"));
    const uniformPDF = projectAndOutputs(uniform, ".pdf", 1).outputs[0];
    assert.deepEqual(await pdfSizes(uniformPDF.bytes), [
      [810, 1012.5],
      [810, 1012.5],
    ]);
    await waitIdle();
    assert.equal(await snapshot(), beforeUniform);

    await dialog.locator("#closeExport").click();
    await page.evaluate(() => {
      // Mixed formats in the same row can occur in old files. Current
      // editing deliberately applies size changes to the entire row.
      const format = { w: 1200, h: 800 };
      Object.assign(p.carousel.artboards[1], format, { name: "Querformat" });
      Object.assign(p.boards[1], format);
      validate(p);
      validateCarousel(p);
      carouselRefresh();
    });
    assert.deepEqual(
      await page.evaluate(() => p.boards.map(({ w, h }) => [w, h])),
      [
        [1080, 1350],
        [1200, 800],
        [1080, 1350],
      ],
      "Fixture: two distinct slide formats in the same row",
    );
    await page.setViewportSize({ width: 820, height: 560 });
    await ordinary.click();
    await select([0, 1]);
    const compactBeforeMixed = await snapshot();
    const downloadCount = downloadEvents;
    await preset.selectOption("quick-linkedin");
    await choice.waitFor();
    assert(
      await download.isDisabled(),
      "Mixed formats require an explicit size choice",
    );
    assert.equal(await choice.locator('option[value="1200x800"]').count(), 1);
    assert.equal(
      await choice
        .locator('option[data-recommended][value="1080x1350"]')
        .count(),
      1,
      "A tie recommends the first selected slide’s original size",
    );
    const suggestion = dialog.getByRole("button", {
      name: /Formatvorschlag .* übernehmen: 1080 × 1350 px/,
    });
    assert(
      await suggestion.evaluate((button) => {
        const r = button.getBoundingClientRect();
        const pane = button
          .closest(".export-settings-scroll")
          .getBoundingClientRect();
        return r.top >= pane.top && r.bottom <= pane.bottom;
      }),
      "The suggestion is fully visible without scrolling in 820 × 560",
    );
    await page.mouse.move(410, 47);
    await page.screenshot({
      path: artifact("quick-export-suggestion-compact.png"),
    });
    await suggestion.click();
    const compactImage = dialog.locator("#reviewImage:visible");
    await compactImage.waitFor();
    assert.equal(await choice.inputValue(), "1080x1350");
    assert.equal(await download.isEnabled(), true);
    assert.deepEqual(
      await compactImage.evaluate((img) => [
        img.naturalWidth,
        img.naturalHeight,
      ]),
      [1080, 1350],
    );
    assert.match(
      await dialog.locator("#reviewPosition").textContent(),
      /2 \/ 3/,
      "The existing carousel previews a slide that will be fitted",
    );
    const compact = await dialog.evaluate((element) => {
      const rect = (selector) =>
        element.querySelector(selector).getBoundingClientRect();
      const layout = rect(".export-layout");
      const image = rect("#reviewImage");
      const settings = rect(".export-settings-scroll");
      return {
        horizOverflow: element.scrollWidth > element.clientWidth + 1,
        imageFits:
          image.width >= 100 &&
          image.height >= 175 &&
          image.left >= layout.left &&
          image.right <= settings.left + 1,
        settingsFits: settings.width >= 250 && settings.right <= innerWidth,
      };
    });
    assert.deepEqual(compact, {
      horizOverflow: false,
      imageFits: true,
      settingsFits: true,
    });
    await page.screenshot({
      path: artifact("quick-export-compare-compact.png"),
    });
    await choice.selectOption("1200x800");
    assert.equal(
      downloadEvents,
      downloadCount,
      "Selecting common size must not download",
    );
    await dialog.locator("#closeReview").click();
    await dialog.locator("#closeExport").click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(
      downloadEvents,
      downloadCount,
      "Closing the export without confirming must not download",
    );
    assert.equal(await snapshot(), compactBeforeMixed);

    await page.setViewportSize({ width: 1500, height: 1000 });
    await ordinary.click();
    const beforeMixed = await snapshot();
    await preset.selectOption("quick-linkedin");
    await choice.selectOption("1200x800");
    const image = dialog.locator("#reviewImage:visible");
    await image.waitFor();
    assert.deepEqual(
      await image.evaluate((img) => [img.naturalWidth, img.naturalHeight]),
      [1200, 800],
    );
    await page.screenshot({ path: artifact("quick-export-format-choice.png") });
    await dialog.locator("#closeReview").click();
    const shared = await takeDownload(page, () => download.click());
    const sharedPDF = projectAndOutputs(shared, ".pdf", 1).outputs[0];
    assert.deepEqual(await pdfSizes(sharedPDF.bytes), [
      [900, 600],
      [900, 600],
    ]);
    await waitIdle();
    assert.equal(
      await snapshot(),
      beforeMixed,
      "Export preserves project and global Studio preferences",
    );

    await preset.selectOption("custom");
    assert(
      await choice.isHidden(),
      "Manual export does not enforce a common format",
    );
    await dialog.locator("[data-export-format=pdf]").click();
    await dialog.locator("#exportPreset").selectOption("original");
    const normal = await takeDownload(page, () => download.click());
    assert.deepEqual(await pdfSizes(normal.bytes), [
      [810, 1012.5],
      [900, 600],
    ]);
    await waitIdle();
    await dialog.locator("#closeExport").click();

    await page.evaluate(() => {
      const format = { w: 1080, h: 1350 };
      Object.assign(p.carousel.artboards[1], format);
      Object.assign(p.boards[1], format);
      const third = p.carousel.artboards[2];
      MKWArtboardUI.apply(2, { ...third, w: 1200, h: 800 }, true);
    });
    await ordinary.click();
    await select([0, 1, 2], 3);
    const beforeRows = await snapshot();
    await preset.selectOption("quick-linkedin");
    assert(
      await choice.isHidden(),
      "Different dimensions across homogeneous rows need no choice",
    );
    const rows = await takeDownload(page, () => download.click());
    const { outputs: rowPDFs } = projectAndOutputs(rows, ".pdf", 2);
    assert.equal(new Set(rowPDFs.map((row) => row.name)).size, 2);
    for (const row of rowPDFs) assert.match(row.name, /\.pdf$/i);
    assert.deepEqual(
      await Promise.all(rowPDFs.map((row) => pdfSizes(row.bytes))),
      [
        [
          [810, 1012.5],
          [810, 1012.5],
        ],
        [[900, 600]],
      ],
    );
    await waitIdle();
    assert.equal(await snapshot(), beforeRows);

    // FD builds image rows through its campaign document flow rather than
    // through Designer artboards. Exercise its shared export entry point.
    await dialog.locator("#closeExport").click();
    await page.reload();
    await page.locator("#startCampaignPreview").click();
    await page.locator("#setupName").fill("FD Bildreihen Prüfung");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.evaluate(async () => {
      const canvas = makeCanvas(64, 64);
      const context = canvas.getContext("2d");
      context.fillStyle = "#32768b";
      context.fillRect(0, 0, 64, 64);
      const data = canvas.toDataURL();
      const project = {
        ...snapshot(),
        images: [],
        boards: [],
        carousel: undefined,
        campaign: MKWCampaignUI.newState(),
      };
      for (const [i, w, h] of [
        [0, 480, 600],
        [1, 640, 480],
      ]) {
        const image = {
          id: uid(),
          name: `Reihe ${i + 1}.png`,
          width: 64,
          height: 64,
          data,
          original: data,
        };
        project.images.push(image);
        await MKWCampaignDocument.append(project, image, [
          basicBoard(image, w, h),
        ]);
      }
      MKWCampaignModel.reconcile(project, uid);
      await MKWProjects.startDocument(project);
    });
    await waitForProjectReady(page);
    assert.deepEqual(
      await page.evaluate(() => p.campaign.rows.map((row) => row.pages.length)),
      [1, 1],
    );
    await ordinary.click();
    await select([0], 2);
    await preset.selectOption("quick-linkedin");
    assert(
      await choice.isHidden(),
      "FD image rows keep their individually uniform formats",
    );
    const fdArchive = await takeDownload(page, () => download.click());
    const fd = projectAndOutputs(fdArchive, ".pdf", 1);
    assert.deepEqual(await pdfSizes(fd.outputs[0].bytes), [[360, 450]]);
    await verifyProject(page, fd.project, {
      title: "FD Bildreihen Prüfung",
      artboards: 2,
      rows: [1, 1],
      campaignRows: [1, 1],
      images: 2,
    });
    await waitIdle();

    assert.deepEqual(
      foreign,
      [],
      "Files stay local; no social platform requests",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS quick JPG and ZIP, same-size PDF, one PDF per row, inline size choices, explicit download, keyboard operation, normal PDF and unchanged project/preferences",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
