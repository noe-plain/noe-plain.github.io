const test = require("node:test");
const assert = require("node:assert/strict");
const { analyse } = require("../static/row-palette-model.js");
const raster = (...groups) =>
  Uint8ClampedArray.from(
    groups.flatMap(([colour, count]) =>
      Array.from({ length: count }, () => colour).flat(),
    ),
  );
test("row palette ignores transparent pixels and merges near colours", () => {
  const clear = [255, 255, 0, 0],
    blue = [16, 110, 180, 255],
    close = [19, 112, 183, 255];
  const red = [200, 40, 60, 255],
    faint = [0, 255, 0, 48];
  const input = raster(
    [clear, 100],
    [blue, 20],
    [close, 20],
    [red, 8],
    [faint, 100],
  );
  const original = [...input];
  assert.deepEqual(analyse([input]), ["#126fb6", "#c8283c"]);
  assert.deepEqual([...input], original);
  assert.deepEqual(analyse([raster([clear, 20], [faint, 20])]), []);
});
test("row palette keeps a deterministic maximum of five real groups", () => {
  const colours = [
    [240, 20, 20, 255],
    [20, 240, 20, 255],
    [20, 20, 240, 255],
    [225, 225, 20, 255],
    [225, 20, 225, 255],
    [20, 225, 225, 255],
  ];
  const samples = colours.map((colour, i) =>
    raster([colour, colours.length - i]),
  );
  assert.deepEqual(analyse(samples), [
    "#f01414",
    "#14f014",
    "#1414f0",
    "#e1e114",
    "#e114e1",
  ]);
  assert.deepEqual(analyse([]), []);
});

test("suggestions produce distinct styles and readable foreground roles", () => {
  const { suggest } = require("../static/row-palette-model.js");
  const { contrast } = require("../static/ui-colour-model.js");
  for (const colours of [
    [],
    ["#eeeeee"],
    ["#030303"],
    ["#2ab7be"],
    ["#3d0618", "#ecba26", "#fefefe"],
    ["#f01414", "#14f014", "#1414f0", "#e1e114", "#e114e1"],
  ]) {
    const sets = suggest(colours);
    assert.deepEqual(sets, suggest(colours));
    assert(sets.length >= 2 && sets.length <= 3);
    for (const { background, text, accent } of sets) {
      assert(contrast(background, text) >= 4.5);
      assert(contrast(background, accent) >= 3);
      assert.equal(new Set([background, text, accent]).size, 3);
    }
    assert(contrast(sets[0].background, sets[1].background) >= 4.5);
  }
  assert.notDeepEqual(suggest(["#2ab7be"]), suggest([]));
});

test("accents use restrained perceptual tones with distinct hues and bounded variation", () => {
  const { accents } = require("../static/row-palette-model.js");
  const { lab } = require("../static/ui-colour-model.js");
  for (const subject of [
    null,
    "#cecaca",
    "#ab301c",
    "#158faa",
    "#1aba85",
    "#ff0000",
    "#00ff00",
    "#0000ff",
  ]) {
    const left = accents(subject, () => 0.13);
    const right = accents(subject, () => 0.87);
    assert.equal(left.length, 5);
    assert.deepEqual(
      left.map((item) => item.name),
      [
        "Komplementärfarbe",
        "Geteilte Komplementärfarbe 1",
        "Geteilte Komplementärfarbe 2",
        "Dreieck",
        "Quadrat",
      ],
    );
    assert.notDeepEqual(left, right);
    for (const set of [left, right]) {
      assert.equal(new Set(set.map((item) => item.colour)).size, 5);
      assert(set.every(({ colour }) => /^#[0-9a-f]{6}$/.test(colour)));
      const tones = set.map(({ colour }) => lab(colour));
      assert(
        tones.every(
          ([l, a, b]) => l >= 0.445 && l <= 0.825 && Math.hypot(a, b) <= 0.108,
        ),
      );
      assert(
        Math.max(...tones.map((t) => t[0])) -
          Math.min(...tones.map((t) => t[0])) >=
          0.17,
      );
      for (const [i, tone] of tones.entries())
        for (const other of tones.slice(0, i))
          assert(Math.hypot(...tone.map((v, axis) => v - other[axis])) >= 0.04);
    }
  }
  assert.deepEqual(
    accents("#cecaca", () => 0.13),
    accents(null, () => 0.13),
  );
  assert.notDeepEqual(
    accents("#ab301c", () => 0.13),
    accents(null, () => 0.13),
  );
});

test("main recommendations keep white and black and derive a hue from a recurring cluster", () => {
  const { recommended, inspect } = require("../static/row-palette-model.js");
  const colors = (pixels) =>
    recommended(inspect([pixels]).subject).map(({ colour }) => colour);
  const blue = [30, 110, 220, 255];
  const orange = [220, 112, 35, 255];
  assert.deepEqual(
    colors(raster([blue, 90], [orange, 45], [[221, 224, 224, 255], 200])),
    ["#ffffff", "#000000", "#1e6edc"],
  );
  assert.deepEqual(
    colors(
      raster([blue, 50], [[252, 252, 252, 255], 210], [[255, 0, 0, 255], 1]),
    ),
    ["#ffffff", "#000000", "#1e6edc"],
  );
  assert.deepEqual(
    colors(raster([[0, 0, 0, 255], 50], [[232, 232, 232, 255], 50])),
    ["#ffffff", "#000000", "#767676"],
  );
});
