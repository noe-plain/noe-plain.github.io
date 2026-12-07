const assert = require("node:assert/strict");
const {
  launch,
  artifact,
  waitForProjectReady,
  verifyPhotoPresets,
} = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1600, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "connection", {
        value: { saveData: true },
        configurable: true,
      }),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview").click();
    await page.locator("#setupName").fill("Kampagnen Vorschau");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    assert(await page.evaluate(() => !!p.campaign && !p.carousel));
    const data = await page.evaluate(() => {
      const c = makeCanvas(400, 300),
        ctx = c.getContext("2d");
      ctx.fillStyle = "#577c91";
      ctx.fillRect(0, 0, 400, 300);
      return c.toDataURL().split(",")[1];
    });
    await page.locator("#files").setInputFiles(
      [1, 2, 3].map((i) => ({
        name: `Foto-${i}.png`,
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      })),
    );
    await page.waitForFunction(() => !busy && p.campaign.rows.length === 3);
    console.log(
      "imported",
      await page.evaluate(() => ({
        n: p.carousel.n,
        objects: p.carousel.objects.length,
      })),
    );
    assert.equal(await page.locator(".campaign-card").count(), 3);
    assert.equal(await page.locator("[data-text-type]").count(), 0);
    assert.equal(await page.locator("#carouselAddSlide").count(), 0);
    assert.equal(
      await page.evaluate(
        () =>
          p.carousel.objects.filter((o) => o.campaignRole === "background")
            .length,
      ),
      6,
    );
    await page.evaluate(() => {
      const a = p.carousel.artboards[0];
      carouselObject("text", {
        x: a.x + 100,
        y: a.y + 400,
        w: 800,
        h: 200,
        text: "Konzert",
        size: 70,
      });
    });
    const master = await page.evaluate(() =>
      p.campaign.links.find(
        (l) =>
          p.carousel.objects.find((o) => o.id === l.source)?.type === "text",
      ),
    );
    assert.equal(master.targets.length, 2);
    await page.evaluate((l) => {
      checkpoint();
      const t = p.carousel.objects.find((o) => o.id === l.targets[0].id);
      t.x += 40;
      changed(false);
      checkpoint();
      const s = p.carousel.objects.find((o) => o.id === l.source);
      s.text = "Neues Konzert";
      s.size = 90;
      changed(false);
    }, master);
    const linked = await page.evaluate(
      (l) =>
        l.targets.map((t) => {
          const o = p.carousel.objects.find((o) => o.id === t.id);
          return {
            text: o.text,
            size: o.size,
            x: o.x - p.carousel.artboards.find((a) => a.id === o.pageId).x,
          };
        }),
      master,
    );
    assert.deepEqual(
      linked.map((o) => o.text),
      ["Neues Konzert", "Neues Konzert"],
    );
    assert.deepEqual(
      linked.map((o) => o.x),
      [140, 100],
    );
    assert(linked.every((o) => o.size === 90));
    // New format: reuse text, preserve source formatting, then edit independently.
    const existing = () =>
      page.evaluate(() => ({
        rows: p.campaign.rows.map((row) => row.pages.slice(0, 2)),
        artwork: p.carousel.artboards
          .filter((a) => a.h !== 1440)
          .map((a) => ({
            format: [a.w, a.h, a.top, a.bottom, a.left, a.right],
            objects: p.carousel.objects
              .filter((o) => o.pageId === a.id)
              .map((o) => ({ ...o, x: o.x - a.x, y: o.y - a.y })),
          })),
        defaults: p.formats,
      }));
    const previous = await existing();
    const formatDialog = page.getByRole("dialog", {
      name: "Format hinzufügen",
    });
    await page.locator("[data-campaign-action=format]").first().click();
    assert.equal(
      await formatDialog.locator("[data-preset]").inputValue(),
      "1080x1350",
    );
    assert.equal(
      await formatDialog
        .locator('option[value="1080x1920"]')
        .evaluate((option) => option.disabled),
      true,
    );
    assert.match(
      await formatDialog.locator("[data-description]").textContent(),
      /Bildreihe 1/,
    );
    await formatDialog.locator("[data-w]").fill("100");
    await formatDialog.locator("[data-h]").press("Enter");
    assert.match(
      await formatDialog.getByRole("status").textContent(),
      /240 und 4000/,
    );
    await page.keyboard.press("Escape");
    await formatDialog.waitFor({ state: "detached" });
    assert.deepEqual(await existing(), previous);
    assert.equal(
      await page.evaluate(() => document.activeElement.dataset.campaignAction),
      "format",
    );
    await page.locator("[data-campaign-action=format]").first().click();
    await formatDialog
      .getByRole("combobox", { name: "Format" })
      .selectOption("1080x1440");
    assert.equal(await formatDialog.locator("[data-h]").inputValue(), "1440");
    await formatDialog.getByRole("button", { name: "Hinzufügen" }).click();
    await page
      .locator(".campaign-format-dialog")
      .waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => p.campaign.rows[0].pages.length), 3);
    assert.deepEqual(await existing(), previous);
    const inset = await page.evaluate(() => {
      const a = p.carousel.artboards.find((a) => a.h === 1440);
      return MKWNewProjectModel.format(a);
    });
    assert.deepEqual(inset, {
      w: 1080,
      h: 1440,
      top: 100,
      bottom: 200,
      left: 100,
      right: 100,
    });
    await page.evaluate(() => {
      const a = p.carousel.artboards.find((a) => a.h === 1440);
      void MKWCampaignUI.textChoice({
        x: a.x + 100,
        y: a.y + 300,
        w: 800,
        h: 200,
      }).then((result) => (window.reusedText = result));
    });
    assert.equal(
      await page
        .locator(".campaign-text-choice")
        .evaluate((el) => el.parentElement.id),
      "carouselEditingOverlay",
    );
    assert.equal(await page.locator("dialog.campaign-text-choice").count(), 0);
    await page.locator("[data-adopt]").first().click();
    await page.waitForFunction(() => window.reusedText?.text);
    await page.evaluate(() => {
      const a = p.carousel.artboards.find((a) => a.h === 1440);
      carouselObject("text", {
        ...window.reusedText,
        x: a.x + 100,
        y: a.y + 300,
        w: 800,
        h: 200,
        size: 50,
      });
    });
    assert.equal(
      await page.evaluate(
        (id) => p.carousel.objects.find((o) => o.id === id).size,
        master.source,
      ),
      90,
    );
    // Add the same format in another row. Its position among formats is irrelevant.
    const top = await page.evaluate(() => {
      const [a] = MKWCampaignModel.formats(p).get("1080x1440");
      const logo = p.carousel.objects.find(
        (o) => o.pageId === a.id && o.campaignRole === "logo",
      );
      checkpoint();
      logo.source = "black";
      logo.x = a.x + 80;
      logo.visible = false;
      changed(false);
      return a.id;
    });
    await page.locator("[data-campaign-action=format]").nth(1).click();
    await page.locator("[data-w]").fill("1080");
    await page.locator("[data-h]").fill("1440");
    assert.equal(await formatDialog.locator("[data-preset]").inputValue(), "");
    await formatDialog.locator("[data-h]").press("Enter");
    await page
      .locator(".campaign-format-dialog")
      .waitFor({ state: "detached" });
    const inherited = await page.evaluate((top) => {
      const group = MKWCampaignModel.formats(p).get("1080x1440");
      const follower = group[1];
      const layer = (a, role) =>
        p.carousel.objects.find(
          (o) => o.pageId === a.id && o.campaignRole === role,
        );
      const logo = layer(follower, "logo");
      const patch = p.campaign.links.find(
        (l) => l.source === layer(group[0], "logo").id,
      );
      return {
        leader: group[0].id,
        logo: logo.source,
        x: logo.x - follower.x,
        visible: logo.visible,
        overrides: patch.targets.find((t) => t.page === follower.id).overrides,
        text: p.carousel.objects.some(
          (o) => o.pageId === follower.id && o.type === "text" && o.size === 50,
        ),
        background:
          layer(follower, "background").imageId === p.campaign.rows[1].imageId,
      };
    }, top);
    assert.deepEqual(inherited, {
      leader: top,
      logo: "black",
      x: 80,
      visible: false,
      overrides: [],
      text: true,
      background: true,
    });
    // The properties panel must distinguish the current Ausgabe, inherited
    // values and explicit local edits, without changing the source layer.
    const linkedLogo = await page.evaluate(() => {
      const [source, follower] = MKWCampaignModel.formats(p).get("1080x1440");
      const frame = p.carousel.artboards.findIndex((a) => a.id === follower.id);
      const logo = p.carousel.objects.find(
        (o) => o.pageId === follower.id && o.campaignRole === "logo",
      );
      carouselSlideSelect(frame);
      carouselSelect([logo.id]);
      return { id: logo.id, sourceId: source.id, x: logo.x };
    });
    const statusPanel = page.locator("#carouselProperties .campaign-link-info");
    assert.match(await statusPanel.innerText(), /Verknüpft/);
    assert.match(await statusPanel.locator("[data-campaign-output-name]").innerText(), /1080 × 1440 px/);
    await page.evaluate(({ id, x }) => {
      const logo = p.carousel.objects.find((o) => o.id === id);
      checkpoint();
      logo.x = x + 31;
      changed(false);
      carouselPanel();
    }, linkedLogo);
    await statusPanel.getByText("Lokale Änderungen", { exact: true }).click();
    assert.match(await statusPanel.innerText(), /Lokal: Position und Grösse/);
    const prior = await page.evaluate(({ sourceId }) =>
      JSON.stringify(p.carousel.objects.find((o) => o.pageId === sourceId && o.campaignRole === "logo")), linkedLogo);
    await statusPanel.locator("#campaignRelink").click();
    assert.equal(await page.evaluate(({ id }) => p.carousel.objects.find((o) => o.id === id).x, linkedLogo), linkedLogo.x);
    assert.equal(await page.evaluate(({ sourceId }) =>
      JSON.stringify(p.carousel.objects.find((o) => o.pageId === sourceId && o.campaignRole === "logo")), linkedLogo), prior);
    await page.evaluate(async () => { await undo(); await undo(); });
    // Legacy bulk logo workflow: the explicit action reaches all formats,
    // keeps locked logos and unrelated layers intact, and is one undo step.
    const logoSource = await page.evaluate((top) => {
      const source = p.carousel.objects.find(
        (o) => o.pageId === top && o.campaignRole === "logo",
      );
      const otherGroup = [...MKWCampaignModel.formats(p).values()].find(
        (group) => group.length > 1 && group[0].id !== top,
      );
      const protectedLogo = p.carousel.objects.find(
        (o) => o.pageId === otherGroup[1].id && o.campaignRole === "logo",
      );
      // Local lock of a follower must survive changes to its other-format master.
      protectedLogo.locked = true;
      changed(false);
      carouselSlideSelect(p.carousel.artboards.findIndex((a) => a.id === top));
      carouselSelect([source.id]);
      return { id: source.id, protectedId: protectedLogo.id };
    }, top);
    const logoState = () =>
      page.evaluate(
        ({ id, protectedId }) => ({
          objects: JSON.parse(JSON.stringify(p.carousel.objects)),
          campaign: JSON.parse(JSON.stringify(p.campaign)),
          plan: MKWCampaignModel.logoTransferPlan(p, id),
          protected: p.carousel.objects.find((o) => o.id === protectedId),
          history: history.length,
          revision,
        }),
        logoSource,
      );
    const initialLogos = await logoState();
    assert(initialLogos.plan.changes.length > 0);
    assert.equal(initialLogos.plan.skipped, 1);
    const transfer = page.locator("#campaignTransferLogo");
    await transfer.click();
    await page.locator("#studioFeedbackDialog").waitFor();
    assert.match(
      await page.locator("#studioFeedbackMessage").innerText(),
      /1 gesperrtes Logo/,
    );
    await page.keyboard.press("Escape");
    // Native dialog close/focus restoration is asynchronous on Linux.
    await page.locator("#studioFeedbackDialog").waitFor({ state: "detached" });
    assert.deepEqual(await logoState(), initialLogos);
    await transfer.press("Enter");
    await page.locator("#studioFeedbackDialog").waitFor({ state: "visible" });
    await page.locator("[data-feedback-confirm]").click();
    await page.locator("#studioFeedbackDialog").waitFor({ state: "detached" });
    const transferred = await logoState();
    assert.equal(transferred.history, Math.min(initialLogos.history + 1, 30));
    assert.equal(transferred.plan.changes.length, 0);
    assert.deepEqual(transferred.protected, initialLogos.protected);
    for (const o of initialLogos.objects) {
      const patch = initialLogos.plan.changes.find(
        (entry) => entry.id === o.id,
      )?.patch;
      assert.deepEqual(
        transferred.objects.find((item) => item.id === o.id),
        { ...o, ...patch },
      );
    }
    await transfer.click();
    assert.deepEqual(await logoState(), transferred);
    assert(
      await page.evaluate(async () => {
        const q = MKWProjectAssets.hydrate(
          await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())),
        );
        validate(q);
        validateCarousel(q);
        return q.carousel.objects.every((o) => {
          const actual = p.carousel.objects.find((item) => item.id === o.id);
          return [
            "source",
            "x",
            "y",
            "w",
            "h",
            "visible",
            "angle",
            "locked",
          ].every((key) => actual[key] === o[key]);
        });
      }),
    );
    await page.screenshot({
      path: artifact("campaign-logo-transfer-light.png"),
    });
    await page.setViewportSize({ width: 1133, height: 820 });
    await page.evaluate(() => studioSetTheme("dark"));
    await transfer.scrollIntoViewIfNeeded();
    assert(await transfer.isVisible());
    await page.screenshot({
      path: artifact("campaign-logo-transfer-dark.png"),
    });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await page.evaluate(() => studioSetTheme("light"));
    await page.locator("#undo").click();
    assert.deepEqual((await logoState()).objects, initialLogos.objects);
    await page.locator("#redo").click();
    assert.deepEqual((await logoState()).objects, transferred.objects);
    await page.locator("#undo").click();
    await page.evaluate(({ protectedId }) => {
      p.carousel.objects.find((o) => o.id === protectedId).locked = false;
      changed(false);
    }, logoSource);
    console.log(
      "PASS explicit all-format logo transfer, cancel, locked follower, no-op, MKW and undo/redo",
    );
    const customLogoName = "Eigenes Logo.png";
    // Handle the picker with Playwright, including in a headless Firefox session.
    page.on("filechooser", () => {});
    await page.locator("#carouselLogoReplace").click();
    await page.locator("#carouselLogoFile").setInputFiles({
      name: customLogoName,
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await page.waitForFunction(
      (name) => p.logos.some((asset) => asset.projectLogo && asset.name === name),
      customLogoName,
    );
    const customLogo = await page.evaluate(
      (name) => p.logos.find((asset) => asset.name === name).id,
      customLogoName,
    );
    const manager = page.locator("#carouselProjectLogos summary");
    const remove = page.getByRole("button", { name: "Projektlogo entfernen: " + customLogoName });
    const sourceSelect = page.locator('[data-prop="source"]');
    await sourceSelect.selectOption("black");
    assert(await page.evaluate(async (id) => {
      const decoded = await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot()));
      return decoded.logos.some((logo) => logo.id === id && logo.projectLogo) &&
        !decoded.carousel.objects.some((item) => item.source === id);
    }, customLogo));
    await sourceSelect.selectOption(customLogo);
    await page.waitForFunction((id) => p.carousel.objects.some((item) => item.source === id && Math.abs(item.h - item.w * .75) < .001), customLogo);
    await manager.click();
    await remove.click();
    await page.locator("#studioFeedbackDialog").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#studioFeedbackDialog").waitFor({ state: "detached" });
    assert(await page.evaluate((id) => p.logos.some((item) => item.id === id), customLogo));
    const flags = await page.evaluate((id) =>
      p.carousel.objects.filter((item) => item.type === "logo")
        .map((item) => ({id: item.id, affected: item.source === id, source: item.source, visible: item.visible})), customLogo);
    await remove.click();
    await page.locator("[data-feedback-confirm]").click();
    await page.waitForFunction((id) => !p.logos.some((item) => item.id === id) &&
      !p.carousel.objects.some((item) => item.source === id), customLogo);
    for (const item of flags) {
      const after = await page.evaluate((id) => {
        const current = p.carousel.objects.find((x) => x.id === id);
        return [current.source, current.visible];
      }, item.id);
      assert.deepEqual(after, item.affected ? ["black", false] : [item.source, item.visible]);
    }
    await page.locator("#undo").click();
    await page.waitForFunction((id) => p.carousel.objects.some((item) => item.source === id), customLogo);
    await page.locator("#redo").click();
    await page.waitForFunction((id) => !p.logos.some((item) => item.id === id), customLogo);
    await page.locator("#undo").click();
    console.log("PASS project-logo upload, unplaced MKW round trip, reuse, cancel, removal and undo/redo");
    // First gradient follows the format; later gradients/additional pictures remain local.
    await page.evaluate(() => {
      const a = p.carousel.artboards[0];
      carouselObject("gradient", { x: a.x, y: a.y + 500, w: 1080, h: 600 });
      carouselObject("gradient", { x: a.x, y: a.y, w: 100, h: 100 });
      carouselObject("image", {
        imageId: p.images[0].id,
        x: a.x + 100,
        y: a.y + 100,
        w: 200,
        h: 200,
      });
    });
    assert.equal(
      await page.evaluate(
        () => p.carousel.objects.filter((o) => o.type === "gradient").length,
      ),
      4,
    );
    // Card handlers resolve the current row after linked edits, not a stale object.
    await page
      .locator(".campaign-card details")
      .first()
      .locator("summary")
      .click();
    await page.locator("[data-campaign-angle]").first().check();
    if (
      !(await page
        .locator(".campaign-card details")
        .first()
        .evaluate((e) => e.open))
    )
      await page
        .locator(".campaign-card details")
        .first()
        .locator("summary")
        .click();
    await page.locator("[data-campaign-family]").first().check();
    assert(await page.evaluate(() => p.campaign.rows[0].family));
    assert.equal(
      await page.evaluate(
        () =>
          p.carousel.objects.filter((o) => o.campaignRole === "angle").length,
      ),
      3,
    );
    await page
      .locator("[data-campaign-copyright]")
      .first()
      .fill("Foto © Test");
    await page.locator("[data-campaign-copyright]").first().press("Tab");
    assert.equal(
      await page.evaluate(
        () =>
          p.carousel.objects.filter((o) => o.campaignRole === "copyright")
            .length,
      ),
      3,
    );
    await page.evaluate(() => {
      for (const a of p.carousel.objects) {
        if (a.type === "text") MKWCampaignUI.decorate(a);
      }
    });
    assert.equal(await page.locator("#toolPaintPicker").count(), 1);
    const caption = await page
      .locator(".campaign-artboard-label")
      .first()
      .boundingBox();
    const artwork = await page.evaluate(() => {
      const a = p.carousel.artboards[0],
        r = carouselOrigin();
      return { top: r.top + a.y * carouselZoom };
    });
    assert(
      caption.y + caption.height <= artwork.top + 1,
      "Format caption is above the artwork",
    );
    const roundtrip = await page.evaluate(async () => {
      const q = MKWProjectAssets.hydrate(
        await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())),
      );
      validate(q);
      validateCarousel(q);
      return JSON.stringify(q.campaign) === JSON.stringify(p.campaign);
    });
    assert(roundtrip);
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const violations = await page.evaluate(async () =>
      (await axe.run("#carouselEditor")).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.html),
      })),
    );
    assert.deepEqual(violations, []);
    const closeOptions = page.locator(
      ".campaign-card-popover:popover-open [data-card-close]",
    );
    if (await closeOptions.count()) await closeOptions.first().click();
    await page.locator("#carouselExport").click();
    await page.locator("#reviewExport").click();
    assert.equal(await page.locator("#reviewSelection").count(), 0);
    await page.locator("#reviewImage").waitFor({ state: "visible" });
    await page.locator("#closeReview").click();
    await page.locator("#closeExport").click();
    await page.screenshot({ path: artifact("campaign-preview-workspace.png") });
    console.log(
      "PASS campaign setup/import, same-format links, individual property override, no slides/text toggles and MKW roundtrip",
    );
    const rowPSD = await page.evaluate(async () => {
      // The project retains all output metadata when exporting an extracted
      // row. Its non-first page must retain its own decorations and size.
      const target = p.carousel.artboards[1];
      const carousel = MKWRowScope.extract(
        p.carousel,
        target.id,
        carouselPaintBounds,
      );
      const boards = p.boards.map((board) =>
        board.campaignPage === target.id
          ? { ...board, sponsors: { enabled: true, groups: [] } }
          : board,
      );
      const decorate = paintSponsors;
      const calls = [];
      try {
        paintSponsors = (ctx, board, options) => {
          calls.push(board.campaignPage);
          return decorate(ctx, board, options);
        };
        const blob = await buildCarouselPSD(() => {}, {
          ...p,
          boards,
          carousel,
        });
        const psd = agPsd.readPsd(await blob.arrayBuffer(), {
          skipLayerImageData: true,
        });
        return {
          size: [psd.width, psd.height],
          expected: [target.w, target.h],
          calls,
          id: target.id,
        };
      } finally {
        paintSponsors = decorate;
      }
    });
    assert.deepEqual(rowPSD.size, rowPSD.expected);
    assert.deepEqual([...new Set(rowPSD.calls)], [rowPSD.id]);
    const photo = await page.evaluate(
      () => p.carousel.objects.find((o) => o.campaignRole === "background").id,
    );
    await verifyPhotoPresets(page, photo);
    const angle = await page.evaluate(
      () =>
        p.carousel.objects.find(
          (o) => o.campaignRole === "angle" && carouselHasImage(o),
        ).id,
    );
    await verifyPhotoPresets(page, angle);
    const outputs = await page.evaluate(() => [...p.campaign.rows[0].pages]);
    assert(outputs.length >= 2);
    const capture = () => page.evaluate(() =>
      Object.fromEntries(p.carousel.artboards.map((frame) => [
        frame.id,
        p.carousel.objects.filter((item) => item.pageId === frame.id)
          .map((item) => {
            const v = MKWCampaignModel.values(item, frame);
            // A montage move does not need to preserve binary subtraction noise.
            v.x = Number(v.x.toFixed(8));
            v.y = Number(v.y.toFixed(8));
            return [item.id, v];
          }),
      ])),
    );
    const outputArtwork = await capture();
    const linkOverrides = () => page.evaluate(() =>
      Object.fromEntries(p.campaign.links.map((l) => [l.source,
        Object.fromEntries(l.targets.map((t) => [t.page, t.overrides]))])),
    );
    const originalOverrides = await linkOverrides();
    await page.locator(".campaign-artboard-label").first().click();
    const left = page.locator("#campaignOutputLeft");
    const right = page.locator("#campaignOutputRight");
    assert(await left.isDisabled());
    await right.click();
    assert.deepEqual(await page.evaluate(() => p.campaign.rows[0].pages.slice(0, 2)), [outputs[1], outputs[0]]);
    assert.deepEqual(await capture(), outputArtwork, "Reordering must preserve output-local artwork");
    assert.deepEqual(await linkOverrides(), originalOverrides, "Montage rounding must not create overrides");
    assert.equal(await right.isDisabled(), outputs.length === 2);
    await left.click();
    await page.waitForFunction((id) => p.campaign.rows[0].pages[0] === id, outputs[0]);
    const removeOutput = page.locator("#campaignOutputRemove");
    await page.evaluate((id) => {
      checkpoint();
      p.carousel.objects.find((item) => item.pageId === id).locked = true;
      changed();
    }, outputs[0]);
    const lockedArtwork = await capture();
    await removeOutput.click();
    await page.locator("#studioFeedbackDialog").waitFor();
    assert.match(await page.locator("#studioFeedbackMessage").innerText(), /gesperrte Ebenen/);
    await page.keyboard.press("Escape");
    await page.locator("#studioFeedbackDialog").waitFor({ state: "detached" });
    assert.deepEqual(await capture(), lockedArtwork);
    await page.locator("#undo").click();
    await page.locator(".campaign-artboard-label").first().click();
    assert.deepEqual(await capture(), outputArtwork);
    await removeOutput.click();
    await page.locator("#studioFeedbackDialog").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#studioFeedbackDialog").waitFor({ state: "detached" });
    assert.deepEqual(await capture(), outputArtwork);
    await removeOutput.click();
    await page.locator("[data-feedback-confirm]").click();
    await page.waitForFunction((id) => !p.campaign.rows[0].pages.includes(id), outputs[0]);
    const survivors = { ...outputArtwork };
    delete survivors[outputs[0]];
    assert.deepEqual(await capture(), survivors, "Removing the first output must preserve survivors, including linked layouts");
    assert.equal(await removeOutput.isDisabled(), outputs.length === 2);
    assert(await page.evaluate(async (id) => {
      const q = MKWProjectAssets.hydrate(await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())));
      validate(q);
      validateCarousel(q);
      return !q.carousel.artboards.some((a) => a.id === id);
    }, outputs[0]));
    await page.locator("#undo").click();
    await page.waitForFunction((id) => p.campaign.rows[0].pages.includes(id), outputs[0]);
    assert.deepEqual(await capture(), outputArtwork);
    console.log("PASS campaign output reorder, cancel, remove, preserve linked artwork, MKW and undo");
    await page.locator(".campaign-artboard-label").first().click();
    const resize = page.locator("#campaignOutputResize");
    const resizeDialog = page.getByRole("dialog", { name: "Fläche und Schutzzonen ändern" });
    const initialFrame = await page.evaluate((id) => p.carousel.artboards.find((a) => a.id === id), outputs[0]);
    await resize.click();
    await resizeDialog.getByLabel("Breite (px)", { exact: true }).fill("10000");
    await resizeDialog.getByLabel("Höhe (px)", { exact: true }).fill("10000");
    await resizeDialog.getByRole("button", { name: "Übernehmen" }).click();
    assert.match(await resizeDialog.locator("[data-error]").innerText(), /40 Mio/);
    await page.keyboard.press("Escape");
    await resizeDialog.waitFor({ state: "detached" });
    assert.deepEqual(await capture(), outputArtwork);
    await resize.click();
    await resizeDialog.getByLabel("Breite (px)", { exact: true }).fill(String(initialFrame.w + 13));
    await resizeDialog.getByLabel("Links (px)", { exact: true }).fill("99.5");
    await resizeDialog.getByRole("button", { name: "Übernehmen" }).click();
    await resizeDialog.waitFor({ state: "detached" });
    const resized = await page.evaluate((id) => {
      const a = p.carousel.artboards.find((a) => a.id === id);
      const b = p.boards.find((b) => b.campaignPage === id);
      const linked = p.campaign.links.some((l) => l.targets.some((t) => t.page === id) ||
        p.carousel.objects.find((o) => o.id === l.source)?.pageId === id);
      return [a.w, a.h, a.left, !!a.campaignIndependent, b.w, b.safe.left, linked];
    }, outputs[0]);
    assert.deepEqual(resized, [initialFrame.w + 13, initialFrame.h, 99.5, true, initialFrame.w + 13, 99.5, false]);
    assert.match(await page.locator(".campaign-artboard-label").first().innerText(), new RegExp(`${initialFrame.w + 13} × ${initialFrame.h} px`));
    assert.deepEqual(await capture(), outputArtwork, "Canvas resize must preserve all local layer geometry");
    assert(await page.evaluate(async (id) => {
      const q = MKWProjectAssets.hydrate(await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())));
      validate(q);
      validateCarousel(q);
      return q.carousel.artboards.find((a) => a.id === id)?.campaignIndependent === true;
    }, outputs[0]));
    await page.locator("#undo").click();
    await page.waitForFunction((id) => p.carousel.artboards.find((a) => a.id === id)?.campaignIndependent !== true, outputs[0]);
    assert.deepEqual(await capture(), outputArtwork);
    console.log("PASS independent output resize, invalid size, Escape, fractional safe zone, retained geometry, links, MKW and undo");
    await page.evaluate((id) => {
      const item = p.carousel.objects.find((o) => o.pageId === id && o.type === "text");
      const folder = { id: uid(), pageId: id, name: "Kopie-Test", locked: true, visible: true };
      checkpoint();
      p.carousel.folders ??= [];
      p.carousel.folders.push(folder);
      item.folderId = folder.id;
      changed();
    }, outputs[0]);
    await page.locator(".campaign-artboard-label").first().click();
    await page.getByRole("button", { name: "Ausgabe duplizieren", exact: true }).press("Enter");
    const duplicated = await page.evaluate(async (id) => {
      const other = p.campaign.rows[0].pages[1],
        sourceFrame = p.carousel.artboards.find((a) => a.id === id),
        frame = p.carousel.artboards.find((a) => a.id === other),
        board = p.boards.find((b) => b.campaignPage === other),
        sourceBoard = p.boards.find((b) => b.campaignPage === id),
        copies = p.carousel.objects.filter((o) => o.pageId === other),
        originals = p.carousel.objects.filter((o) => o.pageId === id);
      const render = async (b) => {
        const canvas = makeCanvas(b.w, b.h);
        try {
          await paint(exportContext(canvas), b);
          return canvas.toDataURL();
        } finally {
          canvas.width = canvas.height = 1;
        }
      };
      const file = MKWProjectAssets.hydrate(await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())));
      validate(file);
      validateCarousel(file);
      const sourceFolder = p.carousel.folders.find((f) => f.pageId === id);
      const copiedFolder = p.carousel.folders.find((f) => f.pageId === other);
      const link = copies.find((o) => o.imageSourceId);
      const background = copies.find((o) => o.campaignRole === "background");
      return {
        other,
        identical: await render(board) === await render(sourceBoard),
        size: [frame.w, frame.h, frame.top, frame.left],
        sourceSize: [sourceFrame.w, sourceFrame.h, sourceFrame.top, sourceFrame.left],
        independent: file.carousel.artboards.find((a) => a.id === other)?.campaignIndependent,
        distinct: board.id !== sourceBoard.id && originals.length === copies.length &&
          copies.every((o) => !originals.some((old) => old.id === o.id)),
        noTemplate: !p.campaign.links.some((l) => copies.some((o) => o.id === l.source) ||
          l.targets.some((t) => t.page === other)),
        folder: copiedFolder?.id !== sourceFolder.id && copiedFolder?.locked === true &&
          copies.some((o) => o.folderId === copiedFolder.id),
        internal: link?.imageSourceId === background.id,
        files: new Set(MKW.names(p.meta, p.boards)).size === p.boards.length,
      };
    }, outputs[0]);
    assert.deepEqual(duplicated.size, duplicated.sourceSize);
    for (const key of ["identical", "independent", "distinct", "noTemplate", "folder", "internal", "files"])
      assert.equal(duplicated[key], true, key);
    await page.getByRole("button", { name: "Ausgabe duplizieren", exact: true }).evaluate((el) => {
      if (document.activeElement !== el) throw Error("Keyboard focus was not restored");
    });
    await page.evaluate(({ id, copy }) => {
      const layer = p.carousel.objects.find((o) => o.pageId === copy && o.type === "text");
      checkpoint();
      layer.text = "Nur in der Kopie";
      changed();
      if (p.carousel.objects.some((o) => o.pageId === id && o.text === layer.text))
        throw Error("The original inherited copy changes");
    }, { id: outputs[0], copy: duplicated.other });
    await page.locator("#undo").click();
    await page.locator("#undo").click();
    await page.waitForFunction((id) => !p.carousel.artboards.some((a) => a.id === id), duplicated.other);
    await page.locator("#redo").click();
    await page.waitForFunction((id) => p.carousel.artboards.some((a) => a.id === id), duplicated.other);
    console.log("PASS independent FD output copy, exact PNG paint, isolated folders, local image links, MKW and undo/redo");
    const scaleId = duplicated.other;
    const chooseCopy = async () => {
      const index = await page.evaluate((id) => p.carousel.artboards.findIndex((a) => a.id === id), scaleId);
      await page.locator(".campaign-artboard-label").nth(index).click();
    };
    const chooseScale = async (w, h) => {
      await resize.click();
      await resizeDialog.getByRole("radio", { name: "Layout proportional skalieren" }).check();
      await resizeDialog.getByLabel("Breite (px)", { exact: true }).fill(String(w));
      await resizeDialog.getByLabel("Höhe (px)", { exact: true }).fill(String(h));
    };
    await chooseCopy();
    const beforeScale = await capture();
    const newW = initialFrame.w / 2 + 100, newH = initialFrame.h / 2;
    await chooseScale(newW, newH);
    const leftSafe = resizeDialog.getByLabel("Links (px)", { exact: true });
    assert.equal(+await leftSafe.inputValue(), initialFrame.left / 2 + 50);
    await resizeDialog.getByRole("button", { name: "Übernehmen" }).click();
    assert.match(await resizeDialog.getByRole("alert").innerText(), /gesperrte Ebenen/);
    assert.deepEqual(await capture(), beforeScale);
    await page.keyboard.press("Escape");
    await resizeDialog.waitFor({ state: "detached" });
    await page.evaluate((id) => {
      checkpoint();
      const text = p.carousel.objects.find((o) => o.pageId === id && o.type === "text");
      p.carousel.folders.find((f) => f.pageId === id).locked = false;
      Object.assign(text, {
        size: 72, textStyles: [{ size: 80, leading: [84], spaceAfter: 12 }],
        characterStyles: [{ start: 0, end: 1, size: 64, baselineShift: -4 }],
      });
      changed();
    }, scaleId);
    await chooseCopy();
    await chooseScale(16, 16);
    await resizeDialog.getByRole("button", { name: "Übernehmen" }).click();
    assert.match(await resizeDialog.getByRole("alert").innerText(), /Textgrösse/);
    await page.keyboard.press("Escape");
    await resizeDialog.waitFor({ state: "detached" });
    const scalable = await capture();
    await chooseScale(newW, newH);
    await leftSafe.fill("77.5");
    await resizeDialog.getByRole("button", { name: "Übernehmen" }).click();
    await resizeDialog.waitFor({ state: "detached" });
    const scaled = await capture();
    for (const id of Object.keys(scalable).filter((id) => id !== scaleId))
      assert.deepEqual(scaled[id], scalable[id], "Unselected output unchanged");
    for (let i = 0; i < scalable[scaleId].length; i++) {
      const [id, old] = scalable[scaleId][i], [nextId, next] = scaled[scaleId][i];
      assert.equal(nextId, id);
      for (const [key, expected] of [["x", old.x * .5 + 50], ["y", old.y * .5], ["w", old.w * .5], ["h", old.h * .5]])
        assert(Math.abs(next[key] - expected) < 1e-7, key);
      assert.equal(next.angle, old.angle);
      assert.equal(next.scale, old.scale);
      assert(Math.abs(next.panX - old.panX * .5) < 1e-7);
      assert(Math.abs(next.panY - old.panY * .5) < 1e-7);
    }
    const restored = await page.evaluate(async (id) => {
      const b = p.boards.find((board) => board.campaignPage === id);
      const canvas = makeCanvas(b.w, b.h);
      await paint(exportContext(canvas), b);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve));
      const header = new DataView(await blob.slice(0, 24).arrayBuffer());
      const q = MKWProjectAssets.hydrate(await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())));
      validate(q);
      validateCarousel(q);
      const text = q.carousel.objects.find((o) => o.pageId === id && o.type === "text");
      return [header.getUint32(16), header.getUint32(20), b.safe.left, text.size, text.textStyles[0].leading[0], text.characterStyles[0].baselineShift];
    }, scaleId);
    assert.deepEqual(restored, [newW, newH, 77.5, 36, 42, -2]);
    await page.locator("#undo").click();
    assert.deepEqual(await capture(), scalable);
    await page.locator("#redo").click();
    assert.deepEqual(await capture(), scaled);
    console.log("PASS proportional FD layout, locked folder, limits, centred framing, safe zones, editable typography, PNG size, MKW and undo/redo");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
