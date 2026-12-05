"use strict";
// Designer model: see ARCHITECTURE.md for ownership and load order.
let carouselSelection = null,
  carouselZoom = 0.35,
  carouselDraw = 0;

const carouselActive = () => !!p.carousel;

async function carouselNewDocument(
  format,
  count,
  metadata,
  layout = "slides",
  order = [],
  groups = [],
) {
  const q = fresh(),
    { w, h, top, bottom, left, right } = format;
  q.fonts = [...p.fonts];
  Object.assign(q.meta, metadata);
  q.carousel = { ...format, n: count, bg: "#ffffff", objects: [] };
  const canvas = makeCanvas(1, 1),
    data = canvas.toDataURL();
  canvas.width = canvas.height = 0;
  const im = {
    id: uid(),
    name: "Designer",
    data,
    original: data,
    width: w,
    height: h,
  };
  q.images.push(im);
  for (let i = 0; i < count; i++) {
    const b = basicBoard(im, w, h, q.meta);
    b.carouselSlide = i;
    q.boards.push(b);
  }
  if (layout === "free") {
    q.carousel.layout = "free";
    const artboardGap = window.MKWPageManagementTest
      ? 120
      : MKWSpreadLayoutModel.defaultGap;
    const sequence = [
      ...new Set(
        order.filter((i) => Number.isInteger(i) && i >= 0 && i < count),
      ),
    ];
    for (let i = 0; i < count; i++) if (!sequence.includes(i)) sequence.push(i);
    q.carousel.artboards = sequence.map((_, i) => ({
      ...format,
      id: uid(),
      name: `Zeichenfläche ${i + 1}`,
      x: 0,
      y: i * (h + artboardGap),
      bg: q.carousel.bg,
    }));
    const boardBySource = new Map(
      sequence.map((source, i) => [source, q.carousel.artboards[i].id]),
    );
    q.carousel.pageGroups =
      groups.length > 0
        ? groups.map((group) => ({
            ...group,
            artboardIds: group.pages.map((source) => boardBySource.get(source)),
          }))
        : [
            {
              id: uid(),
              name: "Carousel 1",
              orientation: "horizontal",
              artboardIds: q.carousel.artboards.map((a) => a.id),
            },
          ];
    const artboardsById = new Map(
      q.carousel.artboards.map((artboard) => [artboard.id, artboard]),
    );
    let groupTop = 0;
    for (const group of q.carousel.pageGroups) {
      let offset = 0,
        groupHeight = 0;
      for (const id of group.artboardIds) {
        const artboard = artboardsById.get(id);
        artboard.x = group.orientation === "horizontal" ? offset : 0;
        artboard.y = groupTop + (group.orientation === "vertical" ? offset : 0);
        offset +=
          (group.orientation === "horizontal" ? artboard.w : artboard.h) +
          artboardGap;
        groupHeight = Math.max(groupHeight, artboard.h);
      }
      groupTop +=
        group.orientation === "horizontal" ? groupHeight + artboardGap : offset;
    }
  }
  const logo = await image("mkw-logo-bold-neg.svg"),
    lw = Math.min(600, w - left - right);
  q.carousel.objects.push({
    id: uid(),
    type: "logo",
    name: "MKW Logo",
    x: w - right - lw,
    y: top,
    w: lw,
    h: (lw * logo.height) / logo.width,
    source: "white",
    visible: true,
    locked: false,
    opacity: 1,
  });
  if (layout === "free" && !window.MKWPageManagementTest)
    q.carousel = MKWSpreadLayoutModel.plan(
      q.carousel,
      { type: "enable" },
      (o) => o,
      uid,
    );
  return q;
}

