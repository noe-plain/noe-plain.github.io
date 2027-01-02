// Native-first IDML projection. The package writer receives only authored
// page items. Temporary pixels may determine sponsor ink, never page artwork.
const pt = (px) => Math.round(px * 750) / 1000;
const hex = (colour) => /^#[0-9a-f]{6}$/i.test(colour ?? "");
const overlaps = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const contains = (a, b) =>
  b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
const box = (o, origin, rotation = 0) => ({
  x: pt(o.x - origin.x),
  y: pt(o.y - origin.y),
  w: Math.max(0.001, pt(o.w)),
  h: Math.max(0.001, pt(o.h)),
  ...(rotation && { rotation: ((rotation % 360) + 360) % 360 }),
});

export function planObjectIDMLPages(project, pageIds, join) {
  const c = project.carousel;
  const frames = MKWCarouselPolicy.frames(c);
  const rowOf = new Map();
  if (!project.campaign) {
    const groups = c.pageStructure?.groups ?? [];
    groups.forEach((group, index) => {
      const rowId = "Row" + index;
      group.forEach((id, rowIndex) => rowOf.set(id, { rowId, rowIndex }));
    });
  }
  const selection = pageIds && new Set(pageIds);
  const pages = frames
    .map((f, index) => ({
      frame: f,
      index,
      width: f.w,
      height: f.h,
      ...(f.id
        ? rowOf.get(f.id)
        : !project.campaign && !MKWCarouselPolicy.isFree(c)
          ? { rowId: "Original", rowIndex: index }
          : {}),
      items: [],
    }))
    .filter(
      ({ frame, index }) => !selection || selection.has(frame.id ?? index),
    );
  if (pages.length > 10)
    throw Error(
      "Für IDML sind insgesamt höchstens 10 Slides pro Export möglich.",
    );
  if (
    pages.length < 1 ||
    pages.some(
      ({ width, height }) =>
        ![width, height].every(
          (n) => Number.isInteger(n) && n >= 240 && n <= 4000,
        ),
    )
  )
    throw Error("IDML braucht gültige Seiten zwischen 240 und 4000 px.");
  const spreads = MKWIDMLSpreadLayout.plan(pages, { join, mixed: true });
  return { frames, pages, spreads };
}

async function pngAsset(bitmap) {
  const w = bitmap.naturalWidth || bitmap.width;
  const h = bitmap.naturalHeight || bitmap.height;
  if (!w || !h) throw Error("Bild ohne lesbare Höhe oder Breite.");
  const factor = Math.min(1, 1920 / Math.max(w, h));
  const canvas = makeCanvas(
    Math.max(1, Math.round(w * factor)),
    Math.max(1, Math.round(h * factor)),
  );
  try {
    exportContext(canvas).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Keep the PNG/XML contract, but let the browser encode off the
    // interactive path instead of synchronously building a large data URL.
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw Error("Ein Bild konnte nicht erstellt werden.");
    return {
      width: canvas.width,
      height: canvas.height,
      base64: (await dataURL(blob)).split(",")[1],
    };
  } finally {
    canvas.width = canvas.height = 1;
  }
}

function mask(o) {
  const points =
    o.type === "angle"
      ? MKWAnglePolicy.points(o)
      : o.framePoints?.map(({ x, y }) => ({ x: x * o.w, y: y * o.h }));
  return points?.map(({ x, y }) => ({ x: pt(x), y: pt(y) }));
}

function glow(o) {
  return o.glow > 0 && o.glowAlpha > 0 && hex(o.glowColor)
    ? { size: pt(o.glow), opacity: 100 * o.glowAlpha, color: o.glowColor }
    : undefined;
}

