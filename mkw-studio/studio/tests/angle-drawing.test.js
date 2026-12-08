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
      for (const i of direction === "left" ? [0, 3] : [1, 4]) {
        const peak = points[i],
          a = points[(i + 5) % 6],
          b = points[(i + 1) % 6];
        const dot =
          (a.x - peak.x) * (b.x - peak.x) + (a.y - peak.y) * (b.y - peak.y);
        assert(Math.abs(dot) < 1e-7);
      }
      const caps =
        direction === "left"
          ? [
              [1, 2],
              [4, 5],
            ]
          : [
              [2, 3],
              [5, 0],
            ];
      assert(caps.every(([a, b]) => points[a].y === points[b].y));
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
