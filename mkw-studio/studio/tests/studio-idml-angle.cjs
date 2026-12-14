const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { launch, startTestProject, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Winkel-Beta", { slides: 2 });
    const reference = await page.evaluate(async () => {
      for (const logo of p.carousel.objects.filter((o) => o.type === "logo"))
        logo.visible = false;
      p.carousel.bg = "#101820";
      for (const frame of p.carousel.artboards ?? []) frame.bg = "#101820";
      const frames = MKWCarouselPolicy.frames(p.carousel);
      const [first, second] = frames;
      if (first.x + first.w !== second.x || first.y !== second.y)
        throw Error("This fixture needs a continuous pair");
      const photo = makeCanvas(240, 150),
        ctx = exportContext(photo);
      ctx.fillStyle = "#115243";
      ctx.fillRect(0, 0, 240, 150);
      ctx.fillStyle = "#ffcc66";
      ctx.fillRect(40, 30, 140, 85);
      const data = photo.toDataURL();
      p.images.push({
        id: "angle-photo",
        name: "Foto",
        data,
        original: data,
        width: 240,
        height: 150,
      });
      carouselObject("angle", {
        id: "beta-angle",
        x: first.x + first.w - 240,
        y: first.y + 36,
        w: 480,
        h: 510,
        direction: "left",
        thickness: 220,
        imageId: "angle-photo",
        scale: 1.16,
        panX: 8,
        panY: 10,
        imageAngle: 2,
        opacity: 0.98,
        glow: 24,
        glowAlpha: 0.45,
      });
      carouselRefresh();
      await carouselWaitForPaint();
      const out = [];
      for (const [i, frame] of frames.entries()) {
        const canvas = makeCanvas(frame.w, frame.h);
        const context = exportContext(canvas);
        await carouselPaint(context, i);
        const pixels = context.getImageData(0, 0, frame.w, frame.h).data;
        let photoPixels = 0;
        for (let j = 0; j < pixels.length; j += 4) {
          if (
            (Math.abs(pixels[j] - 17) <= 6 &&
              Math.abs(pixels[j + 1] - 82) <= 6 &&
              Math.abs(pixels[j + 2] - 67) <= 6) ||
            (Math.abs(pixels[j] - 255) <= 6 &&
              Math.abs(pixels[j + 1] - 204) <= 6 &&
              Math.abs(pixels[j + 2] - 102) <= 6)
          )
            photoPixels++;
        }
        if (photoPixels < 1000)
          throw Error("No visible angle on slide " + (i + 1));
        out.push(canvas.toDataURL("image/png").split(",")[1]);
      }
      return out;
    });
    const snapshot = () =>
      page.evaluate(() => JSON.stringify([p, revision, history.length]));
    await page.locator("#save").click();
    await page.locator("#idmlJoinSpreads").uncheck();
    await page.locator("#saveName").fill("Winkel.idml");
    const before = await snapshot();
    const pending = page
      .waitForEvent("download", { timeout: 10000 })
      .catch(async (error) => {
        throw Error(
          (await page.locator("#idmlBetaStatus").textContent()) ||
            error.message,
        );
      });
    await page.locator("#saveIDML").click();
    const download = await pending;
    assert.match(download.suggestedFilename(), /^Winkel\.idml$/);
    const path = artifact("Winkel-IDML-Beta.idml");
    await download.saveAs(path);
    const contents = JSON.parse(
      execFileSync(
        "python3",
        [
          "-c",
          `
import sys, zipfile, xml.etree.ElementTree as E, json
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 spreads=[E.fromstring(z.read(f))[0] for f in sorted(z.namelist()) if f.startswith("Spreads/")]
 assert [r.get("PageCount") for r in spreads] == ["1","1"]
 images=[]
 for spread in spreads:
  assert len(spread.findall("Rectangle/Image")) == 1
  images.append(spread.findtext("Rectangle/Image/Properties/Contents"))
 print(json.dumps(images))
`,
          path,
        ],
        { maxBuffer: 8 * 1024 * 1024 },
      ).toString(),
    );
    assert.deepEqual(
      contents,
      reference,
      "The raster fallback must match the normal painter on both slides",
    );
    assert.deepEqual(
      await snapshot(),
      before,
      "IDML export is not project saving",
    );
    await page.locator("#closeSave").click();
    const expected = await page.evaluate(() => {
      const angle = p.carousel.objects.find((o) => o.id === "beta-angle");
      angle.imageAngle = 0;
      angle.opacity = 1;
      const frames = MKWCarouselPolicy.frames(p.carousel);
      return frames.map((frame) => {
        const path = MKWAnglePolicy.points(angle).map((point) => ({
          x: point.x + angle.x,
          y: point.y + angle.y,
        }));
        const part = MKWPolygonClip.rectangle(path, frame);
        const x = Math.min(...part.map((v) => v.x)),
          y = Math.min(...part.map((v) => v.y));
        const t = MKWPhotoTransform.geometry(
          angle,
          p.images.find((i) => i.id === angle.imageId),
        );
        const pt = (px) => Math.round(px * 750) / 1000;
        return {
          origin: [pt(x - frame.x), pt(y - frame.y)],
          points: part.map((v) => [pt(v.x - x), pt(v.y - y)]),
          imageXY: [
            pt(angle.x + t.x - t.width / 2 - x),
            pt(angle.y + t.y - t.height / 2 - y),
          ],
          width: 240,
          height: 150,
        };
      });
    });
    await page.locator("#save").click();
    await page.locator("#idmlJoinSpreads").uncheck();
    const nativeSnapshot = await snapshot();
    const nativePending = page.waitForEvent("download");
    await page.locator("#saveIDML").click();
    const native = await nativePending;
    const nativePath = artifact("Winkel-IDML-Polygon.idml");
    await native.saveAs(nativePath);
    const measured = JSON.parse(
      execFileSync("python3", [
        "-c",
        `
import sys, zipfile, xml.etree.ElementTree as E, json
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 spreads=[E.fromstring(z.read(f))[0] for f in sorted(z.namelist()) if f.startswith("Spreads/")]
 assert len(spreads) == 2
 rows=[]
 for spread in spreads:
  assert len(spread.findall("Polygon")) == 1
  polygon=spread.find("Polygon")
  assert polygon.get("ContentType") == "GraphicType"
  image=polygon.find("Image")
  assert image.find("Link").get("StoredState")=="Embedded"
  assert len(spread.findall("Rectangle/Image")) == 1  # Only the page background.
  pair=lambda t: list(map(float,t.split()[-2:]))
  points=[pair(r.get("Anchor")) for r in polygon.findall(".//PathPointType")]
  bounds=image.find("Properties/GraphicBounds")
  assert spread.find("Rectangle/Image/Properties/Contents") is not None
  rows.append(dict(background=spread.findtext("Rectangle/Image/Properties/Contents"),origin=pair(polygon.get("ItemTransform")), points=points, imageXY=pair(image.get("ItemTransform")),width=int(bounds.get("Right")),height=int(bounds.get("Bottom"))))
 print(json.dumps(rows))
`,
        nativePath,
      ]).toString(),
    );
    assert.deepEqual(
      measured.map(({ background, ...geometry }) => geometry),
      expected,
      "Separate native path and source photo offset on both pages",
    );
    const halos = await page.evaluate(
      async (base64) => {
        return Promise.all(
          base64.map(async (data) => {
            const bitmap = await image("data:image/png;base64," + data);
            const canvas = makeCanvas(bitmap.width, bitmap.height);
            const ctx = exportContext(canvas);
            ctx.drawImage(bitmap, 0, 0);
            const px = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
            let illuminated = 0,
              photo = 0;
            for (let j = 0; j < px.length; j += 4) {
              if (px[j] > 30 && px[j + 1] > 38 && px[j + 2] > 46) illuminated++;
              if (px[j] === 17 && px[j + 1] === 82 && px[j + 2] === 67) photo++;
            }
            return { illuminated, photo };
          }),
        );
      },
      measured.map(({ background }) => background),
    );
    assert(
      halos.every(({ illuminated, photo }) => illuminated > 50 && photo === 0),
      JSON.stringify(halos),
    );
    assert.deepEqual(await snapshot(), nativeSnapshot);

    assert(await page.locator("#savePSD").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS rotated angle fallback matches both rendered slides; compatible angle keeps Polygon and embedded source with halo in background",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
