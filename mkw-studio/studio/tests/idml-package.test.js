const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
const idml = require("../static/idml-package.js");
const verify = (bytes) =>
  JSON.parse(
    execFileSync("python3", [path.join(__dirname, "verify-idml-package.py")], {
      input: bytes,
      stdio: ["pipe", "pipe", "pipe"],
    }).toString(),
  );
test("empty IDML has valid independent ZIP/CRC/XML references and correct physical page", () => {
  for (const [w, h] of [
    [240, 240],
    [800, 1000],
    [1080, 1350],
    [4000, 4000],
  ]) {
    const input = { w, h, name: "MKW & <Test> 🎶" },
      before = structuredClone(input),
      bytes = idml.emptyPage(input);
    assert.deepEqual(verify(bytes), {
      width: w * 0.75,
      height: h * 0.75,
      name: input.name,
      pages: 1,
    });
    assert.deepEqual(input, before);
    assert.deepEqual(idml.emptyPage(input), bytes);
  }
});
test("invalid formats and XML control/unpaired surrogate names reject before a package is returned", () => {
  for (const input of [
    { w: 0, h: 1000 },
    { w: 800, h: NaN },
    { w: 800.5, h: 1000 },
    { w: 4001, h: 1000 },
    { w: 800, h: 1000, name: "\u0000" },
    { w: 800, h: 1000, name: "\ufffe" },
    { w: 800, h: 1000, name: "\uffff" },
    { w: 800, h: 1000, name: "\ud800" },
    { w: 800, h: 1000, name: "x".repeat(81) },
  ])
    assert.throws(() => idml.emptyPage(input));
  const broken = Buffer.from(idml.emptyPage({ w: 800, h: 1000 }));
  broken[40] ^= 1;
  assert.throws(
    () => verify(broken),
    "Independent archive reader rejects corruption",
  );
});
test("committed example is the deterministic package exercised in native InDesign", () => {
  assert.deepEqual(
    Buffer.from(idml.emptyPage({ w: 800, h: 1000, name: "MKW & <Test> 🎶" })),
    fs.readFileSync(path.join(__dirname, "../examples/idml-empty-page.idml")),
  );
});

test("experimental text frame references one editable Unicode story and normal Arial", () => {
  const options = {
    w: 800,
    h: 1000,
    name: "MKW F01",
    text: "Grüezi & <MKW> 🎶",
  };
  const before = structuredClone(options);
  const bytes = idml.oneTextFrame(options);
  assert.deepEqual(verify(bytes), {
    width: 600,
    height: 750,
    name: "MKW F01",
    pages: 1,
    text: options.text,
    font: "Arial",
    size: 18,
    style: "Regular",
    corners: [
      [36, 36],
      [36, 714],
      [564, 714],
      [564, 36],
    ],
  });
  assert.deepEqual(options, before);
  assert.deepEqual(idml.oneTextFrame(options), bytes);
});
test("the narrow text experiment rejects multiline and invalid XML input", () => {
  for (const text of [
    undefined,
    2,
    "",
    " ",
    "z".repeat(151),
    "a\nb",
    "a\rb",
    "a\u2028b",
    "a\u0000b",
    "a\ud800b",
    "a\uffffb",
  ])
    assert.throws(() => idml.oneTextFrame({ w: 800, h: 1000, text }));
});

test("multiple single-page spreads retain independent dimensions, ordered stories and fixed font", () => {
  const options = {
    name: "MKW Mehrseitentest",
    pages: [
      { w: 800, h: 1000, text: "Seite 1: Hochformat & Musik" },
      { w: 1080, h: 720, text: "Seite 2: Querformat <MKW>" },
      { w: 600, h: 600, text: "Seite 3: Quadratisch" },
    ],
  };
  const before = structuredClone(options);
  const bytes = idml.textFramePerPage(options);
  const report = verify(bytes);
  assert.equal(report.name, options.name);
  assert.equal(report.pages, 3);
  assert.equal(report.spreads, 3);
  assert.deepEqual(
    report.records.map(({ width, height, text, font }) => [
      width,
      height,
      text,
      font,
    ]),
    [
      [600, 750, options.pages[0].text, "Arial"],
      [810, 540, options.pages[1].text, "Arial"],
      [450, 450, options.pages[2].text, "Arial"],
    ],
  );
  assert.deepEqual(options, before);
  assert.deepEqual(idml.textFramePerPage(options), bytes);
});

test("multi-page stage rejects invalid, sparse and oversized page lists", () => {
  const normal = { w: 800, h: 800, text: "Text" };
  for (const pages of [
    undefined,
    [],
    [normal],
    Array(2),
    Array(9).fill(normal),
    [normal, { ...normal, w: 30000 }],
    [normal, { ...normal, text: "\r" }],
    [normal, null],
  ])
    assert.throws(() => idml.textFramePerPage({ pages }));
});

