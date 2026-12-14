const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { execFileSync } = require("node:child_process"),
  { launch, waitForProjectReady, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
        viewport: { width: 1500, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.showSaveFilePicker = undefined;
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").waitFor();
    assert.equal(await page.locator("#saveIDML").count(), 1);
    assert.equal(await page.locator("#saveIDML").isVisible(), false);
    assert.equal(await page.locator("#savePSD").count(), 1);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Nachklang");
    await page.locator("#cw").fill("800");
    await page.locator("#ch").fill("1000");
    await page.locator("#cn").fill("1");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);

    const art = await page.evaluate(async () => {
      const graphic = document.createElement("canvas");
      graphic.width = 840;
      graphic.height = 560;
      const g = graphic.getContext("2d");
      g.fillStyle = "#132c3a";
      g.fillRect(0, 0, 840, 560);
      for (let i = 0; i < 11; i++) {
        g.strokeStyle = i % 2 ? "#ffbc7b" : "#f6e4c7";
        g.lineWidth = i % 2 ? 2 : 3;
        g.beginPath();
        g.ellipse(
          436 + i * 7,
          294 - i * 4,
          30 + i * 27,
          44 + i * 10,
          -0.47,
          0,
          2 * Math.PI,
        );
        g.stroke();
      }
      g.fillStyle = "#fcae70";
      g.beginPath();
      g.arc(436, 294, 12, 0, 2 * Math.PI);
      g.fill();
      for (const [x, y] of [
        [132, 112],
        [239, 442],
        [647, 136],
        [719, 404],
        [171, 334],
        [623, 470],
      ]) {
        g.fillStyle = "#fcdfa8";
        g.fillRect(x, y, 4, 4);
      }
      for (const logo of p.carousel.objects.filter((o) => o.type === "logo"))
        logo.visible = false;
      const frame = MKWCarouselPolicy.frame(p.carousel, 0);
      const r = (x, y, w, h) => ({ x: frame.x + x, y: frame.y + y, w, h });
      carouselObject("shape", {
        ...r(0, 0, 800, 1000),
        shapeKind: "rect",
        fill: "#f7eee0",
        strokeWidth: 0,
      });
      carouselObject("shape", {
        ...r(60, 82, 28, 5),
        shapeKind: "rect",
        fill: "#bd542a",
        strokeWidth: 0,
      });
      carouselObject("shape", {
        ...r(60, 829, 680, 2),
        shapeKind: "rect",
        fill: "#bd542a",
        strokeWidth: 0,
      });
      const picture = carouselObject("image", r(60, 300, 680, 485));
      await carouselImport(
        [
          new File(
            [
              await new Promise((resolve) =>
                graphic.toBlob(resolve, "image/png"),
              ),
            ],
            "resonanz.png",
            { type: "image/png" },
          ),
        ],
        picture.id,
      );
      Object.assign(picture, { scale: 1.08, panX: 12 });
      const text = (text, size, color, x, y, w, h) =>
        carouselObject("text", {
          ...r(x, y, w, h),
          text,
          size,
          color,
          font: "Arial",
          opticalAlign: false,
        });
      text("KAMMERMUSIK  /  KONZERTSTUDIE", 20, "#95431e", 106, 72, 600, 35);
      text("Nachklang", 108, "#152e3a", 53, 113, 690, 160);
      text("LICHT – RAUM – RESONANZ", 24, "#152e3a", 60, 859, 670, 43);
      text("MKW-STUDIO  /  IDML-TESTSUJET", 17, "#95431e", 60, 929, 680, 32);
      // Reference is the real editor painter, not the IDML raster background.
      const canvas = makeCanvas(frame.w, frame.h);
      await carouselPaint(exportContext(canvas), 0);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    const png = artifact("Nachklang-Studio-Vorschau.png");
    fs.writeFileSync(png, Buffer.from(art, "base64"));
    const save = async (selector, target) => {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 14000 }),
        page.locator(selector).click({ timeout: 5000 }),
      ]).catch(async (error) => {
        throw Error(
          JSON.stringify(
            await page.evaluate(() => ({
              status: $("#idmlBetaStatus").textContent,
              open: $("#saveDialog").open,
              hidden: $("#saveIDML").hidden,
              busy,
              carousel: !!p.carousel,
            })),
          ) +
            ": " +
            error.message +
            " / " +
            errors.join("; "),
        );
      });
      const path = artifact(target);
      await file.saveAs(path);
      await page.waitForFunction(() => !busy);
      return path;
    };
    const before = await page.evaluate(() => ({
      artwork: JSON.stringify([p.carousel, p.images]),
      history: history.length,
      future: future.length,
    }));
    await page.locator("#save").click();
    assert(
      await page.locator("#savePSD").isVisible(),
      "Beta must not replace Photoshop",
    );
    assert(
      await page
        .getByRole("button", {
          name: /IDML – für Designer Apps exportieren.*Beta/,
        })
        .isVisible(),
    );
    const idml = await save("#saveIDML", "Nachklang-Studio.idml");
    assert.match(
      await page.locator("#idmlBetaStatus").textContent(),
      /1 Seite.*4 separate Texte.*1 separate Bilder.*3 separate Formen/,
    );
    assert.deepEqual(
      await page.evaluate(() => ({
        artwork: JSON.stringify([p.carousel, p.images]),
        history: history.length,
        future: future.length,
      })),
      before,
    );
    await save("#saveProject", "Nachklang-Studio.mkw");
    const data = JSON.parse(
      execFileSync("python3", [
        "-c",
        `
import sys, zipfile, xml.etree.ElementTree as E, json, base64, struct
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 assert z.namelist()[0] == "mimetype"
 assert z.read("mimetype") == b"application/vnd.adobe.indesign-idml-package"
 def doc(name): return E.fromstring(z.read(name))[0]
 docmap=E.fromstring(z.read("designmap.xml"))
 spread=doc("Spreads/Spread_uSpreadStudio1.xml")
 assert spread.find("Page").get("GeometricBounds") == "0 0 750 600"
 stories=[doc(f) for f in z.namelist() if f.startswith("Stories/")]
 assert docmap.get("StoryList").split() == [s.get("Self") for s in stories]
 assert [f.get("ParentStory") for f in spread.findall("TextFrame")] == docmap.get("StoryList").split()
 assert [x.get("PageCount") for x in [spread]] == ["1"]
 rects=[r for r in spread.findall("Rectangle") if r.get("ContentType")=="Unassigned"]
 assert len(rects)==3
 assert all(r.find("Image") is None and r.get("StrokeWeight")=="0" for r in rects)
 assert [r.get("FillColor") for r in rects] == ["Color/RGBf7eee0","Color/RGBbd542a","Color/RGBbd542a"]
 assert [r.get("ItemTransform") for r in rects] == ["1 0 0 1 0 0","1 0 0 1 45 61.5","1 0 0 1 45 621.75"]
 images=spread.findall("Rectangle/Image")
 assert all(i.find("Link").get("StoredState")=="Embedded" for i in images)
 image_sizes=[struct.unpack(">II",base64.b64decode(x.findtext("Properties/Contents"))[16:24]) for x in images]
 assert [i.get("ItemTransform") for i in images][0]=="0.75 0 0 0.75 0 0"
 assert float(images[1].get("ItemTransform").split()[-2]) < 0
 assert {c.get("Self") for c in E.fromstring(z.read("Resources/Graphic.xml"))} == {"Color/RGB95431e","Color/RGB152e3a","Color/RGBf7eee0","Color/RGBbd542a"}
 print(json.dumps([image_sizes, [s.findtext(".//Content") for s in stories]]))
`,
        idml,
      ]).toString(),
    );
    assert.deepEqual(data, [
      [
        [800, 1000],
        [840, 560],
      ],
      [
        "KAMMERMUSIK  /  KONZERTSTUDIE",
        "Nachklang",
        "LICHT – RAUM – RESONANZ",
        "MKW-STUDIO  /  IDML-TESTSUJET",
      ],
    ]);
    await page.locator("#saveDialog").waitFor({ state: "hidden" });
    await page.evaluate(() => MKWSpreadUI.addSpread());
    await page.evaluate(() => {
      carouselSlideSelect(1);
      const frame = MKWCarouselPolicy.frame(p.carousel, 1);
      carouselObject("shape", {
        x: frame.x + 30,
        y: frame.y + 300,
        w: 120,
        h: 100,
        shapeKind: "rect",
        radius: 12,
        fill: "#ffcc99",
        strokeWidth: 0,
      });
      carouselObject("text", {
        x: frame.x + 70,
        y: frame.y + 120,
        w: 570,
        h: 96,
        text: "Nur zweite Reihe",
        size: 42,
        color: "#152e3a",
        font: "Arial",
        opticalAlign: false,
      });
    });
    await page.locator("#save").click();
    const scope = page.locator("#psdRowScope");
    assert.equal(await scope.inputValue(), "all");
    const all = await save("#saveIDML", "Nachklang-Studio-Alle.idml");
    assert.match(
      await page.locator("#idmlBetaStatus").textContent(),
      /2 Seite/,
    );
    await scope.selectOption("row");
    const download = page.waitForEvent("download");
    await page.locator("#saveIDML").click();
    const rowFile = await download;
    assert.match(rowFile.suggestedFilename(), /_R02\.idml$/);
    const row = artifact("Nachklang-Studio-R02.idml");
    await rowFile.saveAs(row);
    assert.match(
      await page.locator("#idmlBetaStatus").textContent(),
      /1 Seite.*1 separate Texte.*1 separate Formen/,
    );
    assert.equal(
      execFileSync("python3", [
        "-c",
        `
import sys, zipfile, xml.etree.ElementTree as E
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 assert len([f for f in z.namelist() if f.startswith("Spreads/")]) == 2
with zipfile.ZipFile(sys.argv[2]) as z:
 assert z.testzip() is None
 spreads = [f for f in z.namelist() if f.startswith("Spreads/")]
 stories = [f for f in z.namelist() if f.startswith("Stories/")]
 assert len(spreads) == len(stories) == 1
 r=E.fromstring(z.read(spreads[0]))[0]
 assert not any(el.get("ContentType")=="Unassigned" for el in r.findall("Rectangle"))
 shape=r.find("Polygon")
 assert shape is not None
 anchors=shape.findall(".//PathPointType")
 assert any(point.get("Anchor")!=point.get("RightDirection") for point in anchors)
 assert len(r.findall("Rectangle/Image"))==1
 print(E.fromstring(z.read(stories[0])).findtext(".//Content"))
`,
        all,
        row,
      ])
        .toString()
        .trim(),
      "Nur zweite Reihe",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS Studio design and portable MKW, actual IDML save, editable stories, embedded crop and unmodified artwork",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