function editablePath(o, origin) {
  const fill = studioPaintRead(o, "fill"),
    stroke = studioPaintRead(o, "stroke");
  const filled = fill.enabled && (o.type === "shape" || o.closed);
  const stroked = stroke.enabled && o.strokeWidth > 0;
  if (
    (!filled && !stroked) ||
    (filled &&
      (fill.kind !== "solid" || fill.alpha !== 1 || !hex(fill.colour))) ||
    (stroked &&
      (stroke.kind !== "solid" ||
        stroke.alpha !== 1 ||
        !hex(stroke.colour) ||
        o.dash !== "solid" ||
        [o.startEnd, o.endEnd].some((end) => end && end !== "none")))
  )
    return null;
  const item = carouselPaperItem(o);
  try {
    const bounds = carouselObjectBounds(o);
    const at = (point) => [pt(point.x - bounds.x), pt(point.y - bounds.y)];
    const contours = (item.children || [item]).map((path) => ({
      open: !path.closed,
      points: path.segments?.map((p) => ({
        anchor: at(p.point),
        left: at(p.point.add(p.handleIn)),
        right: at(p.point.add(p.handleOut)),
      })),
    }));
    if (
      !contours.length ||
      contours.some(
        ({ open, points }) => !points || points.length < (open ? 2 : 3),
      )
    )
      return null;
    return {
      kind: "path",
      ...box(bounds, origin),
      contours,
      color: filled ? fill.colour : undefined,
      stroke: stroked
        ? {
            color: stroke.colour,
            weight: pt(o.strokeWidth),
            cap:
              {
                butt: "ButtEndCap",
                round: "RoundEndCap",
                square: "ProjectingEndCap",
              }[o.lineCap] ?? "ButtEndCap",
            join:
              {
                miter: "MiterEndJoin",
                round: "RoundEndJoin",
                bevel: "BevelEndJoin",
              }[o.lineJoin] ?? "MiterEndJoin",
          }
        : undefined,
    };
  } finally {
    item.remove();
  }
}

function editableText(o, origin) {
  const layout = carouselTextLayout(o);
  const offset = carouselTextOffset(o, layout);
  // Move the text frame to its authored vertical alignment, never burn glyphs
  // into a graphic. Paragraphs remain free to reflow in InDesign.
  const textBox = {
    ...o,
    ...carouselToWorld(o, { x: 0, y: offset }),
    h: Math.max(o.h - offset, layout.height),
  };
  const paragraphs = MKWIDMLTextModel.map(
    { ...textBox, textAnchor: "top", textAlpha: 1 },
    layout,
    (text, start, size) =>
      carouselTypeRuns(o, text, start, size, carouselMeasureContext).runs,
  );
  if (!paragraphs) return null;
  const first = paragraphs[0].runs[0];
  const aligned = MKWIDMLTextModel.alignBaselines(
    paragraphs,
    layout,
    (size) => carouselTextAnchorMetrics(o.font, size).baseline,
  );
  const margins =
    !o.angle &&
    MKWIDMLTextModel.opticalMargins(
      aligned?.paragraphs ?? paragraphs,
      layout,
      o.x - origin.x,
      o.w,
    );
  if (margins) {
    textBox.x += margins.shift;
    textBox.w -= margins.shift;
  }
  return {
    kind: "text",
    ...box(textBox, origin, o.angle),
    size: first.size,
    color: first.color,
    ...aligned,
    paragraphs: margins?.paragraphs ?? aligned?.paragraphs ?? paragraphs,
  };
}

