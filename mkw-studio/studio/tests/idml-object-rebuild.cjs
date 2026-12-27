const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { launch, startTestProject, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 900 },
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Originallagen", { slides: 2 });
    await page.locator("#spreadNewRow").click();
    await page.evaluate(async () => {
      const [f, next, secondRow] = MKWCarouselPolicy.frames(p.carousel);
      next.w += 80;
      next.h += 120;
      for (const old of p.carousel.objects) old.visible = false;
      const canvas = makeCanvas(150, 100);
      const ctx = exportContext(canvas);
      ctx.fillStyle = "#ff8822";
      ctx.fillRect(0, 0, 150, 100);
      ctx.fillStyle = "#112244";
      ctx.fillRect(0, 0, 50, 100);
      const data = canvas.toDataURL(),
        imageId = "photo-native-01";
      p.images.push({
        id: imageId,
        name: "Foto.png",
        width: 150,
        height: 100,
        data,
        original: data,
      });
      carouselObject("image", {
        pageId: f.id,
        artboardScoped: true,
        imageId,
        x: f.x - 30,
        y: f.y + 40,
        w: next.x - f.x + 180,
        h: 330,
        panX: 22,
        imageAngle: 4,
        angle: 7,
        effects: { blur: 8, noise: 18 },
      });
      carouselObject("angle", {
        pageId: f.id,
        artboardScoped: true,
        imageId,
        x: next.x - 75,
        y: f.y + 490,
        w: 260,
        h: 230,
        direction: "left",
        thickness: 55,
        glow: 12,
        glowAlpha: 0.4,
        glowColor: "#557799",
      });
      carouselObject("text", {
        pageId: f.id,
        artboardScoped: true,
        x: next.x - 270,
        y: f.y + 185,
        w: 560,
        h: 260,
        font: "Replica LL Regular",
        size: 65,
        color: "#ffffff",
        opacity: 0.72,
        angle: -5,
        text: "Orchester\n\nZum Konzert2",
        characterStyles: [
          { start: 0, end: 9, uppercase: true },
          { start: 22, end: 23, script: "superscript" },
        ],
        textStyles: [{ size: 65 }, { size: 28 }, { size: 33 }],
      });
      carouselObject("shape", {
        pageId: secondRow.id,
        artboardScoped: true,
        x: secondRow.x + 48,
        y: secondRow.y + 75,
        w: 420,
        h: 280,
        shapeKind: "rect",
        fillEnabled: true,
        fill: "#9632af",
        strokeEnabled: false,
      });
      for (const [i, kind] of ["linear", "radial"].entries())
        carouselObject("gradient", {
          name: "Geformter Verlauf " + kind,
          pageId: secondRow.id,
          artboardScoped: true,
          x: secondRow.x + 300 + i * 300,
          y: secondRow.y + 500,
          w: 240,
          h: 160,
          kind,
          gradientFillMode: kind,
          angle: 30,
          opacity: 0.8,
          blend: "multiply",
          framePoints: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 0.5, y: 1 },
          ],
          gradientStart: { x: 0.25, y: 0.25 },
          gradientEnd: { x: 0.25, y: 0.75 },
          gradientStops: [
            { at: 0, colour: "#123456", alpha: 0.5, mid: 0.5 },
            { at: 0.25, colour: "#654321", alpha: 0.5, mid: 0.5 },
            { at: 1, colour: "#ffffff", alpha: 0.5, mid: 0.5 },
          ],
        });
      const logo = {
        id: "sponsor-native-01",
        data,
        width: 150,
        height: 100,
        density: 0.5,
        mode: "original",
      };
      p.logos.push(logo);
      p.boards[2].sponsors = {
        enabled: true,
        edge: "right",
        colour: "#f4eac9",
        groups: [{ id: "group-01", name: "Partner", logos: [logo] }],
      };
      const snapshot = MKWProjectAssets.capture(p);
      const before = JSON.stringify(snapshot);
      const { prepareObjectIDML } = await import(
        "./static/studio-idml-objects.mjs"
      );
      // Hold the real PNG encoder callback once. The export must wait
      // without blocking the event loop and retain the previous PNG bytes.
      const nativeBlob = HTMLCanvasElement.prototype.toBlob;
      let allowEncoding, observedEncoding;
      const held = new Promise((resolve) => (allowEncoding = resolve));
      const observed = new Promise((resolve) => (observedEncoding = resolve));
      let expectedPNG,
        settled = false,
        encodingHeld = false;
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        if (
          !encodingHeld &&
          this.width === 150 &&
          this.height === 100 &&
          type === "image/png"
        ) {
          encodingHeld = true;
          expectedPNG = this.toDataURL(type).split(",")[1];
          return nativeBlob.call(
            this,
            async (blob) => {
              observedEncoding();
              await held;
              callback(blob);
            },
            type,
            quality,
          );
        }
        return nativeBlob.call(this, callback, type, quality);
      };
      let plan;
      try {
        const work = prepareObjectIDML(snapshot, "Originallagen").finally(
          () => {
            settled = true;
          },
        );
        await Promise.race([observed, work]);
        if (!encodingHeld || settled)
          throw Error("PNG encoder did not yield before completing the IDML");
        allowEncoding();
        plan = await work;
      } finally {
        allowEncoding();
        HTMLCanvasElement.prototype.toBlob = nativeBlob;
      }
      const angle = plan.pages[0].items.find(
        (item) => item.kind === "image" && item.format !== "psd",
      );
      if (!angle || angle.base64 !== expectedPNG)
        throw Error("Asynchronous PNG changed embedded native image bytes");
      if (JSON.stringify(snapshot) !== before)
        throw Error("Snapshot was changed");
      if (plan.pages.map(({ items }) => items.length).join(",") !== "3,0,6")
        throw Error(
          "Expected each source once, no page renderer or per-slide images",
        );
      const [authoredPhoto] = plan.pages[0].items;
      if (authoredPhoto.format !== "psd") throw Error("Missing photo PSD");
      const codec = await loadPSDLibrary();
      const psd = codec.readPsd(
        Uint8Array.from(atob(authoredPhoto.base64), (c) => c.charCodeAt(0)),
        { useImageData: true, skipThumbnail: true },
      );
      const [smart] = psd.children;
      const filters = smart.placedLayer.filter.list.map((f) => f.type);
      if (
        psd.children.length !== 1 ||
        filters.join() !== "gaussian blur,add noise" ||
        !psd.linkedFiles.some(
          (f) => f.id === smart.placedLayer.id && f.data.length > 0,
        ) ||
        psd.width !== 150 ||
        psd.height !== 100
      )
        throw Error("Missing editable source or both filters");
      const rejected = structuredClone(snapshot);
      rejected.carousel.objects.find(
        (o) => o.type === "text" && o.visible,
      ).effects = { blur: 10 };
      try {
        await prepareObjectIDML(rejected, "Nicht rasterisieren");
        throw Error("Missing strict rejection");
      } catch (error) {
        if (!/Noch nicht ohne Rasterung übertragbar/.test(error.message))
          throw error;
      }
      const customMidpoint = structuredClone(snapshot);
      customMidpoint.carousel.objects.find(
        (o) => o.name === "Geformter Verlauf linear",
      ).gradientStops[0].mid = 0.7;
      try {
        await prepareObjectIDML(customMidpoint, "Kein falscher Verlauf");
        throw Error("Missing unsupported midpoint rejection");
      } catch (error) {
        if (!/Geformter Verlauf linear/.test(error.message)) throw error;
      }
      for (const [edge, fill, expected] of [
        ["right", "#111111", "#ffffff"],
        ["bottom", "#eeeeee", "#000000"],
        ["left", "#111111", "#ffffff"],
        ["top", "#eeeeee", "#000000"],
      ]) {
        const automatic = structuredClone(snapshot);
        const target = automatic.boards[2].sponsors;
        target.transparent = true;
        target.logoMode = "auto";
        target.edge = edge;
        target.groups[0].logos[0].mode = "auto";
        const source = automatic.carousel.objects.find(
          (o) => o.type === "shape" && o.visible,
        );
        Object.assign(source, {
          x: secondRow.x,
          y: secondRow.y,
          w: secondRow.w,
          h: secondRow.h,
          fill,
          paintFill: undefined,
          fillPaint: undefined,
        });
        // Keep only the simple full-frame test artwork on this slide.
        for (const o of automatic.carousel.objects)
          if (o !== source && o.pageId === secondRow.id) o.visible = false;
        const frame = MKWCarouselPolicy.frames(automatic.carousel)[2];
        const canvas = makeCanvas(frame.w, frame.h);
        const ctx = exportContext(canvas),
          tones = new Map();
        await carouselPaint(
          ctx,
          2,
          1,
          false,
          null,
          null,
          () => true,
          image,
          automatic,
          true,
          true,
          true,
          null,
          tones,
        );
        const board = automatic.boards[2];
        const layout = MKWSponsors.layout({ ...board, w: frame.w, h: frame.h });
        const reference = MKWSponsors.labelColour(layout, tones.get(board.id));
        const exact = JSON.stringify(automatic);
        const candidate = await prepareObjectIDML(
          automatic,
          "Automatischer Kontrast",
        );
        if (JSON.stringify(automatic) !== exact)
          throw Error("Sponsor sampler mutated snapshot");
        const decoration = candidate.pages[2].items.filter(
          (o) => o.spreadRole === "decoration",
        );
        const [label, logo] = decoration;
        if (
          reference !== expected ||
          decoration.length !== 2 ||
          label.kind !== "text" ||
          label.color !== reference ||
          logo.kind !== "image" ||
          (logo.blend?.mode ?? "Normal") !== "Normal"
        )
          throw Error(
            "Contrast does not match rendered Studio sponsor bar " +
              edge +
              ": " +
              reference +
              " / " +
              JSON.stringify(
                decoration.map(({ kind, color }) => [kind, color]),
              ),
          );
        const bitmap = await image("data:image/png;base64," + logo.base64);
        const pixel = exportContext(makeCanvas(bitmap.width, bitmap.height));
        pixel.drawImage(bitmap, 0, 0);
        const rgba = pixel.getImageData(0, 0, bitmap.width, bitmap.height).data;
        const wanted = expected === "#ffffff" ? 255 : 0;
        const opacity = rgba.findIndex(
          (value, i) => i % 4 === 3 && value > 200,
        );
        if (
          opacity < 3 ||
          ![rgba[opacity - 3], rgba[opacity - 2], rgba[opacity - 1]].every(
            (v) => v === wanted,
          )
        )
          throw Error("Sponsor logo ink does not match its editable label.");
        canvas.width =
          canvas.height =
          pixel.canvas.width =
          pixel.canvas.height =
            1;
      }
    });
    await page.locator("#save").click();
    const dialog = page.locator("#saveDialog");
    const preview = dialog.getByRole("button", {
      name: "IDML – für Designer Apps exportieren Beta",
      exact: true,
    });
    const status = dialog.locator("#idmlBetaStatus");
    assert(await dialog.locator("#saveIDML").isVisible());
    assert(await dialog.locator("#saveProject").isEnabled());
    await dialog.locator("#idmlJoinSpreads").check();
    assert(
      await preview.isVisible(),
      "The beta is available in the normal save dialog",
    );
    const [result] = await Promise.all([
      page.waitForEvent("download"),
      preview.click(),
    ]);
    assert.match(result.suggestedFilename(), /_IDML-Beta\.zip$/);
    const out = artifact("IDML – Originalobjekte.idml");
    const archive = artifact("IDML – Originalobjekte.zip");
    const project = artifact("IDML – MKW-Projekt.mkw");
    await result.saveAs(archive);
    execFileSync("python3", [
      "-c",
      `
import io, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as outer:
    assert not outer.testzip()
    assert outer.namelist() == ["Layout.idml", "Projekt.mkw"]
    idml, mkw = (outer.read(n) for n in outer.namelist())
    with zipfile.ZipFile(io.BytesIO(mkw)) as z:
        assert not z.testzip() and "manifest.json" in z.namelist()
    for file, data in zip(sys.argv[2:], (idml, mkw)):
        with open(file, "wb") as f: f.write(data)
`,
      archive,
      out,
      project,
    ]);
    const reopened = await page.evaluate(
      async (data) => {
        const decoded = await MKWProjectFile.decode(
          new Blob([new Uint8Array(data)]),
        );
        return {
          projectId: decoded.projectId,
          images: decoded.images.map(({ id }) => id),
          slides: decoded.carousel.n,
          text: decoded.carousel.objects
            .filter(({ type }) => type === "text")
            .map(({ text }) => text),
          controls: {
            projectId: p.projectId,
            images: p.images.map(({ id }) => id),
            slides: p.carousel.n,
            text: p.carousel.objects
              .filter(({ type }) => type === "text")
              .map(({ text }) => text),
          },
        };
      },
      Array.from(fs.readFileSync(project)),
    );
    const { controls, ...restored } = reopened;
    assert.equal(restored.projectId, controls.projectId);
    assert.equal(restored.slides, controls.slides);
    assert.deepEqual(restored.text, controls.text);
    assert(
      restored.images.length > 0 &&
        restored.images.every((id) => controls.images.includes(id)),
    );
    await status.getByText(/IDML-Objekt-Export heruntergeladen/).waitFor();
    await page.evaluate(() => {
      p.carousel.objects.find((o) => o.type === "text" && o.visible).effects = {
        blur: 10,
      };
    });
    const rejectedDownloads = [];
    page.on("download", (file) =>
      rejectedDownloads.push(file.suggestedFilename()),
    );
    await preview.click();
    await status.getByText(/keine unvollständige Datei gespeichert/).waitFor();
    assert.deepEqual(rejectedDownloads, []);
    assert(await dialog.locator("#saveProject").isEnabled());
    assert(await dialog.locator("#saveOpenExport").isEnabled());
    execFileSync("python3", [
      "-c",
      `
import math, re, sys, zipfile, xml.etree.ElementTree as E
with zipfile.ZipFile(sys.argv[1]) as z:
 assert not z.testzip()
 spreads=[E.fromstring(z.read(n))[0] for n in sorted(z.namelist()) if n.startswith("Spreads/")]
 assert [s.get("PageCount") for s in spreads]==["2","1"]
 assert all(s.get("AllowPageShuffle")=="false" for s in spreads)
 row=spreads[0]
 first, second = row.findall("Page")
 h1, w1 = map(float, first.get("GeometricBounds").split()[2:])
 h2, w2 = map(float, second.get("GeometricBounds").split()[2:])
 assert (w2-w1, h2-h1) == (60, 90)
 assert float(first.get("ItemTransform").split()[-2])+w1 == float(second.get("ItemTransform").split()[-2])
 assert first.get("ItemTransform").split()[-1] == second.get("ItemTransform").split()[-1]
 assert len(row.findall(".//Image"))==2
 assert not any("Studio-Seite" in l.get("LinkResourceURI","") for l in row.findall(".//Link"))
 [photo]=[x for x in row.findall("Rectangle") if x.find("Image") is not None]
 frame_transform = list(map(float,photo.get("ItemTransform").split()))
 assert photo.find("Image").find("Link").get("LinkResourceURI").endswith(".psd")
 x=frame_transform[4]
 assert abs(math.degrees(math.atan2(frame_transform[1],frame_transform[0]))-7)<1e-6
 photo_transform = list(map(float,photo.find("Image").get("ItemTransform").split()))
 assert abs(math.degrees(math.atan2(photo_transform[1],photo_transform[0]))-4)<1e-6
 assert x < float(row.findall("Page")[0].get("ItemTransform").split()[4])
 [angle]=row.findall("Polygon")
 assert len(angle.findall(".//PathPointType"))==6 and angle.find("TransparencySetting/OuterGlowSetting") is not None
 [text]=row.findall("TextFrame")
 text_transform = list(map(float,text.get("ItemTransform").split()))
 assert abs(math.degrees(math.atan2(text_transform[1],text_transform[0]))+5)<1e-6
 assert list(row).index(photo)<list(row).index(text)
 assert text.find("TransparencySetting/BlendingSetting").get("Opacity")=="72"
 story = E.fromstring(z.read("Stories/Story_"+text.get("ParentStory")+".xml"))
 assert [it.text for it in story.findall(".//Content")]==["Orchester",None,"Zum Konzert","2"]
 assert {float(it.get("PointSize")) for it in story.findall(".//CharacterStyleRange")}=={48.75,21,24.75,16.087} or {float(it.get("PointSize")) for it in story.findall(".//CharacterStyleRange")}=={48.75,21,24.75,16.088}
 assert len(story.findall(".//Br"))==2
 assert list(story.findall(".//CharacterStyleRange"))[-1].get("BaselineShift")=="7.425"
 caps=[c for c in story.findall(".//CharacterStyleRange") if c.get("Capitalization")=="AllCaps"]
 assert len(caps)==1 and caps[0].find("Content").text=="Orchester"
 [sponsor]=spreads[1].findall(".//Image")
 assert "Sponsorlogo-3-" in sponsor.find("Link").get("LinkResourceURI")
 [label]=spreads[1].findall("TextFrame")
 assert list(map(float,label.get("ItemTransform").split()[:4]))==[0,-1,1,0]
 label_xml=E.fromstring(z.read("Stories/Story_"+label.get("ParentStory")+".xml"))
 assert label_xml.find(".//Content").text=="Partner"
 assert len(spreads[1].findall("Rectangle"))==2
 gradients = E.fromstring(z.read("Resources/Graphic.xml")).findall("Gradient")
 assert [g.get("Type") for g in gradients] == ["Linear", "Radial"]
 for g in gradients:
  assert [(s.get("Location"),s.get("Midpoint")) for s in g]==[("0","50"),("25","50"),("100","50")]
 shapes = [r for r in spreads[1].findall("Polygon") if r.get("FillColor","").startswith("Gradient/")]
 assert len(shapes)==2
 for r in shapes:
  transform=list(map(float,r.get("ItemTransform").split()))
  assert transform[:4]==[1,0,0,1]
  assert r.get("GradientFillStart")=="23.971 48.481"
  assert r.get("GradientFillAngle")=="-120" and r.get("GradientFillLength")=="60"
  assert [p.get("Anchor") for p in r.findall(".//PathPointType")]==["0 0","155.885 90","17.942 148.923"]
  blend=r.find("TransparencySetting/BlendingSetting")
  assert blend.get("Opacity")=="40" and blend.get("BlendMode")=="Multiply"
 assert list(spreads[1]).index(label)>next(i for i,node in enumerate(spreads[1]) if node.tag=="Polygon")
`,
      out,
    ]);
    console.log(
      "PASS native-only two row spreads, photo overhang, single framed image and angle, native glow, mixed text, geometry order and explicit unsupported flag",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