function carouselWarning(o) {
  const c = p.carousel;
  if (!carouselObjectVisible(o)) return "";
  if (o.pageFragment) {
    const a = c.artboards.find((a) => a.id === o.pageId);
    if (!MKWCarouselPolicy.intersects(a, carouselObjectBounds(o)))
      return "Seitenausschnitt liegt ausserhalb seiner Seite. Position prüfen oder Rückgängig verwenden.";
  }
  if (["image", "angle"].includes(o.type) && !MKWAnglePolicy.solid(o)) {
    if (!o.imageId || !p.images.some((im) => im.id === o.imageId))
      return "Bild im Rahmen fehlt. Bitte ein Bild auswählen.";
    if (!carouselPhotoCoversFrame(o))
      return "Bild füllt den Rahmen nicht vollständig. Bildausschnitt prüfen oder „Rahmen füllen“ wählen.";
    return "";
  }
  if (o.type !== "text" || !o.text.trim()) return "";
  const bounds = carouselObjectBounds(o),
    index = MKWCarouselPolicy.containing(c, bounds);
  if (index < 0)
    return MKWCarouselPolicy.isFree(c)
      ? "Text überschreitet eine Zeichenflächengrenze oder liegt ausserhalb."
      : "Text überschreitet eine Slide-Grenze.";
  const safe = MKWCarouselPolicy.safeRect(c, index);
  if (
    o.campaignRole !== "copyright" &&
    (bounds.x < safe.x ||
      bounds.x + bounds.w > safe.x + safe.w ||
      bounds.y < safe.y ||
      bounds.y + bounds.h > safe.y + safe.h)
  )
    return "Text liegt ausserhalb der empfohlenen Safezone.";
  if (
    carouselTextLayout(o).lines.some(
      (line) =>
        line.ink &&
        (line.x + line.ink.left + line.ink.overhangLeft < -1 ||
          line.x + line.ink.right - line.ink.overhangRight > o.w + 1),
    )
  )
    return "Text ragt mit seiner geraden Satzkante über den Textrahmen hinaus.";
  if (carouselTextHeight(o) > o.h + 1)
    return "Text passt nicht vollständig in den Textrahmen.";
  return carouselTextLayout(o).lines.some((line) => line.justification?.limited)
    ? MKWJustificationWarning
    : "";
}

function carouselGradientPoints(o) {
  const a = (o.rotation * Math.PI) / 180,
    dx = (Math.cos(a) * o.w) / 2,
    dy = (Math.sin(a) * o.h) / 2;
  return {
    start: o.gradientStart
      ? { x: o.gradientStart.x * o.w, y: o.gradientStart.y * o.h }
      : o.kind === "radial"
        ? { x: o.w / 2, y: o.h / 2 }
        : { x: o.w / 2 - dx, y: o.h / 2 - dy },
    end: o.gradientEnd
      ? { x: o.gradientEnd.x * o.w, y: o.gradientEnd.y * o.h }
      : { x: o.w / 2 + dx, y: o.h / 2 + dy },
  };
}

