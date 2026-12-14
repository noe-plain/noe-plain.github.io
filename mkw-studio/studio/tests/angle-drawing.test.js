const test = require("node:test"),
  assert = require("node:assert/strict"),
  angle = require("../static/angle-policy.js");
test("angle drawing derives only the new draft orientation from absolute drag aspect ratio", () => {
  for (const [w, h, expected] of [
    [400, 100, "down"],
    [100, 400, "left"],
    [200, 200, "left"],
    [-400, 100, "down"],
    [400, -100, "down"],
    [-100, -400, "left"],
  ])
    assert.equal(angle.drawingDirection(w, h), expected);
  assert(angle.choices("up").includes("up"));
  assert(angle.choices("right").includes("right"));
});

test("left, up and down each have six corners and two perpendicular pairs of edges", () => {
  for (const direction of angle.directions)
    for (const [w, h] of [
      [350, 750],
      [1000, 320],
      [600, 600],
      [8, 9],
    ]) {
      const points = angle.points({ w, h, direction, thickness: 250 });
      assert.equal(new Set(points.map(({ x, y }) => x + ":" + y)).size, 6);
      for (const i of [0, 3]) {
        const peak = points[i],
          a = points[(i + 5) % 6],
          b = points[(i + 1) % 6];
        const dot =
          (a.x - peak.x) * (b.x - peak.x) + (a.y - peak.y) * (b.y - peak.y);
        assert(Math.abs(dot) < 1e-7);
      }
      const axis = angle.horizontal(direction) ? "y" : "x";
      assert(
        [
          [1, 2],
          [4, 5],
        ].every(([a, b]) => points[a][axis] === points[b][axis]),
      );
    }
});

test("left angle keeps its default or manually set stroke in different artwork sizes", () => {
  for (const [w, h] of [
    [1080, 1350],
    [1080, 1920],
    [1920, 1080],
    [16, 16],
  ]) {
    for (const thickness of [125, 250, 580]) {
      const frame = angle.leftFrame({ w, h, thickness });
      const p = angle.points({ ...frame, thickness, direction: "left" });
      assert(Math.abs(p[3].x / Math.SQRT2 - thickness) < 1e-7);
      assert.equal(p[0].y + frame.y, h / 2);
      assert(p[1].y + frame.y < 0);
      assert(p[5].y + frame.y > h);
      assert(frame.x + h / 2 < w);
    }
  }
});

test("all directions are exact rigid rotations of the left reference", () => {
  const w = 390,
    h = 780,
    thickness = 220;
  const l = angle.points({ w, h, direction: "left", thickness });
  assert.deepEqual(
    angle.points({ w: h, h: w, direction: "up", thickness }),
    l.map(({ x, y }) => ({ x: h - y, y: x })),
  );
  assert.deepEqual(
    angle.points({ w: h, h: w, direction: "down", thickness }),
    l.map(({ x, y }) => ({ x: y, y: w - x })),
  );
  assert.deepEqual(
    angle.points({ w, h, direction: "right", thickness }),
    l.map(({ x, y }) => ({ x: w - x, y: h - y })),
  );
  for (const direction of ["left", "up", "down", "right"]) {
    const box = angle.frame({ w: 1080, h: 1350, thickness, direction });
    const p = angle.points({ ...box, direction, thickness });
    const axis = angle.horizontal(direction) ? "x" : "y";
    assert(
      Math.abs(Math.abs(p[3][axis] - p[0][axis]) / Math.SQRT2 - thickness) <
        1e-7,
    );
    const transverse = angle.horizontal(direction) ? "y" : "x";
    const extent = transverse === "x" ? 1080 : 1350;
    assert(Math.min(...p.map((q) => q[transverse] + box[transverse])) < 0);
    assert(Math.max(...p.map((q) => q[transverse] + box[transverse])) > extent);
  }
});
