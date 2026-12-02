const assert = require("node:assert/strict");
const { launch, artifact, waitForProjectReady } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1000 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.STUDIO_URL);
    await require("./browser.cjs").openLegacyFD(page, "Kompatibilitätsprüfung");
    const open = async (bytes, name, title) => {
      await page.locator("#open").click();
      await page.locator("#projectLibraryList[aria-busy=false]").waitFor();
      await page.locator("#projectFile").setInputFiles({
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from(bytes),
      });
      await page.waitForFunction(
        (title) =>
          !busy &&
          p.meta.title === title &&
          !document.querySelector("#projectOpeningDialog") &&
          !document.querySelector("#projectLibrary").open,
        title,
      );
      await waitForProjectReady(page);
    };
    const convert = async () => {
      await page.locator("#save").click();
      await page.locator("#campaignConvert").click();
      await page.getByRole("button", { name: "Kopie umwandeln" }).click();
      await page.waitForFunction(() => !!p.campaign && !busy);
    };
    const zip = () =>
      page.evaluate(async () =>
        Array.from(
          new Uint8Array(
            await (await MKWProjectFile.encodeZip(snapshot())).arrayBuffer(),
          ),
        ),
      );
    const pixels = (reveal = false) =>
      page.evaluate(async (reveal) => {
        const result = [];
        for (const b of p.boards) {
          const target = clone(b);
          if (reveal) target.elements.logo.visible = true;
          const { blob } = await encodedBoard(target, {
            format: "png",
            quality: 95,
            png8: false,
            transparent: false,
          });
          const bitmap = await createImageBitmap(blob),
            c = makeCanvas(b.w, b.h),
            g = exportContext(c);
          g.drawImage(bitmap, 0, 0);
          bitmap.close();
          result.push({
            size: [b.w, b.h],
            hash: Array.from(
              new Uint8Array(
                await crypto.subtle.digest(
                  "SHA-256",
                  g.getImageData(0, 0, b.w, b.h).data,
                ),
              ),
            ).join(","),
          });
        }
        return result;
      }, reveal);
    const sourceBytes = await page.evaluate(async () => {
      const q = fresh(),
        cn = makeCanvas(180, 140),
        g = exportContext(cn);
      g.fillStyle = "#88a4a8";
      g.fillRect(0, 0, 180, 140);
      g.fillStyle = "#ddbd78";
      g.fillRect(80, 0, 100, 140);
      const data = cn.toDataURL(),
        im = {
          id: uid(),
          name: "Testfoto.png",
          width: 180,
          height: 140,
          data,
          original: data,
        };
      const lc = makeCanvas(100, 43),
        lg = exportContext(lc);
      lg.fillStyle = "#2849a3";
      lg.fillRect(0, 0, 25, 43);
      lg.fillRect(36, 7, 64, 15);
      lg.fillStyle = "#e4a335";
      lg.fillRect(36, 28, 64, 15);
      const logo = {
        id: uid(),
        name: "Eigenes Testlogo.png",
        data: lc.toDataURL(),
      };
      q.meta.title = "Verborgene Logos";
      q.images = [im];
      q.logos = [logo];
      q.boards = [480, 500, 520].map((h, i) => {
        const b = basicBoard(im, 640, h);
        b.safe = { left: 40.5, right: 38.5, top: 35.25, bottom: 70.5 };
        for (const e of Object.values(b.elements)) e.visible = false;
        Object.assign(b.elements.logo, {
          source: [logo.id, "black", "fehlendes-logo"][i],
          size: [142, 211, 190][i],
          visible: i === 2,
        });
        return b;
      });
      validate(q);
      return Array.from(
        new Uint8Array(await (await MKWProjectFile.encode(q)).arrayBuffer()),
      );
    });
    await open(sourceBytes, "Altlogos.mkw", "Verborgene Logos");
    const before = await pixels(),
      revealed = await pixels(true);
    const original = await page.evaluate(() => ({
      id: p.projectId,
      logo: p.logos[0],
      boards: clone(p.boards),
    }));
    await convert();
    const converted = await page.evaluate(() => ({
      id: p.projectId,
      objects: p.carousel.objects
        .filter((o) => o.campaignRole === "logo")
        .map((o) => ({
          id: o.id,
          source: o.source,
          w: o.w,
          visible: o.visible,
        })),
      markers: p.boards.map((b) => !!b.campaignLegacyLogo),
    }));
    assert.notEqual(converted.id, original.id);
    assert.deepEqual(
      converted.objects.map((o) => [o.source, o.w, o.visible]),
      [
        [original.logo.id, 142, false],
        ["black", 211, false],
        ["black", 190, true],
      ],
    );
    assert.deepEqual(converted.markers, [true, true, false]);
    assert.deepEqual(
      await pixels(),
      before,
      "Hidden logos do not change existing exports; missing source uses the old black fallback",
    );
    const packet = await zip();
    await open(packet, "Altlogos-Kopie.mkw", "Verborgene Logos · Kopie");
    assert.deepEqual(await pixels(), before);
    for (let i = 0; i < 2; i++) {
      await page.evaluate((i) => carouselSlideSelect(i), i);
      const id = await page.evaluate(
        (i) =>
          p.carousel.objects.find(
            (o) =>
              o.campaignRole === "logo" &&
              o.pageId === p.carousel.artboards[i].id,
          ).id,
        i,
      );
      const button = page.locator(
        `[data-layer="${id}"] [data-action="visible"]`,
      );
      await button.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        (id) => p.carousel.objects.find((o) => o.id === id).visible === true,
        id,
      );
    }
    assert.deepEqual(
      await pixels(),
      revealed,
      "Revealed logos retain old source, exact geometry, clip and shadow",
    );
    await page.screenshot({ path: artifact("backup-recovered-logo.png") });
    await page.evaluate(() => undo());
    const partly = await pixels();
    assert.deepEqual(partly[0], revealed[0]);
    assert.deepEqual(partly[1], before[1]);
    await page.evaluate(() => redo());
    assert.deepEqual(await pixels(), revealed);
    const old = await page.evaluate(async (id) => {
      const d = (await MKWProjectStore.open(id)).project;
      return { boards: d.boards, logo: d.logos[0] };
    }, original.id);
    assert.deepEqual(
      old.boards.map((b) => [
        b.elements.logo.source,
        b.elements.logo.visible,
        b.elements.logo.size,
      ]),
      original.boards.map((b) => [
        b.elements.logo.source,
        b.elements.logo.visible,
        b.elements.logo.size,
      ]),
    );
    assert.deepEqual(old.logo, original.logo);
    // A genuinely empty old project can already hold text, naming and family defaults.
    // Compute reference from the actual old import, then compare the first import in its converted empty copy.
    const empty = await page.evaluate(async () => {
      const q = fresh();
      delete q.formats;
      Object.assign(q.meta, {
        title: "Leere vorbereitete Kampagne",
        code: "B02",
        date: "02.12.26",
        concert: "WINTER",
        headline: "Sommerklang",
        subtitle: "Verborgener Untertitel",
        uppercase: false,
        familyDesign: { enabled: true, background: "#f4efdf", offset: 5 },
      });
      return Array.from(
        new Uint8Array(await (await MKWProjectFile.encode(q)).arrayBuffer()),
      );
    });
    const photo = await page.evaluate(() => {
      const c = makeCanvas(240, 180),
        g = exportContext(c);
      g.fillStyle = "#447586";
      g.fillRect(0, 0, 240, 180);
      g.fillStyle = "#ca952b";
      g.fillRect(10, 20, 90, 100);
      return c.toDataURL().split(",")[1];
    });
    const importPhoto = async () => {
      await page.evaluate(() => {
        MKWSubject.detect = async () => [];
      });
      await page.locator("#files").setInputFiles({
        name: "Bild.png",
        mimeType: "image/png",
        buffer: Buffer.from(photo, "base64"),
      });
      await page.waitForFunction(() => !busy && p.boards.length === 2);
    };
    await open(empty, "Leere-Kampagne.mkw", "Leere vorbereitete Kampagne");
    await importPhoto();
    const expected = await pixels();
    await open(empty, "Leere-Kampagne.mkw", "Leere vorbereitete Kampagne");
    const emptySource = await page.evaluate(() => ({
      id: p.projectId,
      meta: clone(p.meta),
    }));
    await convert();
    const convertedEmpty = await page.evaluate(() => ({
      id: p.projectId,
      meta: p.meta,
      formats: p.formats,
      campaign: p.campaign,
      boards: p.boards,
      carousel: p.carousel,
    }));
    assert.notEqual(convertedEmpty.id, emptySource.id);
    assert.equal(convertedEmpty.carousel, undefined);
    assert.deepEqual(convertedEmpty.campaign.rows, []);
    assert.equal(convertedEmpty.campaign.legacySeed, true);
    assert.deepEqual(convertedEmpty.boards, []);
    assert.deepEqual(
      { ...convertedEmpty.meta, title: emptySource.meta.title },
      emptySource.meta,
    );
    assert.deepEqual(
      convertedEmpty.formats.map((f) => [f.w, f.h]),
      [
        [1080, 1080],
        [1080, 1920],
      ],
    );
    const emptyZip = await zip();
    await open(
      emptyZip,
      "Leere-Kopie.mkw",
      "Leere vorbereitete Kampagne · Kopie",
    );
    assert(await page.evaluate(() => p.campaign.legacySeed === true));
    await importPhoto();
    assert(await page.evaluate(() => p.campaign.legacySeed === undefined));
    assert.deepEqual(
      await pixels(),
      expected,
      "First image after empty migration retains legacy text, family design and format order",
    );
    const recovery = await page.evaluate(() => ({
      roles: p.carousel.objects
        .filter((o) => o.campaignRole === "titles")
        .map((o) => o.text),
      hidden: p.carousel.artboards.map((a) =>
        MKWCampaignMigration.hiddenTexts(p, a.id),
      ),
    }));
    assert.equal(recovery.roles.length, 2);
    assert(recovery.roles.every((text) => text.includes("Sommerklang")));
    assert(recovery.hidden.every((keys) => keys.includes("subtitle")));
    await page.evaluate(() => undo());
    assert(
      await page.evaluate(
        () => !p.carousel && !p.images.length && p.campaign.legacySeed === true,
      ),
    );
    await page.evaluate(() => redo());
    assert(
      await page.evaluate(
        () => !!p.carousel && p.campaign.legacySeed === undefined,
      ),
    );
    assert.deepEqual(await pixels(), expected);
    assert.deepEqual(errors, []);
    console.log(
      "PASS old logo references, hidden/revealed pixel equality, fallback, ZIP/undo/redo, empty legacy conversion, prepared titles/family defaults and first photo pixel equality",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