function validateCarousel(q) {
  if (!MKWCampaignModel.valid(q))
    throw Error("Ungültige Kampagnen-Verknüpfung.");
  const c = q.carousel;
  if (!c) return;
  const campaign = !!q.campaign;
  if (
    !MKWCarouselPolicy.validFormat(c, campaign) ||
    !MKWCarouselPolicy.validDocumentCount(c) ||
    !MKWSpreadLayoutModel.valid(c) ||
    !MKWCarouselPolicy.validBoards(c, campaign) ||
    !/^#[0-9a-f]{6}$/i.test(c.bg) ||
    !Array.isArray(c.objects) ||
    c.objects.length > 500 ||
    q.boards.length !== c.n
  )
    throw Error("Ungültiges Designer-Projekt.");
  for (const [i, b] of q.boards.entries())
    if (
      b.carouselSlide !== i ||
      b.w !== MKWCarouselPolicy.frame(c, i).w ||
      b.h !== MKWCarouselPolicy.frame(c, i).h
    )
      throw Error("Ungültige Designer-Slides.");
  carouselValidateFolders(c);
  const ids = new Set();
  for (const o of c.objects) {
    if (o.type === "angle") MKWAnglePolicy.validateFill(o);
    if (
      typeof o.id !== "string" ||
      ids.has(o.id) ||
      !["text", "image", "logo", "gradient", "angle", "path", "shape"].includes(
        o.type,
      ) ||
      !["x", "y", "w", "h", "opacity"].every((k) => Number.isFinite(o[k])) ||
      o.w <= 0 ||
      o.h <= 0 ||
      o.w > 100000 ||
      o.h > 100000 ||
      Math.abs(o.x) > 100000 ||
      Math.abs(o.y) > 100000 ||
      o.opacity < 0 ||
      o.opacity > 1
    )
      throw Error("Ungültige Designer-Ebene.");
    if (
      (o.pageId !== undefined &&
        (!MKWSpreadLayoutModel.active(c) ||
          !c.artboards.some((a) => a.id === o.pageId))) ||
      (o.pageFragment !== undefined &&
        (o.pageFragment !== true || !o.pageId)) ||
      (o.artboardScoped !== undefined &&
        (o.artboardScoped !== true || !o.pageId || !c.pageStructure))
    )
      throw Error("Ungültige Seitenzuordnung einer Ebene.");
    if (
      o.effectSeed !== undefined &&
      (!Number.isInteger(o.effectSeed) ||
        o.effectSeed < 0 ||
        o.effectSeed > 4294967295)
    )
      throw Error("Ungültiger Rauschwert.");
    ids.add(o.id);
    carouselValidateRefinements(o, c, q);
    if (o.type === "angle" && !MKWAnglePolicy.accepts(o.direction))
      throw Error("Ungültige Winkelrichtung.");
    studioValidatePaint(o);
    if (
      o.opticalAlign !== undefined &&
      (o.type !== "text" || typeof o.opticalAlign !== "boolean")
    )
      throw Error("Ungültiger optischer Randausgleich.");
    if (o.strokeImageId && !q.images.some((im) => im.id === o.strokeImageId))
      throw Error("Konturbild fehlt.");
    if (carouselIsVector(o)) carouselValidateVector(o);
    if (
      o.framePoints &&
      (!["image", "gradient"].includes(o.type) ||
        !Array.isArray(o.framePoints) ||
        o.framePoints.length < 3 ||
        o.framePoints.length > 8 ||
        o.framePoints.some(
          (point) =>
            !point ||
            !["x", "y"].every(
              (key) =>
                Number.isFinite(point[key]) &&
                point[key] >= 0 &&
                point[key] <= 1,
            ),
        ) ||
        (o.framePointSide &&
          !["left", "right", "top", "bottom"].includes(o.framePointSide)))
    )
      throw Error("Ungültige Rahmenpunkte.");
    if (
      o.framePointSlots &&
      (!o.framePoints ||
        !Array.isArray(o.framePointSlots) ||
        o.framePointSlots.length !== o.framePoints.length ||
        o.framePointSlots.some(
          (slot, index) =>
            !Number.isInteger(slot) ||
            slot < 0 ||
            slot > 7 ||
            (index > 0 && slot <= o.framePointSlots[index - 1]),
        ))
    )
      throw Error("Ungültige Rahmenpunkt-Auswahl.");
    if (
      o.type === "gradient" &&
      ["startAlpha", "endAlpha"].some(
        (key) =>
          o[key] !== undefined &&
          (!Number.isFinite(o[key]) || o[key] < 0 || o[key] > 1),
      )
    )
      throw Error("Ungültige Verlaufstransparenz.");
    if (
      o.textStyles &&
      (o.type !== "text" ||
        !Array.isArray(o.textStyles) ||
        o.textStyles.length > 10000 ||
        o.textStyles.some(
          (style) =>
            style &&
            ((style.opticalAlign !== undefined &&
              typeof style.opticalAlign !== "boolean") ||
              (style.align !== undefined &&
                !carouselValidTextAlign(style.align)) ||
              (style.size !== undefined &&
                (!Number.isFinite(style.size) ||
                  style.size < 1 ||
                  style.size > 1000)) ||
              (style.leading &&
                (!Array.isArray(style.leading) ||
                  style.leading.length > 10000 ||
                  style.leading.some(
                    (value) =>
                      value !== null &&
                      (!Number.isFinite(value) || value < 1 || value > 3000),
                  )))),
        ))
    )
      throw Error("Ungültige Absatzformatierung.");
    if (
      o.lineHeight !== undefined &&
      (!Number.isFinite(o.lineHeight) || o.lineHeight < 0.2 || o.lineHeight > 5)
    )
      throw Error("Ungültige Zeilenhöhe.");
    if (
      o.type === "text" &&
      (typeof o.text !== "string" ||
        !Number.isFinite(o.size) ||
        o.size < 1 ||
        o.size > 1000 ||
        (o.textAlign !== undefined && !carouselValidTextAlign(o.textAlign)) ||
        (o.textAnchor !== undefined &&
          !["top", "center", "bottom"].includes(o.textAnchor)))
    )
      throw Error("Ungültiger Designer-Text.");
    if (
      o.imageSourceId !== undefined &&
      (o.type !== "angle" ||
        typeof o.imageSourceId !== "string" ||
        o.imageSourceId === o.id ||
        o.imageSourceId.length > 4000)
    )
      throw Error("Ungültige Hintergrund-Verknüpfung.");
    if (o.imageId && !q.images.some((im) => im.id === o.imageId))
      throw Error("Designer-Bild fehlt.");
  }
}

