(function (root) {
  "use strict";
  const directions = Object.freeze(["up", "left", "down"]);
  const horizontal = (direction) =>
    direction === "left" || direction === "right";
  const accepts = (direction) =>
    directions.includes(direction) || direction === "right";
  const choices = (current) =>
    current === "right" ? [...directions, "right"] : [...directions];
  const defaults = Object.freeze({
    thickness: 220,
    glow: 50,
    glowColor: "#ffffff",
    glowAlpha: 0.8,
  });
  const drawingDirection = (w, h) =>
    Math.abs(w) > Math.abs(h) ? "down" : "left";
  // In artwork pixels, perpendicular to either 45° leg.
  function points({ w, h, thickness, direction }) {
    const stroke = thickness * Math.SQRT2;
    if (direction === "left") {
      const inset = Math.min(stroke, w * 0.9);
      const rise = Math.min(h / 2, w - inset);
      const mid = h / 2;
      // Close the arms horizontally. Placement against the artwork edges
      // and clipping are separate from this six-vertex shape.
      return [
        { x: 0, y: mid },
        { x: rise, y: mid - rise },
        { x: rise + inset, y: mid - rise },
        { x: inset, y: mid },
        { x: rise + inset, y: mid + rise },
        { x: rise, y: mid + rise },
      ];
    }
    if (direction === "right") {
      // Preserve the path of legacy right-facing objects.
      const t = Math.min(stroke, w * 0.9, h * 0.44);
      return [
        { x: 0, y: 0 },
        { x: w, y: h / 2 },
        { x: 0, y: h },
        { x: 0, y: h - t },
        { x: w - t, y: h / 2 },
        { x: 0, y: t },
      ];
    }
    const mid = w / 2;
    const run = Math.min(mid, h);
    const t = Math.min(stroke, run * 0.9, w * 0.44);
    // Same terminal-cut orientation as the previous up/down shape.
    const y = (distance) => (direction === "up" ? distance : h - distance);
    return [
      { x: mid - run, y: y(run) },
      { x: mid, y: y(0) },
      { x: mid + run, y: y(run) },
      { x: mid + run - t, y: y(run) },
      { x: mid, y: y(t) },
      { x: mid - run + t, y: y(run) },
    ];
  }
  function bounds(o) {
    const vertices = points(o),
      xs = vertices.map(({ x }) => x),
      ys = vertices.map(({ y }) => y),
      x = Math.min(...xs),
      y = Math.min(...ys);
    return {
      x,
      y,
      w: Math.max(0.001, Math.max(...xs) - x),
      h: Math.max(0.001, Math.max(...ys) - y),
    };
  }
  function leftFrame({ w, h, thickness, tip = 0.28, bleed = 1 }) {
    const rise = h / 2 + bleed;
    // Shift toward the left if needed to reach both edges. Don't thin the
    // legs to avoid a second crop: the artwork, not the path, clips them.
    const x = Math.max(
      0,
      Math.min(tip * w, w - h / 2 - Math.min(w * 0.04, 20)),
    );
    const stroke = thickness * Math.SQRT2;
    return {
      x,
      y: -bleed,
      w: Math.max(rise + stroke, stroke / 0.9),
      h: 2 * rise,
    };
  }
  const solid = (o) => o?.angleFillMode === "solid";
  const fill = (o) => ({
    kind: solid(o) ? "solid" : "image",
    colour: o?.angleColour || "#315bcc",
    alpha: o?.opacity ?? 1,
  });
  const paintFields = (o) =>
    Object.fromEntries(
      ["angleFillMode", "angleColour", "opacity"]
        .filter((key) => o[key] !== undefined)
        .map((key) => [key, o[key]]),
    );
  function validateFill(o) {
    if (
      (o.angleFillMode !== undefined &&
        !["image", "solid"].includes(o.angleFillMode)) ||
      (o.angleColour !== undefined && !/^#[a-f0-9]{6}$/i.test(o.angleColour)) ||
      (o.opacity !== undefined &&
        (!Number.isFinite(o.opacity) || o.opacity < 0 || o.opacity > 1))
    )
      throw Error("Ungültige Winkel-Farbfüllung.");
  }
  const api = Object.freeze({
    directions,
    horizontal,
    accepts,
    choices,
    defaults,
    drawingDirection,
    points,
    bounds,
    leftFrame,
    solid,
    fill,
    paintFields,
    validateFill,
  });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWAnglePolicy = api;
})(globalThis);