test("combined fixture embeds actual PNG pixels with individually editable frame and crop", () => {
  const source = require("./fixtures/idml-batch-test.json");
  const before = structuredClone(source);
  const report = verify(idml.textFramePerPage(source));
  assert.equal(report.pages, 2);
  assert.equal(report.records[0].style, "Regular");
  assert.equal(report.records[1].style, "Bold");
  assert.equal(report.records[1].size, 26);
  const graphic = report.records[1].graphic;
  assert.deepEqual(graphic.frame, [45, 115, 215, 150]);
  assert.deepEqual(graphic.matrix, [1.2, 0, 0, 1.2, -70, -35]);
  assert.deepEqual(graphic.pixels, [320, 200]);
  assert.equal(
    graphic.sha256,
    require("node:crypto")
      .createHash("sha256")
      .update(Buffer.from(source.pages[1].graphic.base64, "base64"))
      .digest("hex"),
  );
  assert.deepEqual(source, before);
  for (const changed of [
    { scale: 0 },
    { dx: -500 },
    { x: 10000 },
    { base64: "x".repeat(64) },
  ])
    assert.throws(() =>
      idml.textFramePerPage({
        pages: [
          source.pages[0],
          {
            ...source.pages[1],
            graphic: { ...source.pages[1].graphic, ...changed },
          },
        ],
      }),
    );
});

test("Studio solid rectangles retain editable geometry and process color alongside editable text", () => {
  const rect = { kind: "rect", x: 45, y: 15, w: 48, h: 20, color: "#C0ffee" };
  const text = {
    kind: "text",
    x: 10,
    y: 60,
    w: 180,
    h: 42,
    text: "Hallo",
    size: 18,
    color: "#C0ffee",
  };
  const options = {
    name: "Native Formen",
    pages: [{ w: 800, h: 1000, items: [rect, text] }],
  };
  const before = structuredClone(options),
    bytes = idml.studioDocument(options);
  const result = JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        `
import sys, zipfile, io, json, xml.etree.ElementTree as E
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.testzip() is None
 spread=E.fromstring(z.read("Spreads/Spread_uSpreadStudio1.xml"))[0]
 rect=spread.find("Rectangle")
 assert rect.get("ContentType")=="Unassigned"
 assert rect.find("Image") is None
 assert rect.get("FillColor")=="Color/RGBc0ffee"
 assert rect.get("StrokeColor")=="Swatch/None"
 assert rect.get("StrokeWeight")=="0"
 assert spread.find("TextFrame") is not None
 assert [c.get("Self") for c in E.fromstring(z.read("Resources/Graphic.xml"))]==["Color/RGBc0ffee"]
 print(json.dumps([rect.get("ItemTransform"),[p.get("Anchor") for p in rect.findall(".//PathPointType")]]))
`,
      ],
      { input: bytes },
    ).toString(),
  );
  assert.deepEqual(result, ["1 0 0 1 45 15", ["0 0", "0 20", "48 20", "48 0"]]);
  assert.deepEqual(options, before);
  for (const invalid of [
    { color: "red" },
    { w: 0 },
    { x: -2 },
    { h: 801 },
    { color: "#ff000080" },
  ])
    assert.throws(() =>
      idml.studioDocument({
        ...options,
        pages: [{ w: 800, h: 1000, items: [{ ...rect, ...invalid }] }],
      }),
    );
});

test("IDML rejects a fixed text baseline outside its frame", () => {
  for (const firstBaseline of [NaN, -1, 0, 43]) {
    assert.throws(
      () =>
        idml.studioDocument({
          name: "Grundlinie",
          pages: [
            {
              w: 800,
              h: 1000,
              items: [
                {
                  kind: "text",
                  x: 10,
                  y: 60,
                  w: 180,
                  h: 42,
                  text: "Hallo",
                  size: 18,
                  color: "#000000",
                  firstBaseline,
                },
              ],
            },
          ],
        }),
      /Ungültige IDML-Textgrundlinie/,
    );
  }
});

test("IDML opacity gradients reject invalid stops and geometry", () => {
  const stops = [
    { at: 0, opacity: 0 },
    { at: 100, opacity: 100 },
  ];
  for (const invalid of [
    {
      stops: [
        { at: 0, opacity: 0 },
        { at: 0, opacity: 100 },
      ],
    },
    { stops: [stops[0], { at: 100, opacity: 101 }] },
    { start: [NaN, 10] },
    { length: 0 },
  ]) {
    assert.throws(
      () =>
        idml.studioDocument({
          name: "Transparenz",
          pages: [
            {
              w: 800,
              h: 1000,
              items: [
                {
                  kind: "rect",
                  x: 0,
                  y: 0,
                  w: 80,
                  h: 100,
                  color: "#000000",
                  feather: {
                    start: [40, 30],
                    length: 70,
                    angle: -90,
                    stops,
                    ...invalid,
                  },
                },
              ],
            },
          ],
        }),
      /Ungültiger IDML-Transparenzverlauf/,
    );
  }
});