const carouselUI = {
  tool: "select",
  ids: new Set(),
  editing: null,
  space: false,
  content: false,
  framePoints: false,
  textParagraph: 0,
  textLine: 0,
  guides: true,
  snap: true,
  drag: null,
  clipboard: [],
  layerDrag: null,
  folderDrag: null,
  propertyUndo: false,
  snapLines: [],
  slide: null,
  touches: new Map(),
  pinch: null,
};

const carouselToolNames = {
  select: "Auswählen & verschieben",
  content: "Bildausschnitt",
  text: "Text",
  image: "Bildrahmen",
  angle: "Bildwinkel",
  gradient: "Verlauf",
  path: "Pfad zeichnen",
  curve: "Kurven bearbeiten",
  shape: "Form zeichnen",
  builder: "Formkonstrukteur",
  hand: "Arbeitsfläche verschieben",
  zoom: "Zoom",
};

const carouselToolKeys = {
  v: "select",
  a: "content",
  t: "text",
  f: "image",
  g: "gradient",
  w: "angle",
  p: "path",
  r: "shape",
  m: "shape",
  l: "shape",
  b: "builder",
  c: "curve",
  h: "hand",
  z: "zoom",
};

function carouselIcon(name) {
  return studioIcon(name);
}

// UI-only row context. No document/history state is written by choosing a row.
function carouselRow(object = null) {
  const c = p.carousel;
  if (!c?.pageStructure || !c.n) return null;
  if (carouselUI.rowProject !== p.projectId) {
    carouselUI.rowPage = null;
    carouselUI.rowProject = p.projectId;
  }
  const owner =
    object &&
    (c.artboards.find((a) => a.id === object.pageId) ||
      MKWCarouselPolicy.sourcePage(c, carouselObjectBounds(object)));
  const page =
    owner ||
    (carouselUI.slide !== null && c.artboards[carouselUI.slide]) ||
    c.artboards.find((a) => a.id === carouselUI.rowPage) ||
    c.artboards[0];
  carouselUI.rowPage = page.id;
  const index = c.pageStructure.groups.findIndex((ids) =>
    ids.includes(page.id),
  );
  if (index < 0) return null;
  const ids = c.pageStructure.groups[index],
    frames = c.artboards.filter((a) => ids.includes(a.id));
  return {
    page,
    ids,
    frames,
    info: c.pageStructure.artboardInfo[index],
    bounds: MKWCarouselPolicy.contentFrame(c, {
      pageId: page.id,
      artboardScoped: true,
    }),
  };
}
function carouselRowObjects() {
  const row = carouselRow();
  if (!row) return p.carousel.objects;
  return p.carousel.objects.filter((o) =>
    row.ids.includes(
      (
        p.carousel.artboards.find((a) => a.id === o.pageId) ||
        MKWCarouselPolicy.sourcePage(p.carousel, carouselObjectBounds(o))
      )?.id,
    ),
  );
}
function carouselRowScope() {
  return MKWRowScope.scope(
    p.carousel,
    carouselRow()?.page.id,
    carouselObjectBounds,
  );
}
function carouselCanEditRowFolders() {
  const scope = carouselRowScope(),
    ids = new Set(scope.view.objects.map((o) => o.id));
  if (scope.ids && carouselSelected().some((o) => !ids.has(o.id))) {
    status(
      "Wähle für Ordner- und Ebenenaktionen nur Elemente der aktiven Reihe.",
    );
    return false;
  }
  if (!scope.shared.length) return true;
  status("Mache die geteilten Ordner zuerst für diese Reihe unabhängig.");
  return false;
}
function carouselIsolateRowFolders() {
  try {
    const next = MKWRowScope.isolate(
      p.carousel,
      carouselRow()?.page.id,
      carouselObjectBounds,
      uid,
    );
    if (next === p.carousel) return false;
    validateCarousel({ ...p, carousel: next });
    checkpoint();
    p.carousel = next;
    carouselUI.folder = null;
    changed();
    return true;
  } catch (e) {
    status(e, "error");
    return false;
  }
}
function carouselCopyOrigin(objects) {
  const object = objects.at(-1);
  if (!object || !p.carousel.pageStructure) return null;
  const row = carouselRow(object);
  return (
    row && {
      ...row.bounds,
      pageId: row.page.id,
      projectId: p.projectId,
      multipleRows: objects.some(
        (o) =>
          !row.ids.includes(
            (
              p.carousel.artboards.find((a) => a.id === o.pageId) ||
              MKWCarouselPolicy.sourcePage(p.carousel, carouselObjectBounds(o))
            )?.id,
          ),
      ),
      folders: Object.fromEntries(
        (p.carousel.folders || [])
          .filter((f) => objects.some((o) => o.folderId === f.id))
          .map((f) => [f.id, { visible: f.visible, locked: f.locked }]),
      ),
    }
  );
}

