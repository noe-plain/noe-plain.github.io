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
  // Work in the left-facing reference frame; quarter turns never change
  // the length, perpendicular stroke width or cut of the two ends.
  function turn(direction, w, h, points) {
    switch (direction) {
      case "up":
        return points.map(({ x, y }) => ({ x: w - y, y: x }));
      case "down":
        return points.map(({ x, y }) => ({ x: y, y: h - x }));
      case "right":
        return points.map(({ x, y }) => ({ x: w - x, y: h - y }));
      default:
        return points;
    }
  }
  function points({ w, h, thickness, direction }) {
    const [depth, span] = horizontal(direction) ? [w, h] : [h, w];
    const inset = Math.min(thickness * Math.SQRT2, depth * 0.9);
    const rise = Math.min(span / 2, depth - inset);
    const middle = span / 2;
    return turn(direction, w, h, [
      { x: 0, y: middle },
      { x: rise, y: middle - rise },
      { x: rise + inset, y: middle - rise },
      { x: inset, y: middle },
      { x: rise + inset, y: middle + rise },
      { x: rise, y: middle + rise },
    ]);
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
  function frame({
    w,
    h,
    thickness,
    tip = 0.28,
    bleed = 1,
    direction = "left",
  }) {
    if (direction === "left") return leftFrame({ w, h, thickness, tip, bleed });
    const [width, height] = horizontal(direction) ? [w, h] : [h, w];
    const f = leftFrame({ w: width, h: height, thickness, tip, bleed });
    const corners = turn(direction, w, h, [
      { x: f.x, y: f.y },
      { x: f.x + f.w, y: f.y + f.h },
    ]);
    const [a, b] = corners;
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x),
      h: Math.abs(a.y - b.y),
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
    frame,
    solid,
    fill,
    paintFields,
    validateFill,
  });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWAnglePolicy = api;
})(globalThis);
