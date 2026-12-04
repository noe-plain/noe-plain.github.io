"use strict";

const studioPointMeshColour = (value) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value),
  studioPointMeshNumber = (value, min = 0, max = 1) =>
    Number.isFinite(value) && value >= min && value <= max;

function studioPointMeshValid(mesh) {
  if (
    !mesh ||
    !Object.hasOwn(mesh, "points") ||
    Object.keys(mesh).length !== 1 ||
    !Array.isArray(mesh.points) ||
    mesh.points.length < 2 ||
    mesh.points.length > 12
  )
    return false;
  // Indexed iteration rejects sparse arrays (Array#every skips holes).
  for (const point of mesh.points) {
    if (
      !point ||
      typeof point !== "object" ||
      Object.keys(point).length !== 5 ||
      !["x", "y", "radius", "colour", "alpha"].every((key) =>
        Object.hasOwn(point, key),
      ) ||
      !studioPointMeshNumber(point.x) ||
      !studioPointMeshNumber(point.y) ||
      !studioPointMeshNumber(point.radius, 0.03) ||
      !studioPointMeshColour(point.colour) ||
      !studioPointMeshNumber(point.alpha)
    )
      return false;
  }
  return true;
}

function studioPointMeshCreate(stops) {
  const colours = Array.isArray(stops)
    ? stops.slice(0, 16).filter((stop) => studioPointMeshColour(stop?.colour))
    : [];
  if (!colours.length) colours.push({ colour: "#315bcc", alpha: 1 });
  if (colours.length === 1) colours.push({ colour: "#ffffff", alpha: 1 });
  const count = Math.min(4, colours.length),
    places =
      count === 2
        ? [
            [0.24, 0.5],
            [0.76, 0.5],
          ]
        : count === 3
          ? [
              [0.24, 0.25],
              [0.76, 0.25],
              [0.5, 0.75],
            ]
          : [
              [0.24, 0.25],
              [0.76, 0.25],
              [0.24, 0.75],
              [0.76, 0.75],
            ];
  return {
    points: places.map(([x, y], i) => {
      const { colour, alpha } =
        colours[Math.round((i * (colours.length - 1)) / (count - 1))];
      return {
        x,
        y,
        radius: 0.4,
        colour,
        alpha: studioPointMeshNumber(alpha) ? alpha : 1,
      };
    }),
  };
}

// Inverse squared distance, scaled by each node's influence. At an exact
// control point its colour is reproduced; coincident nodes use the same
// radius-weighted mix seen when approaching the shared position. The tiny
// denominator floor bounds intermediate numbers without changing normal pixel
// sampling. The caller reuses out (Float32Array, Float64Array or Array).
function studioPointMeshWeights(mesh, x, y, out) {
  const points = mesh.points;
  let sum = 0,
    exact = 0;
  for (let i = 0; i < points.length; i++) {
    const point = points[i],
      dx = x - point.x,
      dy = y - point.y,
      distanceSquared = dx * dx + dy * dy,
      radiusSquared = point.radius * point.radius;
    if (distanceSquared === 0) {
      out[i] = -radiusSquared;
      exact += radiusSquared;
    } else {
      const weight = radiusSquared / Math.max(1e-24, distanceSquared);
      out[i] = weight;
      sum += weight;
    }
  }
  if (exact) {
    for (let i = 0; i < points.length; i++)
      out[i] = out[i] < 0 ? -out[i] / exact : 0;
  } else {
    for (let i = 0; i < points.length; i++) out[i] /= sum;
  }
}

if (typeof module !== "undefined" && module.exports)
  module.exports = {
    studioPointMeshCreate,
    studioPointMeshValid,
    studioPointMeshWeights,
  };