function carouselSelected() {
  const c = p.carousel;
  if (!c) return [];
  if (carouselSelection && !carouselUI.ids.has(carouselSelection))
    carouselUI.ids = new Set([carouselSelection]);
  return c.objects.filter((o) => carouselUI.ids.has(o.id));
}

function carouselSelect(ids) {
  carouselUI.folder = null;
  carouselUI.vectorExtension = null;
  carouselUI.vectorPoints = false;
  carouselUI.vectorNodes = new Set();
  carouselUI.vectorContour = 0;
  const same = carouselSelection === ids.at(-1);
  carouselUI.slide = null;
  for (const o of p.carousel.objects)
    if (ids.includes(o.id)) MKWTypography.clear(o);
  carouselUI.ids = new Set(ids);
  carouselSelection = ids.at(-1) || null;
  const last = p.carousel.objects.find((o) => o.id === carouselSelection);
  if (last) carouselRow(last);
  carouselUI.content = false;
  carouselUI.framePoints = false;
  if (!same) carouselUI.textParagraph = carouselUI.textLine = 0;
  carouselPanel();
  carouselRefresh();
}

function carouselTool(tool) {
  if (!carouselToolAvailable(tool)) return;
  if (carouselUI.drag?.shape) carouselUI.drag.cancel();
  if (carouselPathDraft) carouselFinishPath();
  carouselUI.vectorPoints =
    ["curve", "path"].includes(tool) && carouselSelected()[0]?.type === "path";
  carouselEndText();
  carouselUI.tool = tool === "content" ? "select" : tool;
  carouselUI.content = tool === "content";
  carouselUI.framePoints = false;
  if (
    ["curve", "path"].includes(tool) &&
    carouselSelected()[0]?.type === "shape"
  )
    carouselStartPointEditing(carouselSelected()[0]);
  carouselToolUI();
  carouselPanel();
  carouselRefresh();
}

function carouselObjectBounds(o) {
  return carouselGeometryBounds(o);
}
function carouselSetBoundsValue(o, key, value) {
  const bounds = carouselObjectBounds(o);
  if (key === "x" || key === "y") {
    o[key] += value - bounds[key];
    return;
  }
  const local = carouselLocalBounds(o),
    factor = Math.max(0.001, value) / local[key],
    before = carouselToWorld(o, { x: local.x, y: local.y });
  o[key] *= factor;
  const next = carouselToWorld(o, {
    x: local.x * (key === "w" ? factor : 1),
    y: local.y * (key === "h" ? factor : 1),
  });
  o.x += before.x - next.x;
  o.y += before.y - next.y;
}
function carouselBounds(objects) {
  if (!objects.length) return null;
  const bounds = objects.map(carouselObjectBounds),
    x = Math.min(...bounds.map((o) => o.x)),
    y = Math.min(...bounds.map((o) => o.y));
  return {
    x,
    y,
    w: Math.max(...bounds.map((o) => o.x + o.w)) - x,
    h: Math.max(...bounds.map((o) => o.y + o.h)) - y,
  };
}

