"use strict";
// Beta export: the editable topmost objects stay separate; the rest keeps its
// rendered appearance as a placed background. Never change the source project.
const idmlPt = (px) => Math.round(px * 750) / 1000;
async function idmlPNG(canvas) {
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("Ein Bild konnte nicht erstellt werden.");
  return (await dataURL(blob)).split(",")[1];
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
        base64: await idmlPNG(canvas),
      };
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
}

function idmlGlow(o, frame, project, leavePageEdge = false) {
  if (
    !(o.glow > 0) ||
    !(o.glowAlpha > 0) ||
    !/^#[0-9a-f]{6}$/i.test(o.glowColor)
  )
    return null;
  leavePageEdge &&=
    MKWAnglePolicy.points(o).every((point) => {
      const { x, y } = carouselToWorld(o, point);
      return (
        x >= frame.x - 3999 &&
        x <= frame.x + frame.w + 3999 &&
        y >= frame.y - 3999 &&
        y <= frame.y + frame.h + 3999
      );
    }) && MKWAnglePolicy.points(o).length === 6;
  const bounds = carouselPaintBounds(o);
  const clip = MKWCarouselPolicy.contentFrame(project.carousel, o) ?? frame;
  const inside = (f) =>
    bounds.x > f.x &&
    bounds.y > f.y &&
    bounds.x + bounds.w < f.x + f.w &&
    bounds.y + bounds.h < f.y + f.h;
  // At a seam, InDesign would illuminate the newly clipped edge. Keep the
  // Studio-rendered halo for that case instead.
  const samePage = ["x", "y", "w", "h"].every(
    (key) => clip[key] === frame[key],
  );
  if (!(leavePageEdge && samePage) && (!inside(frame) || !inside(clip)))
    return null;
  return {
    size: Math.min(600, idmlPt(o.glow)),
    opacity: o.glowAlpha * 100,
    color: o.glowColor,
    preserveBoundary: leavePageEdge && samePage,
  };
}
function idmlSimplePolygon(points) {
  if (points.length < 3 || MKWPolygonClip.area(points) < 0.001) return false;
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
        return false;
    }
  }
  return true;
}