test("an IDML can contain more than 10 slides in separate Designer rows", () => {
  const input = {
    name: "Zwei Carousel-Reihen",
    join: true,
    pages: Array.from({ length: 12 }, (_, i) => ({
      w: 300,
      h: 400,
      rowId: String(Math.floor(i / 6)),
      rowIndex: i % 6,
      items:
        i % 6 === 0
          ? [
              {
                kind: "rect",
                x: -12,
                y: 72,
                w: 385,
                h: 24,
                color: "#294153",
                spreadRole: "artwork",
              },
            ]
          : [],
    })),
  };
  const data = idml.studioDocument(input);
  assert.throws(
    () => idml.studioDocument({ ...input, join: false }),
    /Druckbogenposition/,
  );
  const output = execFileSync(
    "python3",
    [
      "-c",
      `
import io, sys, zipfile, xml.etree.ElementTree as E
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert not z.testzip()
 spreads=[E.fromstring(z.read(n))[0] for n in sorted(z.namelist()) if n.startswith('Spreads/')]
 assert [s.get('PageCount') for s in spreads]==['6', '6']
 assert all(len(s.findall('Rectangle'))==1 for s in spreads)
 assert all(float(s.find('Rectangle').get('ItemTransform').split()[-2])==-237 for s in spreads)
 print("2 separate rows")
`,
    ],
    { input: data },
  )
    .toString()
    .trim();
  assert.equal(output, "2 separate rows");
});

test("a Bézier object retains native blend and group membership across a page seam", () => {
  const group = { id: 7, name: "Motiv über den Seitenstoss", locked: false };
  const point = (x, y, dx = 0) => ({
    anchor: [x, y],
    left: [x - dx, y],
    right: [x + dx, y],
  });
  const path = {
    kind: "path",
    x: 200,
    y: 60,
    w: 60,
    h: 24,
    color: "#456789",
    blend: { mode: "Multiply", opacity: 55 },
    spreadRole: "artwork",
    group,
    contours: [
      {
        open: false,
        points: [point(0, 0), point(30, 24, 12), point(60, 0)],
      },
    ],
  };
  const data = idml.studioDocument({
    name: "Native Kurve",
    join: true,
    pages: [0, 1].map((rowIndex) => ({
      w: 300,
      h: 400,
      rowId: "Reihe",
      rowIndex,
      items: rowIndex
        ? []
        : [
            path,
            {
              kind: "rect",
              x: 130,
              y: 100,
              w: 50,
              h: 30,
              color: "#123456",
              spreadRole: "artwork",
              group,
            },
          ],
    })),
  });
  execFileSync(
    "python3",
    [
      "-c",
      `
import io, sys, zipfile, xml.etree.ElementTree as E
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    spread = E.fromstring(z.read("Spreads/Spread_uSpreadStudio1.xml"))[0]
    assert spread.get("PageCount") == "2"
    group = spread.find("Group")
    assert len(spread.findall(".//Polygon")) == 1
    path = group.find("Polygon")
    assert float(path.get("ItemTransform").split()[-2]) == -25
    assert group.find("Rectangle") is not None
    assert path.find(".//PathPointType[@Anchor='30 24']").get("LeftDirection") == "18 24"
    blend = path.find(".//BlendingSetting")
    assert blend.get("BlendMode") == "Multiply"
    assert float(blend.get("Opacity")) == 55
    assert spread.find(".//Image") is None
`,
    ],
    { input: data },
  );
});

test("object export keeps mixed-size neighbors on one spread with one cross-page shape", () => {
  const options = {
    name: "MKW gemischte Formate",
    join: true,
    mixed: true,
    pages: [
      {
        w: 480,
        h: 720,
        rowId: "A",
        rowIndex: 0,
        items: [
          {
            kind: "rect",
            color: "#102030",
            x: 310,
            y: 490,
            w: 280,
            h: 110,
            spreadRole: "artwork",
          },
        ],
      },
      { w: 720, h: 960, rowId: "A", rowIndex: 1, items: [] },
      { w: 400, h: 400, rowId: "B", rowIndex: 0, items: [] },
    ],
  };
  const bytes = idml.studioDocument(options);
  execFileSync(
    "python3",
    [
      "-c",
      `
from zipfile import ZipFile
from io import BytesIO
from xml.etree import ElementTree as E
import sys
with ZipFile(BytesIO(sys.stdin.buffer.read())) as file:
    assert file.testzip() is None
    row = E.fromstring(file.read("Spreads/Spread_uSpreadStudio1.xml"))[0]
    later = E.fromstring(file.read("Spreads/Spread_uSpreadStudio3.xml"))[0]
    assert row.get("PageCount") == "2"
    assert row.get("AllowPageShuffle") == "false"
    pages = row.findall("Page")
    assert [p.get("GeometricBounds") for p in pages] == ["0 0 540 360", "0 0 720 540"]
    assert [p.get("ItemTransform").split()[-2:] for p in pages] == [["-360", "-360"], ["0", "-360"]]
    [shape] = row.findall("Rectangle")
    assert shape.get("ItemTransform").split()[-2:] == ["-50", "130"]
    assert later.get("ItemTransform").split()[-1] == "792"
    assert row.find("Image") is None
`,
    ],
    { input: bytes },
  );
});
