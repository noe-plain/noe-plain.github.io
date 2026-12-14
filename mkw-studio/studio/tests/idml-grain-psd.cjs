const assert = require("node:assert/strict");
const fs = require("node:fs");
const { launch, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.STUDIO_URL);
    const fixture = await page.evaluate(async () => {
      const codec = await loadPSDLibrary();
      const w = 180,
        h = 140;
      const original = makeCanvas(w, h),
        raster = makeCanvas(w, h);
      const draw = exportContext(original);
      const g = draw.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#e7be86");
      g.addColorStop(1, "#235076");
      draw.fillStyle = g;
      draw.fillRect(0, 0, w, h);
      const source = {
        id: "grain-test",
        name: "Korn-Pruefbild.png",
        data: original.toDataURL(),
        width: w,
        height: h,
      };
      const object = {
        id: "grain-test",
        type: "image",
        x: 0,
        y: 0,
        w,
        h,
        opacity: 1,
        effects: { noise: 18, noiseEnabled: true },
        scale: 1,
      };
      const ctx = exportContext(raster);
      await carouselPaintEffect(ctx, object, 1, image, {
        images: [source],
        carousel: { w, h, n: 1 },
      });
      // The visible layer and the merged preview carry the Studio result.
      // Photoshop will recalculate its own native filter after the user edits.
      const registry = MKWPSD.sources();
      const layer = await MKWPSD.placed(
        {
          name: "Foto – Korn als Smartfilter",
          left: 0,
          top: 0,
          canvas: raster,
        },
        registry,
        source,
        [0, 0, w, 0, w, h, 0, h],
        null,
      );
      layer.placedLayer.filter = MKWPSD.filters(object);
      const output = codec.writePsd(
        {
          width: w,
          height: h,
          canvas: raster,
          children: [layer],
          linkedFiles: registry.files,
        },
        { generateThumbnail: true },
      );
      const parsed = codec.readPsd(output, {
        useImageData: true,
        skipThumbnail: true,
      });
      const filter = parsed.children[0].placedLayer?.filter?.list?.[0];
      if (!filter) throw Error("Smart filter lost during PSD serialization");
      const originalPixels = draw.getImageData(0, 0, w, h).data,
        effected = ctx.getImageData(0, 0, w, h).data;
      const merged = parsed.imageData.data;
      let changed = 0,
        differences = 0;
      for (let i = 0; i < merged.length; i++) {
        if (originalPixels[i] !== effected[i]) changed++;
        if (merged[i] !== effected[i]) differences++;
      }
      const array = new Uint8Array(output);
      let content = "";
      for (let i = 0; i < array.length; i += 32768)
        content += String.fromCharCode(...array.subarray(i, i + 32768));
      const idml = MKWIDML.studioDocument({
        name: "PSD-Grain-Einbettung – technischer Prototyp",
        pages: [
          {
            w: 300,
            h: 300,
            items: [
              {
                kind: "image",
                format: "psd",
                x: 25,
                y: 35,
                w: w * 0.75,
                h: h * 0.75,
                scale: 0.75,
                dx: 0,
                dy: 0,
                name: "Korn-Probe.psd",
                base64: btoa(content),
              },
            ],
          },
        ],
      });
      let packageBytes = "";
      for (let i = 0; i < idml.length; i += 32768)
        packageBytes += String.fromCharCode(...idml.subarray(i, i + 32768));
      return {
        content: btoa(content),
        packageBytes: btoa(packageBytes),
        filter,
        changed,
        differences,
        visible: !parsed.children[0].hidden,
        layers: parsed.children.length,
        embedded: parsed.linkedFiles?.some(
          (f) => f.id === parsed.children[0].placedLayer.id && f.data?.length,
        ),
      };
    });
    assert(fixture.visible && fixture.embedded);
    assert.equal(fixture.layers, 1);
    assert.equal(fixture.filter.type, "add noise");
    assert.equal(fixture.filter.filter.amount, 18);
    assert.equal(fixture.filter.filter.monochromatic, true);
    assert.equal(fixture.differences, 0);
    assert(fixture.changed > 500);
    fs.writeFileSync(
      artifact("Korn-Smartobjekt-Pruefdatei.psd"),
      Buffer.from(fixture.content, "base64"),
    );
    const pkg = artifact("Korn-Smartobjekt-IDML-Prototyp.idml");
    fs.writeFileSync(pkg, Buffer.from(fixture.packageBytes, "base64"));
    const raw = require("node:child_process").execFileSync("python3", [
      "-c",
      `
import sys, zipfile, base64, xml.etree.ElementTree as E
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 im=E.fromstring(z.read('Spreads/Spread_uSpreadStudio1.xml')).find('.//Image')
 assert im.find('Link').get('StoredState')=='Embedded'
 assert im.find('Link').get('LinkResourceFormat')=='$ID/Photoshop'
 sys.stdout.buffer.write(base64.b64decode(im.findtext('Properties/Contents')))
`,
      pkg,
    ]);
    assert.deepEqual(raw, Buffer.from(fixture.content, "base64"));
    console.log(
      "PASS PSD with visible embedded Smart Object, genuine Add Noise metadata, and exact Studio merged preview; native Photoshop/InDesign round-trip still open",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