function carouselDefault(type, rect = {}) {
  const c = p.carousel;
  const viewport = $("#carouselViewport"),
    canvasRect = carouselOrigin(),
    viewRect = viewport?.getBoundingClientRect();
  const center =
      canvasRect && viewRect
        ? {
            x:
              (viewRect.left + viewport.clientWidth / 2 - canvasRect.left) /
              carouselZoom,
            y:
              (viewRect.top + viewport.clientHeight / 2 - canvasRect.top) /
              carouselZoom,
            w: 1,
            h: 1,
          }
        : { x: 0, y: 0, w: 1, h: 1 },
    row = carouselRow(),
    target = MKWCarouselPolicy.frame(
      c,
      carouselUI.slide ??
        (row
          ? c.artboards.findIndex((a) => a.id === row.page.id)
          : MKWCarouselPolicy.nearest(c, center)),
    );
  const x = MKWCarouselPolicy.isFree(c)
    ? target.x + target.left
    : Math.max(
        c.left,
        Math.min(
          (c.n - 1) * c.w,
          canvasRect && viewRect
            ? (viewRect.left - canvasRect.left) / carouselZoom
            : 0,
        ),
      );
  return {
    ...carouselVectorDefaults(type),
    ...(type === "text" ? { opticalAlign: true } : {}),
    id: uid(),
    type,
    name: {
      path: "Pfad zeichnen",
      shape: "Form zeichnen",
      text: "Text",
      gradient: "Verlauf",
      angle: "Bildwinkel",
      image: "Bildrahmen",
    }[type],
    x,
    y: MKWCarouselPolicy.isFree(c) ? target.y + target.top : c.top,
    w: MKWCarouselPolicy.isFree(c)
      ? Math.min(800, target.w - target.left - target.right)
      : Math.min(800, c.w - 200),
    h: MKWCarouselPolicy.isFree(c)
      ? Math.min(
          type === "text" ? 200 : 400,
          target.h - target.top - target.bottom,
        )
      : type === "text"
        ? 200
        : 400,
    visible: true,
    locked: false,
    opacity: 1,
    text: "",
    textAnchor: "top",
    textAlign: "left",
    lineHeight: (studioPreferences.lineHeight || 95) / 100,
    size: 70,
    font: "Replica LL Regular",
    color: "#ffffff",
    startAlpha: 1,
    endColor: "#000000",
    endAlpha: 0,
    blend: "source-over",
    kind: "linear",
    rotation: 0,
    direction: "left",
    thickness: MKWAnglePolicy.defaults.thickness,
    glow: MKWAnglePolicy.defaults.glow,
    glowColor: "#ffffff",
    glowAlpha: MKWAnglePolicy.defaults.glowAlpha,
    scale: 1,
    panX: 0,
    panY: 0,
    flipX: 1,
    flipY: 1,
    ...(type === "gradient"
      ? { opacity: 0.39, endAlpha: 1, blend: "multiply", rotation: 90 }
      : {}),
    ...rect,
  };
}

function carouselAssignArtboard(o, activate = true) {
  if (!p.carousel.pageStructure || o.pageFragment) return;
  const page = MKWCarouselPolicy.assignmentPage(
    p.carousel,
    o,
    carouselObjectBounds(o),
  );
  if (page) {
    o.pageId = page.id;
    o.artboardScoped = true;
    if (activate) carouselRow(o);
  }
}

function carouselMoveObjectToRow(o, pageId) {
  const c = p.carousel;
  if (
    !c?.pageStructure ||
    p.campaign ||
    o.pageFragment ||
    carouselObjectLocked(o) ||
    !c.objects.includes(o)
  )
    return false;
  const source = carouselRow(o),
    target = c.artboards.find((a) => a.id === pageId);
  if (!source || !target) return false;
  if (source.ids.includes(pageId)) return false;
  const frame = MKWCarouselPolicy.contentFrame(c, {
    pageId,
    artboardScoped: true,
  });
  if (!frame) return false;
  const next = {
    ...o,
    pageId,
    artboardScoped: true,
    x: o.x + frame.x - source.bounds.x,
    y: o.y + frame.y - source.bounds.y,
  };
  const candidate = {
    ...p,
    carousel: {
      ...c,
      objects: c.objects.map((item) => (item === o ? next : item)),
    },
  };
  try {
    validate(candidate);
    validateCarousel(candidate);
  } catch (error) {
    status("Ebene nicht verschoben: " + error.message, "warning");
    carouselPanel();
    return false;
  }
  checkpoint();
  Object.assign(o, next);
  carouselAssignArtboard(o);
  changed(false);
  carouselPanel();
  status("Ebene in andere Reihe verschoben.");
  return true;
}

