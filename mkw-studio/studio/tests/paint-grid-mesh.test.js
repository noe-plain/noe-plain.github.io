const assert = require("node:assert/strict");
const test = require("node:test");
const {
  studioGridMeshCreate: create,
  studioGridMeshValid: valid,
  studioGridMeshWeights: weights,
  studioGridMeshInsert: insert,
  studioGridMeshRemove: remove,
  studioGridMeshMove: move,
} = require("../static/paint-grid-mesh");

const seed = () => ({
  cols: [0, 1],
  rows: [0, 1],
  nodes: [
    { colour: "#8c28ef", alpha: 0.87 },
    { colour: "#13c54a", alpha: 0.22 },
    { colour: "#15aaf2", alpha: 0.41 },
    { colour: "#ffd802", alpha: 0.64 },
  ],
});

test("grid construction and strict geometry and node validation", () => {
  const source = [
    { at: 0, colour: "#123456", alpha: 0 },
    { at: 1, colour: "#fedcba", alpha: 0.4 },
  ];
  const mesh = create(source);
  assert.deepEqual(mesh, {
    cols: [0, 1],
    rows: [0, 1],
    nodes: [
      { colour: "#123456", alpha: 0 },
      { colour: "#fedcba", alpha: 0.4 },
      { colour: "#123456", alpha: 0 },
      { colour: "#fedcba", alpha: 0.4 },
    ],
  });
  assert(valid(mesh));
  assert(valid(create()));
  assert.notEqual(mesh.nodes[0], mesh.nodes[2]);
  assert.notEqual(mesh.nodes[0], source[0]);
  for (const cols of [
    [0.1, 1],
    [0, 0.99],
    [0, NaN, 1],
    [0, , 1],
    [0, 0.01, 1],
    [0, 0.7, 0.5, 1],
    [0, 0.1, 0.2, 0.3, 0.4, 0.5, 1],
  ]) {
    assert.equal(valid({ ...mesh, cols }), false);
  }
  for (const node of [
    null,
    {},
    { colour: "#fff", alpha: 1 },
    { colour: "#fffff0", alpha: Infinity },
    { colour: "#ffff00", alpha: 1.00001 },
    { colour: "#fffff0", alpha: "0.2" },
  ]) {
    assert.equal(
      valid({ ...mesh, nodes: [node, ...mesh.nodes.slice(1)] }),
      false,
    );
  }
  assert.equal(valid({ ...mesh, nodes: new Array(4) }), false);
});

test("cell weights are bounded, use row-major nodes and converge exactly at a crossing", () => {
  const mesh = insert(insert(seed(), "cols", 0.25), "rows", 0.8);
  const indices = new Uint8Array(4),
    w = new Float64Array(4);
  weights(mesh, 0.25, 0.8, indices, w);
  assert.deepEqual([...indices], [4, 5, 7, 8]);
  assert.deepEqual([...w], [1, 0, 0, 0]);
  weights(mesh, -1, 2, indices, w);
  const active = [...w].findIndex((x) => x > 0.5);
  assert.equal(indices[active], 6);
  for (const [x, y] of [
    [0.1, 0.1],
    [0.66, 0.9],
    [0.24999999, 0.8],
    [0.25, 0.79],
  ]) {
    weights(mesh, x, y, indices, w);
    assert(w.every((weight) => weight >= 0));
    assert(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  }
});

test("inserting either axis preserves the old bilinear field to RGB8 rounding", () => {
  const mesh = seed();
  const before = structuredClone(mesh);
  const expanded = insert(insert(mesh, "cols", 0.29), "rows", 0.78);
  assert(valid(expanded));
  assert.deepEqual(mesh, before);
  assert.deepEqual(remove(remove(expanded, "rows", 1), "cols", 1), mesh);
  const indices = new Uint8Array(4),
    w = new Float64Array(4);
  const sample = (m, x, y) => {
    const result = [0, 0, 0, 0];
    weights(m, x, y, indices, w);
    for (let i = 0; i < 4; i++) {
      const { colour, alpha } = m.nodes[indices[i]],
        rgb = Number.parseInt(colour.slice(1), 16);
      const opacity = w[i] * alpha;
      result[0] += opacity * (rgb >> 16);
      result[1] += opacity * ((rgb >> 8) & 255);
      result[2] += opacity * (rgb & 255);
      result[3] += opacity;
    }
    return result;
  };
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 20; j++) {
      const one = sample(mesh, i / 20, j / 20);
      const two = sample(expanded, i / 20, j / 20);
      assert(Math.abs(one[3] - two[3]) < 1e-12);
      for (let n = 0; n < 3; n++) assert(Math.abs(one[n] - two[n]) <= 1);
    }
  const ghost = create([
    { colour: "#ff0000", alpha: 0 },
    { colour: "#0000ff", alpha: 1 },
  ]);
  assert.deepEqual(insert(ghost, "cols", 0.5).nodes[1], {
    colour: "#0000ff",
    alpha: 0.5,
  });
});

test("line edits preserve locked boundaries, spacing, node identity and size cap", () => {
  const mesh = insert(seed(), "cols", 0.4);
  const before = structuredClone(mesh);
  assert.equal(move(mesh, "cols", 0, 0.1), null);
  assert.equal(move(mesh, "cols", 2, 0.9), null);
  assert.equal(move(mesh, "cols", 1, 0.4), null);
  assert.equal(move(mesh, "cols", 1, NaN), null);
  assert.equal(insert(mesh, "cols", 0.399), null);
  assert.equal(remove(mesh, "cols", 2), null);
  assert.equal(remove(mesh, "rows", 0), null);
  const shifted = move(mesh, "cols", 1, 1);
  assert.equal(shifted.cols[1], 0.97);
  assert(valid(shifted));
  assert.equal(shifted.nodes, mesh.nodes);
  assert.deepEqual(mesh, before);
  let wide = mesh;
  for (const at of [0.2, 0.6, 0.8]) wide = insert(wide, "cols", at);
  assert.equal(wide.cols.length, 6);
  assert.equal(insert(wide, "cols", 0.92), null);
});
