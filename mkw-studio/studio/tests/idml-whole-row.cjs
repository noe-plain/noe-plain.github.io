const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { launch, startTestProject, artifact } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 900 },
    });
    await page.goto(process.env.STUDIO_URL);
    await startTestProject(page, "carousel", "Druckbögen", { slides: 2 });
    await page.locator("#spreadNewRow").click();
    await page.evaluate(() => {
      const frames = MKWCarouselPolicy.frames(p.carousel);
      const [first, second, third] = frames;
      if (first.x + first.w !== second.x || first.y !== second.y)
        throw Error("Fixture: not a continuous row");
      for (const logo of p.carousel.objects.filter((o) => o.type === "logo"))
        logo.visible = false;
      const a = makeCanvas(120, 80);
      const ctx = exportContext(a);
      ctx.fillStyle = "#167958";
      ctx.fillRect(0, 0, 120, 80);
      const data = a.toDataURL();
      p.images.push({
        id: "row-hero",
        name: "Across",
        width: 120,
        height: 80,
        data,
        original: data,
      });
      carouselObject("angle", {
        x: second.x - 160,
        y: first.y + 290,
        w: 400,
        h: 360,
        imageId: "row-hero",
        direction: "left",
        thickness: 75,
        opacity: 1,
        scale: 1.4,
        glow: 12,
        glowColor: "#aabbcc",
        glowAlpha: 0.4,
        pageId: first.id,
        artboardScoped: true,
      });
      carouselObject("shape", {
        x: first.x - 50,
        y: first.y + 55,
        w: 220,
        h: 100,
        shapeKind: "rect",
        fillEnabled: true,
        fill: "#ffd023",
        strokeEnabled: false,
        pageId: first.id,
        artboardScoped: true,
      });
      carouselObject("image", {
        x: second.x - 375,
        y: first.y + 730,
        w: 700,
        h: 500,
        imageId: "row-hero",
        pageId: first.id,
        artboardScoped: true,
      });
      const words = "Konzert mit langen Worten und vielen Tönen";
      const rich = carouselObject("text", {
        x: second.x - 165,
        y: first.y + 800,
        w: 300,
        h: 400,
        font: "Replica LL Regular",
        size: 36,
        text: words,
        color: "#ffffff",
        characterStyles: [{ start: 0, end: 7, size: 68 }],
        pageId: first.id,
        artboardScoped: true,
      });
      const layout = carouselTextLayout(rich);
      if (layout.lines.length < 2 || !layout.lines[0].opticalAlign)
        throw Error("Fixture: expected normal optical text with wrapping");
      if (
        !layout.lines.some((line) => line.runs.some((run) => run.size === 68))
      )
        throw Error("Fixture: character size override missing");
      carouselObject("text", {
        x: third.x + 75,
        y: third.y + 110,
        w: 550,
        h: 100,
        font: "Arial",
        opticalAlign: false,
        size: 36,
        text: "In der zweiten Reihe",
        color: "#001144",
        pageId: third.id,
        artboardScoped: true,
      });
    });
    await page.locator("#save").click();
    assert(await page.locator("#idmlJoinSpreads").isChecked());
    assert.match(
      await page.locator("#saveIDML #idmlBetaHint").innerText(),
      /Pro Reihe ein Druckbogen mit bis zu 10 Slides/,
    );
    const pending = page.waitForEvent("download", { timeout: 15000 });
    await page.locator("#saveIDML").click();
    const path = artifact("MKW-Mehrere-Reihen.idml");
    await (await pending).saveAs(path);
    execFileSync("python3", [
      "-c",
      `
import sys, zipfile, xml.etree.ElementTree as e
with zipfile.ZipFile(sys.argv[1]) as z:
 assert not z.testzip()
 sp=[e.fromstring(z.read(n))[0] for n in sorted(z.namelist()) if n.startswith('Spreads/')]
 assert [r.get('PageCount') for r in sp]==['2','1']
 assert all(r.get('AllowPageShuffle')=='false' for r in sp)
 first, second=sp[0].findall('Page')
 assert float(first.get('ItemTransform').split()[-2])+810==float(second.get('ItemTransform').split()[-2])
 (angle,)=sp[0].findall('Polygon')
 assert angle.find('Image') is not None
 assert angle.find('TransparencySetting/OuterGlowSetting') is not None
 assert len(angle.findall('.//PathPointType'))==6
 x=float(angle.get('ItemTransform').split()[-2])
 assert x<0 and x+max(float(p.get("Anchor").split()[0]) for p in angle.findall('.//PathPointType'))>0
 (shape,)=[r for r in sp[0].findall('Rectangle') if r.find('Image') is None]
 assert float(shape.get('ItemTransform').split()[-2]) < float(first.get('ItemTransform').split()[-2])
 photo = next(r for r in sp[0].findall('Rectangle') if r.find('Image') is not None and float(r.get('ItemTransform').split()[4]) != float(first.get('ItemTransform').split()[4]) and float(r.get('ItemTransform').split()[4]) != float(second.get('ItemTransform').split()[4]))
 (rich,)=sp[0].findall('TextFrame')
 assert list(sp[0]).index(photo)<list(sp[0]).index(rich)
 assert float(photo.get('ItemTransform').split()[4])<0
 story=e.fromstring(z.read('Stories/Story_'+rich.get('ParentStory')+'.xml'))
 assert ''.join(x.text or '' for x in story.findall('.//Content'))=='Konzert mit langen Worten und vielen Tönen'
 assert len(story.findall('.//ParagraphStyleRange'))==1
 assert {float(r.get('PointSize')) for r in story.findall('.//CharacterStyleRange')}=={51,27}
 assert len(sp[0].findall('Rectangle'))==4
 assert sp[1].find('TextFrame') is not None
`,
      path,
    ]);
    await page.locator("#closeSave").click();
    await page.evaluate(async () => {
      const a = p.carousel.artboards[0];
      // Inject an overlong real Designer row without relying on UI timing.
      const ids = p.carousel.pageStructure.groups[0];
      for (let i = ids.length; i < 11; i++) {
        const frame = { ...a, id: crypto.randomUUID(), x: a.x + i * a.w };
        p.carousel.artboards.push(frame);
        ids.push(frame.id);
        p.carousel.n++;
      }
      const { prepareStudioIDML } = await import("./static/studio-idml.mjs");
      try {
        await prepareStudioIDML(
          MKWProjectAssets.capture(p),
          "Limit",
          () => {},
          null,
          true,
        );
        throw Error("Limit missing");
      } catch (error) {
        if (!/10 Slides pro Reihe/.test(error.message)) throw error;
      }
    });
    console.log(
      "PASS two rows in one IDML; one original angle across the seam; editable external overhang; 10 slides per row",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
