"use strict";
function studioBindMeshPicker() {
  const panel = document.createElement("div");
  panel.id = "paintMeshPanel";
  panel.hidden = true;
  panel.innerHTML = `
    <p id="paintMeshHelp" class="picker-palette-note"></p>
    <div id="paintMeshPreview" aria-label="Verlaufsvorschau" aria-describedby="paintMeshHelp" role="group">
      <canvas aria-hidden="true"></canvas><div class="paint-mesh-guides" aria-hidden="true"></div>
      <div class="paint-mesh-nodes"></div>
    </div>
    <div id="paintPointTools" class="paint-mesh-tools">
      <label>X (%)<input id="paintPointX" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="0" max="100" step=".1" required></label>
      <label>Y (%)<input id="paintPointY" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="0" max="100" step=".1" required></label>
      <label>Grösse (%)<input id="paintPointRadius" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="3" max="100" step=".1" required></label>
      <button type="button" id="paintAddPoint">Punkt hinzufügen</button>
      <button type="button" id="paintRemovePoint">Punkt entfernen</button>
    </div>
    <div id="paintGridTools" class="paint-mesh-tools">
      <button type="button" id="paintAddCol">Senkrechte Linie +</button>
      <button type="button" id="paintAddRow">Waagrechte Linie +</button>
      <label>Senkrecht (%)<input id="paintGridX" ${MKWFields.arithmeticAttributes} data-arithmetic-live step=".1" required></label>
      <label>Waagrecht (%)<input id="paintGridY" ${MKWFields.arithmeticAttributes} data-arithmetic-live step=".1" required></label>
      <button type="button" id="paintRemoveCol">Senkrechte entfernen</button>
      <button type="button" id="paintRemoveRow">Waagrechte entfernen</button>
    </div>`;
  $("#paintGradientPanel").append(panel);
  $("#paintMeshPreview").onclick = (event) => {
    if (
      event.target.closest("[data-mesh-node]") ||
      studioPicker?.value.kind !== "pointMesh"
    )
      return;
    const r = event.currentTarget.getBoundingClientRect();
    studioAddPoint(
      (event.clientX - r.left) / r.width,
      (event.clientY - r.top) / r.height,
    );
  };
  $("#paintAddPoint").onclick = () => {
    const points = studioPicker.value.mesh.points;
    const candidates = [
      [0.5, 0.5],
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
      [0.15, 0.5],
      [0.85, 0.5],
      [0.5, 0.15],
      [0.5, 0.85],
    ];
    const gap = ([x, y]) =>
      Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)));
    candidates.sort((a, b) => gap(b) - gap(a));
    studioAddPoint(...candidates[0], true);
  };
  $("#paintRemovePoint").onclick = () => {
    const points = studioPicker.value.mesh.points;
    if (points.length <= 2) return;
    studioPickerAction(() => {
      points.splice(studioPicker.stop, 1);
      studioPicker.stop = Math.min(studioPicker.stop, points.length - 1);
      studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
    });
    studioFocusMeshNode();
  };
  for (const [id, key] of [
    ["paintPointX", "x"],
    ["paintPointY", "y"],
    ["paintPointRadius", "radius"],
  ])
    studioMeshNumber(id, (n) => {
      const point = studioPickerColour();
      if (point[key] === n) return false;
      studioPickerBegin();
      point[key] = n;
      return true;
    });
  for (const [axis, add, remove, input] of [
    ["cols", "paintAddCol", "paintRemoveCol", "paintGridX"],
    ["rows", "paintAddRow", "paintRemoveRow", "paintGridY"],
  ]) {
    $("#" + add).onclick = () => studioEditMeshLines(axis, true);
    $("#" + remove).onclick = () => studioEditMeshLines(axis, false);
    studioMeshNumber(input, (n) => {
      const { value, stop } = studioPicker;
      const index =
        axis === "cols"
          ? stop % value.mesh.cols.length
          : Math.floor(stop / value.mesh.cols.length);
      const moved = studioGridMeshMove(value.mesh, axis, index, n);
      if (!moved) return false;
      studioPickerBegin();
      value.mesh = moved;
      return true;
    });
  }
}
function studioMeshNumber(id, change) {
  const input = $("#" + id);
  input.onfocus = input.onchange = () => {
    if (studioPicker) studioPicker.editing = false;
  };
  input.oninput = () => {
    if (
      MKWFields.arithmeticDraft(input) ||
      !MKWFields.validate(input, true) ||
      !change(MKWFields.number(input) / 100)
    )
      return;
    studioPickerApply();
    studioRenderPicker(false);
  };
}
function studioFocusMeshNode() {
  $(`#paintMeshPreview [data-mesh-node="${studioPicker.stop}"]`)?.focus({
    preventScroll: true,
  });
}
function studioAddPoint(x, y, focus = false) {
  const { value } = studioPicker,
    points = value.mesh.points;
  if (points.length >= 12) return;
  const pos = (n) => studioPaintClamp(Math.round(n * 1000) / 1000);
  x = pos(x);
  y = pos(y);
  const field = studioMeshImage(value).canvas;
  const rgba = field
    .getContext("2d")
    .getImageData(
      Math.round(x * (field.width - 1)),
      Math.round(y * (field.height - 1)),
      1,
      1,
    ).data;
  const colour =
    "#" +
    Array.from(rgba.slice(0, 3), (n) => n.toString(16).padStart(2, "0")).join(
      "",
    );
  studioPickerAction(() => {
    points.push({ x, y, radius: 0.35, colour, alpha: rgba[3] / 255 });
    studioPicker.stop = points.length - 1;
    studioPicker.hsv = studioRGBToHSV(colour);
  });
  if (focus) studioFocusMeshNode();
}
function studioEditMeshLines(axis, insert) {
  const state = studioPicker,
    { value, stop } = state;
  const m = value.mesh,
    lines = m[axis];
  let row = Math.floor(stop / m.cols.length),
    col = stop % m.cols.length,
    i = axis === "cols" ? col : row,
    at;
  if (insert) {
    let gap = 0;
    for (let j = 1; j < lines.length; j++) {
      const width = lines[j] - lines[j - 1];
      if (width > gap) {
        gap = width;
        i = j;
      }
    }
    at = (lines[i - 1] + lines[i]) / 2;
  }
  const next = insert
    ? studioGridMeshInsert(m, axis, at)
    : studioGridMeshRemove(m, axis, i);
  if (!next) return;
  if (axis === "cols") col = Math.min(i, next.cols.length - 1);
  else row = Math.min(i, next.rows.length - 1);
  studioPickerAction(() => {
    value.mesh = next;
    state.stop = row * next.cols.length + col;
    state.hsv = studioRGBToHSV(studioPickerColour().colour);
  });
  studioFocusMeshNode();
}
function studioSelectMeshNode(index) {
  studioPicker.stop = index;
  studioPicker.editing = false;
  studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
  studioRenderPicker(false);
}
function studioMeshNodePointer(button, event) {
  const state = studioPicker,
    pointMode = state.value.kind === "pointMesh";
  if (event.button !== 0) return;
  const index = Number(button.dataset.meshNode);
  studioSelectMeshNode(index);
  event.preventDefault();
  button.focus({ preventScroll: true });
  const rect = $("#paintMeshPreview").getBoundingClientRect();
  const start = { x: event.clientX, y: event.clientY };
  const { mesh } = state.value;
  const col = pointMode ? 0 : index % mesh.cols.length;
  const row = pointMode ? 0 : Math.floor(index / mesh.cols.length);
  const point = pointMode ? mesh.points[index] : null;
  const pos = point
    ? { x: point.x, y: point.y }
    : { x: mesh.cols[col], y: mesh.rows[row] };
  if (
    !point &&
    (col === 0 || col === mesh.cols.length - 1) &&
    (row === 0 || row === mesh.rows.length - 1)
  )
    return;
  let frame = 0,
    pending = null;
  const flush = () => {
    frame = 0;
    if (!pending || state !== studioPicker) return;
    const { x, y } = pending;
    pending = null;
    const nx = studioPaintClamp(pos.x + (x - start.x) / rect.width);
    const ny = studioPaintClamp(pos.y + (y - start.y) / rect.height);
    if (point) {
      if (nx === point.x && ny === point.y) return;
      studioPickerBegin();
      point.x = nx;
      point.y = ny;
    } else {
      const current = state.value.mesh;
      const nextX = studioGridMeshMove(current, "cols", col, nx);
      const nextY = studioGridMeshMove(nextX || current, "rows", row, ny);
      if (!nextX && !nextY) return;
      studioPickerBegin();
      state.value.mesh = nextY || nextX;
    }
    studioPickerApply();
    studioRenderPicker(false);
  };
  const capture = event.pointerId;
  button.setPointerCapture(capture);
  const move = (e) => {
    if (
      !state.editing &&
      Math.hypot(e.clientX - start.x, e.clientY - start.y) < 2
    )
      return;
    pending = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const finish = () => {
    if (frame) cancelAnimationFrame(frame);
    flush();
    button.removeEventListener("pointermove", move);
    button.removeEventListener("lostpointercapture", finish);
    state.editing = false;
  };
  button.addEventListener("pointermove", move);
  button.addEventListener("lostpointercapture", finish);
}
function studioRenderMeshPicker() {
  const { value, stop } = studioPicker,
    m = value.mesh,
    points = m.points;
  const view = $("#paintMeshPreview"),
    canvas = view.querySelector("canvas");
  const bitmap = studioMeshImage(value).canvas;
  if (canvas.meshBitmap !== bitmap) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    canvas.meshBitmap = bitmap;
  }
  $("#paintMeshHelp").textContent = points
    ? "Verschiebe die Punkte. Die Farbe gilt für den gewählten Punkt."
    : "Setze und verschiebe Linien. Die Farbe gilt für die gewählte Kreuzung.";
  $("#paintPointTools").hidden = !points;
  $("#paintGridTools").hidden = !!points;
  const nodes = points || m.nodes;
  const host = view.querySelector(".paint-mesh-nodes");
  const axis = points ? 0 : m.cols.length;
  while (host.children.length > nodes.length) host.lastElementChild.remove();
  nodes.forEach((node, i) => {
    const col = i % axis,
      row = Math.floor(i / axis);
    const x = points ? node.x : m.cols[col],
      y = points ? node.y : m.rows[row];
    let btn = host.children[i];
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.meshNode = String(i);
      btn.onpointerdown = (e) => studioMeshNodePointer(btn, e);
      btn.onclick = () => {
        if (studioPicker.stop !== i) studioSelectMeshNode(i);
      };
      btn.onkeydown = (e) => {
        const cols = studioPicker.value.mesh.cols?.length;
        const step = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -(cols || 1),
          ArrowDown: cols || 1,
        }[e.key];
        if (!step) return;
        e.preventDefault();
        const count = (
          studioPicker.value.mesh.points || studioPicker.value.mesh.nodes
        ).length;
        studioSelectMeshNode(Math.max(0, Math.min(count - 1, i + step)));
        studioFocusMeshNode();
      };
      host.append(btn);
    }
    btn.style.left = 100 * x + "%";
    btn.style.top = 100 * y + "%";
    btn.style.setProperty("--mesh-colour", node.colour);
    btn.tabIndex = i === stop ? 0 : -1;
    btn.setAttribute("aria-pressed", String(i === stop));
    btn.setAttribute(
      "aria-label",
      points ? `Farbpunkt ${i + 1}` : `Kreuzung ${row + 1}, ${col + 1}`,
    );
  });
  const guides = view.querySelector(".paint-mesh-guides");
  const gridKey = points ? "" : JSON.stringify([m.cols, m.rows]);
  if (guides.meshKey !== gridKey) {
    guides.replaceChildren();
    guides.meshKey = gridKey;
    if (!points)
      for (const [lines, prop] of [
        [m.cols, "left"],
        [m.rows, "top"],
      ])
        for (const coordinate of lines) {
          const line = document.createElement("span");
          line.className = `paint-mesh-line is-${prop}`;
          line.style[prop] = coordinate * 100 + "%";
          guides.append(line);
        }
  }
  const update = (id, value, disabled, min, max) => {
    const field = $("#" + id);
    field.disabled = !!disabled;
    if (min !== undefined) {
      field.min = min;
      field.max = max;
    }
    if (document.activeElement !== field)
      field.value = Math.round(value * 1000) / 10;
  };
  if (points) {
    const point = points[stop];
    update("paintPointX", point.x);
    update("paintPointY", point.y);
    update("paintPointRadius", point.radius);
    $("#paintAddPoint").disabled = points.length >= 12;
    $("#paintRemovePoint").disabled = points.length <= 2;
  } else {
    const col = stop % axis,
      row = Math.floor(stop / axis);
    for (const [lines, i, input, add, remove] of [
      [m.cols, col, "paintGridX", "paintAddCol", "paintRemoveCol"],
      [m.rows, row, "paintGridY", "paintAddRow", "paintRemoveRow"],
    ]) {
      const edge = i === 0 || i === lines.length - 1;
      update(
        input,
        lines[i],
        edge,
        edge ? 0 : Math.ceil((lines[i - 1] + 0.03) * 1000 - 1e-7) / 10,
        edge ? 100 : Math.floor((lines[i + 1] - 0.03) * 1000 + 1e-7) / 10,
      );
      $("#" + add).disabled = lines.length >= 6;
      $("#" + remove).disabled = edge;
    }
  }
}
