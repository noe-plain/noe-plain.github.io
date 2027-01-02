const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const {
  launch,
  startTestProject,
  waitForProjectReady,
  artifact,
} = require("./browser.cjs");

function readPackage(path, archive = false) {
  return JSON.parse(
    execFileSync("python3", [
      "-c",
      `
import io, sys, zipfile, xml.etree.ElementTree as e, json
source=sys.argv[1]
if sys.argv[2]=="true":
 with zipfile.ZipFile(source) as z:
  assert not z.testzip()
  assert set(z.namelist()) == {"Layout.idml","Projekt.mkw"}
  with zipfile.ZipFile(io.BytesIO(z.read("Projekt.mkw"))) as project:
   assert not project.testzip()
  raw=z.read("Layout.idml")
  with open(sys.argv[3],"wb") as f: f.write(raw)
  source=io.BytesIO(raw)
with zipfile.ZipFile(source) as z:
 assert not z.testzip()
 ns={'p':'http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging'}
 m=e.fromstring(z.read('designmap.xml'))
 spreads=[e.fromstring(z.read(n.get('src')))[0] for n in m.findall('p:Spread',ns)]
 stories=[e.fromstring(z.read(n.get('src')))[0] for n in m.findall('p:Story',ns)]
 styles={n.get('Self'):n.findtext('Properties/AppliedFont') for n in
   e.fromstring(z.read('Resources/Styles.xml')).iter('CharacterStyle')}
 def fonts(story):
  return [styles.get(run.get('AppliedCharacterStyle'),run.findtext('Properties/AppliedFont'))
          for run in story.iter('CharacterStyleRange')]
 print(json.dumps({
  'spreads':[[s.get('PageCount'),[p.get('ItemTransform') for p in s.findall('Page')]] for s in spreads],
  'fonts':[fonts(s) for s in stories],
  'runs':[[n.attrib for n in s.iter('CharacterStyleRange')] for s in stories],
  'texts':[[''.join(v.itertext()) for v in s.findall('.//Content')] for s in stories],
  'images':[[n.get('LinkResourceURI') for n in s.findall('.//Link')] for s in spreads],
  'feathers':[[[n.get('FillColor'), n.find('TransparencySetting/BlendingSetting').attrib,
    [float(s.get('Opacity')) for s in n.findall('TransparencySetting/GradientFeatherSetting/OpacityGradientStop')]]
    for n in s.findall('Rectangle') if n.find('TransparencySetting/GradientFeatherSetting') is not None]
    for s in spreads],
  'blendSpace':next((n.get('BlendingSpace') for n in e.fromstring(z.read('Resources/Preferences.xml')).iter('TransparencyPreference')), None),
  'black':e.fromstring(z.read('Resources/Graphic.xml')).find("Color[@Self='Color/RGB000000']") is not None,
  'glow':sum(len(s.findall('.//OuterGlowSetting')) for s in spreads),
  'photoTransforms':[[im.get('ItemTransform') for im in s.findall('.//Polygon/Image')] for s in spreads],
  'paragraphStyles': [n.attrib for n in e.fromstring(z.read('Resources/Styles.xml')).iter('ParagraphStyle')],
  'paragraphRefs': [[n.get('AppliedParagraphStyle') for n in s.iter('ParagraphStyleRange')] for s in stories],
  'indents':[[[float(n.get('LeftIndent',0)),float(n.get('FirstLineIndent',0))] for n in s.findall('ParagraphStyleRange')] for s in stories],
  'firstBaselines':[[float(t.get('MinimumFirstBaselineOffset')) for t in s.findall('TextFrame/TextFramePreference') if t.get('FirstBaselineOffset')=='FixedHeight'] for s in spreads],
  'leadings':[[[float(v.text) for v in p.findall('CharacterStyleRange/Properties/Leading')] for p in s.findall('ParagraphStyleRange')] for s in stories],
  'positions':[[p.get('ItemTransform') for p in s.findall('TextFrame')] for s in spreads]
 }))
`,
      path,
      String(archive),
      archive ? path.replace(/\.zip$/, ".idml") : "",
    ]).toString(),
  );
}

