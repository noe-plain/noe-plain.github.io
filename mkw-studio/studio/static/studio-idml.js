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
function idmlGraphic(o, source, rect, origin = o) {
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
      // The angle rasterizer rotates and flips about the photo centre.
      // Keep that affine transform on the embedded image, not the frame.
      const degrees = (o.angle || 0) + geometry.angle;
      const axes = carouselRotatePoint({ x: 1, y: 0 }, degrees);
      const centre = carouselToWorld(o, { x: geometry.x, y: geometry.y });
      const sx = (geometry.flipX * geometry.width * 0.75) / canvas.width;
      const sy = (geometry.flipY * geometry.height * 0.75) / canvas.height;
      const a = axes.x * sx,
        b = axes.y * sx,
        c = -axes.y * sy,
        d = axes.x * sy;
      const transformed =
        degrees !== 0 || geometry.flipX !== 1 || geometry.flipY !== 1;
      return {
        kind: "image",
        ...rect,
        name,
        scale: sx,
        ...(transformed ? { basis: [a, b, c, d] } : {}),
        dx: idmlPt(
          centre.x - origin.x - (a * canvas.width + c * canvas.height) / 1.5,
        ),
        dy: idmlPt(
          centre.y - origin.y - (b * canvas.width + d * canvas.height) / 1.5,
        ),
        base64: idmlPNG(canvas),
      };
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
}

function idmlGlow(o, frame, project) {
  if (
    !(o.glow > 0) ||
    !(o.glowAlpha > 0) ||
    !/^#[0-9a-f]{6}$/i.test(o.glowColor)
  )
    return null;
  const bounds = carouselPaintBounds(o);
  const clip = MKWCarouselPolicy.contentFrame(project.carousel, o) ?? frame;
  const inside = (f) =>
    bounds.x > f.x &&
    bounds.y > f.y &&
    bounds.x + bounds.w < f.x + f.w &&
    bounds.y + bounds.h < f.y + f.h;
  // At a seam, InDesign would illuminate the newly clipped edge. Keep the
  // Studio-rendered halo for that case instead.
  if (!inside(frame) || !inside(clip)) return null;
  return {
    size: Math.min(600, idmlPt(o.glow)),
    opacity: o.glowAlpha * 100,
    color: o.glowColor,
  };
}
function idmlAngle(o, frame, project) {
  const local = MKWAnglePolicy.points(o);
  const mask = local.map((point) => carouselToWorld(o, point));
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
  const glow = idmlGlow(o, frame, project);
  if (glow) rect.glow = glow;
  if (MKWAnglePolicy.solid(o))
    return async () => ({
      kind: "rect",
      ...rect,
      color: MKWAnglePolicy.fill(o).colour,
    });
  const source = project.images.find((item) => item.id === o.imageId);
  if (
    !source ||
    !points.every((point) =>
      MKWPhotoTransform.contains(o, source, carouselToLocal(o, point)),
    )
  )
    return null;
  return idmlGraphic(o, source, rect, { x: left, y: top });
}

