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
