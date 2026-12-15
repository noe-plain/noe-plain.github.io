const assert = require("node:assert/strict");
const test = require("node:test");
const { plan, maxSpreadPages } = require("../static/idml-spread-layout.js");

const page = (rowId, rowIndex, width = 600, height = 750) =>
  Object.freeze({ rowId, rowIndex, width, height });

test("default preserves one page per spread and 72pt vertical gap", () => {
  const a = page("a", 0),
    b = page("a", 1, 810, 600);
  assert.deepEqual(plan([a, b]), [
    {
      width: 600,
      height: 750,
      y: 0,
      pages: [{ page: a, index: 0, x: 0, y: 0 }],
    },
    {
      width: 810,
      height: 600,
      y: 822,
      pages: [{ page: b, index: 1, x: 0, y: 0 }],
    },
  ]);
});

test("opt-in makes a horizontal island with no gaps and a separate standalone page", () => {
  const a = page("a", 0),
    b = page("a", 1),
    c = page();
  const pages = Object.freeze([a, b, c]);
  assert.deepEqual(plan(pages, { join: true }), [
    {
      width: 1200,
      height: 750,
      y: 0,
      pages: [
        { page: a, index: 0, x: 0, y: 0 },
        { page: b, index: 1, x: 600, y: 0 },
      ],
    },
    {
      width: 600,
      height: 750,
      y: 822,
      pages: [{ page: c, index: 2, x: 0, y: 0 }],
    },
  ]);
});

test("rows, skipped slides, incompatible page sizes and missing row identity never get joined", () => {
  const pages = [
    page("a", 0),
    page("a", 2),
    page("b", 0),
    page("b", 1, 630),
    page("b", 2, 630, 600),
    page("a", 3, 630, 600),
    page(),
    page(),
  ];
  const result = plan(pages, { join: true });
  assert.deepEqual(
    result.map((spread) => spread.pages.length),
    Array(8).fill(1),
  );
  assert.deepEqual(
    result.map((spread) => spread.pages[0].index),
    pages.map((_, i) => i),
  );
});

test("same-row runs without ordinals join only in consecutive chunks of at most ten", () => {
  const pages = Array.from({ length: 23 }, () => page("story"));
  const result = plan(pages, { join: true });
  assert.equal(maxSpreadPages, 10);
  assert.deepEqual(
    result.map((spread) => spread.pages.length),
    [10, 10, 3],
  );
  assert.deepEqual(
    result.map((spread) => spread.y),
    [0, 822, 1644],
  );
  assert.deepEqual(
    result.flatMap((spread) => spread.pages.map((p) => p.index)),
    pages.map((_, i) => i),
  );
  assert.deepEqual(
    result[2].pages.map((p) => p.x),
    [0, 600, 1200],
  );
});

test("empty and invalid size inputs are rejected instead of guessing a page geometry", () => {
  for (const pages of [[], [null], [page("a", 0, Infinity)], [page("a", 0, 0)]])
    assert.throws(() => plan(pages, { join: true }));
});

test("mixed island pages keep their own size, cumulative x and a common top", () => {
  const result = plan(
    [
      page("a", 0, 360, 540),
      page("a", 1, 540, 720),
      page("a", 2, 300, 400),
      page("b", 0),
    ],
    { join: true, mixed: true },
  );
  assert.deepEqual(
    result.map(({ width, height, y }) => [width, height, y]),
    [
      [1200, 720, 0],
      [600, 750, 792],
    ],
  );
  assert.deepEqual(
    result[0].pages.map(({ x, y }) => [x, y]),
    [
      [0, 0],
      [360, 0],
      [900, 0],
    ],
  );
});