function idmlVector(o, frame, project) {
  const bounds = carouselObjectBounds(o),
    envelope = carouselPaintBounds(o);
  const owner = MKWCarouselPolicy.contentFrame(project.carousel, o) ?? frame;
  const fits = (view) =>
    envelope.x >= view.x &&
    envelope.y >= view.y &&
    envelope.x + envelope.w <= view.x + view.w &&
    envelope.y + envelope.h <= view.y + view.h;
  if (!fits(frame) || !fits(owner)) return null;
  const fill = studioPaintRead(o, "fill"),
    stroke = studioPaintRead(o, "stroke");
  const filled = fill.enabled && (o.type === "shape" || o.closed);
  const stroked = stroke.enabled && o.strokeWidth > 0;
  if (
    (!filled && !stroked) ||
    (filled && (fill.kind !== "solid" || fill.alpha !== 1)) ||
    (stroked &&
      (stroke.kind !== "solid" ||
        stroke.alpha !== 1 ||
        o.dash !== "solid" ||
        (o.startEnd && o.startEnd !== "none") ||
        (o.endEnd && o.endEnd !== "none")))
  )
    return null;
  const item = carouselPaperItem(o);
  try {
    const paths = item.children || [item];
    if (
      !paths.length ||
      paths.length > 32 ||
      paths.some((p) => !p.segments || p.segments.length > 1024)
    )
      return null;
    const relative = (pt) => [idmlPt(pt.x - bounds.x), idmlPt(pt.y - bounds.y)];
    const contours = paths.map((p) => ({
      open: !p.closed,
      points: p.segments.map((segment) => ({
        anchor: relative(segment.point),
        left: relative(segment.point.add(segment.handleIn)),
        right: relative(segment.point.add(segment.handleOut)),
      })),
    }));
    if (contours.some((c) => c.points.length < (c.open ? 2 : 3))) return null;
    return async () => ({
      kind: "path",
      x: idmlPt(bounds.x - frame.x),
      y: idmlPt(bounds.y - frame.y),
      w: Math.max(0.001, idmlPt(bounds.w)),
      h: Math.max(0.001, idmlPt(bounds.h)),
      color: filled ? fill.colour : undefined,
      stroke: stroked
        ? {
            color: stroke.colour,
            weight: idmlPt(o.strokeWidth),
            cap: {
              butt: "ButtEndCap",
              round: "RoundEndCap",
              square: "ProjectingEndCap",
            }[o.lineCap],
            join: {
              miter: "MiterEndJoin",
              round: "RoundEndJoin",
              bevel: "BevelEndJoin",
            }[o.lineJoin],
          }
        : undefined,
      contours,
    });
  } finally {
    item.remove();
  }
}
function idmlNativeObject(o, frame, project) {
  const { x, y, w, h } = o;
  if (
    (o.angle && o.type !== "angle" && !carouselIsVector(o)) ||
    o.pageFragment ||
    (o.opacity ?? 1) !== 1 ||
    (o.blend && o.blend !== "source-over") ||
    carouselHasEffects(o) ||
    o.folderId
  )
    return null;
  if (o.type === "angle") return idmlAngle(o, frame, project);
  if (
    carouselIsVector(o) &&
    (o.type !== "shape" ||
      o.shapeKind !== "rect" ||
      o.radius ||
      o.angle ||
      !o.fillEnabled ||
      (o.strokeEnabled !== false && o.strokeWidth > 0))
  )
    return idmlVector(o, frame, project);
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
  if (o.type !== "text") return null;
  const layout = carouselTextLayout(o);
  const paragraphs = MKWIDMLTextModel.map(o, layout);
  if (
    paragraphs &&
    (o.font !== "Arial" ||
      paragraphs.length > 1 ||
      paragraphs[0].runs.length > 1 ||
      o.textStyles?.length ||
      o.characterStyles?.length)
  ) {
    const first = paragraphs[0].runs[0];
    return async () => ({
      kind: "text",
      ...rect,
      paragraphs,
      size: first.size,
      color: first.color,
    });
  }
  if (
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
// Raster layers remain draggable in InDesign. Crop close to the element,
// rather than making each layer a full-page bitmap.
async function idmlRasterLayer(frame, bounds, name, paint) {
  const x = Math.max(0, Math.floor(bounds.x)),
    y = Math.max(0, Math.floor(bounds.y)),
    w = Math.min(frame.w, Math.ceil(bounds.x + bounds.w)) - x,
    h = Math.min(frame.h, Math.ceil(bounds.y + bounds.h)) - y;
  if (w <= 0 || h <= 0) return null;
  const canvas = makeCanvas(w, h);
  try {
    const ctx = exportContext(canvas);
    ctx.translate(-x, -y);
    await paint(ctx);
    return {
      kind: "image",
      x: idmlPt(x),
      y: idmlPt(y),
      w: idmlPt(w),
      h: idmlPt(h),
      scale: 0.75,
      dx: 0,
      dy: 0,
      name,
      base64: idmlPNG(canvas),
    };
  } finally {
    canvas.width = canvas.height = 1;
  }
}

// FD uses a bottom-anchored optical text stack. Preserve each supported
// source line as a text frame at the renderer's calculated position so the
// layout remains editable without relying on InDesign's optical alignment.
function idmlFDText(o, frame) {
  if (
    o.type !== "text" ||
    o.angle ||
    o.folderId ||
    o.pageFragment ||
    (o.opacity !== undefined && o.opacity !== 1) ||
    (o.blend && o.blend !== "source-over") ||
    carouselHasEffects(o)
  )
    return null;
  const layout = carouselTextLayout(o);
  if (
    layout.lines.length !== o.text.split("\n").length ||
    layout.lines.length > 12
  )
    return null;
  const offset = carouselTextOffset(o, layout);
  const items = layout.lines.map((line) => {
    if (line.align !== "left" || line.runs.length !== 1 || !line.raw)
      return null;
    const r = line.runs[0];
    const x = o.x + line.x + r.x - frame.x,
      y = o.y + line.y + r.dy + offset - frame.y;
    const w = Math.min(o.w - line.x - r.x, frame.w - x);
    const h = Math.min(Math.max(r.size * 1.5, line.leading), frame.h - y);
    if (x < 0 || y < 0 || w < line.width + r.size * 0.4 || h < r.size * 1.35)
      return null;
    const proxy = {
      text: line.raw,
      textAlpha: o.textAlpha,
      textAnchor: "top",
      w,
      h,
    };
    const paragraphs = MKWIDMLTextModel.map(proxy, {
      height: line.leading,
      lines: [
        {
          ...line,
          paragraph: 0,
          opticalAlign: false,
          x: 0,
          runs: [{ ...r, start: 0, end: line.raw.length, rise: 0 }],
        },
      ],
    });
    if (!paragraphs) return null;
    return {
      kind: "text",
      x: idmlPt(x),
      y: idmlPt(y),
      w: idmlPt(w),
      h: idmlPt(h),
      paragraphs,
      size: paragraphs[0].runs[0].size,
      color: paragraphs[0].runs[0].color,
    };
  });
  return items.length && items.every(Boolean) ? async () => items : null;
}
function idmlSimpleOverlay(o, frame, index, project, board) {
  if (
    o.folderId ||
    o.pageFragment ||
    carouselHasEffects(o) ||
    (o.blend && o.blend !== "source-over")
  )
    return null;
  if (o.type !== "gradient" && o.type !== "logo") return null;
  if (o.campaignRole === "legacy-gradient") return null;
  const bounds = carouselPaintBounds(
    o,
    o.type === "logo" && !!board?.elements?.logo?.visible,
  );
  return async (name) =>
    idmlRasterLayer(
      frame,
      { ...bounds, x: bounds.x - frame.x, y: bounds.y - frame.y },
      name,
      async (ctx) => {
        if (
          o.campaignRole === "logo" &&
          board?.elements?.logo?.visible &&
          !board.family?.enabled
        ) {
          ctx.save();
          ctx.translate(-frame.x, -frame.y);
          await MKWCampaignMigration.paintLogoShadow(
            ctx,
            o,
            board,
            frame,
            project,
          );
          ctx.restore();
        }
        await carouselPaint(
          ctx,
          index,
          1,
          true,
          null,
          [o],
          () => true,
          image,
          project,
        );
      },
    );
}
async function idmlSponsors(project, frame, index, board, page) {
  if (!board) return [];
  const view = { ...board, w: frame.w, h: frame.h, bg: frame.bg };
  const layout = MKWSponsors.layout(view);
  if (!layout) return [];
  const map = (x, y, w, h) =>
    layout.vertical
      ? { x: layout.x + y, y: frame.h - x - w, w: h, h: w }
      : { x: layout.x + x, y: layout.y + y, w, h };
  const place = (ctx) => {
    if (layout.vertical) {
      ctx.translate(layout.x, frame.h);
      ctx.rotate(-Math.PI / 2);
    } else ctx.translate(layout.x, layout.y);
    ctx.beginPath();
    ctx.rect(0, 0, layout.width, layout.height);
    ctx.clip();
  };
  const bar = map(0, 0, layout.width, layout.height);
  let tone = frame.bg || layout.colour;
  if (layout.transparent && layout.logoMode === "auto") {
    const canvas = makeCanvas(frame.w, frame.h);
    try {
      const ctx = exportContext(canvas);
      await carouselPaint(
        ctx,
        index,
        1,
        false,
        null,
        null,
        () => true,
        image,
        project,
        true,
        false,
      );
      place(ctx);
      tone = sponsorBackgroundTone(ctx, layout, tone);
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  const ink = layout.transparent ? tone : layout.colour;
  const logos = layout.groups
    .flatMap((g) => g.logos)
    .map((logo) => {
      const mode = MKWSponsors.mode(logo, ink, layout);
      return { logo, mode, blend: MKWSponsors.composite(mode, ink, layout) };
    });
  // When interacting with an opaque strip through multiply/screen, keep that
  // strip together. It remains separate from the rest of the page.
  if (
    logos.some(({ blend }) => blend !== "source-over") ||
    layout.groups.length + logos.length > 24
  ) {
    const piece = await idmlRasterLayer(
      frame,
      bar,
      `Sponsoren-${page}.png`,
      (ctx) => paintSponsors(ctx, view, { project, tone }),
    );
    return piece ? [piece] : [];
  }
  const items = [];
  if (!layout.transparent && /^#[0-9a-f]{6}$/i.test(layout.colour)) {
    items.push({
      kind: "rect",
      x: idmlPt(bar.x),
      y: idmlPt(bar.y),
      w: idmlPt(bar.w),
      h: idmlPt(bar.h),
      color: layout.colour,
    });
  } else if (!layout.transparent) {
    const piece = await idmlRasterLayer(
      frame,
      bar,
      `Sponsoren-${page}.png`,
      (ctx) => paintSponsors(ctx, view, { project, tone }),
    );
    return piece ? [piece] : [];
  }
  for (const [i, group] of layout.groups.entries()) {
    const fontSize = 24 * layout.unit;
    if (
      !layout.vertical &&
      group.name.trim() &&
      !/[^\u0020-\u007e\u00a0-\u024f]/.test(group.name) &&
      group.name.length <= 150
    ) {
      const geometry = map(group.x, group.y, group.w, fontSize * 1.6);
      const ctx = carouselMeasureContext;
      ctx.save();
      ctx.font = `${fontSize}px ${fontFamily("Replica LL")}`;
      const fits =
        ctx.measureText(group.name).width <= group.w - fontSize * 0.4;
      ctx.restore();
      if (
        fits &&
        geometry.x >= 0 &&
        geometry.y >= 0 &&
        geometry.x + geometry.w <= frame.w &&
        geometry.y + geometry.h <= frame.h &&
        group.y + geometry.h <= layout.height
      ) {
        const size = idmlPt(fontSize),
          color = MKWSponsors.labelColour(layout, tone);
        items.push({
          kind: "text",
          ...Object.fromEntries(
            Object.entries(geometry).map(([k, v]) => [k, idmlPt(v)]),
          ),
          size,
          color,
          paragraphs: [
            {
              justification: "LeftAlign",
              spaceBefore: 0,
              spaceAfter: 0,
              runs: [
                {
                  text: group.name,
                  fontFamily: "Replica LL",
                  fontStyle: "Bold",
                  size,
                  color,
                  leading: size,
                  tracking: 0,
                  baselineShift: 0,
                  underline: false,
                  strike: false,
                },
              ],
            },
          ],
        });
        continue;
      }
    }
    const item = await idmlRasterLayer(
      frame,
      map(group.x - 3, group.y - 3, group.w + 6, fontSize * 1.8),
      `Sponsorentitel-${page}-${i + 1}.png`,
      (ctx) => {
        place(ctx);
        ctx.fillStyle = MKWSponsors.labelColour(layout, tone);
        ctx.font = `${fontSize}px ${fontFamily("Replica LL")}`;
        ctx.textBaseline = "top";
        const label = ctx.measureText(group.name);
        const bearing =
          (label.actualBoundingBoxLeft || 0) *
          (label.width ? Math.min(label.width, group.w) / label.width : 1);
        ctx.fillText(group.name, group.x + bearing, group.y, group.w);
      },
    );
    if (item) items.push(item);
  }
  for (const [i, { logo, mode }] of logos.entries()) {
    const asset = project.logos.find((candidate) => candidate.id === logo.id);
    if (!asset) continue;
    const item = await idmlRasterLayer(
      frame,
      map(logo.x, logo.y, logo.w, logo.h),
      `Sponsorenlogo-${page}-${i + 1}.png`,
      async (ctx) => {
        place(ctx);
        ctx.drawImage(
          await sponsorBitmap(asset, mode, ink, layout),
          logo.x,
          logo.y,
          logo.w,
          logo.h,
        );
      },
    );
    if (item) items.push(item);
  }
  return items;
}
async function buildStudioIDML(
  project,
  title,
  progress,
  pageIds = null,
  join = false,
) {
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
  const rowFor = new Map();
  if (join && !project.campaign) {
    for (const [row, group] of (c.pageStructure?.groups ?? []).entries()) {
      const rowId = c.pageStructure.artboardInfo[row]?.id ?? String(row);
      for (const [rowIndex, id] of group.entries())
        rowFor.set(id, { rowId, rowIndex });
    }
  }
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
    const board = sponsorBoards[index];
    const simpleCampaign =
      !project.campaign ||
      (!board?.campaignLegacyTexts && !board?.family?.enabled);
    if (simpleCampaign) {
      // Rasterizing an upper object cannot put an overlapping editable
      // object in front of it. Disjoint objects can safely stay editable.
      const rasterAbove = [];
      for (const o of [...visible].reverse()) {
        const bounds = carouselPaintBounds(o);
        const native =
          idmlNativeObject(o, frame, project) ??
          (project.campaign
            ? (idmlFDText(o, frame) ??
              idmlSimpleOverlay(o, frame, index, project, board))
            : null);
        if (
          !native ||
          separated.length >= 80 ||
          rasterAbove.some((raster) => idmlOverlaps(raster, bounds))
        ) {
          rasterAbove.push(bounds);
        } else {
          separated.unshift({ o, native });
          if (
            o.type === "angle" &&
            o.glow > 0 &&
            o.glowAlpha > 0 &&
            !idmlGlow(o, frame, project)
          ) {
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
        false, // Sponsor decoration is exported above the artwork separately.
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
      for (const item of Array.isArray(native) ? native : [native]) {
        if (!item) continue;
        if (item.kind === "text") texts++;
        else if (["rect", "path"].includes(item.kind)) shapes++;
        else images++;
        items.push(item);
      }
    }
    items.push(...(await idmlSponsors(project, frame, index, board, i + 1)));
    pages.push({
      w: frame.w,
      h: frame.h,
      items,
      ...(rowFor.get(frame.id) ??
        (join && !project.campaign && !MKWCarouselPolicy.isFree(c)
          ? { rowId: "continuous", rowIndex: index }
          : {})),
    });
  }
  return {
    bytes: MKWIDML.studioDocument({ name: title.slice(0, 80), pages, join }),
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
  button.innerHTML = `<span>${studioIcon("layers")}</span><div><strong>InDesign-Datei – IDML (Beta)</strong><small>Einfache Designer-Elemente und geeignete Winkel bleiben separat. Nicht abbildbare Effekte werden eingebettet. Druckbögen sind optional.</small></div><span aria-hidden="true">${studioIcon("export")}</span>`;
  button.hidden = true;
  button.onclick = async () => {
    if (busy || !p.carousel) return;
    const notice = $("#psdStatus"),
      scope = $("#psdRowScope"),
      join = $("#idmlJoinSpreads")?.checked === true,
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
        join,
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
