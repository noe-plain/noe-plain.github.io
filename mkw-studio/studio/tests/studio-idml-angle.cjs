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
        glow: 0,
        glowAlpha: 0,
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
            (pixels[j] === 17 &&
              pixels[j + 1] === 82 &&
              pixels[j + 2] === 67) ||
            (pixels[j] === 255 &&
              pixels[j + 1] === 204 &&
              pixels[j + 2] === 102)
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
    await page.locator("#saveName").fill("Winkel.idml");
    const before = await snapshot();
    const pending = page.waitForEvent("download");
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
    assert(await page.locator("#savePSD").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS connected Designer slides preserve the image angle pixel-for-pixel as two embedded page images",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
