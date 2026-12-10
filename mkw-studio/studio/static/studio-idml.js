"use strict";
// Test export: the editable topmost objects stay separate; the rest keeps its
// rendered appearance as a placed background. Never change the source project.
const studioIDMLPreview =
  new URLSearchParams(location.search).get("idml") === "test";
const idmlPt = (px) => Math.round(px * 750) / 1000;
function idmlPNG(canvas) {
  return canvas.toDataURL("image/png").split(",")[1];
}
function idmlOverlaps(a, b) {
  return MKWCarouselPolicy.intersects(a, b);
}
function idmlNativeObject(o, frame, project) {
  const { x, y, w, h } = o;
  if (
    x < frame.x ||
    y < frame.y ||
    x + w > frame.x + frame.w ||
    y + h > frame.y + frame.h ||
    o.angle ||
    o.pageFragment ||
    (o.opacity ?? 1) !== 1 ||
    (o.blend && o.blend !== "source-over") ||
    carouselHasEffects(o) ||
    o.folderId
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
    const geometry = MKWPhotoTransform.geometry(o, source);
    if (![geometry.width, geometry.height].every(Number.isFinite)) return null;
    return async (name) => {
      const bitmap = await image(source.data);
      const reduction = Math.min(
          1,
          2400 / Math.max(source.width, source.height),
        ),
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
          dx: idmlPt(geometry.x - geometry.width / 2),
          dy: idmlPt(geometry.y - geometry.height / 2),
          base64: idmlPNG(canvas),
        };
      } finally {
        canvas.width = canvas.height = 1;
      }
    };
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
      "Der Testexport unterstützt 1 bis 20 Seiten mit je 240 bis 4000 px Breite und Höhe.",
    );
  if (
    frames.reduce((pixels, { frame }) => pixels + frame.w * frame.h, 0) >
    40000000
  )
    throw Error("Die Auswahl ist für eine Test-IDML zu gross.");
  carouselKeepLogosOnTop(c);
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
    const separated = [];
    if (!project.campaign) {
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
        } else separated.unshift({ o, native });
      }
    }
    const remaining = c.objects.filter(
        (o) => !separated.some((entry) => entry.o === o),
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
  button.innerHTML = `<span>${studioIcon("layers")}</span><div><strong>InDesign-Datei · IDML (Test)</strong><small>Designer: einfache Texte, Bilder und Formen separat. FD und übriges Design als Seitenbild.</small></div><span aria-hidden="true">${studioIcon("export")}</span>`;
  button.hidden = true;
  $("#save").addEventListener("click", () => {
    button.hidden = !p.carousel;
  });
  button.onclick = async () => {
    if (busy || !p.carousel) return;
    setSaveBusy(true);
    const notice = $("#psdStatus"),
      row = $("#idmlRowScope")?.value === "row" ? carouselRow() : null,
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
    MKWFields.notice(notice, "IDML wird vorbereitet …");
    try {
      const handle = await chooseSaveTarget(name, "idml");
      const snapshot = {
        ...p,
        carousel: clone(p.carousel),
        boards: clone(p.boards),
        images: p.images.slice(),
      };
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
      setSaveBusy(false);
    }
  };
  return button;
}
