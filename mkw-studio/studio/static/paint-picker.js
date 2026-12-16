"use strict";
let studioPicker = null,
  studioPaintFront = "fill";
function studioPaintTarget() {
  return carouselSelected().at(-1) || carouselVectorColours;
}
function studioPaintKindName(v) {
  if (!v.enabled) return "Ausgeblendet";
  const name = {
    solid: "Farbe",
    linear: "Linearer Verlauf",
    radial: "Radialer Verlauf",
    angular: "Winkelverlauf",
    dots: "Punktmuster",
    pointMesh: "Punktverlauf",
    grid: "Rastermuster",
    gridMesh: "Rasterverlauf",
    image: "Bildfüllung",
  }[v.kind];
  return (
    name +
    (studioIsGradient(v.kind)
      ? (v.mesh?.points || v.mesh?.nodes || v.stops).some((s) => s.alpha < 1)
        ? " · Transparenz"
        : ""
      : v.alpha < 1
        ? " · " + Math.round((1 - v.alpha) * 100) + " % transparent"
        : "")
  );
}
const paintBackgroundSources = new WeakMap();
function studioPaintBackground(el, value, fit = "cover") {
  const source =
    value.enabled && value.kind === "image"
      ? p.images.find((im) => im.id === value.imageId)?.data
      : null;
  const previous = paintBackgroundSources.get(el);
  if (source && previous?.source === source && previous.fit === fit) return;
  if (!source) {
    paintBackgroundSources.delete(el);
    el.style.background = fit === "contain" ? "" : studioPaintSwatch(value);
    return;
  }
  const set = (url) =>
    (el.style.background = `url("${url}") center / ${fit} no-repeat`);
  const current = { source, fit };
  paintBackgroundSources.set(el, current);
  if (typeof source === "string") set(source);
  else {
    el.style.background = studioPaintSwatch(value);
    image(source).then(
      (bitmap) => {
        if (el.isConnected && paintBackgroundSources.get(el) === current)
          set(bitmap.src);
      },
      (error) => {
        if (el.isConnected && paintBackgroundSources.get(el) === current) {
          paintBackgroundSources.delete(el);
          status(error, "error");
        }
      },
    );
  }
}
function studioPaintCards(o, fillLabel = "Fläche") {
  const channels = carouselIsVector(o) ? ["fill", "stroke"] : ["fill"];
  return `<div class="paint-inspector">${channels
    .map((channel) => {
      const value = studioPaintRead(o, channel),
        label = channel === "fill" ? fillLabel : "Kontur";
      return `<div class="paint-row"><button class="paint-edit" data-paint-channel="${channel}" aria-haspopup="dialog"><span class="paint-chip" aria-hidden="true" data-paint-chip="${channel}" style='background:${studioPaintSwatch(value)}'></span><span>${label}<small class="paint-kind">${studioPaintKindName(value)}</small></span></button>${carouselIsVector(o) ? `<button class="paint-visibility icon-button" data-paint-toggle="${channel}" title="${label} ein- oder ausblenden" aria-label="${label} ein- oder ausblenden" aria-pressed="${value.enabled}">${studioIcon(value.enabled ? "visible" : "hidden")}</button>` : ""}</div>`;
    })
    .join("")}</div>`;
}
function studioBindPaintCards(panel, o) {
  for (const chip of panel.querySelectorAll("[data-paint-chip]"))
    studioPaintBackground(chip, studioPaintRead(o, chip.dataset.paintChip));

  panel
    .querySelectorAll("[data-paint-channel]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          studioOpenPicker(o, button.dataset.paintChannel, button)),
    );
  panel
    .querySelectorAll("[data-paint-toggle]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          studioTogglePaint(o, button.dataset.paintToggle)),
    );
}
function studioTogglePaint(o, channel) {
  if (carouselObjectLocked(o)) return;
  const value = studioPaintRead(o, channel);
  if (o !== carouselVectorColours) checkpoint();
  value.enabled = !value.enabled;
  if (channel === "stroke" && value.enabled && !o.strokeWidth)
    o.strokeWidth = 3;
  studioPaintWrite(o, channel, value);
  if (studioPicker?.object === o && studioPicker.channel === channel) {
    studioPicker.value = studioPaintRead(o, channel);
    studioRenderPicker();
  }
  if (o !== carouselVectorColours) changed(false);
  studioSyncPaintControls();
}
function studioSwapPaints(o) {
  if (
    carouselObjectLocked(o) ||
    (o !== carouselVectorColours && !carouselIsVector(o))
  )
    return;
  const fill = studioPaintRead(o, "fill"),
    stroke = studioPaintRead(o, "stroke");
  if (o !== carouselVectorColours) checkpoint();
  studioPaintWrite(o, "fill", stroke);
  studioPaintWrite(o, "stroke", fill);
  if (o !== carouselVectorColours) changed(false);
  studioSyncPaintControls();
}
function studioSyncPaintControls() {
  if (studioPicker?.adapter) return;
  const bar = $(".carousel-contextbar");
  if (!bar) return;
  if (studioPicker && studioPicker.object !== studioPaintTarget()) {
    studioClosePicker(false);
  }
  let group = $("#advancedColours");
  {
    if (!group) {
      group = document.createElement("div");
      group.id = "advancedColours";
      group.className = "advanced-colours";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Fläche und Kontur");
      group.innerHTML = `<button id="toolPaintPicker" class="paint-wells" title="Fläche und Kontur bearbeiten" aria-label="Fläche und Kontur bearbeiten" aria-haspopup="dialog"><span id="toolFillColour" class="paint-fill" aria-hidden="true"></span><span id="toolStrokeColour" class="paint-stroke" aria-hidden="true"></span></button><div class="paint-actions"><button id="toolSwapColours" title="Fläche und Kontur tauschen" aria-label="Fläche und Kontur tauschen">${studioIcon("replace")}</button><button id="toolPaintNone" title="Aktive Farbe ein- oder ausblenden" aria-label="Aktive Farbe ein- oder ausblenden">${studioIcon("hidden")}</button></div>`;
      bar.querySelector(".studio-tool-surface").append(group);
      $("#toolPaintPicker").onclick = (event) => {
        const stroke = event.target.closest(".paint-stroke"),
          fill = event.target.closest(".paint-fill"),
          channel =
            stroke && !stroke.disabled
              ? "stroke"
              : fill
                ? "fill"
                : studioPaintFront,
          o = studioPaintTarget();
        studioOpenPicker(o, channel, event.currentTarget);
      };
      $("#toolSwapColours").onclick = () =>
        studioSwapPaints(studioPaintTarget());
      $("#toolPaintNone").onclick = () =>
        studioTogglePaint(studioPaintTarget(), studioPaintFront);
    }
    const o = studioPaintTarget(),
      vector = carouselIsVector(o) || o === carouselVectorColours;
    if (!vector) studioPaintFront = "fill";
    for (const [channel, id] of [
      ["fill", "toolFillColour"],
      ["stroke", "toolStrokeColour"],
    ]) {
      const button = $("#" + id),
        value = studioPaintRead(o, channel);
      studioPaintBackground(button, value);
      button.classList.toggle("is-front", studioPaintFront === channel);
      button.classList.toggle("no-paint", !value.enabled);
      button.disabled =
        carouselObjectLocked(o) ||
        (!vector &&
          (channel === "stroke" ||
            !["text", "gradient", "angle"].includes(o.type)));
      button.classList.toggle("is-disabled", button.disabled);
    }
    const pickerButton = $("#toolPaintPicker");
    if (p.campaign) {
      pickerButton.setAttribute(
        "aria-description",
        "Pfeil links: Fläche. Pfeil rechts: Kontur. Eingabetaste öffnet die Farbwahl.",
      );
      pickerButton.onkeydown = (e) => {
        if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const channel = e.key === "ArrowRight" ? "stroke" : "fill";
        if (
          !$("#" + (channel === "fill" ? "toolFillColour" : "toolStrokeColour"))
            .disabled
        ) {
          studioPaintFront = channel;
          studioSyncPaintControls();
          pickerButton.setAttribute(
            "aria-label",
            (channel === "fill" ? "Fläche" : "Kontur") + " bearbeiten",
          );
        }
      };
    }
    pickerButton.disabled =
      $("#toolFillColour").disabled && $("#toolStrokeColour").disabled;
    pickerButton.setAttribute(
      "aria-expanded",
      String(!!studioPicker && studioPicker.anchor === pickerButton),
    );
    $("#toolSwapColours").disabled = carouselObjectLocked(o) || !vector;
    $("#toolPaintNone").disabled = carouselObjectLocked(o) || !vector;
    $("#toolPaintNone").setAttribute(
      "aria-pressed",
      String(!studioPaintRead(o, studioPaintFront).enabled),
    );
  }
  const o = studioPaintTarget();
  const gradientEdit = $("#carouselProperties #carouselGradientEdit");
  if (gradientEdit && o.type === "gradient")
    gradientEdit.hidden = !studioIsGradient(studioPaintRead(o, "fill").kind);
  if (o.type === "angle") {
    const opacity = document.querySelector(
      '#carouselProperties [data-prop="opacity"]',
    );
    if (opacity && document.activeElement !== opacity) {
      opacity.value = Math.round((o.opacity ?? 1) * 100);
      opacity
        .closest("label")
        ?.querySelector("output")
        ?.replaceChildren(document.createTextNode(opacity.value + " %"));
    }
  }
  document
    .querySelectorAll("#carouselProperties [data-paint-channel]")
    .forEach((button) => {
      const value = studioPaintRead(o, button.dataset.paintChannel);
      studioPaintBackground(button.querySelector(".paint-chip"), value);
      button.querySelector(".paint-kind").textContent =
        studioPaintKindName(value);
      button.disabled = carouselObjectLocked(o);
      button.setAttribute(
        "aria-expanded",
        String(
          !!studioPicker &&
            studioPicker.channel === button.dataset.paintChannel,
        ),
      );
    });
  document
    .querySelectorAll("#carouselProperties [data-paint-toggle]")
    .forEach((button) => {
      const value = studioPaintRead(o, button.dataset.paintToggle);
      button.setAttribute("aria-pressed", String(value.enabled));
      button.innerHTML = studioIcon(value.enabled ? "visible" : "hidden");
      button.disabled = carouselObjectLocked(o);
    });
}
function studioRGBToHSV(hex) {
  const [r, g, b] = [1, 3, 5].map(
      (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
    ),
    max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = d
    ? (max === r
        ? (g - b) / d + (g < b ? 6 : 0)
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4) * 60
    : 0;
  return { h, s: max ? d / max : 0, v: max };
}
function studioHSVToHex({ h, s, v }) {
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c,
    values =
      h < 60
        ? [c, x, 0]
        : h < 120
          ? [x, c, 0]
          : h < 180
            ? [0, c, x]
            : h < 240
              ? [0, x, c]
              : h < 300
                ? [x, 0, c]
                : [c, 0, x];
  return (
    "#" +
    values
      .map((n) =>
        Math.round((n + m) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function studioPickerColour() {
  const state = studioPicker;
  return studioMeshGradient(state.value.kind)
    ? (state.value.mesh.points || state.value.mesh.nodes)[state.stop]
    : studioIsGradient(state.value.kind)
      ? state.value.stops[state.stop]
      : state.value;
}
function studioOpenPicker(o, channel, anchor) {
  if (carouselObjectLocked(o)) return;
  if (studioPicker) studioClosePicker(false);
  studioPaintFront = channel;
  const value = studioPaintRead(o, channel);
  studioPicker = {
    object: o,
    channel,
    value,
    stop: 0,
    anchor,
    rail: anchor.closest("#carouselSidebar,.tool-sidebar,.carousel-contextbar"),
    rect: anchor.getBoundingClientRect(),
    editing: false,
  };
  studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
  studioCreatePicker();
  studioShowPicker(anchor);
  studioRenderPicker();
  studioPositionPicker();
  studioSyncPaintControls();
  studioFocusPicker();
}
// Shared view and interaction state; callers own values, mutation and placement.
function studioOpenColourPicker({
  anchor,
  colour,
  label = "Farbe",
  onChange,
  onBegin,
  onFamily = null,
  familyState = null,
  familyTarget = null,
  isCurrent = () => true,
  position = null,
}) {
  if (studioPicker) studioClosePicker(false);
  studioPicker = {
    object: { type: "colour-control" },
    channel: "fill",
    value: {
      kind: "solid",
      colour,
      alpha: 1,
      enabled: true,
      stops: [],
      angle: 90,
    },
    stop: 0,
    anchor,
    rail: anchor.closest(
      "#carouselSidebar,.tool-sidebar,.carousel-contextbar,dialog",
    ),
    rect: anchor.getBoundingClientRect(),
    editing: false,
    adapter: {
      onChange,
      onBegin,
      onFamily,
      familyState,
      familyTarget,
      isCurrent,
      label,
    },
    position,
  };
  studioPicker.hsv = studioRGBToHSV(colour);
  studioCreatePicker();
  studioShowPicker(anchor);
  studioRenderPicker();
  studioFocusPicker();
}
function studioShowPicker(anchor) {
  const el = $("#studioPaintPicker"),
    owner = anchor.closest("dialog[open]");
  studioPicker.owner = owner;
  (owner || document.body).append(el);
  el.hidden = false;
  el.showPopover();
}
function studioClosePicker(focus = true) {
  if (!studioPicker) return;
  const anchor = studioPaintAnchor(studioPicker);
  studioPicker.sampling?.abort();
  studioPicker = null;
  const palette = $("#paintRowPalette");
  if (palette) {
    palette._resetPalette();
  }
  const el = $("#studioPaintPicker");
  el.hidePopover();
  el.hidden = true;
  MKWFields.reset(el);
  document.body.append(el);
  studioSyncPaintControls();
  if (focus && anchor?.isConnected) anchor.focus();
}
function studioPickerBegin() {
  if (!studioPicker.editing) {
    if (studioPicker.adapter) studioPicker.adapter.onBegin?.();
    else if (studioPicker.object !== carouselVectorColours) checkpoint();
    studioPicker.editing = true;
  }
}
function studioPickerApply() {
  const state = studioPicker;
  if (!state || state.object.locked) return;
  if (state.adapter) {
    if (!state.adapter.isCurrent()) return studioClosePicker(false);
    state.value.alpha = 1;
    state.adapter.onChange(state.value.colour);
    return;
  }
  if (studioMeshGradient(state.value.kind)) {
    const first = (state.value.mesh.points || state.value.mesh.nodes)[0];
    state.value.colour = first.colour;
    state.value.alpha = first.alpha;
  }
  const beforeImage = carouselHasImage(state.object);
  studioPaintWrite(state.object, state.channel, state.value);
  if (
    beforeImage !== carouselHasImage(state.object) &&
    state.object !== carouselVectorColours
  )
    carouselPanel();
  if (state.object !== carouselVectorColours) changed(false);
  else studioSyncPaintControls();
}
function studioPickerAction(action) {
  studioPicker.editing = false;
  studioPickerBegin();
  action();
  studioPickerApply();
  studioPicker.editing = false;
  studioRenderPicker();
}
function studioPickerSetColour(hex) {
  const colour = studioPickerColour();
  colour.colour = hex;
  const { value } = studioPicker;
  if (!studioMeshGradient(value.kind)) {
    if (studioIsGradient(value.kind)) {
      value.colour = value.stops[0].colour;
      value.alpha = value.stops[0].alpha;
    } else value.colour = hex;
  }
  studioPickerApply();
  studioRenderPicker(false);
}
function studioPickerUseColour(hex) {
  const state = studioPicker;
  if (!state || hex.toLowerCase() === studioPickerColour().colour.toLowerCase())
    return;
  state.editing = false;
  studioPickerBegin();
  state.hsv = studioRGBToHSV(hex);
  studioPickerSetColour(hex.toLowerCase());
  state.editing = false;
}
// Read from the existing object hit test, never select or edit the source.
function studioPickerObjectPaint(state, event) {
  const source = carouselHit(carouselPoint(event), {
    includeLocked: true,
    preciseStroke: true,
  });
  const target = state.object;
  if (
    !source ||
    source === target ||
    !(carouselIsVector(source) || ["angle", "gradient"].includes(source.type))
  )
    return null;
  const channels = ["fill"];
  if (carouselIsVector(source) && carouselIsVector(target))
    channels.push("stroke");

  const style = (object, channel) => {
    const value = studioPaintRead(object, channel);
    return {
      kind: value.kind,
      colour: value.colour,
      alpha: value.alpha,
      enabled: value.enabled,
      stops: value.stops,
      angle: value.angle,
      ...(studioCentredGradient(value.kind) && {
        centre: {
          x: studioPaintClamp(value.centre?.x ?? 0.5),
          y: studioPaintClamp(value.centre?.y ?? 0.5),
        },
      }),
      ...(studioMeshGradient(value.kind) && { mesh: value.mesh }),
      ...(studioTiledGradient(value.kind) && {
        spacing: value.spacing ?? 0.25,
      }),
    };
  };
  const paints = channels.map((channel) => [channel, style(source, channel)]);
  if (paints.some(([, value]) => value.kind === "image")) return null;
  const includeStroke = channels.includes("stroke"),
    width = includeStroke ? (source.strokeWidth ?? 0) : target.strokeWidth;
  if (
    paints.every(
      ([channel, value]) =>
        JSON.stringify(value) === JSON.stringify(style(target, channel)),
    ) &&
    width === target.strokeWidth
  )
    return "Unverändert.";

  // Geometry, image references, guides and the source itself are not copied.
  if (target !== carouselVectorColours) checkpoint();
  const beforeImage = carouselHasImage(target);
  for (const [channel, value] of paints)
    studioPaintWrite(target, channel, value);
  if (includeStroke) target.strokeWidth = width;
  state.value = studioPaintRead(target, state.channel);
  state.stop = 0;
  state.hsv = studioRGBToHSV(studioPickerColour().colour);
  if (target !== carouselVectorColours) {
    if (beforeImage !== carouselHasImage(target)) carouselPanel();
    changed(false);
  } else studioSyncPaintControls();
  studioRenderPicker();
  return includeStroke ? "Fläche und Kontur übernommen." : "Fläche übernommen.";
}
function studioPickerSample(source, button) {
  const state = studioPicker;
  if (!state || state.value.kind === "image") return;
  if (state.sampling) {
    state.sampling.abort();
    return;
  }
  const viewport = $("#carouselViewport"),
    canvas = $("#carouselCanvas"),
    project = p,
    projectRevision = revision,
    stop = studioPickerColour(),
    kind = state.value.kind,
    label = button.querySelector("span"),
    previousText = label.textContent,
    controller = new AbortController(),
    { signal } = controller,
    message = $("#paintMessage");
  if (source === "artwork" && (state.owner || !canvas?.getClientRects().length))
    return;
  const current = () =>
    studioPicker === state &&
    p === project &&
    revision === projectRevision &&
    state.value.kind === kind &&
    studioPickerColour() === stop &&
    (state.adapter
      ? state.adapter.isCurrent()
      : state.object === studioPaintTarget() &&
        !carouselObjectLocked(state.object));
  state.sampling = controller;
  signal.addEventListener(
    "abort",
    () => {
      state.sampling = null;
      viewport?.classList.remove("is-paint-sampling");
      label.textContent = previousText;
      if (source === "artwork") button.setAttribute("aria-pressed", "false");
      if (studioPicker === state) {
        MKWFields.notice(message, "");
        studioPositionPicker();
      }
    },
    { once: true },
  );
  const finish = (hex, notice = "") => {
    const valid = current();
    controller.abort();
    if (!valid) return;
    if (/^#[0-9a-f]{6}$/i.test(hex || "")) studioPickerUseColour(hex);
    if (studioPicker !== state) return;
    MKWFields.notice(message, notice);
    studioPositionPicker();
    if (!button.hidden) button.focus({ preventScroll: true });
  };
  if (source === "screen") {
    // The browser requires transient user activation. Open before any await.
    try {
      new window.EyeDropper().open({ signal }).then(
        (result) => {
          if (!signal.aborted) finish(result.sRGBHex);
        },
        (error) => {
          if (!signal.aborted)
            finish(
              null,
              error.name === "AbortError"
                ? ""
                : "Bildschirm-Pipette nicht verfügbar. Wähle eine Farbe im Studio oder gib den HEX-Wert ein.",
            );
        },
      );
    } catch {
      finish(null, "Bildschirm-Pipette nicht verfügbar.");
    }
    return;
  }
  viewport.classList.add("is-paint-sampling");
  label.textContent = "Pipette abbrechen";
  button.setAttribute("aria-pressed", "true");
  const copyObject =
    !state.adapter &&
    (carouselIsVector(state.object) ||
      state.object === carouselVectorColours ||
      state.object.type === "gradient");
  const hint = copyObject
    ? "Klick übernimmt den Objektstil. Mit Shift einzeln ein deckendes Pixel wählen. Esc bricht ab."
    : "Wähle eine deckende Stelle auf der Gestaltung. Esc bricht ab.";
  MKWFields.notice(message, hint);
  studioPositionPicker();
  const capture = { capture: true, signal };
  const inViewport = (event) => viewport.contains(event.target);
  const radius = 4,
    edge = radius * 2 + 1,
    blocked = "button,input,textarea,[contenteditable='true']",
    lens = document.createElement("div"),
    preview = document.createElement("canvas");
  lens.id = "paintPixelLoupe";
  lens.setAttribute("aria-hidden", "true");
  lens.hidden = true;
  preview.width = preview.height = edge;
  lens.append(preview);
  document.body.append(lens);
  const out = preview.getContext("2d");
  let point = null,
    frame = 0;
  function coordinates(clientX, clientY, hit) {
    const rect = canvas.getBoundingClientRect(),
      x = (clientX - rect.left) / rect.width,
      y = (clientY - rect.top) / rect.height;
    if (
      !hit ||
      !viewport.contains(hit) ||
      hit.closest(blocked) ||
      x < 0 ||
      x >= 1 ||
      y < 0 ||
      y >= 1 ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      return null;
    return [Math.floor(x * canvas.width), Math.floor(y * canvas.height)];
  }
  function hexAt(data, i) {
    return data[i + 3] === 255
      ? "#" +
          [...data.slice(i, i + 3)]
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
      : null;
  }
  function showPreview() {
    frame = 0;
    lens.hidden = true;
    if (!point || !current()) return;
    const { x, y } = point;
    const pixel = coordinates(x, y, document.elementFromPoint(x, y));
    if (!pixel) return;
    try {
      const sample = canvas
        .getContext("2d")
        .getImageData(pixel[0] - radius, pixel[1] - radius, edge, edge);
      out.putImageData(sample, 0, 0);
      const hex = hexAt(sample.data, (radius * edge + radius) * 4);
      lens.dataset.pixelHex = hex || "";
      lens.classList.toggle("is-transparent", !hex);
      const size = 108,
        gap = 14,
        x0 = x + gap + size < innerWidth ? x + gap : x - gap - size,
        y0 = y + gap + size < innerHeight ? y + gap : y - gap - size;
      lens.style.left = Math.max(2, x0) + "px";
      lens.style.top = Math.max(2, y0) + "px";
      lens.hidden = false;
    } catch {
      // A preview failure never modifies artwork.
    }
  }
  const queuePreview = () => {
    if (!frame) frame = requestAnimationFrame(showPreview);
  };
  window.addEventListener(
    "pointermove",
    (event) => {
      point = { x: event.clientX, y: event.clientY };
      queuePreview();
    },
    capture,
  );
  window.addEventListener(
    "pointerout",
    (event) => {
      if (!event.relatedTarget) {
        point = null;
        queuePreview();
      }
    },
    capture,
  );
  viewport.addEventListener("scroll", queuePreview, { passive: true, signal });
  window.addEventListener("resize", queuePreview, { signal });
  canvas.addEventListener("mkw-artwork-frame", queuePreview, { signal });
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      lens.remove();
    },
    { once: true },
  );
  const suppress = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of ["pointerdown", "pointerup"]) {
    window.addEventListener(
      type,
      (event) => {
        if (inViewport(event) && event.button === 0) suppress(event);
      },
      capture,
    );
  }
  window.addEventListener(
    "click",
    (event) => {
      if (!inViewport(event) || !event.detail) return;
      suppress(event);
      if (!current()) return finish(null);
      const pixel = coordinates(event.clientX, event.clientY, event.target);
      if (pixel && copyObject && !event.shiftKey) {
        const notice = studioPickerObjectPaint(state, event);
        if (notice) {
          controller.abort();
          MKWFields.notice(message, notice);
          studioPositionPicker();
          if (!button.hidden) button.focus({ preventScroll: true });
        } else
          MKWFields.notice(
            message,
            "Wähle eine andere Form mit Farbfüllung oder halte Shift für ein einzelnes Pixel.",
          );
        return;
      }
      let hex;
      if (pixel) {
        try {
          hex = hexAt(
            canvas.getContext("2d").getImageData(...pixel, 1, 1).data,
            0,
          );
        } catch {
          return finish(null, "Diese Stelle lässt sich nicht auslesen.");
        }
      }
      // A non-opaque artwork pixel cannot tell us the on-screen composite.
      if (!hex) {
        MKWFields.notice(message, hint);
        return;
      }
      finish(hex);
    },
    capture,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        suppress(event);
        finish(null);
      } else if (event.target.closest?.("#studioPaintPicker") == null) {
        // A focussed canvas should not dispatch editor shortcuts while sampling.
        suppress(event);
      }
    },
    capture,
  );
}
function studioPaintAnchor(state) {
  const anchor = state.anchor;
  if (anchor?.isConnected || state.adapter) return anchor;
  const channel = anchor?.dataset.paintChannel,
    replacement =
      channel && state.rail?.querySelector(`[data-paint-channel="${channel}"]`);
  if (replacement) state.anchor = replacement;
  return state.anchor;
}
function studioPositionPicker() {
  if (!studioPicker) return;
  const el = $("#studioPaintPicker"),
    rail = studioPicker.rail,
    trigger = studioPaintAnchor(studioPicker),
    anchor =
      trigger?.isConnected && trigger.getClientRects().length
        ? trigger.getBoundingClientRect()
        : studioPicker.rect,
    railRect = rail?.isConnected && rail.getBoundingClientRect(),
    r = railRect?.width ? railRect : anchor,
    w = el.offsetWidth,
    gap = 20,
    margin = 12,
    onRight = r.left + r.width / 2 > innerWidth / 2;
  studioPicker.rect = anchor;
  if (studioPicker.position) {
    const h = el.offsetHeight,
      point = studioPicker.position({
        rect: r,
        width: w,
        height: h,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
      });
    el.style.left =
      Math.max(margin, Math.min(point.x, innerWidth - w - margin)) + "px";
    el.style.top =
      Math.max(margin, Math.min(point.y, innerHeight - h - margin)) + "px";
    el.style.translate = "";
    return;
  }
  const left = r.left - w - gap,
    right = r.right + gap,
    candidates = onRight ? [left, right] : [right, left],
    beside = candidates.find(
      (x) => x >= margin && x + w <= innerWidth - margin,
    ),
    x = beside ?? anchor.left + (anchor.width - w) / 2,
    y = Math.max(
      margin,
      Math.min(
        beside === undefined ? anchor.bottom + 8 : anchor.top,
        innerHeight - margin,
      ),
    );
  el.style.left = Math.max(margin, Math.min(x, innerWidth - w - margin)) + "px";
  el.style.top = y + "px";
  // Stay at the trigger when the palette changes height; shift up only to
  // clear the viewport edge. Percent translate follows the current height.
  el.style.translate = `0 min(0px, calc(100dvh - ${y + margin}px - 100%))`;
}
function studioFocusPicker() {
  const field =
    $("#paintPickerTabs:not([hidden]) [aria-selected=true]") ||
    (studioPicker.view === "gradient"
      ? $(
          "#paintGradientHandles [aria-pressed=true], #paintMeshPreview [aria-pressed=true]",
        ) || $("#paintMode")
      : studioPicker.value.kind === "image"
        ? $("#paintPlaceImage")
        : $("#paintHex"));
  field.focus({ preventScroll: true });
}
function studioPickerView(view = studioPicker?.view, focus = false) {
  const state = studioPicker;
  if (!state) return;
  const pane = $("#studioPaintPicker"),
    mode = $("#paintMode"),
    possible = {
      suggest: !$("#paintRowPalette").hidden,
      custom: true,
      gradient:
        !mode.disabled &&
        !mode.querySelector('[value="gradient"]').disabled &&
        state.value.kind !== "image",
    };
  const editingGradient =
    possible.gradient && studioIsGradient(state.value.kind);
  const next = editingGradient
    ? "gradient"
    : possible[view]
      ? view
      : possible.suggest
        ? "suggest"
        : "custom";
  state.view = next;
  const tabs = $("#paintPickerTabs");
  tabs.hidden = editingGradient || (!possible.suggest && !possible.gradient);
  for (const tab of tabs.querySelectorAll("[data-paint-view]")) {
    const key = tab.dataset.paintView,
      selected = key === next;
    tab.hidden = !possible[key];
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(`#paintView-${key}`).hidden = !selected;
    if (selected && focus) tab.focus({ preventScroll: true });
  }
  pane.dataset.paintView = next;
  const gradientActive =
      next === "gradient" && studioIsGradient(state.value.kind),
    edit =
      !possible.suggest || state.pointColour === "custom"
        ? "custom"
        : "suggest",
    inline = $("#paintGradientColour"),
    controls = $("#paintColourArea"),
    palette = $("#paintRowPalette");
  const customRoot =
      gradientActive && edit === "custom" ? inline : $("#paintView-custom"),
    paletteRoot =
      gradientActive && edit === "suggest" ? inline : $("#paintView-suggest");
  if (controls.parentElement !== customRoot) customRoot.append(controls);
  if (palette.parentElement !== paletteRoot) paletteRoot.append(palette);
  inline.hidden = !gradientActive;
  for (const button of $("#paintStopActions").querySelectorAll("button"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.stopView === edit),
    );
  if (focus) {
    pane.scrollTop = 0;
    studioPositionPicker();
  }
}
function studioCreatePicker() {
  if ($("#studioPaintPicker")) return;
  const el = document.createElement("section");
  el.id = "studioPaintPicker";
  el.className = "studio-paint-picker";
  el.setAttribute("popover", "manual");
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "false");
  el.setAttribute("aria-labelledby", "paintPickerTitle");
  el.innerHTML = `<div class="picker-heading"><div><strong id="paintPickerTitle">Fläche</strong><span id="paintPointContext" hidden></span></div><span id="paintPreview" class="paint-chip" aria-hidden="true"></span><button id="paintClose" class="icon-button" aria-label="Farbfeld schliessen">${studioIcon("close")}</button></div>
 <div id="paintChannels" class="picker-segments" role="group" aria-label="Fläche oder Kontur"><button type="button" data-picker-channel="fill">Fläche</button><button type="button" data-picker-channel="stroke">Kontur</button></div><div class="picker-mode"><label>Farbart<select id="paintMode"><option value="solid">Farbe</option><option value="gradient">Verlauf</option><option value="image">Bild</option></select></label><button id="paintEnabled" class="icon-button" title="Ein- oder ausblenden" aria-label="Farbe ein- oder ausblenden">${studioIcon("visible")}</button></div>
 <div id="paintGradientPanel"><div class="picker-gradient-kind" role="group" aria-label="Verlaufsform"><button type="button" data-gradient-kind="linear">Linear</button><button type="button" data-gradient-kind="radial">Radial</button><button type="button" data-gradient-kind="angular">Winkel</button><button type="button" data-gradient-kind="pointMesh">Punkte</button><button type="button" data-gradient-kind="gridMesh">Raster</button><button type="button" data-gradient-kind="dots" hidden>Punktmuster (alt)</button><button type="button" data-gradient-kind="grid" hidden>Rastermuster (alt)</button></div><div class="picker-gradient-geometry"><fieldset class="picker-precision-group" id="paintCentreGroup"><legend>Zentrum</legend><div class="picker-centre-fields"><label>Horizontal (X)<span class="picker-unit"><input id="paintCentreX" ${MKWFields.arithmeticAttributes} data-arithmetic-live required min="0" max="100" step=".01" aria-label="Verlaufszentrum X"><span>%</span></span></label><label>Vertikal (Y)<span class="picker-unit"><input id="paintCentreY" ${MKWFields.arithmeticAttributes} data-arithmetic-live required min="0" max="100" step=".01" aria-label="Verlaufszentrum Y"><span>%</span></span></label></div></fieldset><fieldset class="picker-precision-group" id="paintAngleGroup"><legend>Ausrichtung</legend><label>Winkel<span class="picker-unit"><input id="paintAngle" ${MKWFields.arithmeticAttributes} data-arithmetic-live required min="-360" max="360" aria-label="Verlaufswinkel"><span>°</span></span></label></fieldset><fieldset class="picker-precision-group" id="paintSpacingGroup"><legend>Muster</legend><label>Abstand<span class="picker-unit"><input id="paintSpacing" ${MKWFields.arithmeticAttributes} data-arithmetic-live required min="5" max="100" aria-label="Abstand der Wiederholung"><span>%</span></span></label></fieldset></div><div id="paintGradientTrack" role="group" aria-label="Verlaufsfarbwerte"><div id="paintGradientBar"></div><div id="paintGradientHandles"></div></div><fieldset class="picker-precision-group" id="paintStopOptions"><legend>Aktiver Farbpunkt</legend><div class="picker-stop-options"><label>Position<span class="picker-unit"><input id="paintStopPosition" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="0" max="100" step=".1" aria-label="Position des Farbwertes"><span>%</span></span></label><label>Mitte<span class="picker-unit"><input id="paintMidPosition" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="5" max="95" step="1" aria-label="Verlaufsmitte"><span>%</span></span></label><button id="paintDeleteStop" class="icon-button" title="Farbwert entfernen" aria-label="Farbwert entfernen">${studioIcon("trash")}</button></div></fieldset></div>
 <div id="paintColourArea"><div class="picker-colour-space"><div id="paintHue" role="slider" tabindex="0" aria-label="Farbton" aria-valuemin="0" aria-valuemax="359" aria-orientation="vertical"><span></span></div><div id="paintSV" role="group" tabindex="0" aria-describedby="paintSVHelp" aria-label="Sättigung und Helligkeit"><span></span></div><div class="picker-opacity"><span aria-hidden="true">100</span><input id="paintAlphaSlider" type="range" min="0" max="100" step="1" aria-label="Deckkraft – oben 100 Prozent, unten 0 Prozent" aria-orientation="vertical"><span aria-hidden="true">0</span></div></div>
 <span id="paintSVHelp" class="visually-hidden">Links und rechts ändern die Sättigung, oben und unten die Helligkeit.</span><div class="picker-colour-values"><label>HEX<input id="paintHex" type="text" maxlength="7" pattern="#?[0-9a-fA-F]{6}" title="Bitte sechs Farbzeichen eingeben, zum Beispiel #3B7A71." spellcheck="false" aria-label="HEX-Farbwert"></label><label>Deckkraft<span class="picker-unit"><input id="paintAlpha" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="0" max="100" aria-label="Deckkraft"><span>%</span></span></label></div></div>
 <div id="paintImagePanel"><div id="paintImagePreview"></div><button id="paintPlaceImage" class="primary">Bild auswählen / ersetzen</button></div><p id="paintMessage" role="status"></p>`;
  const tabs = document.createElement("div");
  tabs.id = "paintPickerTabs";
  tabs.className = "picker-segments";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Farbauswahl");
  const labels = {
    suggest: "Vorschläge",
    custom: "Eigene Farbe",
    gradient: "Verlauf",
  };
  for (const [key, label] of Object.entries(labels)) {
    const tab = document.createElement("button"),
      panel = document.createElement("section");
    tab.type = "button";
    tab.id = `paintTab-${key}`;
    tab.dataset.paintView = key;
    tab.textContent = label;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `paintView-${key}`);
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
    tab.onclick = () => studioPickerView(key, true);
    panel.id = `paintView-${key}`;
    panel.dataset.paintViewPanel = key;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    // A single visible pane stays reachable even in an empty project.
    panel.tabIndex = 0;
    panel.hidden = true;
    tabs.append(tab);
    el.insertBefore(panel, el.querySelector("#paintMessage"));
  }
  tabs.onkeydown = (event) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const options = [...tabs.querySelectorAll("button:not([hidden])")];
    const index = options.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? options.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + options.length) %
            options.length;
    studioPickerView(options[next].dataset.paintView, true);
  };
  el.insertBefore(tabs, el.querySelector("#paintView-suggest"));
  const gradientView = el.querySelector("#paintView-gradient"),
    customView = el.querySelector("#paintView-custom");
  const gradientPanel = el.querySelector("#paintGradientPanel");
  gradientView.append(gradientPanel);
  customView.append(
    el.querySelector("#paintImagePanel"),
    el.querySelector("#paintColourArea"),
  );
  const intro = document.createElement("div");
  intro.id = "paintGradientIntro";
  intro.innerHTML = `<p>Verläufe verbinden mehrere Farben. Du kannst danach jeden Farbpunkt einzeln ändern.</p><button type="button" class="primary">Verlauf hinzufügen</button>`;
  intro.querySelector("button").onclick = () => {
    const mode = $("#paintMode");
    mode.value = "gradient";
    mode.onchange();
    $("#paintGradientHandles [aria-pressed=true]")?.focus({
      preventScroll: true,
    });
  };
  const stopActions = document.createElement("div"),
    gradientColour = document.createElement("div");
  stopActions.id = "paintStopActions";
  stopActions.className = "picker-segments";
  stopActions.setAttribute("role", "group");
  stopActions.setAttribute("aria-label", "Farbe des aktiven Verlaufspunkts");
  stopActions.innerHTML = `<button type="button" data-stop-view="suggest" aria-controls="paintGradientColour">Farbvorschläge</button><button type="button" data-stop-view="custom" aria-controls="paintGradientColour">Eigene Farbe</button>`;
  for (const button of stopActions.querySelectorAll("button"))
    button.onclick = () => {
      studioPicker.pointColour = button.dataset.stopView;
      studioPickerView();
      studioPositionPicker();
    };
  gradientColour.id = "paintGradientColour";
  gradientView.prepend(intro);
  const gradientTrack = el.querySelector("#paintGradientTrack");
  gradientTrack.after(stopActions, gradientColour);
  const precision = document.createElement("details");
  precision.id = "paintGradientDetails";
  precision.innerHTML = "<summary>Verlauf fein einstellen</summary>";
  precision.append(
    el.querySelector(".picker-gradient-geometry"),
    el.querySelector("#paintStopOptions"),
  );
  gradientColour.after(precision);
  const familyButton = document.createElement("button");
  familyButton.id = "paintFamilyText";
  familyButton.type = "button";
  familyButton.innerHTML =
    "<span>Familienkonzert</span><small>Bunte Buchstaben mit Kontur</small>";
  el.append(familyButton);
  familyButton.onclick = () => {
    const state = studioPicker;
    if (!state) return;
    if (state.adapter) {
      if (!state.adapter.onFamily || !state.adapter.isCurrent()) return;
      state.adapter.onFamily(studioFamilyState(state) !== true);
    } else if (
      state.object.type === "text" &&
      state.object.campaignRole !== "copyright"
    ) {
      const enabled = studioFamilyState(state) !== true;
      if (!MKWTypography.familyText(state.object, enabled)) {
        checkpoint();
        MKWText.changeCharacters(state.object, null, { family: enabled });
        changed(false);
      }
    }
    studioRenderPicker();
  };
  const outline = document.createElement("fieldset");
  outline.id = "paintFamilyOutline";
  outline.hidden = true;
  outline.innerHTML = `<legend>Buchstabenkontur</legend>
    <label>Farbe <input id="paintFamilyOutlineColour" type="color"></label>
    <label>Stärke (px) <input id="paintFamilyOutlineWidth" type="number" min="0" max="${MKWFamily.maxOutlineWidth}" step="any" inputmode="decimal"></label>
    <small>0 = ohne Kontur</small>`;
  el.append(outline);
  const colourField = outline.querySelector("#paintFamilyOutlineColour");
  const widthField = outline.querySelector("#paintFamilyOutlineWidth");
  colourField.onchange = () => {
    if (MKWFamily.validOutlineColour(colourField.value))
      studioSetFamilyOutline("familyOutlineColour", colourField.value);
  };
  widthField.onchange = () => {
    if (MKWFamily.validOutlineWidth(widthField.valueAsNumber))
      studioSetFamilyOutline("familyOutlineWidth", widthField.valueAsNumber);
    else studioSyncFamilyOutline();
  };
  const samplers = document.createElement("div");
  samplers.className = "picker-samplers";
  samplers.setAttribute("role", "group");
  samplers.setAttribute("aria-label", "Pipette");
  for (const [source, label] of [
    ["artwork", "Pipette im Studio"],
    ["screen", "Bildschirm-Pipette"],
  ]) {
    const button = document.createElement("button");
    button.id =
      source === "screen" ? "paintScreenSample" : "paintArtworkSample";
    button.type = "button";
    button.innerHTML = studioIcon("pipette") + `<span>${label}</span>`;
    if (source === "artwork") button.setAttribute("aria-pressed", "false");
    button.onclick = () => studioPickerSample(source, button);
    samplers.append(button);
  }
  el.insertBefore(samplers, el.querySelector("#paintMessage"));
  const rowPalette = MKWRowPaletteUI.bind(el);
  rowPalette.box._resetPalette = rowPalette.reset;
  rowPalette.box._syncPalette = rowPalette.sync;
  document.body.append(el);
  el.addEventListener("mkw-field-feedback", studioPositionPicker);
  studioBindMeshPicker();
  stopActions.before(
    el.querySelector("#paintMeshHelp"),
    el.querySelector("#paintMeshPreview"),
  );
  $("#paintClose").onclick = () => studioClosePicker();
  el.querySelectorAll("[data-picker-channel]").forEach((button) => {
    button.onclick = () => {
      if (!studioPicker || studioPicker.adapter) return;
      const { object, anchor } = studioPicker;
      studioOpenPicker(object, button.dataset.pickerChannel, anchor);
      button.focus({ preventScroll: true });
    };
  });
  $("#paintMode").onchange = () =>
    studioPickerAction(() => {
      const mode = $("#paintMode").value,
        value = studioPicker.value;
      const previous = value.kind;
      studioPicker.view = mode === "gradient" ? "gradient" : "custom";
      value.enabled = true;
      value.kind = mode === "gradient" ? "linear" : mode;
      value.mesh = null;
      if (
        mode === "gradient" &&
        !studioIsGradient(previous) &&
        value.stops?.length
      ) {
        value.stops[0].colour = value.colour;
        value.stops[0].alpha = value.alpha;
      }
      if (mode === "gradient" && !value.stops?.length)
        value.stops = studioPaintStops(
          null,
          value.colour,
          "#ffffff",
          value.alpha,
          1,
        );
      studioPicker.stop = 0;
      studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
    });
  $("#paintEnabled").onclick = () =>
    studioPickerAction(() => {
      studioPicker.value.enabled = !studioPicker.value.enabled;
      const o = studioPicker.object;
      if (
        studioPicker.channel === "stroke" &&
        studioPicker.value.enabled &&
        !o.strokeWidth
      )
        o.strokeWidth = 3;
    });
  $("#paintHex").oninput = (event) => {
    const value = event.target.value.trim(),
      hex = value.startsWith("#") ? value : "#" + value;
    if (/^#[0-9a-f]{6}$/i.test(hex)) {
      studioPickerBegin();
      studioPicker.hsv = studioRGBToHSV(hex);
      studioPickerSetColour(hex.toLowerCase());
    }
  };
  for (const id of ["paintAlpha", "paintAlphaSlider"])
    $("#" + id).oninput = (event) => {
      if (
        event.target.id === "paintAlpha" &&
        (MKWFields.arithmeticDraft(event.target) ||
          !MKWFields.validate(event.target, true))
      )
        return;
      const n =
        event.target.type === "range"
          ? Number(event.target.value)
          : MKWFields.number(event.target);
      if (!Number.isFinite(n) || n < 0 || n > 100) return;
      studioPickerBegin();
      studioPickerColour().alpha =
        (event.target.id === "paintAlphaSlider" ? 100 - n : n) / 100;
      if (
        studioIsGradient(studioPicker.value.kind) &&
        !studioMeshGradient(studioPicker.value.kind)
      )
        studioPicker.value.alpha = studioPicker.value.stops[0].alpha;
      studioPickerApply();
      studioRenderPicker(false);
    };
  for (const id of [
    "paintHex",
    "paintAlpha",
    "paintAlphaSlider",
    "paintAngle",
    "paintCentreX",
    "paintCentreY",
    "paintSpacing",
    "paintStopPosition",
    "paintMidPosition",
  ]) {
    const input = $("#" + id);
    input.addEventListener("focus", () => {
      if (studioPicker) studioPicker.editing = false;
    });
    input.addEventListener("change", () => {
      if (studioPicker) studioPicker.editing = false;
    });
  }
  $("#paintAngle").oninput = (event) => {
    if (
      MKWFields.arithmeticDraft(event.target) ||
      !MKWFields.validate(event.target, true)
    )
      return;
    const n = MKWFields.number(event.target);
    if (!Number.isFinite(n) || Math.abs(n) > 360) return;
    studioPickerBegin();
    studioPicker.value.angle = n;
    const o = studioPicker.object;
    if (o.type === "gradient" && studioPicker.value.kind === "linear") {
      delete studioPicker.value.centre;
      delete o.gradientStart;
      delete o.gradientEnd;
    }
    studioPickerApply();
  };
  for (const [id, axis] of [
    ["paintCentreX", "x"],
    ["paintCentreY", "y"],
    ["paintSpacing", null],
  ]) {
    $("#" + id).oninput = (event) => {
      if (
        MKWFields.arithmeticDraft(event.target) ||
        !MKWFields.validate(event.target, true)
      )
        return;
      const ratio = MKWFields.number(event.target) / 100;
      if (!Number.isFinite(ratio) || ratio < (axis ? 0 : 0.05) || ratio > 1)
        return;
      studioPickerBegin();
      const value = studioPicker.value;
      if (axis) {
        value.centre = { x: 0.5, y: 0.5, ...value.centre, [axis]: ratio };
      } else value.spacing = ratio;
      studioPickerApply();
      studioRenderPicker(false);
    };
  }
  el.querySelectorAll("[data-gradient-kind]").forEach(
    (button) =>
      (button.onclick = () => {
        const { value } = studioPicker,
          kind = button.dataset.gradientKind;
        if (kind === value.kind) return;
        studioPickerAction(() => {
          const stops = value.stops;
          value.kind = kind;
          value.mesh =
            kind === "pointMesh"
              ? studioPointMeshCreate(stops)
              : kind === "gridMesh"
                ? studioGridMeshCreate(stops)
                : null;
          studioPicker.stop = 0;
          studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
        });
      }),
  );
  $("#paintStopPosition").oninput = (event) => {
    if (
      MKWFields.arithmeticDraft(event.target) ||
      !MKWFields.validate(event.target, true)
    )
      return;
    const value = MKWFields.number(event.target) / 100;
    if (!Number.isFinite(value)) return;
    studioPickerBegin();
    studioMoveStop(value);
    studioPickerApply();
    studioRenderPicker(false);
  };
  $("#paintMidPosition").oninput = (event) => {
    if (
      MKWFields.arithmeticDraft(event.target) ||
      !MKWFields.validate(event.target, true)
    )
      return;
    const n = MKWFields.number(event.target);
    if (!Number.isFinite(n) || n < 5 || n > 95) return;
    studioPickerBegin();
    studioPickerColour().mid = n / 100;
    studioPickerApply();
    studioRenderPicker(false);
  };
  $("#paintDeleteStop").onclick = studioDeleteStop;
  $("#paintGradientBar").onpointerdown = (event) => {
    event.preventDefault();
    const r = event.currentTarget.getBoundingClientRect(),
      at = studioPaintClamp((event.clientX - r.left) / r.width),
      stops = studioPicker.value.stops;
    if (stops.length >= 16) return;
    if (stops.some((s) => Math.abs(s.at - at) < 0.005)) return;
    studioPickerAction(() => {
      const stop = studioSampleStops(stops, at);
      stops.push(stop);
      stops.sort((a, b) => a.at - b.at);
      studioPicker.stop = stops.indexOf(stop);
      studioPicker.hsv = studioRGBToHSV(stop.colour);
    });
  };
  $("#paintAlphaSlider").onkeydown = (event) => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const input = event.currentTarget;
    input.value =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? 100
          : Math.max(
              0,
              Math.min(
                100,
                +input.value +
                  (event.key === "ArrowUp" ? -1 : 1) *
                    (event.shiftKey ? 10 : 1),
              ),
            );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  $("#paintPlaceImage").onclick = studioPickerImport;
  studioBindPickerPad($("#paintHue"), (x, y) => {
    studioPicker.hsv.h = studioPaintClamp(y) * 359;
    studioPickerSetColour(studioHSVToHex(studioPicker.hsv));
  });
  studioBindPickerPad($("#paintSV"), (x, y) => {
    studioPicker.hsv.s = studioPaintClamp(x);
    studioPicker.hsv.v = 1 - studioPaintClamp(y);
    studioPickerSetColour(studioHSVToHex(studioPicker.hsv));
  });
  $("#paintHue").onkeydown = (event) => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    studioPickerAction(() => {
      studioPicker.hsv.h =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? 359
            : studioPaintClamp(
                studioPicker.hsv.h +
                  (event.key === "ArrowDown" ? 1 : -1) *
                    (event.shiftKey ? 10 : 1),
                0,
                359,
              );
      studioPickerColour().colour = studioHSVToHex(studioPicker.hsv);
      studioPicker.value.colour = studioIsGradient(studioPicker.value.kind)
        ? studioPicker.value.stops[0].colour
        : studioPickerColour().colour;
    });
  };
  $("#paintSV").onkeydown = (event) => {
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    studioPickerAction(() => {
      const h = studioPicker.hsv,
        d = event.shiftKey ? 0.1 : 0.01;
      if (event.key === "ArrowRight") h.s = studioPaintClamp(h.s + d);
      if (event.key === "ArrowLeft") h.s = studioPaintClamp(h.s - d);
      if (event.key === "ArrowUp") h.v = studioPaintClamp(h.v + d);
      if (event.key === "ArrowDown") h.v = studioPaintClamp(h.v - d);
      studioPickerColour().colour = studioHSVToHex(h);
      studioPicker.value.colour = studioIsGradient(studioPicker.value.kind)
        ? studioPicker.value.stops[0].colour
        : studioPickerColour().colour;
    });
  };
  el.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      studioClosePicker();
    }
    if (event.key === "Tab") {
      const list = [
          ...el.querySelectorAll('button,input,select,[tabindex="0"]'),
        ].filter((n) => !n.disabled && n.getClientRects().length),
        first = list[0],
        last = list.at(-1);
      if (event.shiftKey && event.target === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
}
function studioBindPickerPad(el, update) {
  el.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    el.focus();
    studioPicker.editing = false;
    studioPickerBegin();
    const rect = el.getBoundingClientRect(),
      state = studioPicker;
    let pending = null,
      frame = 0;
    const flush = () => {
      frame = 0;
      if (!pending || studioPicker !== state) return;
      const point = pending;
      pending = null;
      update(
        (point.x - rect.left) / rect.width,
        (point.y - rect.top) / rect.height,
      );
    };
    const move = (e) => {
      pending = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(flush);
    };
    el.setPointerCapture(event.pointerId);
    pending = { x: event.clientX, y: event.clientY };
    flush();
    const finish = () => {
      if (frame) cancelAnimationFrame(frame);
      flush();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", finish);
      el.removeEventListener("pointercancel", finish);
      if (studioPicker === state) state.editing = false;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", finish);
    el.addEventListener("pointercancel", finish);
  };
}
function studioMoveStop(at) {
  const state = studioPicker,
    stops = state.value.stops,
    i = state.stop;
  stops[i].at = studioPaintClamp(
    at,
    i ? stops[i - 1].at + 0.001 : 0,
    i < stops.length - 1 ? stops[i + 1].at - 0.001 : 1,
  );
}
function studioDeleteStop() {
  if (studioPicker.value.stops.length <= 2) return;
  studioPickerAction(() => {
    studioPicker.value.stops.splice(studioPicker.stop, 1);
    studioPicker.stop = Math.max(0, studioPicker.stop - 1);
    studioPicker.value.colour = studioPicker.value.stops[0].colour;
    studioPicker.value.alpha = studioPicker.value.stops[0].alpha;
    studioPicker.hsv = studioRGBToHSV(studioPickerColour().colour);
  });
}
function studioFamilyState(state) {
  if (state.adapter) return state.adapter.familyState?.() ?? false;
  if (state.object.type !== "text") return false;
  const scoped = MKWTypography.familyState(state.object);
  if (scoped !== null) return scoped;
  const o = p.campaign ? MKWCampaignUI.decorate(state.object) : state.object,
    values = MKWText.segments(o).map((run) => !!(run.family ?? o.family));
  return values.length && values.every(Boolean)
    ? true
    : values.some(Boolean)
      ? "mixed"
      : !!o.family;
}
function studioFamilyOutlineTarget(state) {
  if (!state || (state.adapter && !state.adapter.isCurrent())) return null;
  const o = state.adapter ? state.adapter.familyTarget : state.object;
  return o?.type === "text" &&
    p.carousel?.objects.includes(o) &&
    o.campaignRole !== "copyright" &&
    !carouselObjectLocked(o)
    ? o
    : null;
}
function studioSyncFamilyOutline() {
  const o = studioFamilyOutlineTarget(studioPicker),
    fieldset = $("#paintFamilyOutline");
  fieldset.hidden = !o || studioFamilyState(studioPicker) === false;
  if (!o) return;
  const { colour, width } = MKWFamily.textOutline(o);
  $("#paintFamilyOutlineColour").value = colour;
  $("#paintFamilyOutlineWidth").value = width;
}
function studioSetFamilyOutline(key, value) {
  const o = studioFamilyOutlineTarget(studioPicker);
  if (!o || studioFamilyState(studioPicker) === false) return;
  const old = MKWFamily.textOutline(o);
  if ((key === "familyOutlineWidth" ? old.width : old.colour) === value) return;
  checkpoint();
  o[key] = value;
  changed(false);
  if (carouselUI.editing?.id === o.id)
    carouselSyncInlineOutline(carouselUI.editing.el, o);
  studioSyncFamilyOutline();
}
function studioRenderPicker(refreshHandles = true) {
  const state = studioPicker;
  if (!state) return;
  const value = state.value,
    gradient = studioIsGradient(value.kind),
    colour = studioPickerColour(),
    vector =
      carouselIsVector(state.object) || state.object === carouselVectorColours;
  $("#paintChannels").hidden = !!state.adapter || !vector;
  document
    .querySelectorAll("[data-picker-channel]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.pickerChannel === state.channel),
      ),
    );
  $("#paintPickerTitle").textContent =
    state.adapter?.label || (state.channel === "stroke" ? "Kontur" : "Fläche");
  $("#studioPaintPicker").classList.toggle("is-opaque-colour", !!state.adapter);
  $("#paintFamilyText").hidden = state.adapter
    ? !state.adapter.onFamily
    : state.object.type !== "text" || state.object.campaignRole === "copyright";
  const family = studioFamilyState(state),
    familyButton = $("#paintFamilyText");
  familyButton.setAttribute("aria-pressed", String(family));
  studioSyncFamilyOutline();
  familyButton.querySelector("small").textContent =
    family === "mixed"
      ? "Teilweise aktiv · alle aktivieren"
      : family
        ? "Aktiv · erneut klicken zum Ausschalten"
        : "Inaktiv · bunte Buchstaben mit Kontur";
  $("#paintMode").disabled = !!state.adapter;
  $("#paintMode").value = gradient ? "gradient" : value.kind;
  $("#paintMode").querySelector("[value=gradient]").disabled =
    !vector && state.object.type !== "gradient";
  $("#paintMode").querySelector("[value=image]").disabled =
    !vector && !["gradient", "angle"].includes(state.object.type);
  $("#paintEnabled").hidden = !vector;
  $("#paintEnabled").setAttribute("aria-pressed", String(value.enabled));
  $("#paintEnabled").innerHTML = studioIcon(
    value.enabled ? "visible" : "hidden",
  );
  $("#paintColourArea").hidden = false;
  const palette = $("#paintRowPalette");
  palette.hidden = value.kind === "image" || !!state.owner || !p.carousel;
  if (refreshHandles) palette._syncPalette();
  $("#paintScreenSample").hidden =
    value.kind === "image" || typeof window.EyeDropper !== "function";
  $("#paintArtworkSample").hidden =
    value.kind === "image" ||
    !!state.owner ||
    (!state.sampling && !$("#carouselCanvas")?.getClientRects().length);
  $("#studioPaintPicker").classList.toggle("is-image", value.kind === "image");
  $("#paintGradientPanel").hidden = !gradient;
  $("#paintGradientIntro").hidden = gradient;
  $("#paintStopActions").hidden = !gradient;
  $("#paintStopActions [data-stop-view=suggest]").hidden = palette.hidden;
  const context = $("#paintPointContext"),
    point = studioMeshGradient(value.kind)
      ? value.kind === "gridMesh"
        ? "Rasterpunkt"
        : "Farbpunkt"
      : "Farbwert";
  context.hidden = !gradient;
  context.textContent = gradient ? `${point} ${state.stop + 1}` : "";
  $("#studioPaintPicker .picker-samplers").hidden =
    $("#paintScreenSample").hidden && $("#paintArtworkSample").hidden;
  const customLabel =
    value.kind === "image" ? "Bild & Deckkraft" : "Eigene Farbe";
  if ($("#paintTab-custom").textContent !== customLabel)
    $("#paintTab-custom").textContent = customLabel;
  studioPickerView();
  $("#paintImagePanel").hidden = value.kind !== "image";
  $("#paintHue").style.setProperty("--hue-y", (state.hsv.h / 359) * 100 + "%");
  $("#paintHue").setAttribute("aria-valuenow", String(Math.round(state.hsv.h)));
  $("#paintSV").style.setProperty(
    "--picker-hue",
    `hsl(${state.hsv.h} 100% 50%)`,
  );
  $("#paintSV").style.setProperty("--sat", state.hsv.s * 100 + "%");
  $("#paintSV").style.setProperty("--val", (1 - state.hsv.v) * 100 + "%");
  $("#paintSV").setAttribute(
    "aria-label",
    `Sättigung ${Math.round(state.hsv.s * 100)} Prozent, Helligkeit ${Math.round(state.hsv.v * 100)} Prozent`,
  );
  if (document.activeElement !== $("#paintHex"))
    $("#paintHex").value = colour.colour.toUpperCase();
  $("#paintPreview").style.background = studioPaintSwatch({
    kind: "solid",
    enabled: true,
    colour: colour.colour,
    alpha: colour.alpha,
  });
  const transparency = Math.round((1 - colour.alpha) * 100);
  if (document.activeElement !== $("#paintAlpha"))
    $("#paintAlpha").value = 100 - transparency;
  $("#paintAlphaSlider").setAttribute(
    "aria-orientation",
    value.kind === "image" ? "horizontal" : "vertical",
  );
  $("#paintAlphaSlider").setAttribute(
    "aria-valuetext",
    `${100 - transparency} Prozent Deckkraft`,
  );
  $("#paintAlphaSlider").setAttribute(
    "aria-label",
    value.kind === "image"
      ? "Deckkraft · links 100 Prozent, rechts 0 Prozent"
      : "Deckkraft – oben 100 Prozent, unten 0 Prozent",
  );
  $("#paintAlphaSlider").value = transparency;
  $("#paintAlphaSlider").style.setProperty("--alpha-colour", colour.colour);
  const hasCentre = studioCentredGradient(value.kind);
  const hasAngle = value.kind === "linear" || value.kind === "angular";
  const hasSpacing = studioTiledGradient(value.kind);
  $("#paintCentreGroup").hidden = !hasCentre;
  $("#paintAngleGroup").hidden = !hasAngle;
  $("#paintSpacingGroup").hidden = !hasSpacing;
  for (const [id, visible, number] of [
    ["paintAngle", hasAngle, value.angle],
    ["paintCentreX", hasCentre, (value.centre?.x ?? 0.5) * 100],
    ["paintCentreY", hasCentre, (value.centre?.y ?? 0.5) * 100],
    ["paintSpacing", hasSpacing, (value.spacing ?? 0.25) * 100],
  ]) {
    const input = $("#" + id);
    if (visible && document.activeElement !== input)
      input.value = Math.round(number * 100) / 100;
  }
  MKWFields.notice(
    $("#paintMessage"),
    vector &&
      state.channel === "fill" &&
      state.object.type === "path" &&
      !state.object.closed
      ? "Für eine sichtbare Füllung den Pfad zuerst schliessen."
      : "",
  );
  const mesh = studioMeshGradient(value.kind);
  $("#paintGradientTrack").hidden = mesh;
  $("#paintStopOptions").hidden = mesh;
  $("#paintGradientDetails").hidden = mesh;
  $("#paintMeshHelp").hidden = !mesh;
  $("#paintMeshPreview").hidden = !mesh;
  $("#paintMeshPanel").hidden = !mesh;
  if (gradient) elGradientKind();
  if (mesh) studioRenderMeshPicker();
  if (gradient && !mesh) {
    $("#paintGradientBar").style.background = studioPaintCSS({
      ...value,
      kind: "linear",
      enabled: true,
    });
    const stop = value.stops[state.stop];
    if (document.activeElement !== $("#paintStopPosition"))
      $("#paintStopPosition").value = Math.round(stop.at * 1000) / 10;
    if (document.activeElement !== $("#paintMidPosition"))
      $("#paintMidPosition").value = Math.round((stop.mid ?? 0.5) * 100);
    $("#paintMidPosition").disabled = state.stop === value.stops.length - 1;
    $("#paintDeleteStop").disabled = value.stops.length <= 2;
    if (refreshHandles) studioRenderGradientHandles();
    else studioUpdateGradientHandles();
  }
  if (value.kind === "image") {
    const im = p.images.find((im) => im.id === value.imageId);
    studioPaintBackground(
      $("#paintImagePreview"),
      { ...value, enabled: true },
      "contain",
    );
    $("#paintImagePreview").textContent = im ? "" : "Noch kein Bild gewählt";
    $("#paintPlaceImage").disabled = !!state.object.locked;
  }
  MKWFields.refresh($("#studioPaintPicker"));
  studioPositionPicker();
  function elGradientKind() {
    document
      .querySelectorAll("#studioPaintPicker [data-gradient-kind]")
      .forEach((b) => {
        const kind = b.dataset.gradientKind;
        b.setAttribute("aria-pressed", String(kind === value.kind));
        if (studioTiledGradient(kind)) b.hidden = kind !== value.kind;
      });
  }
}
function studioUpdateGradientHandles() {
  const state = studioPicker;
  if (!state) return;
  const stops = state.value.stops;
  document.querySelectorAll("[data-picker-stop]").forEach((button) => {
    const i = +button.dataset.pickerStop,
      s = stops[i];
    if (!s) return;
    button.style.left = s.at * 100 + "%";
    button.style.background = studioPaintSwatch({
      ...s,
      kind: "solid",
      enabled: true,
    });
    button.setAttribute("aria-pressed", String(i === state.stop));
    button.setAttribute(
      "aria-label",
      `Farbwert ${i + 1}, Position ${Math.round(s.at * 100)} Prozent`,
    );
  });
  document.querySelectorAll("[data-picker-mid]").forEach((button) => {
    const i = +button.dataset.pickerMid,
      s = stops[i];
    if (stops[i + 1]) {
      button.style.left =
        (s.at + (stops[i + 1].at - s.at) * (s.mid ?? 0.5)) * 100 + "%";
      button.setAttribute(
        "aria-valuenow",
        String(Math.round((s.mid ?? 0.5) * 100)),
      );
    }
  });
}
function studioRenderGradientHandles() {
  const root = $("#paintGradientHandles"),
    state = studioPicker;
  root.innerHTML = "";
  state.value.stops.forEach((stop, i) => {
    const button = document.createElement("button");
    button.dataset.pickerStop = i;
    button.className = "picker-stop";
    button.setAttribute("aria-label", `Farbwert ${i + 1}`);
    button.onpointerdown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.stop = i;
      state.hsv = studioRGBToHSV(stop.colour);
      state.editing = false;
      button.focus();
      studioRenderPicker(false);
      const start = event.clientX,
        r = $("#paintGradientBar").getBoundingClientRect();
      let begun = false;
      button.setPointerCapture(event.pointerId);
      const move = (e) => {
          if (!begun && Math.abs(e.clientX - start) < 2) return;
          if (!begun) {
            studioPickerBegin();
            begun = true;
          }
          studioMoveStop((e.clientX - r.left) / r.width);
          studioPickerApply();
          studioRenderPicker(false);
        },
        finish = () => {
          button.removeEventListener("pointermove", move);
          button.removeEventListener("pointerup", finish);
          button.removeEventListener("pointercancel", finish);
          state.editing = false;
        };
      button.addEventListener("pointermove", move);
      button.addEventListener("pointerup", finish);
      button.addEventListener("pointercancel", finish);
    };
    button.onfocus = () => {
      state.stop = i;
      state.hsv = studioRGBToHSV(stop.colour);
      studioRenderPicker(false);
    };
    button.onkeydown = (event) => {
      if (["Delete", "Backspace"].includes(event.key)) {
        event.preventDefault();
        state.stop = i;
        studioDeleteStop();
      }
      if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        state.stop = i;
        studioPickerAction(() =>
          studioMoveStop(
            stop.at +
              (event.key === "ArrowRight" ? 1 : -1) *
                (event.shiftKey ? 0.1 : 0.01),
          ),
        );
      }
      if (["Enter", " "].includes(event.key)) {
        event.preventDefault();
        state.stop = i;
        state.hsv = studioRGBToHSV(stop.colour);
        state.pointColour = "custom";
        studioRenderPicker(false);
        $("#paintHex").focus();
      }
    };
    root.append(button);
    if (i === state.value.stops.length - 1) return;
    const mid = document.createElement("button");
    mid.dataset.pickerMid = i;
    mid.className = "picker-mid";
    mid.setAttribute("role", "slider");
    mid.setAttribute(
      "aria-label",
      `Verlaufsmitte zwischen Farbwert ${i + 1} und ${i + 2}`,
    );
    mid.setAttribute("aria-valuemin", "5");
    mid.setAttribute("aria-valuemax", "95");
    mid.onpointerdown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.stop = i;
      state.hsv = studioRGBToHSV(stop.colour);
      state.editing = false;
      studioPickerBegin();
      mid.setPointerCapture(event.pointerId);
      const r = $("#paintGradientBar").getBoundingClientRect(),
        move = (e) => {
          const at = studioPaintClamp((e.clientX - r.left) / r.width);
          stop.mid = studioPaintClamp(
            (at - stop.at) / (state.value.stops[i + 1].at - stop.at),
            0.05,
            0.95,
          );
          studioPickerApply();
          studioRenderPicker(false);
        },
        finish = () => {
          mid.removeEventListener("pointermove", move);
          mid.removeEventListener("pointerup", finish);
          mid.removeEventListener("pointercancel", finish);
          state.editing = false;
        };
      mid.addEventListener("pointermove", move);
      mid.addEventListener("pointerup", finish);
      mid.addEventListener("pointercancel", finish);
      studioRenderPicker(false);
    };
    mid.onkeydown = (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      state.stop = i;
      state.hsv = studioRGBToHSV(stop.colour);
      studioPickerAction(
        () =>
          (stop.mid = studioPaintClamp(
            (stop.mid ?? 0.5) + (event.key === "ArrowRight" ? 0.01 : -0.01),
            0.05,
            0.95,
          )),
      );
    };
    root.append(mid);
  });
  studioUpdateGradientHandles();
}
async function studioPickerImport() {
  const state = studioPicker,
    input = document.createElement("input");
  input.type = "file";
  input.accept = ".png,.jpg,.jpeg,.webp,.tif,.tiff,.svg";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file || !studioPicker || studioPicker !== state || busy) return;
    $("#paintPlaceImage").disabled = true;
    MKWFields.notice($("#paintMessage"), "Bild wird geladen …");
    const finishLoading = MKWUIControls.loading("#paintMessage");
    busy = true;
    try {
      if (file.size > 100 * 1024 * 1024)
        throw Error("Maximal 100 MB pro Bild.");
      const normalized = await (await api("/api/import", file)).json(),
        im = {
          ...normalized,
          id: uid(),
          name: file.name,
          original: normalized.data,
        };
      await image(im.data);
      if (studioPicker !== state || state.object.locked) return;
      state.editing = false;
      studioPickerBegin();
      p.images.push(im);
      state.value.imageId = im.id;
      state.value.enabled = true;
      state.value.kind = "image";
      if (state.channel === "fill") {
        state.object.scale = 1;
        state.object.panX = state.object.panY = 0;
      }
      studioPickerApply();
      state.editing = false;
      studioRenderPicker();
      carouselPanel();
      MKWFields.notice($("#paintMessage"), "Bild eingesetzt.");
    } catch (error) {
      MKWFields.notice($("#paintMessage"), error.message, true);
      studioPositionPicker();
    } finally {
      finishLoading();
      busy = false;
      if ($("#paintPlaceImage")) $("#paintPlaceImage").disabled = false;
    }
  };
  input.id = "paintImageFile";
  $("#paintImageFile")?.remove();
  input.hidden = true;
  document.body.append(input);
  input.click();
}
let studioPaintPositionFrame = 0;
document.addEventListener(
  "scroll",
  (event) => {
    if (
      !studioPicker?.anchor ||
      studioPaintPositionFrame ||
      !event.target.contains?.(studioPicker.anchor)
    )
      return;
    studioPaintPositionFrame = requestAnimationFrame(() => {
      studioPaintPositionFrame = 0;
      studioPositionPicker();
    });
  },
  { capture: true, passive: true },
);
window.addEventListener("resize", studioPositionPicker);
document.addEventListener(
  "pointerdown",
  (event) => {
    if (
      studioPicker &&
      !event.target.closest(
        '#studioPaintPicker,[data-paint-channel],.paint-wells,input[type="color"]',
      )
    )
      studioClosePicker(false);
  },
  true,
);

document.addEventListener(
  "close",
  (event) => {
    if (studioPicker?.owner === event.target) studioClosePicker(false);
  },
  true,
);
