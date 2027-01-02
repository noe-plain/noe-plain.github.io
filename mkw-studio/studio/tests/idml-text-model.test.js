const assert = require("node:assert/strict");
const test = require("node:test");
const idml = require("../static/idml-text-model.js");
const run = (raw, start, font, extra = {}) => ({
  text: raw,
  raw,
  start,
  end: start + raw.length,
  font,
  color: "#1122AA",
  size: 24,
  script: "normal",
  ...extra,
});
const fixture = () => ({
  object: {
    text: "Klang und Raum\nHarriet",
    w: 300,
    h: 100,
    textStyles: [{ spaceAfter: 12 }, { spaceBefore: 4 }],
  },
  layout: {
    height: 55,
    lines: [
      {
        paragraph: 0,
        index: 0,
        align: "center",
        raw: "Klang und Raum",
        leading: 31,
        width: 132,
        runs: [
          run("Klang ", 0, "Replica LL"),
          run("und Raum", 6, "Replica LL Light", {
            tracking: 45,
            rise: 2,
            underline: true,
          }),
        ],
      },
      {
        paragraph: 1,
        index: 0,
        align: "left",
        raw: "Harriet",
        leading: 20,
        width: 67,
        runs: [run("Harriet", 15, "Harriet Regular")],
      },
    ],
  },
});
test("preserves explicit paragraphs, font families, character ranges and point units", () => {
  const { object, layout } = fixture();
  const before = structuredClone({ object, layout });
  const [first, second] = idml.map(object, layout);
  assert.equal(first.justification, "CenterAlign");
  assert.equal(first.spaceAfter, 9);
  assert.deepEqual(first.runs[1], {
    text: "und Raum",
    fontFamily: "Replica LL",
    fontStyle: "Light",
    size: 18,
    color: "#1122aa",
    leading: 23.25,
    tracking: 45,
    baselineShift: 1.5,
    underline: true,
    strike: false,
  });
  assert.equal(second.spaceBefore, 3);
  assert.equal(second.runs[0].fontFamily, "Harriet v2 Text");
  assert.deepEqual({ object, layout }, before);
});
test("declines unknown fonts, inconsistent ranges and unsupported custom styles", () => {
  for (const change of [
    (_, l) => {
      l.lines[0].runs[0].font = "Custom";
    },
    (_, l) => {
      l.lines.push(l.lines[0]);
    },
    (_, l) => {
      l.lines[0].runs[0].text = "KLANG ";
    },
    (o) => {
      o.h = 20;
    },
    (o) => {
      o.w = 120;
    },
    (_, l) => {
      l.lines[0].hyphen = true;
    },
    (_, l) => {
      l.lines[0].runs[0].family = true;
    },
  ]) {
    const { object, layout } = fixture();
    change(object, layout);
    assert.equal(idml.map(object, layout), null);
  }
});

test("keeps multiple sizes and authored spaces through optical alignment and auto-wrap", () => {
  const text = "Klang und Raum";
  const [first, second] = [
    run("Klang ", 0, "Replica LL", { size: 72 }),
    run("und Raum", 6, "Replica LL Regular", { size: 30 }),
  ];
  const object = { text, w: 200, h: 170 };
  const layout = {
    height: 132,
    lines: [
      {
        paragraph: 0,
        index: 0,
        align: "left",
        raw: "Klang ",
        size: 72,
        leading: 70,
        width: 190,
        opticalAlign: true,
        runs: [run("Klang", 0, "Replica LL", { size: 72 })],
      },
      {
        paragraph: 0,
        index: 1,
        align: "left",
        raw: "und Raum",
        size: 72,
        leading: 50,
        width: 144,
        opticalAlign: true,
        runs: [second],
      },
    ],
  };
  const [paragraph] = idml.map(object, layout, (raw, start) => {
    assert.equal(raw, text);
    assert.equal(start, 0);
    return [first, second];
  });
  assert.deepEqual(
    paragraph.runs.map(({ text, size }) => [text, size]),
    [
      ["Klang ", 54],
      ["und Raum", 22.5],
    ],
  );
  assert.deepEqual(
    paragraph.runs.map((item) => item.leading),
    [52.5, 37.5],
  );
  assert.equal(
    idml.map(object, layout, () => [{ ...first, end: 5 }, second]),
    null,
  );
});

test("exports mixed native capitals without replacing the authored Swiss text", () => {
  const { object, layout } = fixture();
  const item = layout.lines[0].runs[1];
  item.uppercase = true;
  item.text = "UND RAUM";
  const [paragraph] = idml.map(object, layout);
  assert.deepEqual(
    paragraph.runs.map(({ text, capitalization }) => [text, capitalization]),
    [
      ["Klang ", undefined],
      ["und Raum", "AllCaps"],
    ],
  );
});

