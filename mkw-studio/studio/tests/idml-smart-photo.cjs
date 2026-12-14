const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { launch, startTestProject, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Smartfilter", { slides: 1 });
    await page.evaluate(() => {
      for (const logo of p.carousel.objects.filter((o) => o.type === "logo"))
        logo.visible = false;
      const a = MKWCarouselPolicy.frames(p.carousel)[0];
      const photo = makeCanvas(240, 160);
      const ctx = exportContext(photo);
      ctx.fillStyle = "#254355";
      ctx.fillRect(0, 0, 240, 160);
      ctx.fillStyle = "#ffbb99";
      ctx.fillRect(30, 35, 160, 85);
      const data = photo.toDataURL();
      p.images.push({
        id: "smart",
        name: "Test",
        data,
        original: data,
        width: 240,
        height: 160,
      });
      carouselObject("image", {
        x: a.x + 300,
        y: a.y + 50,
        w: 180,
        h: 130,
        imageId: "smart",
        opacity: 1,
        effects: { blur: 8, noise: 18 },
      });
      carouselObject("angle", {
        x: a.x - 80,
        y: a.y + 280,
        w: 330,
        h: 280,
        direction: "left",
        thickness: 82,
        opacity: 1,
        glow: 24,
        glowAlpha: 0.45,
        glowColor: "#ee7766",
        angleFillMode: "solid",
        angleColour: "#238669",
      });
      (p.carousel.folders ??= []).push({
        id: "test-group",
        name: "Sujets & Titel",
        visible: true,
      });
      for (const offset of [0, 110])
        carouselObject("shape", {
          x: a.x + 510 + offset,
          y: a.y + 260,
          w: 100,
          h: 80,
          shapeKind: "rect",
          fillEnabled: true,
          fillColour: "#18745e",
          strokeEnabled: false,
          opacity: 1,
          folderId: "test-group",
        });
      carouselObject("image", {
        x: a.x + 510,
        y: a.y + 480,
        w: 180,
        h: 120,
        imageId: "smart",
        angle: 0,
        imageAngle: 5,
        opacity: 1,
        framePoints: [
          { x: 0.1, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      });
      p.carousel.folders.push({
        id: "filtered-group",
        name: "Verwaschener Ordner",
        visible: true,
        effects: { blur: 4, noise: 12 },
      });
      for (const offset of [0, 35])
        carouselObject("shape", {
          x: a.x + 770 + offset,
          y: a.y + 275 + offset,
          w: 100,
          h: 80,
          name: "Form " + offset,
          shapeKind: "rect",
          fillEnabled: true,
          fillColour: "#18745e",
          strokeEnabled: false,
          opacity: 1,
          folderId: "filtered-group",
        });
      for (const [i, kind] of ["linear", "radial", "angular"].entries())
        carouselObject("gradient", {
          x: a.x + 40 + i * 230,
          y: a.y + 690,
          w: 210,
          h: 155,
          kind,
          gradientFillMode: kind,
          rotation: 90,
          opacity: kind === "linear" ? 0.6 : 1,
          blend: kind === "linear" ? "multiply" : "source-over",
          gradientStart: { x: 0.25, y: 0.1 },
          gradientEnd: { x: 0.25, y: 0.9 },
          gradientStops: [
            { at: 0, colour: "#1267aa", alpha: 1, mid: 0.5 },
            { at: 0.3, colour: "#ff1144", alpha: 1, mid: 0.5 },
            { at: 1, colour: "#ffcf09", alpha: 1, mid: 0.5 },
          ],
        });
      carouselRefresh();
    });
    await page.locator("#save").click();
    const event = page
      .waitForEvent("download", { timeout: 14000 })
      .catch(async (error) => {
        throw Error(
          (await page.locator("#idmlBetaStatus").textContent()) ||
            error.message,
        );
      });
    await page.locator("#saveIDML").click();
    const pkg = artifact("Smartfilter-und-Aussenschein.idml");
    await (await event).saveAs(pkg);
    const raw = JSON.parse(
      execFileSync("python3", [
        "-c",
        `
import sys, zipfile, json, xml.etree.ElementTree as E
with zipfile.ZipFile(sys.argv[1]) as z:
  assert not z.testzip()
  root=E.fromstring(z.read('Spreads/Spread_uSpreadStudio1.xml'))
  (angle,)=[a for a in root.findall('.//Polygon') if a.find('TransparencySetting') is not None]
  (mask,)=[a for a in root.findall('.//Polygon') if a.find('Image') is not None]
  assert len(mask.findall('.//PathPointType'))==4
  assert float(mask.find('Image').get('ItemTransform').split()[1]) != 0
  assert len(angle.findall('.//PathPointType'))==6
  assert angle.find('.//OuterGlowSetting') is not None
  assert float(angle.get('ItemTransform').split()[-2]) < 0
  graphic=E.fromstring(z.read('Resources/Graphic.xml'))
  gradients=graphic.findall('Gradient')
  assert [g.get('Type') for g in gradients]==['Linear','Radial']
  for gradient in gradients:
    stops=gradient.findall('GradientStop')
    assert [s.get('Location') for s in stops]==['0','30','100']
    assert [s.get('StopColor') for s in stops]==['Color/RGB1267aa','Color/RGBff1144','Color/RGBffcf09']
    (item,)=[x for x in root.findall('.//Rectangle') if x.get('FillColor')==gradient.get('Self')]
    assert item.get('GradientFillStart')=='39.375 11.625'
    assert item.get('GradientFillLength')=='93'
    assert item.get('GradientFillAngle')=='-90'
    if gradient.get('Type')=='Linear':
      assert item.find('TransparencySetting/BlendingSetting').attrib=={'BlendMode':'Multiply','Opacity':'60'}
  assert len([r for r in root.findall('.//Rectangle') if r.find('Image/Link') is not None and r.find('Image/Link').get('LinkResourceURI', '').endswith('.png')])==2
  (group,)=root.findall('.//Group')
  assert group.get('Name')=="Sujets & Titel"
  assert len(group.findall('Rectangle'))==2
  images=[i for i in root.findall('.//Image') if i.find('Link').get('LinkResourceFormat')=='$ID/Photoshop']
  assert len(images)==2
  assert all(i.find('Link').get('StoredState')=='Embedded' for i in images)
  print(json.dumps([i.findtext('Properties/Contents') for i in images]))
`,
        pkg,
      ]).toString(),
    );
    const result = await page.evaluate(async (psds) => {
      const codec = await loadPSDLibrary();
      return psds.map((base64) => {
        const value = codec.readPsd(
          Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
          {
            useImageData: true,
            skipThumbnail: true,
          },
        );
        const [layer] = value.children;
        const linked = value.linkedFiles?.find(
          (f) => f.id === layer.placedLayer?.id,
        );
        const forms = linked.name.endsWith(".psd")
          ? codec
              .readPsd(linked.data, { skipLayerImageData: true })
              .children.filter((child) => child.vectorFill)
              .map((child) => child.name)
          : null;
        return {
          forms,
          filters: layer.placedLayer?.filter?.list.map((f) => f.type),
          count: value.children.length,
          visible: !layer.hidden,
          source: value.linkedFiles?.some(
            (f) => f.id === layer.placedLayer.id && f.data.length > 0,
          ),
        };
      });
    }, raw);
    assert.deepEqual(
      // The two PSDs are on disjoint areas. Their backing identities, not
      // the page/spread serialization tier, determine the comparison order.
      result.sort((a, b) => Number(!!a.forms) - Number(!!b.forms)),
      [null, ["Form 0", "Form 35"]].map((forms) => ({
        forms,
        filters: ["gaussian blur", "add noise"],
        count: 1,
        visible: true,
        source: true,
      })),
    );
    console.log(
      "PASS two Smart Filters per PSD; nested vector layers, native gradients, separate crop and original angle with editable outer glow",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
