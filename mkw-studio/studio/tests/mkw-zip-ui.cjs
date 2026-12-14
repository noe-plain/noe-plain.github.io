const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const {
  launch,
  waitForProjectReady,
  openLatestProject,
  artifact,
} = require("./browser.cjs");

async function fileHash(file) {
  const hash = createHash("sha256");
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest("hex");
}

async function openMkw(page, file) {
  await page.locator("#projectFile").setInputFiles(file);
  try {
    await waitForProjectReady(page);
  } catch (error) {
    const state = await page.evaluate(() => ({
      busy,
      notice: document.querySelector("[data-notice-message]")?.textContent,
      status: document.querySelector("#status").textContent,
      dialogs: [...document.querySelectorAll("dialog[open]")].map((d) => d.id),
    }));
    throw Error("MKW did not open: " + JSON.stringify(state), { cause: error });
  }
  await page.waitForFunction(
    () => !document.querySelector("#projectOpeningDialog"),
  );
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startOpen:enabled").waitFor();
    if (process.env.MKW_ZIP_CODEC_ONLY) {
      const version = await page.evaluate(async () => {
        const project = fresh();
        const image = makeCanvas(32, 32).toDataURL();
        project.images = [{ id: uid(), width: 32, height: 32, data: image }];
        project.boards = [basicBoard(project.images[0], 360, 480)];
        project.meta.title = "MKW ZIP · Codec";
        const archive = await MKWProjectFile.encodeZip(project);
        const decoded = await MKWProjectFile.decode(archive);
        if (
          decoded.meta.title !== project.meta.title ||
          decoded.images[0].data !== image
        )
          throw Error("MKW-ZIP-Rundlauf verlor Daten.");
        return (
          await (
            await import("./static/mkw-zip/zip-reader.mjs")
          ).openMkwZip(archive)
        ).manifest.formatVersion;
      });
      assert.equal(version, 3);
      console.log(
        "PASS binary image and editable model roundtrip through the versioned ZIP worker.",
      );
      return;
    }
    const title = "MKW ZIP · Prüftitel";
    await page.evaluate(async (title) => {
      const q = fresh();
      const c = makeCanvas(96, 96);
      const ctx = exportContext(c);
      ctx.fillStyle = "#406d8c";
      ctx.fillRect(0, 0, c.width, c.height);
      const data = c.toDataURL();
      q.meta.title = title;
      q.images = [
        {
          id: uid(),
          width: 96,
          height: 96,
          name: "Probe",
          data,
          original: data,
        },
      ];
      q.boards = [
        basicBoard(q.images[0], 360, 480),
        basicBoard(q.images[0], 360, 480),
      ];
      q.boards[0].elements.title.text = "Erste Seite";
      q.boards[1].elements.title.text = "Zweite Seite";
      const project = await MKWCampaignMigration.prepare(q);
      project.meta.title = title;
      await MKWProjects.startDocument(project);
      document.querySelector("#startDialog").close();
    }, title);
    await waitForProjectReady(page);
    const save = page.locator("#save");
    const snackbar = page.locator("#studioSnackbar");
    await page.evaluate(() => {
      window.showSaveFilePicker = async () => {
        throw Error("Speicherort für die Prüfung nicht verfügbar.");
      };
    });
    await save.click();
    await page.locator("#saveProject").click();
    const saveError = page.locator("#psdStatus.save-error");
    await saveError.waitFor();
    assert.match(await saveError.textContent(), /Speicherort.*nicht verfügbar/);
    assert.equal(await snackbar.count(), 0);
    assert.equal(await save.getAttribute("data-file-saved"), null);
    await page.locator("#closeSave").click();
    const storageNotice = page.locator("#projectStorageNotice");
    assert.match(
      await storageNotice.locator("[data-notice-message]").textContent(),
      /Speichern nicht abgeschlossen/,
    );
    assert.equal(await storageNotice.getAttribute("role"), "alert");
    await save.click();
    await page.evaluate(() => {
      window.showSaveFilePicker = async () => {
        throw new DOMException("Abgebrochen", "AbortError");
      };
    });
    await page.locator("#saveProject").click();
    await page.getByText("Speichern abgebrochen.", { exact: true }).waitFor();
    assert.equal(await save.getAttribute("data-file-saved"), null);
    assert.equal(await snackbar.count(), 0);
    await page.locator("#closeSave").click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await save.click();
    const downloadZip = page.waitForEvent("download");
    await page.evaluate(() => (window.showSaveFilePicker = undefined));
    await page.locator("#saveProject").click();
    const file = artifact("mkw-zip-ui-copy.mkw");
    const saved = await downloadZip;
    assert(saved.suggestedFilename().endsWith(".mkw"));
    await snackbar.waitFor();
    assert.equal(await page.locator("#saveDialog").isVisible(), false);
    assert.match(await snackbar.textContent(), /MKW-Datei heruntergeladen/);
    assert.equal(
      await page.locator("#status").textContent(),
      await snackbar.textContent(),
    );
    assert.equal(await snackbar.getAttribute("aria-hidden"), "true");
    assert.equal(await snackbar.evaluate((el) => el.getAnimations().length), 0);
    assert(await save.evaluate((button) => document.activeElement === button));
    await page.setViewportSize({ width: 820, height: 560 });
    assert(
      await snackbar.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return (
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.top >= 0 &&
          [...document.querySelectorAll("footer,.studio-commandbar")].every(
            (control) => {
              if (!control.getClientRects().length) return true;
              const bar = control.getBoundingClientRect();
              return (
                rect.bottom <= bar.top ||
                rect.right <= bar.left ||
                rect.left >= bar.right
              );
            },
          )
        );
      }),
      "The snackbar stays clear of the footer and command bars in a short window",
    );
    await snackbar.waitFor({ state: "detached", timeout: 7000 });
    const saveMessage = await save.getAttribute("data-file-saved");
    assert.match(saveMessage, /MKW-Datei heruntergeladen – Browsersicherung/);
    assert.equal(await save.getAttribute("aria-description"), saveMessage);
    assert.equal(await save.evaluate((button) => getComputedStyle(button, "::after").content), '"✓"');
    assert.match(
      await page.locator("#status").textContent(),
      /MKW-Datei heruntergeladen/,
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await saved.saveAs(file);
    assert.equal(
      fs.readFileSync(file).subarray(0, 4).toString("hex"),
      "504b0304",
    );
    await openMkw(page, file);
    assert.equal(await save.getAttribute("data-file-saved"), null);
    assert.equal(await page.evaluate(() => p.meta.title), title);
    assert.equal(
      await page.evaluate(() => p.boards[1].elements.title.text),
      "Zweite Seite",
    );
    assert.equal(await page.evaluate(() => MKWProjects.fileLink()), undefined);
    assert.equal(
      await page.evaluate(() => p.images[0].data === p.images[0].original),
      true,
    );

    // Presentation damage must not replace the active project.
    const damaged = fs.readFileSync(file);
    damaged[damaged.length - 22] ^= 0xff;
    const before = await page.evaluate(() =>
      JSON.stringify({ p, history, future }),
    );
    await page.locator("#projectFile").setInputFiles({
      name: "defekt.mkw",
      mimeType: "application/zip",
      buffer: damaged,
    });
    await page.waitForFunction(
      () => !busy && !document.querySelector("#projectOpeningDialog"),
    );
    assert.equal(
      await page.evaluate(() => JSON.stringify({ p, history, future })),
      before,
    );

    await page.locator("#carouselExport").click();
    await page.locator("[data-export-format=png]").click();
    await page.locator("#exportNames input").last().uncheck();
    const imageZip = page.waitForEvent("download").catch(async (error) => {
      throw Error(
        (await page.locator("#exportStatus").textContent()) || error.message,
      );
    });
    await page.locator("#zip").click();
    const exported = artifact("mkw-zip-ui-outputs.zip");
    await (await imageZip).saveAs(exported);
    const archive = fs.readFileSync(exported);
    const members = new Map();
    for (let at = 0; archive.readUInt32LE(at) === 0x04034b50; ) {
      const size = archive.readUInt32LE(at + 18);
      const nameLength = archive.readUInt16LE(at + 26);
      const content = at + 30 + nameLength + archive.readUInt16LE(at + 28);
      const name = archive.toString("utf8", at + 30, at + 30 + nameLength);
      members.set(name, archive.subarray(content, content + size));
      at = content + size;
    }
    const names = [...members.keys()];
    const inside = names.find((name) => name.endsWith(".mkw"));
    assert.equal(names.filter((name) => name.endsWith(".png")).length, 1);
    assert(
      inside,
      "Full editable project must accompany a partial image export",
    );
    const embedded = artifact("mkw-zip-ui-embedded.mkw");
    fs.writeFileSync(embedded, members.get(inside));
    assert.equal(
      fs.readFileSync(embedded).subarray(0, 4).toString("hex"),
      "504b0304",
    );
    if (await page.locator("#closeExport").isVisible())
      await page.locator("#closeExport").click();
    await openMkw(page, embedded);
    assert.equal(await page.evaluate(() => p.boards.length), 2);
    assert.equal(
      await page.evaluate(() => p.boards[1].elements.title.text),
      "Zweite Seite",
    );

    const backedUp = await page.evaluate(async () => ({
      id: p.projectId,
      picture: await MKWProjectFile.mediaUrl(p.images[0].data),
    }));
    await page.reload();
    await openLatestProject(page);
    assert.deepEqual(
      await page.evaluate(async () => ({
        id: p.projectId,
        picture: await MKWProjectFile.mediaUrl(p.images[0].data),
        text: p.boards[1].elements.title.text,
      })),
      { ...backedUp, text: "Zweite Seite" },
    );

    if (process.env.MKW_ZIP_PRIVATE_INPUT) {
      const fixtures = JSON.parse(
        fs.readFileSync(process.env.MKW_ZIP_PRIVATE_INPUT, "utf8"),
      );
      const recovery = [];
      for (const { case: index, file: input, boards, designer } of fixtures) {
        const sourceHash = await fileHash(input);
        const priorId = await page.evaluate(() => p.projectId);
        await openMkw(page, input);
        const state = await page.evaluate(() => ({
          id: p.projectId,
          boards: p.boards.length,
          designer: !!p.carousel,
          linked: !!MKWProjects.fileLink(),
          revisionPresent: p.carousel
            ? p.carousel.objects.some(
                (o) => o.type === "text" && o.text.endsWith(" ·"),
              )
            : p.boards[0].elements.title.text.endsWith(" ·"),
        }));
        assert(
          state.id !== priorId && state.revisionPresent,
          `Text revision missing in case ${index}`,
        );
        assert.equal(state.boards, boards);
        assert.equal(state.designer, true);
        assert.equal(state.linked, false);

        // Check recovery from a committed browser backup of an imported ZIP.
        const restoredText = "ZIP · Wiederherstellungsprüfung " + index;
        const target = await page.evaluate(async (text) => {
          checkpoint();
          const element = p.carousel
            ? p.carousel.objects.find(
                (o) => o.type === "text" && o.text.endsWith(" ·"),
              )
            : p.boards[0].elements.title;
          if (p.carousel) {
            element.textStyles = carouselTextStylesForInput(element, text);
            element.characterStyles = [];
          }
          element.text = text;
          changed(false);
          await MKWProjects.autosave({ writeFile: false });
          return element.id ?? null;
        }, restoredText);
        const expected = { id: state.id, target, restoredText };
        await page.reload();
        await page.locator("#startOpen").click();
        await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
        await page
          .locator(`#projectLibraryList [data-project-id="${state.id}"]`)
          .click();
        await waitForProjectReady(page);
        const recovered = await page.evaluate(
          ({ id, target, restoredText }) => {
            const element = p.carousel
              ? p.carousel.objects.find((o) => o.id === target)
              : p.boards[0].elements.title;
            return {
              savedText:
                p.projectId === id && element?.text.endsWith(restoredText),
              boards: p.boards.length,
              fileLinked: !!MKWProjects.fileLink(),
            };
          },
          expected,
        );
        assert.deepEqual(recovered, {
          savedText: true,
          boards,
          fileLinked: false,
        });
        assert.equal(await fileHash(input), sourceHash);
        recovery.push({
          case: index,
          boards,
          explicitBrowserSave: true,
          reopenedFromLibrary: true,
          sourceUnchanged: true,
        });
        console.log(
          `Case ${index}: restored the committed browser backup after reload.`,
        );
      }
      fs.writeFileSync(
        artifact("mkw-zip-recovery-results.json"),
        JSON.stringify(recovery, null, 2) + "\n",
      );
    }
    const designer = await browser.newPage();
    await designer.goto(process.env.STUDIO_URL);
    await designer.locator("#startDesigner").click();
    await designer.locator("#setupName").fill("MKW ZIP Belastungstest");
    await designer.locator("#cw").fill("360");
    await designer.locator("#ch").fill("480");
    await designer.locator("#cn").fill("20");
    await designer.locator("#createProject").click();
    await waitForProjectReady(designer);
    const multirow = await designer.evaluate(async () => {
      MKWSpreadUI.addSpread();
      MKWSpreadUI.addSpread();
      const c = p.carousel;
      MKWSpreadUI.commit(
        {
          type: "row-slide",
          ids: c.pageStructure.groups.at(-1),
          operation: "resize",
          count: 3,
        },
        "Dritte Reihe",
      );
      const imageCanvas = makeCanvas(96, 96);
      const ctx = exportContext(imageCanvas);
      const photos = Array.from({ length: 50 }, (_, i) => {
        ctx.fillStyle = `rgb(${50 + i}, 100, 150)`;
        ctx.fillRect(0, 0, 96, 96);
        const data = imageCanvas.toDataURL();
        return {
          id: uid(),
          name: "Testmotiv",
          width: 96,
          height: 96,
          data,
          original: data,
        };
      });
      p.images.push(photos[0]);
      const seed = carouselObject("image", {
        imageId: photos[0].id,
        x: 20,
        y: 20,
        w: 60,
        h: 60,
      });
      const input = snapshot();
      input.extensionProbe = "data:text/plain," + String.fromCharCode(0xd800);
      input.images.push(...photos.slice(1));
      for (const [i, photo] of photos.slice(1).entries()) {
        const frame = input.carousel.artboards[i % input.carousel.n];
        input.carousel.objects.push({
          ...seed,
          imageId: photo.id,
          id: uid(),
          x: frame.x + 10,
          y: frame.y + 10,
          pageId: frame.id,
          artboardScoped: true,
        });
      }
      const zip = await MKWProjectFile.encodeZip(input);
      const output = MKWProjectAssets.hydrate(await MKWProjectFile.decode(zip));
      validate(output);
      validateCarousel(output);
      const photosPreserved = photos.filter(
        (photo) =>
          output.images.find((im) => im.id === photo.id)?.data === photo.data,
      ).length;
      const lastImage = photos.at(-1).id;
      output.carousel.objects = output.carousel.objects.filter(
        (o) => o.imageId !== lastImage,
      );
      MKWProjectAssets.prune(output);
      const { openMkwZip } = await import("./static/mkw-zip/zip-reader.mjs");
      const reencoded = await openMkwZip(
        await MKWProjectFile.encodeZip(output),
      );
      const beforeRemoval = await openMkwZip(zip);
      return {
        rows: output.carousel.pageStructure.groups.map((g) => g.length),
        photosPreserved,
        preservedUnknownUrl: output.extensionProbe === input.extensionProbe,
        removedAssetCompacted:
          reencoded.assets.size === beforeRemoval.assets.size - 1,
      };
    });
    assert.deepEqual(multirow, {
      rows: [20, 1, 3],
      photosPreserved: 50,
      preservedUnknownUrl: true,
      removedAssetCompacted: true,
    });
    console.log(
      "PASS MKW-ZIP download/reopen, corrupt file, project in partial PNG ZIP and 1/3/20 slides with 50 images.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