test("stays strict when capitalization expands a character or differs from Studio", () => {
  const object = { text: "Straße", w: 300, h: 100 };
  const layout = {
    height: 30,
    lines: [
      {
        paragraph: 0,
        index: 0,
        align: "left",
        raw: object.text,
        leading: 30,
        width: 101,
        runs: [
          run(object.text, 0, "Replica LL", {
            uppercase: true,
            text: "STRASSE",
          }),
        ],
      },
    ],
  };
  assert.equal(idml.map(object, layout), null);
  layout.lines[0].runs[0].text = "STRAẞE";
  assert.equal(idml.map(object, layout), null);
});

test("fixed first baseline and incoming leading preserve one-line paragraphs", () => {
  const { object, layout } = fixture();
  object.textStyles = [{}, {}];
  layout.lines[0].size = 24;
  layout.lines[0].y = 0;
  layout.lines[1].size = 18;
  layout.lines[1].y = 31;
  const paragraphs = idml.map(object, layout);
  const before = structuredClone(paragraphs);
  const aligned = idml.alignBaselines(paragraphs, layout, (size) => size * 0.8);
  assert.equal(aligned.firstBaseline, 14.4);
  assert.equal(aligned.paragraphs[1].runs[0].leading, 19.65);
  assert.deepEqual(aligned.paragraphs[0], paragraphs[0]);
  assert.deepEqual(paragraphs, before);

  const spaced = idml.alignBaselines(
    [{ ...paragraphs[0], spaceAfter: 3 }, paragraphs[1]],
    layout,
    (size) => size * 0.8,
  );
  assert.equal(spaced.paragraphs[1].runs[0].leading, 16.65);
  assert.equal(
    idml.alignBaselines(
      paragraphs,
      { ...layout, lines: [...layout.lines, layout.lines[1]] },
      () => 15,
    ),
    null,
  );
  assert.equal(
    idml.alignBaselines(paragraphs, layout, () => NaN),
    null,
  );
});

test("keeps soft wraps editable and counts paragraph gaps and a blank line once", () => {
  const object = {
    text: "Klang und Raum\n\nAbends",
    font: "Replica LL",
    color: "#000000",
    w: 160,
    h: 200,
    textStyles: [{ spaceBefore: 8, spaceAfter: 12 }, {}, { spaceBefore: 6 }],
  };
  const layout = {
    height: 160,
    lines: [
      {
        paragraph: 0,
        index: 0,
        raw: "Klang ",
        y: 8,
        size: 30,
        leading: 32,
        runs: [run("Klang", 0, object.font)],
      },
      {
        paragraph: 0,
        index: 1,
        raw: "und Raum",
        y: 40,
        size: 30,
        leading: 32,
        runs: [run("und Raum", 6, object.font)],
      },
      {
        paragraph: 1,
        index: 0,
        raw: "",
        y: 84,
        size: 20,
        leading: 24,
        runs: [],
      },
      {
        paragraph: 2,
        index: 0,
        raw: "Abends",
        y: 114,
        size: 40,
        leading: 44,
        runs: [run("Abends", 16, object.font)],
      },
    ].map((line) => ({ ...line, align: "left", width: 90 })),
  };
  const paragraphs = idml.map(object, layout, (raw, start) => [
    run(raw, start, object.font),
  ]);
  const aligned = idml.alignBaselines(paragraphs, layout, (size) => size * 0.8);
  assert.equal(aligned.firstBaseline, 24);
  assert.deepEqual(
    aligned.paragraphs.map((p) => p.runs.map((r) => r.leading)),
    [[24, 24], [18], [30]],
  );
  assert.equal(aligned.paragraphs[1].blank, true);
  assert.equal(
    aligned.paragraphs
      .map((p) => p.runs.map((r) => r.text).join(""))
      .join("\n"),
    object.text,
  );
});

test("optical left edges keep the frame end, hanging first line and plain paragraphs", () => {
  const paragraphs = [{ runs: [] }, { runs: [] }, { runs: [] }];
  const layout = {
    lines: [
      { paragraph: 0, align: "left", opticalAlign: true, x: -5.6 },
      { paragraph: 1, align: "left", opticalAlign: true, x: -9.6 },
      { paragraph: 1, align: "left", opticalAlign: true, x: -3.6 },
      { paragraph: 2, align: "left", opticalAlign: false, x: 0 },
    ],
  };
  const result = idml.opticalMargins(paragraphs, layout, 100, 880);
  assert.equal(result.shift, -9.6);
  assert.deepEqual(
    result.paragraphs.map((p) => [p.leftIndent, p.firstLineIndent]),
    [
      [3, 0],
      [4.5, -4.5],
      [7.2, 0],
    ],
  );
  assert.equal(idml.opticalMargins(paragraphs, layout, 0, 880), null);
  assert.equal(paragraphs[0].leftIndent, undefined);
});
