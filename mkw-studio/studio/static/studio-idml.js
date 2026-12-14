"use strict";
// Beta export: the editable topmost objects stay separate; the rest keeps its
// rendered appearance as a placed background. Never change the source project.
const idmlPt = (px) => Math.round(px * 750) / 1000;
function idmlPNG(canvas) {
  return canvas.toDataURL("image/png").split(",")[1];
}
function idmlOverlaps(a, b) {
  return MKWCarouselPolicy.intersects(a, b);
}
function idmlGraphic(o, source, rect, offsetX = 0, offsetY = 0) {
  const geometry = MKWPhotoTransform.geometry(o, source);
  if (![geometry.width, geometry.height].every(Number.isFinite)) return null;
  return async (name) => {
    const bitmap = await image(source.data);
    const reduction = Math.min(1, 2400 / Math.max(source.width, source.height)),
      canvas = makeCanvas(
        Math.max(1, Math.round(source.width * reduction)),
        Math.max(1, Math.round(source.height * reduction)),
      );
    try {
      exportContext(canvas).drawImage(
        bitmap,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      return {
        kind: "image",
        ...rect,
        name,
        scale: (geometry.width * 0.75) / canvas.width,
        dx: idmlPt(geometry.x - geometry.width / 2 + offsetX),
        dy: idmlPt(geometry.y - geometry.height / 2 + offsetY),
        base64: idmlPNG(canvas),
      };
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
}

function idmlAngle(o, frame, project) {
  const local = MKWAnglePolicy.points(o);
  const mask = local.map(({ x, y }) => ({ x: o.x + x, y: o.y + y }));
  const owner = MKWCarouselPolicy.contentFrame(project.carousel, o);
  const same = (a, b) =>
    Math.abs(a.x - b.x) < 0.0001 && Math.abs(a.y - b.y) < 0.0001;
  const clip = MKWPolygonClip.rectangle(
    owner ? MKWPolygonClip.rectangle(mask, owner) : mask,
    frame,
  );
  const points = clip.filter(
    (point, i) => !same(point, clip[(i + clip.length - 1) % clip.length]),
  );
  if (points.length < 3 || MKWPolygonClip.area(points) < 1) return null;
  // A concave shape clipped into disconnected pieces has overlapping edges
  // on the crop line. Don't write those as a single editable frame.
  const side = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j],
        d = points[(j + 1) % points.length];
      const separated = (axis) =>
        Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) - 0.0001 ||
        Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis]) - 0.0001;
      if (
        !separated("x") &&
        !separated("y") &&
        side(a, b, c) * side(a, b, d) <= 0.0001 &&
        side(c, d, a) * side(c, d, b) <= 0.0001
      )
        return null;
    }
  }
  const left = Math.min(...points.map(({ x }) => x));
  const top = Math.min(...points.map(({ y }) => y));
  const rect = {
    x: idmlPt(left - frame.x),
    y: idmlPt(top - frame.y),
    w: idmlPt(Math.max(...points.map(({ x }) => x)) - left),
    h: idmlPt(Math.max(...points.map(({ y }) => y)) - top),
    polygon: points.map(({ x, y }) => ({
      x: idmlPt(x - left),
      y: idmlPt(y - top),
    })),
  };
  if (MKWAnglePolicy.solid(o))
    return async () => ({
      kind: "rect",
      ...rect,
      color: MKWAnglePolicy.fill(o).colour,
    });
  const source = project.images.find((item) => item.id === o.imageId);
  if (
    !source ||
    o.imageAngle ||
    o.flipX === -1 ||
    o.flipY === -1 ||
    !points.every(({ x, y }) =>
      MKWPhotoTransform.contains(o, source, { x: x - o.x, y: y - o.y }),
    )
  )
    return null;
  return idmlGraphic(o, source, rect, o.x - left, o.y - top);
}

