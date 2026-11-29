(function (root) {
  "use strict";
  const EPS = 1e-9,
    midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  function distance2(p, a, b) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l = dx * dx + dy * dy,
      t = l
        ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l))
        : 0;
    return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
  }
  // Convex-hull subdivision bounds the curve-to-polyline error, including loops.
  function flatten(path) {
    const points = path.points;
    if (!points.length) return [];
    const out = [points[0]];
    let valid = true;
    function cubic(a, p, q, b, depth) {
      if (!valid) return;
      const flat =
        Math.max(distance2(p, a, b), distance2(q, a, b)) <= 0.25 ** 2;
      if (flat) {
        out.push(b);
        if (out.length > 8192) valid = false;
        return;
      }
      if (depth >= 12) {
        valid = false;
        return;
      }
      const ap = midpoint(a, p),
        pq = midpoint(p, q),
        qb = midpoint(q, b),
        u = midpoint(ap, pq),
        v = midpoint(pq, qb),
        m = midpoint(u, v);
      cubic(a, ap, u, m, depth + 1);
      cubic(m, v, qb, b, depth + 1);
    }
    for (let i = 0; i < points.length - (path.closed ? 0 : 1); i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (a.out || b.in) cubic(a, a.out || a, b.in || b, b, 0);
      else out.push(b);
    }
    return valid ? out : null;
  }
  function build(paths) {
    const segments = [];
    for (const path of paths) {
      const points = flatten(path);
      if (!points) return null;
      for (let i = 1; i < points.length; i++)
        segments.push([points[i - 1], points[i]]);
    }
    return segments;
  }
  function slab(value, slope, lo, hi) {
    if (Math.abs(slope) < EPS)
      return value >= lo - EPS && value <= hi + EPS ? [0, 1] : null;
    const a = (lo - value) / slope,
      b = (hi - value) / slope,
      x = Math.max(0, Math.min(a, b)),
      y = Math.min(1, Math.max(a, b));
    return x <= y + EPS ? [x, y] : null;
  }
  function disk(a, dx, dy, c, r) {
    const aa = dx * dx + dy * dy,
      bb = 2 * (dx * (a.x - c.x) + dy * (a.y - c.y)),
      cc = (a.x - c.x) ** 2 + (a.y - c.y) ** 2 - r * r;
    if (aa < EPS) return cc <= EPS ? [0, 1] : null;
    const disc = bb * bb - 4 * aa * cc;
    if (disc < -EPS) return null;
    const d = Math.sqrt(Math.max(0, disc)),
      lo = Math.max(0, (-bb - d) / (2 * aa)),
      hi = Math.min(1, (-bb + d) / (2 * aa));
    return lo <= hi + EPS ? [lo, hi] : null;
  }
  // Clip a whole candidate segment against the union of round target capsules.
  // Endpoint-only checks would miss a diagonal shortcut across a corner.
  function covered(a, b, target, r) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      intervals = [];
    for (const [u, v] of target) {
      for (const center of [u, v]) {
        const t = disk(a, dx, dy, center, r);
        if (t) intervals.push(t);
      }
      const ex = v.x - u.x,
        ey = v.y - u.y,
        len = Math.hypot(ex, ey);
      if (len < EPS) continue;
      const x = slab(
          ((a.x - u.x) * ex + (a.y - u.y) * ey) / len,
          (dx * ex + dy * ey) / len,
          0,
          len,
        ),
        y = slab(
          (-(a.x - u.x) * ey + (a.y - u.y) * ex) / len,
          (-dx * ey + dy * ex) / len,
          -r,
          r,
        );
      if (x && y) {
        const lo = Math.max(x[0], y[0]),
          hi = Math.min(x[1], y[1]);
        if (lo <= hi + EPS) intervals.push([lo, hi]);
      }
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let end = 0;
    for (const [lo, hi] of intervals) {
      if (lo > end + EPS) return false;
      end = Math.max(end, hi);
      if (end >= 1 - EPS) return true;
    }
    return false;
  }
  function contains(target, paths, radius) {
    if (!target?.length) return false;
    const r = radius - 2; // Curve approximation and the visible learner stroke stay inside.
    for (const path of paths) {
      const points = flatten(path);
      if (!points) return false;
      if (
        points.length === 1 &&
        !target.some(([a, b]) => distance2(points[0], a, b) <= r * r + EPS)
      )
        return false;
      for (let i = 1; i < points.length; i++)
        if (!covered(points[i - 1], points[i], target, r)) return false;
    }
    return true;
  }
  const api = Object.freeze({ build, contains, flatten });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWBezierCorridor = api;
})(globalThis);