function carouselObject(type, rect = {}) {
  if (!p.carousel.n) {
    status("Füge zuerst eine Seite hinzu.");
    return null;
  }
  if (!carouselCanAddObjects(1)) return null;
  if (
    p.campaign &&
    !MKWCampaignUI.room(
      type,
      MKWCarouselPolicy.assignmentPage(p.carousel, rect) || carouselRow()?.page,
    )
  )
    return null;
  checkpoint();
  const o = carouselDefault(type, rect);
  carouselAssignArtboard(o);
  if (type === "text" && !p.campaign && rect.color === undefined) {
    const c = p.carousel,
      index = c.artboards?.findIndex((frame) => frame.id === o.pageId),
      background = MKWCarouselPolicy.frame(
        c,
        index >= 0 ? index : MKWCarouselPolicy.nearest(c, o),
      ).bg,
      base = MKWUIColor.valid(background) ? background : "#ffffff";
    o.color =
      MKWUIColor.contrast(base, "#000000") >=
      MKWUIColor.contrast(base, "#ffffff")
        ? "#000000"
        : "#ffffff";
  }
  carouselUI.slide = null;
  carouselUI.framePoints = false;
  if (type === "angle" && !rect.w) {
    o.w = 550;
    o.h = 1100;
  }
  if (type === "angle" && rect.x === undefined && rect.y === undefined)
    carouselInitialAngle(o);
  if (
    p.campaign &&
    type === "gradient" &&
    !p.carousel.objects.some(
      (item) => item.type === "gradient" && item.pageId === o.pageId,
    )
  ) {
    const firstText = p.carousel.objects.findIndex(
      (item) => item.pageId === o.pageId && item.type === "text",
    );
    p.carousel.objects.splice(
      firstText < 0 ? p.carousel.objects.length : firstText,
      0,
      o,
    );
  } else p.carousel.objects.push(o);
  carouselUI.ids = new Set([o.id]);
  carouselSelection = o.id;
  changed();
  return o;
}

function carouselFile(target = null) {
  if (!p.carousel.n) {
    status("Füge zuerst eine Seite hinzu, bevor du ein Bild platzierst.");
    return;
  }
  const input = $("#carouselFile");
  input.value = "";
  input.multiple = !target;
  input.onchange = (ev) => carouselImport([...ev.target.files], target);
  input.click();
}

async function carouselImport(files, target) {
  if (!p.carousel.n) {
    status("Füge zuerst eine Seite hinzu, bevor du Bilder importierst.");
    return;
  }
  if (!files.length || busy) return;
  if (
    !p.carousel.objects.some((o) => o.id === target) &&
    !carouselCanAddObjects(files.length)
  )
    return;
  carouselEndText();
  busy = true;
  $("#importDialog").showModal();
  const finishLoading = MKWUIControls.loading("#importExplanation");
  let imported = 0;
  try {
    for (const [index, file] of [...files].entries()) {
      showImportStage(index, files.length, file.name, 0);
      $("#importExplanation").textContent =
        "Dein Bild wird geladen und in den Designer-Rahmen eingesetzt.";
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
      if (!imported) checkpoint();
      p.images.push(im);
      let o = p.carousel.objects.find((o) => o.id === target);
      if (!o) {
        const frame = MKWCarouselPolicy.frame(
          p.carousel,
          carouselUI.slide ??
            MKWCarouselPolicy.nearest(p.carousel, carouselDefault("image")),
        );
        o = carouselDefault(
          "image",
          MKWCarouselPolicy.isFree(p.carousel)
            ? {
                x: frame.x,
                y: frame.y,
                h: frame.h,
                w: Math.min((im.width / im.height) * frame.h, frame.w),
              }
            : {
                h: p.carousel.h,
                w: Math.min((im.width / im.height) * p.carousel.h, 100000),
                y: 0,
              },
        );
        carouselAssignArtboard(o);
        p.carousel.objects.unshift(o);
      }
      delete o.imageSourceId;
      o.imageId = im.id;
      if (carouselIsVector(o)) {
        o.fillMode = "image";
        o.fillEnabled = true;
      } else o.name = file.name;
      o.scale = 1;
      o.panX = o.panY = 0;
      carouselSelection = o.id;
      carouselUI.ids = new Set([o.id]);
      imported++;
    }
    changed();
    status(`${imported} Bilder im Designer platziert.`);
  } catch (e) {
    if (imported) changed();
    status(e, "error");
  } finally {
    busy = false;
    finishLoading();
    $("#importDialog").close();
    carouselPanel();
  }
}

function carouselCanAddObjects(count) {
  if (p.carousel.objects.length + count <= 500) return true;
  status(
    "Ein Projekt kann höchstens 500 Ebenen enthalten. Entferne nicht benötigte Ebenen oder kopiere eine kleinere Auswahl.",
  );
  return false;
}

