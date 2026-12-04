"use strict";

const studioGridMeshGap = 0.03;
const studioGridMeshLimit = 6;
const studioGridMeshColour = /^#[a-f0-9]{6}$/i;

function studioGridMeshValid(mesh) {
  if (!mesh || typeof mesh !== "object" || Array.isArray(mesh)) return false;
  const { cols, rows, nodes } = mesh;
  const axisValid = (axis) => {
    if (
      !Array.isArray(axis) ||
      axis.length < 2 ||
      axis.length > studioGridMeshLimit ||
      axis[0] !== 0 ||
      axis.at(-1) !== 1
    )
      return false;
    for (let i = 1; i < axis.length; i++) {
      if (
        !Number.isFinite(axis[i]) ||
        axis[i] - axis[i - 1] < studioGridMeshGap - 1e-12
      )
        return false;
    }
    return true;
  };
  if (
    !axisValid(cols) ||
    !axisValid(rows) ||
    !Array.isArray(nodes) ||
    nodes.length !== cols.length * rows.length
  )
    return false;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (
      !node ||
      typeof node !== "object" ||
      Array.isArray(node) ||
      typeof node.colour !== "string" ||
      !studioGridMeshColour.test(node.colour) ||
      !Number.isFinite(node.alpha) ||
      node.alpha < 0 ||
      node.alpha > 1
    )
      return false;
  }
  return true;
}

function studioGridMeshCreate(stops) {
  const clean = (stop, fallback) => ({
    colour:
      typeof stop?.colour === "string" && studioGridMeshColour.test(stop.colour)
        ? stop.colour
        : fallback,
    alpha: Number.isFinite(stop?.alpha)
      ? Math.max(0, Math.min(1, stop.alpha))
      : 1,
  });
  const first = clean(stops?.[0], "#315bcc");
  const last = clean(stops?.at?.(-1), "#ffffff");
  return {
    cols: [0, 1],
    rows: [0, 1],
    nodes: [first, last, { ...first }, { ...last }],
  };
}

// Internal positions belong to the cell on their right/below; both adjacent
// cells agree there. Callers validate the mesh once, not per sample.
function studioGridMeshCell(axis, coordinate) {
  let i = 0;
  while (i < axis.length - 2 && coordinate >= axis[i + 1]) i++;
  return i;
}

function studioGridMeshWeights(mesh, x, y, indices, weights) {
  const col = studioGridMeshCell(mesh.cols, x);
  const row = studioGridMeshCell(mesh.rows, y);
  const u = Math.max(
    0,
    Math.min(1, (x - mesh.cols[col]) / (mesh.cols[col + 1] - mesh.cols[col])),
  );
  const v = Math.max(
    0,
    Math.min(1, (y - mesh.rows[row]) / (mesh.rows[row + 1] - mesh.rows[row])),
  );
  const offset = row * mesh.cols.length + col;
  indices[0] = offset;
  indices[1] = offset + 1;
  indices[2] = offset + mesh.cols.length;
  indices[3] = offset + mesh.cols.length + 1;
  weights[0] = (1 - u) * (1 - v);
  weights[1] = u * (1 - v);
  weights[2] = (1 - u) * v;
  weights[3] = u * v;
}

function studioGridMeshMix(first, last, t) {
  const left = (1 - t) * first.alpha;
  const right = t * last.alpha;
  const alpha = left + right;
  if (!alpha) return { colour: "#000000", alpha: 0 };
  const a = Number.parseInt(first.colour.slice(1), 16);
  const b = Number.parseInt(last.colour.slice(1), 16);
  let colour = 0;
  for (const shift of [16, 8, 0]) {
    const channel = Math.round(
      (((a >> shift) & 255) * left + ((b >> shift) & 255) * right) / alpha,
    );
    colour |= channel << shift;
  }
  return { colour: "#" + colour.toString(16).padStart(6, "0"), alpha };
}

function studioGridMeshInsert(mesh, axis, at) {
  if (
    (axis !== "cols" && axis !== "rows") ||
    !studioGridMeshValid(mesh) ||
    !Number.isFinite(at)
  )
    return null;
  const line = mesh[axis];
  if (line.length >= studioGridMeshLimit || at <= 0 || at >= 1) return null;
  const i = studioGridMeshCell(line, at);
  if (
    at - line[i] < studioGridMeshGap - 1e-12 ||
    line[i + 1] - at < studioGridMeshGap - 1e-12
  )
    return null;
  const index = i + 1;
  const t = (at - line[i]) / (line[index] - line[i]);
  const next = line.slice();
  next.splice(index, 0, at);
  const vertical = axis === "cols";
  const cols = vertical ? next : mesh.cols;
  const rows = vertical ? mesh.rows : next;
  const originalWidth = mesh.cols.length;
  const step = vertical ? 1 : originalWidth;
  const nodes = [];
  for (let row = 0; row < rows.length; row++)
    for (let col = 0; col < cols.length; col++) {
      const position = vertical ? col : row;
      const offset = row * originalWidth + col;
      const before = offset - (position >= index ? step : 0);
      nodes.push(
        position === index
          ? studioGridMeshMix(mesh.nodes[before], mesh.nodes[before + step], t)
          : mesh.nodes[before],
      );
    }
  return { cols, rows, nodes };
}

function studioGridMeshRemove(mesh, axis, index) {
  if (
    (axis !== "cols" && axis !== "rows") ||
    !studioGridMeshValid(mesh) ||
    !Number.isInteger(index) ||
    index <= 0 ||
    index >= mesh[axis].length - 1
  )
    return null;
  const vertical = axis === "cols";
  const next = mesh[axis].filter((_, i) => i !== index);
  const width = mesh.cols.length;
  const nodes = mesh.nodes.filter(
    (_, i) => (vertical ? i % width : Math.floor(i / width)) !== index,
  );
  return { ...mesh, [axis]: next, nodes };
}

function studioGridMeshMove(mesh, axis, index, at) {
  if (
    (axis !== "cols" && axis !== "rows") ||
    !studioGridMeshValid(mesh) ||
    !Number.isInteger(index) ||
    index <= 0 ||
    index >= mesh[axis].length - 1 ||
    !Number.isFinite(at)
  )
    return null;
  const line = mesh[axis];
  const clamped = Math.max(
    line[index - 1] + studioGridMeshGap,
    Math.min(line[index + 1] - studioGridMeshGap, at),
  );
  if (clamped === line[index]) return null;
  const next = line.slice();
  next[index] = clamped;
  return { ...mesh, [axis]: next };
}

if (typeof module !== "undefined" && module.exports)
  module.exports = {
    studioGridMeshCreate,
    studioGridMeshValid,
    studioGridMeshWeights,
    studioGridMeshInsert,
    studioGridMeshRemove,
    studioGridMeshMove,
  };