function editableGradient(o, origin) {
  const fill = studioPaintRead(o, "fill");
  const alpha = fill.stops?.[0]?.alpha;
  const blend = {
    "source-over": "Normal",
    multiply: "Multiply",
    screen: "Screen",
  }[o.blend || "source-over"];
  if (
    !blend ||
    !fill.enabled ||
    !["linear", "radial"].includes(fill.kind) ||
    fill.stops.length < 2 ||
    fill.stops.length > 32 ||
    fill.stops.some(
      (stop, index) =>
        !hex(stop.colour) ||
        !(stop.alpha >= 0 && stop.alpha <= 1) ||
        (index < fill.stops.length - 1 && (stop.mid ?? 0.5) !== 0.5) ||
        !Number.isFinite(stop.at) ||
        stop.at < 0 ||
        stop.at > 1 ||
        (index > 0 && stop.at <= fill.stops[index - 1].at),
    )
  )
    return null;
  const solidOpacity = fill.stops.every((stop) => stop.alpha === alpha);
  if (
    !solidOpacity &&
    (fill.kind !== "linear" ||
      !fill.stops.every((stop) => stop.colour === fill.stops[0].colour))
  )
    return null;
  let { start, end } = carouselGradientPoints(o);
  if (!start || !end) return null;
  let frame = o;
  let polygon = mask(o);
  if (o.angle) {
    // Bake the rotation into vector coordinates, not pixels. The frame and
    // gradient then share the same axes in IDML; both remain editable.
    const corners = carouselFramePoints(o).map(({ x, y }) =>
      carouselToWorld(o, { x: x * o.w, y: y * o.h }),
    );
    const xs = corners.map(({ x }) => x),
      ys = corners.map(({ y }) => y);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    frame = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    const local = (p) => ({ x: p.x - x, y: p.y - y });
    polygon = corners.map(local).map(({ x, y }) => ({ x: pt(x), y: pt(y) }));
    start = local(carouselToWorld(o, start));
    end = local(carouselToWorld(o, end));
  }
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  const length = pt(fill.kind === "radial" ? Math.max(1, distance) : distance);
  if (!Number.isFinite(length) || length <= 0 || length > 12000) return null;
  if (solidOpacity && alpha === 0) return undefined;
  if (polygon && polygon.length < 3) return null;
  const placement = {
    start: [pt(start.x), pt(start.y)],
    length,
    angle: Math.round(((-Math.atan2(dy, dx) * 180) / Math.PI) * 1e6) / 1e6,
  };
  const shape = { kind: "rect", ...box(frame, origin), polygon };
  const opacity = 100 * (o.opacity ?? 1);
  if (!solidOpacity)
    return {
      ...shape,
      color: fill.stops[0].colour,
      blend: { mode: blend, opacity },
      feather: {
        ...placement,
        stops: fill.stops.map(({ at, alpha }) => ({
          at: 100 * at,
          opacity: 100 * alpha,
        })),
      },
    };
  return {
    ...shape,
    gradient: {
      ...placement,
      type: fill.kind === "radial" ? "Radial" : "Linear",
      blend,
      opacity: opacity * alpha,
      stops: fill.stops.map(({ at, colour }) => ({
        at: 100 * at,
        color: colour,
      })),
    },
  };
}