function carouselInsertCopies(objects, images = [], fonts = [], origin = null) {
  if (!objects.length || !carouselCanAddObjects(objects.length)) return false;
  const target = carouselRow(),
    source = origin || carouselCopyOrigin(objects);
  if (target) carouselUI.rowPage = target.page.id;
  const transfer =
    target &&
    source &&
    (source.projectId !== p.projectId || !target.ids.includes(source.pageId));
  if (transfer && source.multipleRows) {
    status(
      "Bitte kopiere zum Einfügen in eine andere Reihe die Ebenen einer einzelnen Reihe.",
    );
    return false;
  }
  const dx = transfer ? target.bounds.x - source.x : 30,
    dy = transfer ? target.bounds.y - source.y : 30;
  const copies = objects.map((o) => ({
    ...clone(o),
    id: uid(),
    x: o.x + dx,
    y: o.y + dy,
  }));
  if (target && !source?.multipleRows)
    for (const o of copies) {
      const page = MKWCarouselPolicy.sourcePage(
        { ...p.carousel, n: target.frames.length, artboards: target.frames },
        carouselObjectBounds(o),
      );
      o.pageId = page.id;
      o.artboardScoped = true;
      // A folder shared with the source would couple visibility/locks across rows.
      if (transfer && o.folderId) {
        const folder = source.folders?.[o.folderId];
        if (folder) {
          o.visible = o.visible !== false && folder.visible !== false;
          o.locked = !!(o.locked || folder.locked);
        }
        delete o.folderId;
      }
    }
  MKWTemplateModel.remapLinks(objects, copies);
  const candidate = {
    ...p,
    images: [
      ...p.images,
      ...images.filter((im) => !p.images.some((a) => a.id === im.id)),
    ],
    fonts: [
      ...p.fonts,
      ...fonts.filter((font) => !p.fonts.some((f) => f.role === font.role)),
    ],
    carousel: { ...p.carousel, objects: [...p.carousel.objects, ...copies] },
  };
  try {
    if (copies.some((o) => Math.abs(o.x) > 100000 || Math.abs(o.y) > 100000))
      throw Error(
        "Verschiebe die Auswahl vor dem Kopieren näher an die Mitte der Montagefläche.",
      );
    validate(candidate);
    validateCarousel(candidate);
  } catch (error) {
    status("Kopie nicht eingefügt: " + error.message);
    return false;
  }
  checkpoint();
  const addedFonts = candidate.fonts.length !== p.fonts.length;
  p.images = candidate.images;
  p.fonts = candidate.fonts;
  p.carousel.objects.push(...copies);
  if (addedFonts) loadFonts();
  carouselUI.ids = new Set(copies.map((o) => o.id));
  carouselSelection = copies.at(-1).id;
  changed();
  return true;
}

function carouselDuplicate() {
  return carouselInsertCopies(
    carouselSelected().filter((o) => !carouselObjectLocked(o)),
  );
}

function carouselDelete() {
  const ids = carouselSelected()
    .filter((o) => !carouselObjectLocked(o) && o.type !== "logo")
    .map((o) => o.id);
  if (!ids.length) return;
  checkpoint();
  p.carousel.objects = p.carousel.objects.filter((o) => !ids.includes(o.id));
  carouselSelection = null;
  carouselUI.ids.clear();
  changed();
}

function carouselLayerOrder(direction) {
  const selectedIds = new Set(
    carouselSelected()
      .filter((o) => o.type !== "logo")
      .map((o) => o.id),
  );
  if (!selectedIds.size) return;
  if (!carouselCanEditRowFolders()) return;
  const view = carouselRowScope().view;
  let a = view.objects.filter((o) => o.type !== "logo");
  const logos = view.objects.filter((o) => o.type === "logo");
  if (direction === "front" || direction === "back") {
    const chosen = a.filter((o) => selectedIds.has(o.id)),
      rest = a.filter((o) => !selectedIds.has(o.id));
    a = direction === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
  } else if (direction === "up") {
    for (let i = a.length - 2; i >= 0; i--)
      if (selectedIds.has(a[i].id) && !selectedIds.has(a[i + 1].id))
        [a[i], a[i + 1]] = [a[i + 1], a[i]];
  } else {
    for (let i = 1; i < a.length; i++)
      if (selectedIds.has(a[i].id) && !selectedIds.has(a[i - 1].id))
        [a[i], a[i - 1]] = [a[i - 1], a[i]];
  }
  const next = [...a, ...logos];
  if (next.every((o, i) => o === view.objects[i])) return;
  checkpoint();
  p.carousel = MKWRowScope.mergeOrder(p.carousel, { ...view, objects: next });
  changed();
}

function carouselKeepLogosOnTop(c = p.carousel) {
  const first = c.objects.findIndex((o) => o.type === "logo");
  if (first < 0 || !c.objects.slice(first).some((o) => o.type !== "logo"))
    return;
  c.objects = [
    ...c.objects.filter((o) => o.type !== "logo"),
    ...c.objects.filter((o) => o.type === "logo"),
  ];
}