function idmlNativeObject(o, frame, project) {
  const { x, y, w, h } = o;
  if (
    o.angle ||
    o.pageFragment ||
    (o.opacity ?? 1) !== 1 ||
    (o.blend && o.blend !== "source-over") ||
    carouselHasEffects(o) ||
    o.folderId
  )
    return null;
  if (o.type === "angle") return idmlAngle(o, frame, project);
  if (
    x < frame.x ||
    y < frame.y ||
    x + w > frame.x + frame.w ||
    y + h > frame.y + frame.h
  )
    return null;
  const rect = {
    x: idmlPt(x - frame.x),
    y: idmlPt(y - frame.y),
    w: idmlPt(w),
    h: idmlPt(h),
  };
  if (o.type === "shape" && o.shapeKind === "rect") {
    const paint = studioPaintRead(o, "fill");
    if (
      o.radius ||
      !o.fillEnabled ||
      (o.strokeEnabled !== false && o.strokeWidth > 0) ||
      paint.kind !== "solid" ||
      paint.alpha !== 1 ||
      !/^#[0-9a-f]{6}$/i.test(paint.colour)
    )
      return null;
    return async () => ({ kind: "rect", ...rect, color: paint.colour });
  }
  if (o.type === "image") {
    const source = project.images.find((item) => item.id === o.imageId);
    if (
      !source ||
      o.imageAngle ||
      o.flipX === -1 ||
      o.flipY === -1 ||
      o.framePoints?.length ||
      o.framePath?.length ||
      o.path?.length ||
      (o.shape && o.shape !== "rectangle") ||
      o.cornerRadius ||
      o.radius ||
      o.mask ||
      o.roundFrame
    )
      return null;
    return idmlGraphic(o, source, rect);
  }
  if (
    o.type !== "text" ||
    o.font !== "Arial" ||
    !o.text.trim() ||
    o.text.trim() !== o.text ||
    /[\u0000-\u001f\u007f\u0085\u2028\u2029\ud800-\udfff\ufffe\uffff]/u.test(
      o.text,
    ) ||
    Array.from(o.text).length > 150 ||
    o.textAlign !== "left" ||
    (o.textAnchor && o.textAnchor !== "top") ||
    o.tracking ||
    o.baselineShift ||
    o.underline ||
    o.strike ||
    o.uppercase ||
    (o.script && o.script !== "normal") ||
    Object.keys(o.textStyles ?? {}).length ||
    Object.keys(o.characterStyles ?? {}).length ||
    (o.textAlpha ?? 1) !== 1 ||
    !/^#[0-9a-f]{6}$/i.test(o.color) ||
    o.size < 6 ||
    o.size > 400 ||
    h < o.size * 1.4
  )
    return null;
  const layout = carouselTextLayout(o);
  if (
    layout.lines.length !== 1 ||
    layout.lines[0].runs.length !== 1 ||
    Math.abs(layout.lines[0].x || 0) > 0.25 ||
    Math.abs(layout.lines[0].runs[0].dy || 0) > 0.25 ||
    layout.lines[0].runs[0].width > w - o.size * 0.4
  )
    return null;
  return async () => ({
    kind: "text",
    ...rect,
    text: o.text,
    size: idmlPt(o.size),
    color: o.color,
  });
}
async function buildStudioIDML(project, title, progress, pageIds = null) {
  await document.fonts.ready;
  const c = project.carousel,
    frames = MKWCarouselPolicy.frames(c)
      .map((frame, index) => ({ frame, index }))
      .filter(({ frame }) => !pageIds || pageIds.includes(frame.id));
  if (
    !frames.length ||
    frames.length > 20 ||
    frames.some(
      ({ frame: { w, h } }) =>
        ![w, h].every((v) => Number.isInteger(v) && v >= 240 && v <= 4000),
    )
  )
    throw Error(
      "Der IDML-Beta-Export unterstützt 1 bis 20 Seiten mit je 240 bis 4000 px Breite und Höhe.",
    );
  if (
    frames.reduce((pixels, { frame }) => pixels + frame.w * frame.h, 0) >
    40000000
  )
    throw Error("Die Auswahl ist für den IDML-Beta-Export zu gross.");
  carouselKeepLogosOnTop(c);
  const sponsorBoards = carouselSponsorBoards(
    project,
    MKWCarouselPolicy.frames(c),
  );
  const pages = [];
  let texts = 0,
    images = 0,
    shapes = 0;
  for (const [i, { frame, index }] of frames.entries()) {
    progress(`IDML: Seite ${i + 1} von ${frames.length} …`);
    const visible = c.objects.filter((o) => {
      const clip = MKWCarouselPolicy.contentFrame(c, o);
      return (
        carouselObjectVisible(o, c) &&
        (o.opacity ?? 1) > 0 &&
        (!clip || idmlOverlaps(clip, frame)) &&
        idmlOverlaps(carouselPaintBounds(o, !!project.campaign), frame)
      );
    });
    const separated = [],
      halos = new Map();
    // Sponsor graphics are rendered above the artwork. Keep the whole page
    // together when we cannot guarantee the native items stay behind them.
    if (!project.campaign && !sponsorBoards[index]?.sponsors?.enabled) {
      // Rasterizing an upper object cannot put an overlapping editable
      // object in front of it. Disjoint objects can safely stay editable.
      const rasterAbove = [];
      for (const o of [...visible].reverse()) {
        const bounds = carouselPaintBounds(o);
        const native = idmlNativeObject(o, frame, project);
        if (
          !native ||
          separated.length >= 80 ||
          rasterAbove.some((raster) => idmlOverlaps(raster, bounds))
        ) {
          rasterAbove.push(bounds);
        } else {
          separated.unshift({ o, native });
          if (o.type === "angle" && o.glow > 0 && o.glowAlpha > 0) {
            // The Studio solid-angle path draws its shadow outside its mask.
            // A transparent fill keeps just that halo behind the native path.
            halos.set(o, {
              ...o,
              angleFillMode: "solid",
              angleColour: "transparent",
            });
            // A flattened top halo must not end up behind another editable
            // object that the Studio draws below it.
            rasterAbove.push(bounds);
          }
        }
      }
    }
    const nativeObjects = new Set(separated.map(({ o }) => o));
    const remaining = c.objects.flatMap((o) =>
        halos.has(o) ? [halos.get(o)] : nativeObjects.has(o) ? [] : [o],
      ),
      canvas = makeCanvas(frame.w, frame.h);
    const items = [];
    try {
      await carouselPaint(
        exportContext(canvas),
        index,
        1,
        false,
        null,
        remaining,
        () => true,
        image,
        project,
        true, // Clip to the original slide.
        true, // Include sponsor decorations in the raster fallback.
      );
      items.push({
        kind: "image",
        x: 0,
        y: 0,
        w: idmlPt(frame.w),
        h: idmlPt(frame.h),
        scale: 0.75,
        dx: 0,
        dy: 0,
        name: `Studio-Seite-${i + 1}.png`,
        base64: idmlPNG(canvas),
      });
    } finally {
      canvas.width = canvas.height = 1;
    }
    for (const [j, entry] of separated.entries()) {
      const native = await entry.native(`Studio-Bild-${i + 1}-${j + 1}.png`);
      if (native.kind === "text") texts++;
      else if (native.kind === "rect") shapes++;
      else images++;
      items.push(native);
    }
    pages.push({ w: frame.w, h: frame.h, items });
  }
  return {
    bytes: MKWIDML.studioDocument({ name: title.slice(0, 80), pages }),
    texts,
    images,
    shapes,
    pages: pages.length,
  };
}
function studioIDMLButton() {
  const button = document.createElement("button");
  button.id = "saveIDML";
  button.type = "button";
  button.className = "save-choice";
  button.innerHTML = `<span>${studioIcon("layers")}</span><div><strong>InDesign-Datei – IDML (Beta)</strong><small>Einfache Designer-Elemente und geeignete Winkel bleiben separat. Nicht abbildbare Effekte werden eingebettet. Seiten öffnen einzeln.</small></div><span aria-hidden="true">${studioIcon("export")}</span>`;
  button.hidden = true;
  button.onclick = async () => {
    if (busy || !p.carousel) return;
    const notice = $("#psdStatus"),
      scope = $("#psdRowScope"),
      row =
        scope?.value === "row" && p.carousel.pageStructure
          ? carouselRow()
          : null,
      rowIndex = row
        ? p.carousel.pageStructure.artboardInfo.findIndex(
            ({ id }) => id === row.info.id,
          ) + 1
        : 0,
      name = rowIndex
        ? saveFileName("idml").replace(
            /\.idml$/i,
            `_R${String(rowIndex).padStart(2, "0")}.idml`,
          )
        : saveFileName("idml");
    setSaveBusy(true);
    if (scope) scope.disabled = true;
    MKWFields.notice(notice, "IDML wird vorbereitet …");
    try {
      const snapshot = {
        ...p,
        carousel: clone(p.carousel),
        boards: clone(p.boards),
        images: p.images.slice(),
      };
      const handle = await chooseSaveTarget(name, "idml");
      const file = await buildStudioIDML(
        snapshot,
        name.slice(0, -5),
        (message) => MKWFields.notice(notice, message),
        row?.ids,
      );
      await writeSaveFile(
        handle,
        new Blob([file.bytes], {
          type: "application/vnd.adobe.indesign-idml-package",
        }),
        name,
      );
      MKWFields.notice(
        notice,
        `IDML ${handle ? "gespeichert" : "heruntergeladen"}: ${file.pages} Seite(n), ${file.texts} separate Texte, ${file.images} separate Bilder, ${file.shapes} separate Formen. Übriges als Seitenbild.`,
      );
    } catch (error) {
      MKWFields.notice(
        notice,
        error.name === "AbortError"
          ? "Speichern abgebrochen."
          : "IDML konnte nicht gespeichert werden: " + error.message,
        error.name !== "AbortError",
      );
    } finally {
      if (scope) scope.disabled = false;
      setSaveBusy(false);
    }
  };
  return button;
}
