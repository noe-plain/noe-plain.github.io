const assert = require("node:assert/strict");
const { launch, waitForProjectReady, artifact } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const errors = [];
    for (const mode of ["carousel", "post", "preview"]) {
      const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(process.env.STUDIO_URL);
      await require("./browser.cjs").startTestProject(page, mode, "Familienfarben " + mode);
      await waitForProjectReady(page);
      await page.evaluate(async (mode) => {
        if (mode === "carousel") {
          const o = carouselObject("text", {
            text: "Bunte Musik",
            font: "Arial",
            x: 100,
            y: 300,
            w: 800,
            h: 200,
            size: 60,
          });
          MKWTypography.track(o, 0, 5);
          return;
        }
        const canvas = makeCanvas(64, 64),
          data = canvas.toDataURL(),
          im = {
            id: uid(),
            name: "Test.png",
            data,
            original: data,
            width: 64,
            height: 64,
          };
        if (mode === "preview") {
          const q = {
            ...snapshot(),
            campaign: MKWCampaignUI.newState(),
            images: [im],
            boards: [],
            carousel: undefined,
          };
          const b = basicBoard(im, 1080, 1350);
          b.safe = { top: 100, bottom: 200, left: 100, right: 100 };
          await MKWCampaignDocument.append(q, im, [b]);
          MKWCampaignModel.reconcile(q, uid);
          await MKWProjects.startDocument(q);
          const a = p.carousel.artboards[0],
            o = carouselObject("text", {
              text: "Bunte Musik",
              font: "Arial",
              x: a.x + 100,
              y: a.y + 300,
              w: 800,
              h: 200,
              size: 60,
            });
          MKWTypography.track(o, 0, 5);
        } else {
          p.images = [im];
          const b = basicBoard(im, 1080, 1350);
          b.safe = { top: 100, bottom: 200, left: 100, right: 100 };
          b.elements.title.text = "Bunte Musik";
          b.elements.title.role = "Arial";
          b.elements.title.visible = true;
          p.boards = [b];
          selected = b.id;
          step = "text";
          layer = "title";
          changed();
          MKWTypography.track(b.elements.title, 0, 5);
        }
      }, mode);
      const source = await page.evaluate(() => {
        const o = p.carousel ? carouselSelected()[0] : board().elements.title;
        return { text: o.text, history: history.length };
      });
      await page.locator("[data-typo-colour]").click();
      assert.equal(
        await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
        "false",
      );
      await page.locator("#paintFamilyText").click();
      assert.equal(
        await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
        "true",
      );
      await page.locator("#paintFamilyText").click();
      assert.equal(
        await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
        "false",
      );
      assert.equal(
        await page.evaluate(
          () =>
            MKWText.at(
              p.carousel ? carouselSelected()[0] : board().elements.title,
              0,
            ).family,
        ),
        false,
      );
      await page.locator("#paintFamilyText").click();
      const applied = await page.evaluate(() => {
        const o = p.carousel ? carouselSelected()[0] : board().elements.title;
        return {
          text: o.text,
          first: MKWText.at(o, 0).family,
          last: MKWText.at(o, 7).family,
          colors: carouselTypeRuns(
            { ...o, font: o.font || o.role },
            o.text,
            0,
            o.size,
            carouselMeasureContext,
          ).runs.map((r) => r.color),
          history: history.length,
        };
      });
      assert.equal(applied.text, source.text);
      assert.equal(applied.first, true);
      assert.equal(applied.last, undefined);
      assert(new Set(applied.colors.slice(0, 5)).size >= 4);
      assert.equal(applied.history, source.history + 3);
      if (mode === "carousel") {
        const width = page.locator("#paintFamilyOutlineWidth"),
          colour = page.locator("#paintFamilyOutlineColour");
        assert.equal(await width.inputValue(), "2");
        assert.equal(await colour.inputValue(), "#29313d");
        await width.fill("6.5");
        await width.press("Tab");
        await colour.fill("#286755");
        assert.deepEqual(
          await page.evaluate(() => {
            const o = carouselSelected()[0],
              outline = MKWFamily.textOutline(o),
              { runs } = carouselTypeRuns(o, o.text, 0, o.size, carouselMeasureContext),
              strokes = [],
              ctx = { strokeText() { strokes.push([this.strokeStyle, this.lineWidth]); }, fillText() {} };
            for (const run of runs) carouselPaintTextRun(ctx, run, 0, 0, null, false, outline);
            const archived = snapshot().carousel.objects.find((item) => item.id === o.id);
            return { outline, strokes, saved: MKWFamily.textOutline(archived) };
          }),
          {
            outline: { colour: "#286755", width: 6.5 },
            strokes: Array.from({ length: 5 }, () => ["#286755", 6.5]),
            saved: { colour: "#286755", width: 6.5 },
          },
        );
        const actualOutlinePixels = async () =>
          page.evaluate(async () => {
            const o = carouselSelected()[0],
              ctx = makeCanvas(1000, 550).getContext("2d", { willReadFrequently: true });
            await carouselPaint(ctx, null, 1, true, null, [o]);
            const pixels = ctx.getImageData(0, 0, 1000, 550).data;
            let count = 0;
            for (let n = 0; n < pixels.length; n += 4)
              if (pixels[n] === 40 && pixels[n + 1] === 103 &&
                  pixels[n + 2] === 85 && pixels[n + 3] === 255) count++;
            return count;
          });
        assert(await actualOutlinePixels() > 100, "Export renderer paints the chosen contour.");
        const savedOutline = await page.evaluate(async () => {
          const q = MKWProjectAssets.hydrate(
            await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())),
          );
          validate(q);
          validateCarousel(q);
          return MKWFamily.textOutline(q.carousel.objects.find(
            (o) => o.id === carouselSelected()[0].id,
          ));
        });
        assert.deepEqual(savedOutline, { colour: "#286755", width: 6.5 });
        await width.fill("0");
        await width.press("Tab");
        assert.equal(await page.evaluate(() => MKWFamily.textOutline(carouselSelected()[0]).width), 0);
        assert.equal(await actualOutlinePixels(), 0, "A zero width removes the contour.");
      }

      await page.locator("#paintClose").click();
      await page.evaluate(() => {
        const o = p.carousel ? carouselSelected()[0] : board().elements.title;
        MKWTypography.track(o, 0, o.text.length);
      });
      await page.locator("[data-typo-colour]").click();
      assert.equal(
        await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
        "mixed",
      );
      await page.locator("#paintClose").click();
      if (mode !== "post") {
        const paintLayout = await page.evaluate(() => {
          const wells = document
              .querySelector("#toolPaintPicker")
              .getBoundingClientRect(),
            swap = document
              .querySelector("#toolSwapColours")
              .getBoundingClientRect(),
            none = document
              .querySelector("#toolPaintNone")
              .getBoundingClientRect(),
            pill = document
              .querySelector(".carousel-contextbar .studio-tool-surface")
              .getBoundingClientRect();
          return (
            [swap, none].every(
              (r) =>
                r.left >= wells.right &&
                r.top >= pill.top &&
                r.bottom <= pill.bottom &&
                r.right <= pill.right,
            ) &&
            Math.abs(swap.left - none.left) < 1 &&
            swap.bottom <= none.top
          );
        });
        assert(
          paintLayout,
          "Paint actions sit to the right of the overlapping swatches and inside the pill",
        );
      }
      const valid = await page.evaluate(async () => {
        const q = MKWProjectAssets.hydrate(
          await MKWProjectFile.decode(await MKWProjectFile.encode(snapshot())),
        );
        validate(q);
        validateCarousel(q);
        return true;
      });
      assert(valid);
      await page.screenshot({ path: artifact("family-text-" + mode + ".png") });
      if (mode === "carousel") {
        await page.evaluate(() => undo());
        assert.equal(await page.evaluate(() => MKWFamily.textOutline(carouselSelected()[0]).width), 6.5);
        await page.evaluate(() => undo());
        await page.evaluate(() => undo());
      }
      await page.evaluate(() => undo());
      assert(
        await page.evaluate(() => {
          const o = p.carousel ? carouselSelected()[0] : board().elements.title;
          return !o || MKWText.at(o, 0).family !== true;
        }),
      );
      if (mode !== "carousel") {
        await page.evaluate(() => {
          const o = p.carousel ? carouselSelected()[0] : board().elements.title;
          delete o.family;
          o.characterStyles = [];
          o.color = "#126789";
          if (p.carousel) p.campaign.rows[0].family = true;
          board().family = {
            ...MKWFamily.defaults(),
            enabled: true,
            background: "#ffffff",
          };
          changed();
          MKWTypography.track(o, 0, o.text.length);
        });
        await page.locator("[data-typo-colour]").click();
        assert.equal(
          await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
          "true",
        );
        await page.locator("#paintFamilyText").click();
        assert.equal(
          await page.locator("#paintFamilyText").getAttribute("aria-pressed"),
          "false",
        );
        assert(
          await page.evaluate(() => {
            const o = p.carousel
                ? MKWCampaignUI.decorate(carouselSelected()[0])
                : board().elements.title,
              runs = p.carousel
                ? carouselTextLayout(o).lines.flatMap((l) => l.runs)
                : textBlock(board(), "title")
                    .records.find((r) => r.key === "title")
                    .styled.lines.flatMap((l) => l.runs);
            return runs.every((r) => !r.family && r.color === "#126789");
          }),
          "Turning off family text preserves the original solid colour, including family-design defaults",
        );
        await page.screenshot({
          path: artifact("family-toggle-" + mode + ".png"),
        });
        await page.locator("#paintClose").click();
      }
      if(mode!=="post") {
        await page.evaluate(()=>{const o=carouselSelected()[0];MKWTypography.track(o,0,o.text.length);});
        await page.locator("#toolPaintPicker").click();
        assert.equal(await page.locator("#paintFamilyText").getAttribute("aria-pressed"),"false");
        await page.locator("#paintFamilyText").click();
        assert.equal(await page.locator("#paintFamilyText").getAttribute("aria-pressed"),"true");
        await page.screenshot({path:artifact("family-toolbar-selected-"+mode+".png")});
        await page.locator("#paintFamilyText").click();
        assert.equal(await page.locator("#paintFamilyText").getAttribute("aria-pressed"),"false");
        await page.locator("#paintClose").click();
      }
      console.log(
        "PASS selected family text colour, untouched neighbors, source, history and file:",
        mode,
      );
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
