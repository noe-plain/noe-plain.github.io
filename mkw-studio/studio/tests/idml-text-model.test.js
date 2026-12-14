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
test("declines unknown fonts, automatic wraps, optical shaping and tight boxes", () => {
  for (const change of [
    (_, l) => {
      l.lines[0].runs[0].font = "Custom";
    },
    (_, l) => {
      l.lines.push(l.lines[0]);
    },
    (_, l) => {
      l.lines[0].opticalAlign = true;
    },
    (_, l) => {
      l.lines[0].runs[0].text = "KLANG ";
    },
    (o) => {
      o.h = 20;
    },
    (o) => {
      o.w = 134;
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