async function save(page, name, join = false) {
  await page.locator("#save").click();
  if (join) await page.locator("#idmlJoinSpreads").check();
  const event = page.waitForEvent("download", { timeout: 14000 });
  await page.locator("#saveIDML").click();
  const path = artifact(name);
  await (await event).saveAs(path);
  await page.waitForFunction(() => !busy);
  assert(await page.locator("#savePSD").isVisible());
  return readPackage(path);
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1000 },
    });
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Druckbogen", { slides: 2 });
    await page.evaluate(() => {
      carouselSlideSelect(0);
      const [a, b] = MKWCarouselPolicy.frames(p.carousel);
      for (const logo of p.carousel.objects.filter((o) => o.type === "logo"))
        logo.visible = false;
      carouselObject("text", {
        x: a.x + 70,
        y: a.y + 95,
        w: 500,
        h: 150,
        text: "Konzert\nBericht",
        font: "Replica LL",
        size: 37,
        opticalAlign: false,
        textAnchor: "top",
        characterStyles: [
          { start: 8, end: 15, font: "Harriet Regular", color: "#254853" },
        ],
      });
      carouselObject("text", {
        x: b.x + 70,
        y: b.y + 95,
        w: 520,
        h: 150,
        text: "Zweite Seite",
        font: "Arial",
        size: 28,
        opticalAlign: false,
      });
      const c = makeCanvas(240, 160),
        ctx = exportContext(c);
      ctx.fillStyle = "#213f66";
      ctx.fillRect(0, 0, 240, 160);
      ctx.fillStyle = "#dc6577";
      ctx.fillRect(51, 30, 137, 90);
      const asset = {
        id: "idml-photo",
        name: "Foto",
        width: 240,
        height: 160,
        data: c.toDataURL(),
      };
      p.images.push(asset);
      carouselObject("angle", {
        x: a.x + 230,
        y: a.y + 390,
        w: 320,
        h: 260,
        direction: "left",
        thickness: 91,
        imageId: asset.id,
        imageAngle: 11,
        flipX: -1,
        scale: 1.5,
        glow: 12,
        glowAlpha: 0.5,
        glowColor: "#eeeeff",
      });
      const logo = {
        ...asset,
        id: "idml-logo",
        name: "Prüflogo",
        purpose: "sponsor",
      };
      p.logos.push(logo);
      const board = p.boards[0];
      board.sponsors = {
        enabled: true,
        edge: "bottom",
        logoMode: "black",
        colour: "#ffffff",
        height: 100,
        groups: [
          {
            id: "group",
            name: "Kultur",
            enabled: true,
            logos: [
              {
                id: logo.id,
                name: logo.name,
                width: 240,
                height: 160,
                density: 1,
                enabled: true,
                mode: "auto",
                scale: 1,
                monochrome: false,
              },
            ],
          },
        ],
      };
    });
    const designers = await save(page, "IDML-Druckbogen-Test.idml", true);
    assert.equal(designers.spreads.length, 1);
    assert.equal(designers.spreads[0][0], "2");
    const offsets = designers.spreads[0][1].map((s) =>
      s.split(" ").slice(-2).map(Number),
    );
    assert(
      offsets[0][0] < 0 &&
        offsets[1][0] === 0 &&
        offsets[0][1] === offsets[1][1],
    );
    assert(
      designers.texts.some((x) => x.join("") === "KonzertBericht"),
      JSON.stringify(designers),
    );
    assert(
      designers.fonts.some(
        (x) => x.includes("Harriet v2 Text") && x.includes("Replica LL"),
      ),
    );
    assert(designers.images[0].some((x) => x.includes("Sponsorenlogo")));
    assert.equal(designers.glow, 1);
    const matrix = designers.photoTransforms[0][0].split(" ").map(Number);
    assert(
      matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0 &&
        Math.abs(matrix[1]) > 0.01,
    );
    const separate = await browser.newPage({
      viewport: { width: 1500, height: 1000 },
    });
    await separate.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await separate.goto(process.env.STUDIO_URL);
    await separate.locator("#startTemplates").click();
    await separate.locator("#templateSearch").fill("FD-Kampagne");
    await separate.locator('[data-template-id="mkw-fd-kampagne"]').click();
    await separate.locator("#templateCampaignName").fill("FD Probe");
    await separate.locator("#templateCampaignDate").fill("MUSIK");
    await separate.locator("#templateCampaignTitle").fill("Konzert");
    await separate.locator("#templateCampaignSubtitle").fill("Abends");
    const sample = await separate.evaluate(() => {
      const c = makeCanvas(200, 150),
        ctx = exportContext(c);
      ctx.fillStyle = "#133456";
      ctx.fillRect(0, 0, 200, 150);
      return c.toDataURL().split(",")[1];
    });
    const chooser = separate.waitForEvent("filechooser");
    await separate.locator("#templateCampaignPick").press("Enter");
    await (
      await chooser
    ).setFiles({
      name: "Test.png",
      mimeType: "image/png",
      buffer: Buffer.from(sample, "base64"),
    });
    await separate.locator("#templateCampaign button[type=submit]").click();
    await waitForProjectReady(separate);
    const fd = await save(separate, "IDML-FD-Test.idml");
    assert.equal(fd.spreads.length, 2);
    assert(await separate.locator("#idmlJoinSpreads").isHidden());
    assert(
      fd.texts.some((text) => text.join("").includes("Konzert")),
      JSON.stringify(fd),
    );
    assert(
      fd.images.every((files) => files.length >= 2),
      JSON.stringify(fd),
    );
    const download = separate.waitForEvent("download", { timeout: 14000 });
    await separate.locator("#saveIDMLObjects").click();
    const fdArchive = artifact("IDML-FD-Objekte.zip");
    await (await download).saveAs(fdArchive);
    const objects = readPackage(fdArchive, true);
    assert.deepEqual(objects.spreads, fd.spreads);
    assert.equal(objects.black, true);
    assert.equal(objects.blendSpace, "RGB");
    const feather = [
      "Color/RGB000000",
      { BlendMode: "Multiply", Opacity: "37" },
      [0, 100],
    ];
    assert.deepEqual(objects.feathers, [[feather], [feather]]);
    assert.equal(objects.texts.length, 2);
    const margins = await separate.evaluate(() => {
      const pt = (px) => Math.round(px * 750) / 1000;
      return p.carousel.objects
        .filter((o) => o.campaignRole === "titles")
        .map((o) => {
          const lines = carouselTextLayout(o).lines;
          const shift = Math.min(0, ...lines.map((l) => l.x));
          return lines.map((line) => [pt(line.x - shift), 0]);
        });
    });
    assert.deepEqual(objects.indents, margins);

    assert.equal(objects.paragraphStyles.length, 1);
    const [style] = objects.paragraphStyles;
    assert.equal(style.Composer, "HL Single");
    assert.equal(style.Hyphenation, "false");
    assert.deepEqual(
      objects.paragraphRefs,
      Array.from({ length: 2 }, () => Array(3).fill(style.Self)),
    );
    const expected = await separate.evaluate(() => {
      const pt = (value) => Math.round(value * 750) / 1000;
      return p.carousel.objects
        .filter((o) => o.type === "text" && o.campaignRole === "titles")
        .map((o) => {
          const baselines = carouselTextLayout(o).lines.map((line) =>
            pt(line.y + carouselTextAnchorMetrics(o.font, line.size).baseline),
          );
          return {
            first: [baselines[0]],
            gaps: baselines
              .slice(1)
              .map((value, i) => [Number((value - baselines[i]).toFixed(3))]),
          };
        });
    });
    assert.equal(expected.length, 2);
    assert.deepEqual(
      objects.firstBaselines,
      expected.map((item) => item.first),
    );
    assert.deepEqual(
      objects.leadings.map((lines) => lines.slice(1)),
      expected.map((item) => item.gaps),
    );

    assert.deepEqual(
      objects.fonts,
      Array.from({ length: 2 }, () => Array(3).fill("Replica LL")),
    );
    for (const story of objects.texts) {
      const text = story.join("");
      for (const line of ["MUSIK", "Konzert", "Abends"])
        assert(text.includes(line), text);
    }
    for (const links of objects.images) {
      assert.equal(links.length, 2, JSON.stringify(links));
      assert(links.every((link) => !/Studio-Seite/i.test(link)));
    }
    await separate.evaluate(() => {
      for (const o of p.carousel.objects.filter(
        (item) => item.campaignRole === "titles",
      )) {
        o.text = "MUSIK\nKonzert im grossen Saal\nAbends";
        const end = o.text.indexOf("Abends");
        o.characterStyles = [
          { start: 0, end: 5, font: "Replica LL Light", tracking: 30 },
          { start: 6, end: 13, uppercase: true, underline: true },
          {
            start: end,
            end: end + 6,
            font: "Harriet Regular",
            strike: true,
            baselineShift: 2,
          },
        ];
        if (carouselTextLayout(o).lines.length !== 4)
          throw Error("FD-Titel muss automatisch umbrechen.");
      }
    });
    const mixedDownload = separate.waitForEvent("download", { timeout: 14000 });
    await separate.locator("#saveIDMLObjects").click();
    const mixedArchive = artifact("IDML-FD-Gemischt.zip");
    await (await mixedDownload).saveAs(mixedArchive);
    const mixed = readPackage(mixedArchive, true);
    for (const [index, runs] of mixed.runs.entries()) {
      assert.equal(
        mixed.texts[index].join(""),
        "MUSIKKonzert im grossen SaalAbends",
      );
      assert.equal(mixed.leadings[index].length, 3);
      assert.equal(runs[0].Tracking, "30");
      assert.equal(runs[1].Capitalization, "AllCaps");
      assert.equal(runs[1].Underline, "true");
      assert.equal(runs.at(-1).StrikeThru, "true");
      assert.equal(runs.at(-1).BaselineShift, "1.5");
      assert.equal(mixed.fonts[index].at(-1), "Harriet v2 Text");
      assert.ok(mixed.indents[index][1][1] < 0);
    }
    console.log(
      "PASS optional island spread, MKW font runs, named sponsor items, native glow/mirror matrix and FD template export",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