function idmlAngle(o, frame, project, leavePageEdge) {
  const local = MKWAnglePolicy.points(o);
  const mask = local.map((point) => carouselToWorld(o, point));
  const owner = MKWCarouselPolicy.contentFrame(project.carousel, o);
  const same = (a, b) =>
    Math.abs(a.x - b.x) < 0.0001 && Math.abs(a.y - b.y) < 0.0001;
  const glow = idmlGlow(o, frame, project, leavePageEdge);
  const clip = glow?.preserveBoundary
    ? mask
    : MKWPolygonClip.rectangle(
        owner ? MKWPolygonClip.rectangle(mask, owner) : mask,
        frame,
      );
  const points = clip.filter(
    (point, i) => !same(point, clip[(i + clip.length - 1) % clip.length]),
  );
  if (points.length < 3 || MKWPolygonClip.area(points) < 1) return null;
  // A concave shape clipped into disconnected pieces has overlapping edges
  // on the crop line. Don't write those as a single editable frame.
  if (!idmlSimplePolygon(points)) return null;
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
  if (glow) {
    rect.glow = glow;
    if (glow.preserveBoundary) rect.allowPageEdge = true;
  }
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
function idmlPhotoHasCustomFrame(o, allowPolygon = false) {
  return (
    (!allowPolygon && o.framePoints?.length) ||
    o.framePath?.length ||
    o.path?.length ||
    (o.shape && o.shape !== "rectangle") ||
    o.cornerRadius ||
    o.radius ||
    o.mask ||
    o.roundFrame
  );
}

// Keep the Studio appearance as the PSD composite and the complete source
// photo (including pixels outside the visible rectangle) in one Smart Object.
function idmlSmartPhoto(o, frame, project, signal) {
  const { x, y, w, h } = o;
  if (
    o.type !== "image" ||
    !carouselHasEffects(o) ||
    o.angle ||
    o.pageFragment ||
    o.folderId ||
    (o.opacity ?? 1) !== 1 ||
    (o.blend && o.blend !== "source-over") ||
    idmlPhotoHasCustomFrame(o) ||
    ![x, y, w, h].every(Number.isInteger) ||
    w < 1 ||
    h < 1 ||
    w * h > 3000000
  )
    return null;
  const owner = MKWCarouselPolicy.contentFrame(project.carousel, o) ?? frame;
  if (
    [frame, owner].some(
      (b) => x < b.x || y < b.y || x + w > b.x + b.w || y + h > b.y + b.h,
    )
  )
    return null;
  const source = project.images.find((item) => item.id === o.imageId);
  if (!source || !(source.width > 0 && source.height > 0)) return null;
  const geometry = MKWPhotoTransform.geometry(o, source);
  if (!Number.isFinite(geometry.scale) || geometry.scale <= 0) return null;
  return async (name) => {
    const canvas = makeCanvas(w, h);
    const location = {
      kind: "image",
      x: idmlPt(x - frame.x),
      y: idmlPt(y - frame.y),
      w: idmlPt(w),
      h: idmlPt(h),
      scale: 0.75,
      dx: 0,
      dy: 0,
    };
    try {
      const local = { ...o, x: 0, y: 0 };
      await carouselPaintEffect(
        exportContext(canvas),
        local,
        1,
        image,
        project,
      );
      signal?.throwIfAborted();
      try {
        const codec = await loadPSDLibrary();
        signal?.throwIfAborted();
        const bitmap = await image(source.data, project);
        signal?.throwIfAborted();
        const reduction = Math.min(
          1,
          2400 / Math.max(source.width, source.height),
        );
        const original = makeCanvas(
          Math.max(1, Math.round(source.width * reduction)),
          Math.max(1, Math.round(source.height * reduction)),
        );
        try {
          exportContext(original).drawImage(
            bitmap,
            0,
            0,
            original.width,
            original.height,
          );
          const registry = MKWPSD.sources();
          const layer = await MKWPSD.placed(
            { name: o.name || "Foto", left: 0, top: 0, canvas },
            registry,
            {
              ...source,
              data: "data:image/png;base64," + (await idmlPNG(original)),
              width: original.width,
              height: original.height,
            },
            MKWPSD.designerTransform(local, source),
            MKWPSD.rectangle(0, 0, w, h),
          );
          layer.placedLayer.filter = MKWPSD.filters(
            o,
            geometry.scale / reduction,
          );
          signal?.throwIfAborted();
          const bytes = codec.writePsd({
            width: w,
            height: h,
            canvas,
            children: [layer],
            linkedFiles: registry.files,
          });
          if (bytes.byteLength <= 11000000)
            return {
              ...location,
              name: name.replace(/\.png$/, ".psd"),
              format: "psd",
              base64: (
                await dataURL(
                  new Blob([bytes], { type: "image/vnd.adobe.photoshop" }),
                )
              ).split(",")[1],
            };
        } finally {
          original.width = original.height = 1;
        }
      } catch (error) {
        if (signal?.aborted) throw error;
        // Export the appearance separately if the optional PSD codec fails.
      }
      return {
        ...location,
        name,
        base64: await idmlPNG(canvas),
        effectFallback: true,
      };
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
}

// Folder effects are applied once to a layered, embedded Photoshop document.
function idmlSmartFolder(folder, members, frame, project, signal) {
  if (project.campaign || members.length > 12 || members.length < 1)
    return null;
  const pad = Math.ceil(carouselEffectValue(folder, "blur") * 4) + 2;
  const boxes = members.map((o) => carouselPaintBounds(o));
  const left = Math.floor(Math.min(...boxes.map((b) => b.x)) - pad);
  const top = Math.floor(Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w)) + pad);
  const bottom = Math.ceil(Math.max(...boxes.map((b) => b.y + b.h)) + pad);
  const w = right - left,
    h = bottom - top;
  const inside = (a, b) =>
    a.x >= b.x &&
    a.y >= b.y &&
    a.x + a.w <= b.x + b.w &&
    a.y + a.h <= b.y + b.h;
  const bounds = { x: left, y: top, w, h };
  if (!inside(bounds, frame) || w < 1 || h < 1 || w * h > 2000000) return null;
  if (
    boxes.reduce((sum, b) => sum + Math.ceil(b.w + 1) * Math.ceil(b.h + 1), 0) >
    5000000
  )
    return null;
  if (
    members.some((o, i) => {
      const member = { ...o, folderId: undefined };
      return (
        o.pageFragment ||
        (o.opacity ?? 1) !== 1 ||
        (o.blend && o.blend !== "source-over") ||
        !inside(
          boxes[i],
          MKWCarouselPolicy.contentFrame(project.carousel, o) ?? frame,
        ) ||
        !["text", "image", "shape"].includes(o.type) ||
        (o.type === "shape" &&
          (o.shapeKind !== "rect" ||
            o.angle ||
            o.radius ||
            !o.fillEnabled ||
            studioPaintRead(o, "fill").kind !== "solid" ||
            (o.strokeEnabled !== false && o.strokeWidth > 0))) ||
        !idmlNativeObject(member, frame, project, false)
      );
    })
  )
    return null;

  return {
    bounds,
    native: async (name) => {
      const composite = makeCanvas(w, h),
        raw = makeCanvas(w, h),
        allocated = [];
      const current = () => !signal?.aborted;
      const location = {
        kind: "image",
        x: idmlPt(left - frame.x),
        y: idmlPt(top - frame.y),
        w: idmlPt(w),
        h: idmlPt(h),
        scale: 0.75,
        dx: 0,
        dy: 0,
      };
      const paint = (ctx, objects) =>
        carouselPaint(
          ctx,
          null,
          1,
          true,
          null,
          objects,
          current,
          image,
          project,
          true,
          false,
          false,
        );
      try {
        const out = exportContext(composite);
        out.translate(-left, -top);
        await carouselPaintFolderEffect(
          out,
          folder,
          members,
          1,
          current,
          image,
          project,
          true,
          frame,
        );
        signal?.throwIfAborted();
        try {
          const codec = await loadPSDLibrary();
          signal?.throwIfAborted();
          const rawContext = exportContext(raw);
          rawContext.translate(-left, -top);
          await paint(rawContext, members);
          const registry = MKWPSD.sources(),
            children = [];
          for (const [i, o] of members.entries()) {
            signal?.throwIfAborted();
            const box = boxes[i],
              x = Math.floor(box.x),
              y = Math.floor(box.y);
            const bitmap = makeCanvas(
              Math.ceil(box.x + box.w) - x,
              Math.ceil(box.y + box.h) - y,
            );
            allocated.push(bitmap);
            const context = exportContext(bitmap);
            context.translate(-x, -y);
            await paint(context, [o]);
            const layer = {
              name: o.name || "Ebene",
              left: x - left,
              top: y - top,
              canvas: bitmap,
            };
            if (o.type === "text")
              layer.text = MKWPSD.text(o, carouselTextLayout(o), -left, -top);
            else if (o.type === "shape") {
              MKWPSD.fill(
                layer,
                studioPaintRead(o, "fill").colour,
                MKWPSD.rectangle(o.x - left, o.y - top, o.w, o.h),
              );
            } else {
              const source = project.images.find(
                (item) => item.id === o.imageId,
              );
              const original = await image(source.data, project);
              signal?.throwIfAborted();
              const ratio = Math.min(
                1,
                2400 / Math.max(source.width, source.height),
              );
              const pixels = makeCanvas(
                Math.max(1, Math.round(source.width * ratio)),
                Math.max(1, Math.round(source.height * ratio)),
              );
              try {
                exportContext(pixels).drawImage(
                  original,
                  0,
                  0,
                  pixels.width,
                  pixels.height,
                );
                const local = { ...o, x: o.x - left, y: o.y - top };
                await MKWPSD.placed(
                  layer,
                  registry,
                  {
                    ...source,
                    data: "data:image/png;base64," + (await idmlPNG(pixels)),
                    width: pixels.width,
                    height: pixels.height,
                  },
                  MKWPSD.designerTransform(local, source),
                  MKWPSD.imageMask(local),
                );
              } finally {
                pixels.width = pixels.height = 1;
              }
            }
            children.push(layer);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
          signal?.throwIfAborted();
          const data = new Uint8Array(
            codec.writePsd({
              width: w,
              height: h,
              canvas: raw,
              children,
              linkedFiles: registry.files,
            }),
          );
          const id = uid();
          const layer = {
            name: folder.name || "Ordner",
            left: 0,
            top: 0,
            canvas: composite,
            placedLayer: {
              id,
              placed: uid(),
              type: "raster",
              width: w,
              height: h,
              transform: [0, 0, w, 0, w, h, 0, h],
              resolution: { value: 72, units: "Density" },
              filter: MKWPSD.filters(folder),
            },
          };
          const bytes = codec.writePsd({
            width: w,
            height: h,
            canvas: composite,
            children: [layer],
            linkedFiles: [
              { id, name: "Ordner-Ebenen.psd", type: "8BPS", data },
            ],
          });
          if (bytes.byteLength <= 11000000)
            return {
              ...location,
              name: name.replace(/\.png$/, ".psd"),
              format: "psd",
              base64: (
                await dataURL(
                  new Blob([bytes], { type: "image/vnd.adobe.photoshop" }),
                )
              ).split(",")[1],
            };
        } catch (error) {
          if (signal?.aborted) throw error;
        }
        return {
          ...location,
          name,
          base64: await idmlPNG(composite),
          effectFallback: true,
        };
      } finally {
        for (const canvas of [...allocated, raw, composite])
          canvas.width = canvas.height = 1;
      }
    },
  };
}

function idmlNativeGradient(o, rect, paint) {
  const alpha = paint.stops[0]?.alpha;
  const blend = {
    "source-over": "Normal",
    multiply: "Multiply",
    screen: "Screen",
  }[o.blend || "source-over"];
  if (
    !blend ||
    !(alpha > 0 && alpha <= 1) ||
    !paint.enabled ||
    !["linear", "radial"].includes(paint.kind) ||
    paint.stops.length < 2 ||
    paint.stops.length > 32 ||
    paint.stops.some(
      (stop, i) =>
        stop.alpha !== alpha ||
        (stop.mid ?? 0.5) !== 0.5 ||
        !/^#[0-9a-f]{6}$/i.test(stop.colour) ||
        !Number.isFinite(stop.at) ||
        stop.at < 0 ||
        stop.at > 1 ||
        (i && stop.at <= paint.stops[i - 1].at),
    )
  )
    return null;
  let start, end;
  if (o.type === "gradient") ({ start, end } = carouselGradientPoints(o));
  else {
    const a = (paint.angle * Math.PI) / 180;
    const dx = (Math.cos(a) * o.w) / 2,
      dy = (Math.sin(a) * o.h) / 2;
    start =
      paint.kind === "radial"
        ? { x: o.w / 2, y: o.h / 2 }
        : { x: o.w / 2 - dx, y: o.h / 2 - dy };
    end = { x: o.w / 2 + dx, y: o.h / 2 + dy };
  }
  const vx = end.x - start.x,
    vy = end.y - start.y;
  const len = Math.hypot(vx, vy);
  if (!Number.isFinite(len) || len < 0.01 || len > 16000) return null;
  if (paint.kind === "radial" && o.type !== "gradient" && paint.centre)
    start = { x: o.w * paint.centre.x, y: o.h * paint.centre.y };
  if (o.framePoints) {
    const points = o.framePoints.map(({ x, y }) => ({
      x: idmlPt(x * o.w),
      y: idmlPt(y * o.h),
    }));
    if (!idmlSimplePolygon(points)) return null;
    rect.polygon = points;
  }
  return async () => ({
    kind: "rect",
    ...rect,
    gradient: {
      type: paint.kind === "linear" ? "Linear" : "Radial",
      blend,
      opacity: alpha * (o.opacity ?? 1) * 100,
      angle: (-Math.atan2(vy, vx) * 180) / Math.PI,
      length: idmlPt(paint.kind === "radial" ? Math.max(1, len) : len),
      start: [idmlPt(start.x), idmlPt(start.y)],
      stops: paint.stops.map(({ at, colour }) => ({
        at: at * 100,
        color: colour,
      })),
    },
  });
}

function idmlNativeObject(o, frame, project, leavePageEdge) {
  const { x, y, w, h } = o;
  if (
    (o.angle && o.type !== "angle" && !carouselIsVector(o)) ||
    o.pageFragment ||
    (o.type !== "gradient" &&
      ((o.opacity ?? 1) !== 1 || (o.blend && o.blend !== "source-over"))) ||
    carouselHasEffects(o) ||
    o.folderId
  )
    return null;
  if (o.type === "angle") return idmlAngle(o, frame, project, leavePageEdge);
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
  if (o.type === "gradient" && o.campaignRole !== "legacy-gradient")
    return idmlNativeGradient(o, rect, studioPaintRead(o, "fill"));
  if (o.type === "shape" && o.shapeKind === "rect") {
    const paint = studioPaintRead(o, "fill");
    if (
      !o.radius &&
      (o.strokeEnabled === false || !(o.strokeWidth > 0)) &&
      ["linear", "radial"].includes(paint.kind)
    )
      return idmlNativeGradient(o, rect, paint);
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
    if (!source || idmlPhotoHasCustomFrame(o, true)) return null;
    if (o.framePoints) {
      const points = o.framePoints.map(({ x, y }) => ({
        x: idmlPt(x * w),
        y: idmlPt(y * h),
      }));
      if (!idmlSimplePolygon(points)) return null;
      rect.polygon = points;
    }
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
      base64: await idmlPNG(canvas),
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
function idmlGroupForJoinedRow(frames, metadata) {
  const leaves = frames.map(({ frame }, index) => ({
    ...metadata[index],
    width: frame.w,
    height: frame.h,
  }));
  const result = new Map();
  for (const spread of MKWIDMLSpreadLayout.plan(leaves, { join: true })) {
    if (!spread.pages[0].page.rowId) continue;
    const members = spread.pages.map(({ index }) => frames[index].frame);
    const first = members[0];
    if (
      members.some(
        (item, i) => item.y !== first.y || item.x !== first.x + i * first.w,
      )
    )
      continue;
    const row = { x: first.x, y: first.y, w: spread.width, h: first.h };
    const group = {
      row,
      members,
      leader: first,
      items: [],
      moved: new Set(),
    };
    for (const member of members) result.set(member, group);
  }
  return result;
}

async function idmlPlanRowArtwork(group, project, signal) {
  const { row, members } = group;
  const c = project.carousel;
  const pad = 3999;
  const domain = {
    x: row.x - pad,
    y: row.y - pad,
    w: row.w + pad * 2,
    h: row.h + pad * 2,
  };
  const items = [];
  const unsupportedAbove = [];
  const hasFolderEffects = new Set(
    (c.folders ?? []).filter(carouselHasEffects).map((f) => f.id),
  );
  const within = (a, b) =>
    a.x >= b.x &&
    a.y >= b.y &&
    a.x + a.w <= b.x + b.w &&
    a.y + a.h <= b.y + b.h;
  for (const o of [...c.objects].reverse()) {
    const clip = MKWCarouselPolicy.contentFrame(c, o);
    const bounds = carouselPaintBounds(o);
    if (
      !carouselObjectVisible(o, c) ||
      (o.opacity ?? 1) <= 0 ||
      (clip && !idmlOverlaps(clip, row)) ||
      !idmlOverlaps(bounds, row)
    )
      continue;
    const clippedElsewhere = clip && !within(row, clip);
    // Rows have a single coordinate space. Remove the Studio edge clip only
    // for an ordinary row object, never a fragment meant for one page.
    const uncut = { ...o, artboardScoped: false };
    const native =
      !o.pageFragment && !clippedElsewhere && within(bounds, domain)
        ? (idmlSmartPhoto(uncut, domain, project, signal) ??
          idmlNativeObject(uncut, domain, project, true))
        : null;
    if (
      !native ||
      unsupportedAbove.some((b) => idmlOverlaps(b, bounds)) ||
      items.length >= 30
    ) {
      unsupportedAbove.push(
        hasFolderEffects.has(o.folderId)
          ? carouselPadEffectBounds(
              bounds,
              4 *
                carouselEffectValue(
                  c.folders.find(({ id }) => id === o.folderId),
                  "blur",
                ),
            )
          : bounds,
      );
    } else {
      items.unshift({
        o,
        native,
        touchesEdge: !members.some((f) => within(carouselObjectBounds(o), f)),
      });
    }
  }
  if (!items.some(({ touchesEdge }) => touchesEdge)) return;
  for (const [j, { o, native }] of items.entries()) {
    signal?.throwIfAborted();
    const item = await native(
      `Studio-Druckbogen-${String(members[0].id ?? "Reihe").replace(/[^A-Za-z0-9_-]/g, "")}-${j + 1}.png`,
    );
    if (!item || Array.isArray(item)) continue;
    // The domain is padded only to select full objects; exported positions are
    // relative to the first real page, not to the padded area.
    group.items.push({
      ...item,
      x: Math.round((item.x - idmlPt(pad)) * 1000) / 1000,
      y: Math.round((item.y - idmlPt(pad)) * 1000) / 1000,
      spreadRole: "artwork",
    });
    group.moved.add(o);
  }
}

export async function prepareStudioIDML(
  project,
  title,
  progress,
  pageIds = null,
  join = false,
  signal,
) {
  signal?.throwIfAborted();
  await document.fonts.ready;
  signal?.throwIfAborted();
  const c = project.carousel,
    frames = MKWCarouselPolicy.frames(c)
      .map((frame, index) => ({ frame, index }))
      .filter(({ frame }) => !pageIds || pageIds.includes(frame.id));
  if (
    !frames.length ||
    frames.length > (project.campaign ? 20 : 100) ||
    frames.some(
      ({ frame: { w, h } }) =>
        ![w, h].every((v) => Number.isInteger(v) && v >= 240 && v <= 4000),
    )
  )
    throw Error(
      "Die IDML-Seiten müssen je 240 bis 4000 px breit und hoch sein. Bitte die Seitenauswahl prüfen.",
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
  if (!project.campaign) {
    for (const [row, group] of (c.pageStructure?.groups ?? []).entries()) {
      const rowId = c.pageStructure.artboardInfo[row]?.id ?? String(row);
      for (const [rowIndex, id] of group.entries())
        rowFor.set(id, { rowId, rowIndex });
    }
  }
  const metadata = frames.map(
    ({ frame, index }) =>
      rowFor.get(frame.id) ??
      (!project.campaign && !MKWCarouselPolicy.isFree(c)
        ? { rowId: "continuous", rowIndex: index }
        : {}),
  );
  const rowCounts = new Map();
  for (const { rowId } of metadata)
    if (rowId) {
      const count = (rowCounts.get(rowId) ?? 0) + 1;
      if (count > MKWIDMLSpreadLayout.maxSpreadPages)
        throw Error(
          "Für IDML sind höchstens 10 Slides pro Reihe möglich. Teile die Reihe im Designer auf oder exportiere eine andere Reihe.",
        );
      rowCounts.set(rowId, count);
    }
  const joined =
    join && !project.campaign
      ? idmlGroupForJoinedRow(frames, metadata)
      : new Map();
  const pages = [];
  let texts = 0,
    images = 0,
    shapes = 0,
    rasterCount = 0,
    totalBase64 = 0;
  const rasterReasons = new Set();
  const countBytes = (items) => {
    totalBase64 += items.reduce(
      (sum, item) => sum + (item.base64?.length ?? 0),
      0,
    );
    if (totalBase64 > 45000000)
      throw Error(
        "IDML-Datei zu gross. Bitte weniger Seiten oder nur die aktive Reihe wählen.",
      );
  };
  for (const [i, { frame, index }] of frames.entries()) {
    signal?.throwIfAborted();
    progress(`IDML: Seite ${i + 1} von ${frames.length} …`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const joinedRow = joined.get(frame);
    if (joinedRow?.leader === frame)
      await idmlPlanRowArtwork(joinedRow, project, signal);
    const moved = joinedRow?.moved;
    const visible = c.objects.filter((o) => {
      if (moved?.has(o)) return false;
      const clip = MKWCarouselPolicy.contentFrame(c, o);
      return (
        carouselObjectVisible(o, c) &&
        (o.opacity ?? 1) > 0 &&
        (!clip || idmlOverlaps(clip, frame)) &&
        idmlOverlaps(carouselPaintBounds(o, !!project.campaign), frame)
      );
    });
    const folders = new Map(
      (c.folders ?? [])
        .filter((folder) => !carouselHasEffects(folder))
        .map((folder, id) => [
          folder.id,
          {
            id,
            name: String(folder.name || "Ordner")
              .replace(/[\x00-\x1f\x7f]/g, " ")
              .slice(0, 160),
            locked: folder.locked === true,
          },
        ]),
    );
    const folderRanges = new Map();
    visible.forEach((o, index) => {
      if (!folders.has(o.folderId)) return;
      if (!folderRanges.has(o.folderId)) folderRanges.set(o.folderId, []);
      folderRanges.get(o.folderId).push(index);
    });
    for (const [id, indexes] of folderRanges)
      if (indexes.at(-1) - indexes[0] + 1 !== indexes.length)
        folders.delete(id);
    const effects = new Map();
    const used = new Set();
    for (const folder of c.folders ?? []) {
      if (!carouselHasEffects(folder)) continue;
      const members = c.objects.filter(
        (o) => o.folderId === folder.id && carouselObjectVisible(o, c),
      );
      if (!members.length || members.some((o) => !visible.includes(o)))
        continue;
      const first = c.objects.indexOf(members[0]);
      const last = c.objects.indexOf(members.at(-1));
      if (
        c.objects
          .slice(first, last + 1)
          .some((o) => o.folderId !== folder.id && carouselObjectVisible(o, c))
      )
        continue;
      const smart = idmlSmartFolder(folder, members, frame, project, signal);
      if (smart) {
        effects.set(members[0], { ...smart, members });
        for (const member of members.slice(1)) used.add(member);
      }
    }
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
        if (used.has(o)) continue;
        const effect = effects.get(o);
        const bounds = effect?.bounds ?? carouselPaintBounds(o);
        const group = folders.get(o.folderId);
        const ungrouped = group ? { ...o, folderId: undefined } : o;
        const native =
          effect?.native ??
          idmlSmartPhoto(ungrouped, frame, project, signal) ??
          idmlNativeObject(ungrouped, frame, project, frames.length === 1) ??
          (project.campaign ? idmlFDText(o, frame) : null) ??
          (project.campaign || o.type === "gradient"
            ? idmlSimpleOverlay(o, frame, index, project, board)
            : null);
        if (
          !native ||
          separated.length >= 80 ||
          rasterAbove.some((raster) => idmlOverlaps(raster, bounds))
        ) {
          rasterAbove.push(bounds);
        } else {
          separated.unshift({ o, native, group, members: effect?.members });
          if (
            o.type === "angle" &&
            o.glow > 0 &&
            o.glowAlpha > 0 &&
            !idmlGlow(o, frame, project, frames.length === 1)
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
    const nativeObjects = new Set(
      separated.flatMap(({ o, members }) => members ?? [o]),
    );
    for (const o of visible)
      if (!nativeObjects.has(o)) {
        rasterCount++;
        rasterReasons.add(
          o.type === "text"
            ? "Text und Typografie"
            : carouselHasEffects(o) || o.folderId
              ? "Effekte oder Ordner"
              : o.type === "image" || o.type === "angle"
                ? "Bildausschnitt oder Form"
                : o.type === "logo"
                  ? "Logo"
                  : "Formen oder Verläufe",
        );
      }
    if (halos.size) rasterReasons.add("Leuchten am Beschnitt");
    const remaining = c.objects.flatMap((o) =>
        halos.has(o)
          ? [halos.get(o)]
          : nativeObjects.has(o) || moved?.has(o)
            ? []
            : [o],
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
        () => !signal?.aborted,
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
        base64: await idmlPNG(canvas),
      });
    } finally {
      canvas.width = canvas.height = 1;
    }
    signal?.throwIfAborted();
    for (const [j, entry] of separated.entries()) {
      signal?.throwIfAborted();
      const native = await entry.native(`Studio-Bild-${i + 1}-${j + 1}.png`);
      for (const item of Array.isArray(native) ? native : [native]) {
        if (!item) continue;
        if (item.kind === "text") texts++;
        else if (["rect", "path"].includes(item.kind)) shapes++;
        else {
          images++;
          if (entry.o.type === "gradient")
            rasterReasons.add("Verlauf als separate Bildebene");
        }
        if (item.effectFallback) rasterReasons.add("Effekte ohne Smartfilter");
        items.push(entry.group ? { ...item, group: entry.group } : item);
      }
    }
    const sponsorItems = await idmlSponsors(
      project,
      frame,
      index,
      board,
      i + 1,
    );
    if (sponsorItems.some((item) => /^Sponsoren-/.test(item.name ?? "")))
      rasterReasons.add("Sponsorenleiste mit Mischmodus");
    if (sponsorItems.some((item) => /^Sponsorentitel-/.test(item.name ?? "")))
      rasterReasons.add("einzelne Sponsorentitel");
    if (joinedRow?.leader === frame) {
      for (const item of joinedRow.items) {
        if (item.kind === "text") texts++;
        else if (["rect", "path"].includes(item.kind)) shapes++;
        else images++;
        if (item.effectFallback) rasterReasons.add("Effekte ohne Smartfilter");
        items.push(item);
      }
    }
    items.push(
      ...(joinedRow
        ? sponsorItems.map((item) => ({ ...item, spreadRole: "decoration" }))
        : sponsorItems),
    );
    countBytes(items);
    pages.push({
      w: frame.w,
      h: frame.h,
      items,
      ...metadata[i],
    });
  }
  return {
    document: { name: title.slice(0, 80), pages, join },
    texts,
    images,
    shapes,
    pages: pages.length,
    rasterCount,
    rasterReasons: [...rasterReasons],
  };
}