// Photoshop's merged preview is per source image, never per slide.
async function photoSmartObject(o, source, bitmap, png, photo, signal) {
  const { width, height } = png;
  const fit = photo.width / width;
  if (!Number.isFinite(fit) || fit <= 0) return null;
  const blur = carouselEffectValue(o, "blur") / fit;
  const noise = carouselEffectValue(o, "noise");
  if (
    !Number.isFinite(blur) ||
    blur > 1000 ||
    !Number.isFinite(noise) ||
    noise > 100
  )
    return null;
  const codec = await loadPSDLibrary();
  signal?.throwIfAborted();
  const canvas = makeCanvas(width, height);
  try {
    const ctx = exportContext(canvas);
    if (blur) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(bitmap, 0, 0, width, height);
    ctx.filter = "none";
    if (noise) {
      const pixels = ctx.getImageData(0, 0, width, height);
      let seed = o.effectSeed ?? 2166136261;
      if (o.effectSeed === undefined)
        for (const char of o.id)
          seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
      for (let i = 0; i < pixels.data.length; i += 4) {
        if (!pixels.data[i + 3]) continue;
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const offset = (((seed >>> 0) / 4294967295) * 2 - 1) * noise * 1.27;
        for (let c = 0; c < 3; c++) pixels.data[i + c] += offset;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    const registry = MKWPSD.sources();
    const layer = await MKWPSD.placed(
      { name: o.name || "Foto", left: 0, top: 0, canvas },
      registry,
      { ...source, width, height, data: "data:image/png;base64," + png.base64 },
      [0, 0, width, 0, width, height, 0, height],
    );
    layer.placedLayer.filter = MKWPSD.filters(o, fit);
    signal?.throwIfAborted();
    const bytes = codec.writePsd({
      width,
      height,
      children: [layer],
      linkedFiles: registry.files,
      canvas,
    });
    if (bytes.byteLength > 11000000) return null;
    return {
      width,
      height,
      format: "psd",
      base64: (await dataURL(new Blob([bytes]))).split(",")[1],
    };
  } finally {
    canvas.width = canvas.height = 1;
  }
}

async function editableItem(o, origin, context) {
  const effects = carouselHasEffects(o);
  if (
    effects &&
    (!["image", "angle"].includes(o.type) || MKWAnglePolicy.solid(o))
  )
    return null;
  if (o.type === "text")
    return o.text?.trim() ? editableText(o, origin) : undefined;
  if (o.type === "gradient") return editableGradient(o, origin);
  if (carouselIsVector(o)) return editablePath(o, origin);
  if (o.type === "angle" && MKWAnglePolicy.solid(o)) {
    return hex(o.angleColour)
      ? {
          kind: "rect",
          ...box(o, origin, o.angle),
          color: o.angleColour,
          polygon: mask(o),
          glow: glow(o),
        }
      : null;
  }
  if (o.type === "logo") {
    const asset = await context.encode(
      await carouselLogoImage(o, context.project),
    );
    return {
      kind: "image",
      ...box(o, origin, o.angle),
      name: "Logo-" + context.index + ".png",
      base64: asset.base64,
      dx: 0,
      dy: 0,
      scale: 1,
      basis: [pt(o.w) / asset.width, 0, 0, pt(o.h) / asset.height],
    };
  }
  if (!["image", "angle"].includes(o.type)) return null;
  const source = context.images.get(o.imageId);
  if (!source) return o.type === "image" && !o.imageId ? undefined : null;
  const bitmap = await image(source.data);
  const png = await context.encode(bitmap);
  const photo = MKWPhotoTransform.geometry(o, source);
  const asset = effects
    ? await photoSmartObject(o, source, bitmap, png, photo, context.signal)
    : png;
  if (!asset) return null;
  const rotation = (photo.angle * Math.PI) / 180;
  const cos = Math.cos(rotation),
    sin = Math.sin(rotation);
  const sx = (pt(photo.width) * photo.flipX) / asset.width;
  const sy = (pt(photo.height) * photo.flipY) / asset.height;
  const basis = [cos * sx, sin * sx, -sin * sy, cos * sy];
  return {
    kind: "image",
    ...box(o, origin, o.angle),
    name: "Bild-" + context.index + "." + (asset.format || "png"),
    format: asset.format,
    base64: asset.base64,
    basis,
    scale: Math.abs(sx),
    dx: pt(photo.x) - (basis[0] * asset.width + basis[2] * asset.height) / 2,
    dy: pt(photo.y) - (basis[1] * asset.width + basis[3] * asset.height) / 2,
    polygon: mask(o),
    glow: o.type === "angle" ? glow(o) : undefined,
  };
}

async function sponsorInk(layout, frame, project, objects, signal, pageIndex) {
  if (!layout.transparent) return layout.colour;
  const fallback = frame.bg || layout.colour;
  if (layout.logoMode !== "auto") return fallback;

  // Match the Studio sampler's footprint and its floor/ceil pixel boundaries,
  // including bars rotated along the left or right edge.
  const width = Math.min(
    layout.width,
    Math.max(...layout.groups.map(({ x, w }) => x + w)),
  );
  const height = Math.min(
    layout.height,
    Math.max(...layout.groups.map(({ y, h }) => y + h)),
  );
  const x = layout.x;
  const y = layout.vertical ? frame.h - width : layout.y;
  const right = x + (layout.vertical ? height : width);
  const bottom = y + (layout.vertical ? width : height);
  const left = Math.max(0, Math.floor(x)),
    top = Math.max(0, Math.floor(y)),
    sampleWidth = Math.min(frame.w, Math.ceil(right)) - left,
    sampleHeight = Math.min(frame.h, Math.ceil(bottom)) - top;
  if (!(sampleWidth > 0 && sampleHeight > 0)) return fallback;
  const region = {
    x: frame.x + left,
    y: frame.y + top,
    w: sampleWidth,
    h: sampleHeight,
  };
  if (!objects.some((o) => overlaps(region, carouselPaintBounds(o, true))))
    return fallback;

  // Paint only the strip footprint at export scale. The renderer can normalize
  // logo order; use a new carousel object so the saved snapshot stays untouched.
  const canvas = makeCanvas(sampleWidth, sampleHeight);
  try {
    const ctx = exportContext(canvas);
    ctx.translate(-left, -top);
    await carouselPaint(
      ctx,
      pageIndex,
      1,
      false,
      null,
      null,
      () => !signal?.aborted,
      image,
      { ...project, carousel: { ...project.carousel } },
      true,
      false,
    );
    signal?.throwIfAborted();
    // A tainted raster cannot be used as evidence for an automatic choice.
    ctx.getImageData(0, 0, 1, 1);
    if (layout.vertical) {
      ctx.translate(layout.x, frame.h);
      ctx.rotate(-Math.PI / 2);
    } else ctx.translate(layout.x, layout.y);
    return sponsorBackgroundTone(ctx, layout, fallback);
  } catch (error) {
    signal?.throwIfAborted();
    if (error.name === "SecurityError") return null;
    throw error;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

async function sponsorItems(board, frame, context, objects, signal, pageIndex) {
  const r = MKWSponsors.layout({ ...board, w: frame.w, h: frame.h });
  if (!r) return [];
  const world = (x, y) =>
    r.vertical
      ? { x: frame.x + r.x + y, y: frame.y + frame.h - x }
      : { x: frame.x + r.x + x, y: frame.y + r.y + y };
  const rotation = r.vertical ? -90 : 0;
  const at = (x, y, w, h) => box({ ...world(x, y), w, h }, frame, rotation);
  const ink = await sponsorInk(
    r,
    frame,
    context.project,
    objects,
    signal,
    pageIndex,
  );
  if (!ink) return null;
  const color = MKWSponsors.labelColour(r, ink);
  const items = [];
  const band = { x: 0, y: 0, w: r.width, h: r.height };
  if (!r.transparent)
    items.push({
      kind: "rect",
      ...at(0, 0, r.width, r.height),
      color: r.colour,
    });
  const assets = new Map(context.project.logos.map((a) => [a.id, a]));
  for (const group of r.groups) {
    signal?.throwIfAborted();
    const size = 24 * r.unit;
    if (group.name.trim()) {
      const ctx = carouselMeasureContext;
      ctx.save();
      ctx.font = `${size}px ${fontFamily("Replica LL")}`;
      const measured = ctx.measureText(group.name);
      ctx.restore();
      const label = {
        x: group.x + (measured.actualBoundingBoxLeft || 0),
        y: group.y,
        w: Math.min(
          r.width - group.x,
          Math.max(group.w, measured.width + size),
        ),
        h: size * 1.5,
      };
      if (measured.width > group.w + 0.001 || !contains(band, label))
        return null;
      items.push({
        kind: "text",
        ...at(label.x, label.y, label.w, label.h),
        size: pt(size),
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
                size: pt(size),
                color,
                leading: pt(size * 1.2),
                tracking: 0,
                baselineShift: 0,
                underline: false,
                strike: false,
              },
            ],
          },
        ],
      });
    }
    for (const logo of group.logos) {
      signal?.throwIfAborted();
      const asset = assets.get(logo.id);
      if (!asset) return null;
      const x = Math.max(logo.x, 0),
        y = Math.max(logo.y, 0);
      const w = Math.min(r.width, logo.x + logo.w) - x,
        h = Math.min(r.height, logo.y + logo.h) - y;
      if (w <= 0 || h <= 0) return null;
      const mode = MKWSponsors.mode(logo, ink, r);
      const bitmap = await context.encode(
        await sponsorBitmap(asset, mode, ink, r),
      );
      const composite = MKWSponsors.composite(mode, ink, r);
      const blend = { multiply: "Multiply", screen: "Screen" }[composite];
      items.push({
        kind: "image",
        ...at(x, y, w, h),
        name:
          "Sponsorlogo-" + (pageIndex + 1) + "-" + (items.length + 1) + ".png",
        base64: bitmap.base64,
        scale: 1,
        basis: [pt(logo.w) / bitmap.width, 0, 0, pt(logo.h) / bitmap.height],
        dx: pt(logo.x - x),
        dy: pt(logo.y - y),
        ...(blend && { blend: { opacity: 100, mode: blend } }),
      });
    }
  }
  return items.map((item) => ({ ...item, spreadRole: "decoration" }));
}

