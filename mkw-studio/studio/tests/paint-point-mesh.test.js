const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  studioPointMeshCreate,
  studioPointMeshValid,
  studioPointMeshWeights,
} = require("../static/paint-point-mesh.js");

const point = (x, y, radius = 0.4, colour = "#123456", alpha = 1) => ({
  x,
  y,
  radius,
  colour,
  alpha,
});
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-6);
const weightAt = (mesh, x, y, out = new Float64Array(mesh.points.length)) => {
  assert.equal(studioPointMeshWeights(mesh, x, y, out), undefined);
  return [...out];
};

test("point gradients seed two to four independent controls from existing stops", () => {
  for (let n = 0; n <= 16; n++) {
    const stops = Array.from({ length: n }, (_, i) => ({
      colour: "#2020" + i.toString(16).padStart(2, "0"),
      alpha: i / Math.max(n - 1, 1),
    }));
    const mesh = studioPointMeshCreate(stops);
    assert(studioPointMeshValid(mesh));
    assert.equal(mesh.points.length, Math.max(2, Math.min(n, 4)));
    assert.equal(
      new Set(mesh.points.map(({ x, y }) => `${x},${y}`)).size,
      mesh.points.length,
    );
    if (n) assert.equal(mesh.points[0].colour, stops[0].colour);
    if (n > 1) assert.equal(mesh.points.at(-1).colour, stops.at(-1).colour);
    if (n) assert.equal(mesh.points[0].alpha, 0);
    mesh.points[0].colour = "#ff0000";
    if (n) assert.notEqual(mesh.points[0].colour, stops[0].colour);
  }
  assert(studioPointMeshValid(studioPointMeshCreate(null)));
  assert(
    studioPointMeshValid(studioPointMeshCreate([null, { colour: "url(foo)" }])),
  );
});

test("point gradient validation rejects unknown, nonfinite, sparse and oversized data", () => {
  const p = point(0, 1, 0.03, "#BBccFF", 0);
  assert(studioPointMeshValid({ points: Array.from({ length: 12 }, () => p) }));
  for (const value of [
    null,
    [],
    {},
    { points: [p] },
    { points: Array(13).fill(p) },
    { points: [p, , p] },
    { points: [p, p], extra: true },
    ...[
      { x: -0.01 },
      { x: NaN },
      { y: 1.01 },
      { y: "0.5" },
      { radius: 0.029 },
      { radius: 1.001 },
      { radius: Infinity },
      { colour: "#123" },
      { colour: 123456 },
      { alpha: -0.01 },
      { alpha: null },
      { alpha: 1.01 },
      { extra: [] },
    ].map((patch) => ({ points: [p, { ...p, ...patch }] })),
  ])
    assert.equal(studioPointMeshValid(value), false);
  const inherited = Object.create(p);
  assert.equal(studioPointMeshValid({ points: [p, inherited] }), false);
});

test("weights are normalized, symmetric, smooth, radius-driven and exactly interpolate nodes", () => {
  const a = point(0.25, 0.5),
    b = point(0.75, 0.5);
  const mesh = { points: [a, b] },
    buffer = new Float32Array(2);
  assert.deepEqual(weightAt(mesh, a.x, a.y, buffer), [1, 0]);
  assert.deepEqual(weightAt(mesh, b.x, b.y, buffer), [0, 1]);
  assert.deepEqual(weightAt(mesh, 0.5, 0.5, buffer), [0.5, 0.5]);
  const [left] = weightAt(mesh, 0.45, 0.5, buffer);
  const [right] = weightAt(mesh, 0.55, 0.5, buffer);
  near(left, 1 - right);
  const [close] = weightAt(mesh, 0.25000001, 0.5, buffer);
  near(close, 1);
  b.radius = 0.8;
  near(weightAt(mesh, 0.5, 0.5, buffer)[1], 0.8);
  for (let x = 0; x <= 1; x += 0.071) {
    for (let y = 0; y <= 1; y += 0.093) {
      const weights = weightAt(mesh, x, y, buffer);
      near(weights[0] + weights[1], 1);
      assert(weights.every((w) => Number.isFinite(w) && w >= 0 && w <= 1));
    }
  }
});

test("coincident points share a stable radius-weighted value", () => {
  const mesh = {
    points: [point(0.5, 0.33, 0.4), point(0.5, 0.33, 0.8), point(0.1, 0.6)],
  };
  const exact = weightAt(mesh, 0.5, 0.33);
  near(exact[0], 0.2);
  near(exact[1], 0.8);
  assert.equal(exact[2], 0);
  const close = weightAt(mesh, 0.5 + 1e-9, 0.33);
  for (let i = 0; i < exact.length; i++) near(close[i], exact[i]);
});