// Deliberately fail closed on unimplemented object types/effects: these are
// listed by original layer name and never written as flattened slides.
export async function prepareObjectIDML(project, name, options = {}) {
  const {
    pageIds = null,
    join = !project.campaign,
    signal,
    progress = () => {},
  } = options;
  const c = project.carousel;
  const { pages, frames, spreads } = planObjectIDMLPages(
    project,
    pageIds,
    join,
  );
  const assets = new WeakMap();
  const images = new Map(project.images.map((im) => [im.id, im]));
  const objects = c.objects.filter(
    (o) => carouselObjectVisible(o, c) && (o.opacity ?? 1) > 0,
  );
  const folders = new Map(
    (c.folders ?? []).map((f, index) => [
      f.id,
      {
        folder: f,
        group: {
          id: index,
          name: String(f.name || "Ordner")
            .replace(/[\x00-\x1f\x7f]/g, " ")
            .slice(0, 160),
          locked: f.locked === true,
        },
      },
    ]),
  );
  const unsupported = new Set();
  let index = 0,
    total = 0;
  const context = {
    project,
    images,
    signal,
    get index() {
      return index;
    },
    async encode(bitmap) {
      if (!assets.has(bitmap)) assets.set(bitmap, pngAsset(bitmap));
      return assets.get(bitmap);
    },
  };
  const sponsorBoards = carouselSponsorBoards(project, frames);
  for (const page of pages) {
    signal?.throwIfAborted();
    const f = page.frame;
    if (hex(f.bg) && f.bg.toLowerCase() !== "#ffffff")
      page.items.push({ kind: "rect", ...box(f, f), color: f.bg });
    const board = sponsorBoards[page.index];
    if (board?.family?.enabled || board?.campaignLegacyTexts)
      unsupported.add("Seitengebundene Kampagnenelemente");
    if (board?.sponsors?.enabled) {
      const decoration = await sponsorItems(
        board,
        f,
        context,
        objects,
        signal,
        page.index,
      );
      if (!decoration)
        unsupported.add("Sponsorenleiste auf Slide " + (page.index + 1));
      else {
        for (const item of decoration) total += item.base64?.length ?? 0;
        if (total > 45000000)
          throw Error("IDML-Datei zu gross. Bitte weniger Seiten auswählen.");
        page.items.push(...decoration);
      }
    }
  }
  for (const spread of spreads) {
    const entries = spread.pages.map(({ page }) => page);
    const [first] = entries;
    const origin = { ...first.frame, w: spread.width, h: spread.height };
    const island = join && !!first.rowId;
    if (
      island &&
      spread.pages.some(
        ({ page: { frame }, x, y }) =>
          frame.x !== origin.x + x || frame.y !== origin.y + y,
      )
    )
      throw Error(
        "Die Slides dieses Druckbogens liegen im Designer nicht direkt nebeneinander.",
      );
    for (const o of objects) {
      signal?.throwIfAborted();
      const bounds = carouselObjectBounds(o);
      const ownerClip = MKWCarouselPolicy.contentFrame(c, o);
      if (!entries.some(({ frame }) => overlaps(bounds, frame))) continue;
      if (ownerClip && !overlaps(ownerClip, origin)) continue;
      if (o.type === "text" && !o.text?.trim()) continue;
      const folder = folders.get(o.folderId);
      if (
        (o.pageFragment && ownerClip && !contains(ownerClip, bounds)) ||
        (!island && !contains(origin, bounds)) ||
        (island &&
          ownerClip &&
          !contains(ownerClip, origin) &&
          !contains(ownerClip, bounds)) ||
        (folder && carouselHasEffects(folder.folder))
      ) {
        unsupported.add(o.name || o.type);
        continue;
      }
      index++;
      const mode = {
        "source-over": "Normal",
        multiply: "Multiply",
        screen: "Screen",
      }[o.blend || "source-over"];
      const opacity =
        (o.opacity ?? 1) * (o.type === "text" ? (o.textAlpha ?? 1) : 1);
      if (opacity === 0) continue;
      const converted =
        mode && Number.isFinite(opacity) && opacity > 0 && opacity <= 1
          ? await editableItem(o, origin, context)
          : null;
      if (converted === null) {
        unsupported.add(o.name || o.type);
        continue;
      }
      if (!converted) continue;
      if (o.type !== "gradient" && (opacity !== 1 || mode !== "Normal"))
        converted.blend = { opacity: opacity * 100, mode };
      if (island) converted.spreadRole = "artwork";
      if (folder) converted.group = folder.group;
      total += converted.base64?.length ?? 0;
      if (total > 45000000)
        throw Error("IDML-Datei zu gross. Bitte weniger Seiten auswählen.");
      first.items.push(converted);
    }
    progress(
      "IDML: " + entries.length + " Seite(n) im Druckbogen vorbereitet.",
    );
  }
  if (unsupported.size)
    throw Error(
      "Noch nicht ohne Rasterung übertragbar: " +
        [...unsupported].slice(0, 8).join(", ") +
        ". Es wurde keine unvollständige Datei gespeichert.",
    );
  return {
    name: name.slice(0, 80),
    join,
    mixed: true,
    pages: pages.map(({ width, height, rowId, rowIndex, items }) => ({
      w: width,
      h: height,
      rowId,
      rowIndex,
      items,
    })),
  };
}
