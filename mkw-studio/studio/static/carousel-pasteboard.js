"use strict";
// Only wholly off-artwork objects appear on the pasteboard. Export painting is unchanged.
function carouselOutsideObjects(c = p.carousel) {
  const frames = MKWCarouselPolicy.frames(c);
  return c.objects.filter((object) => {
    if (!carouselObjectVisible(object)) return false;
    const b = carouselObjectBounds(object);
    return !frames.some((frame) => MKWCarouselPolicy.intersects(b, frame));
  });
}
let carouselOutsideCandidates = null;
function carouselUpdateOutsideCandidates() {
  carouselOutsideCandidates = {
    document: p.carousel,
    objects: carouselOutsideObjects(),
  };
}
function carouselPasteboardSpace(viewport, width, height) {
  carouselUpdateOutsideCandidates();
  const pasteboard = $("#carouselPasteboard"),
    artwork = $("#carouselArtwork"),
    old = pasteboard.space,
    x = Math.max(400, Math.round(viewport.clientWidth * 0.8)),
    y = Math.max(250, Math.round(viewport.clientHeight * 0.6));
  let space = { left: x, right: x, top: y, bottom: y };
  if (carouselUI.drag && old) space = old;
  else
    for (const object of carouselOutsideCandidates.objects) {
      const b = carouselObjectBounds(object),
        z = carouselZoom,
        pad = 80;
      space.left = Math.max(space.left, -b.x * z + pad);
      space.top = Math.max(space.top, -b.y * z + pad);
      space.right = Math.max(space.right, (b.x + b.w) * z - width + pad);
      space.bottom = Math.max(space.bottom, (b.y + b.h) * z - height + pad);
    }
  pasteboard.style.width = width + space.left + space.right + "px";
  pasteboard.style.height = height + space.top + space.bottom + "px";
  artwork.style.left = space.left + "px";
  artwork.style.top = space.top + "px";
  if (old) {
    viewport.scrollLeft += space.left - old.left;
    viewport.scrollTop += space.top - old.top;
  }
  pasteboard.space = space;
}
let carouselOutsidePending = null,
  carouselOutsideFrame = 0,
  carouselOutsideRunning = false,
  carouselOutsideGeneration = 0,
  carouselOutsideBuffer = null;
function carouselScheduleOutside() {
  const viewport = $("#carouselViewport"),
    canvas = $("#carouselOutsideCanvas");
  if (!viewport || !canvas) return;
  const candidates =
    carouselOutsideCandidates?.document === p.carousel
      ? carouselOutsideCandidates.objects
      : carouselOutsideObjects();
  if (!candidates.length) {
    if (!canvas.paintEmpty) {
      canvas.width = canvas.height = 1;
      if (carouselOutsideBuffer)
        carouselOutsideBuffer.width = carouselOutsideBuffer.height = 1;
    }
    canvas.paintEmpty = true;
    canvas.hidden = true;
    carouselOutsidePending = null;
    carouselOutsideGeneration++;
    return;
  }
  const left = viewport.scrollLeft,
    top = viewport.scrollTop;
  const cssWidth = viewport.clientWidth,
    cssHeight = viewport.clientHeight;
  const ratio = Math.min(
      2,
      devicePixelRatio || 1,
      Math.sqrt(4000000 / (viewport.clientWidth * viewport.clientHeight)),
    ),
    width = Math.max(1, Math.round(viewport.clientWidth * ratio)),
    height = Math.max(1, Math.round(viewport.clientHeight * ratio)),
    origin = carouselOrigin(),
    rect = viewport.getBoundingClientRect(),
    dx = origin.left - rect.left - viewport.clientLeft,
    dy = origin.top - rect.top - viewport.clientTop,
    region = {
      x: -dx / carouselZoom,
      y: -dy / carouselZoom,
      w: cssWidth / carouselZoom,
      h: cssHeight / carouselZoom,
    },
    objects = candidates.filter((object) => {
      const b = carouselObjectBounds(object),
        pad =
          carouselVisualPadding(object) +
          carouselEffectValue(object, "blur") * 3 +
          carouselEffectValue(carouselFolder(object), "blur") * 4;
      return (
        dx + (b.x + b.w + pad) * carouselZoom >= 0 &&
        dy + (b.y + b.h + pad) * carouselZoom >= 0 &&
        dx + (b.x - pad) * carouselZoom <= viewport.clientWidth &&
        dy + (b.y - pad) * carouselZoom <= viewport.clientHeight
      );
    }),
    sources = [...p.images, ...p.logos].map((asset) => asset.data),
    key = JSON.stringify([
      objects,
      p.carousel.folders,
      dx,
      dy,
      width,
      height,
      carouselZoom,
      carouselUI.editing?.composing ? carouselUI.editing.id : null,
      fontStatus,
    ]);
  if (
    !objects.length &&
    canvas.paintEmpty &&
    canvas.width === width &&
    canvas.height === height
  )
    return;
  if (
    canvas.paintKey === key &&
    canvas.paintProject === p &&
    sources.every((src, i) => src === canvas.paintSources?.[i]) &&
    sources.length === canvas.paintSources?.length
  ) {
    carouselOutsidePending = null;
    carouselOutsideGeneration++;
    return;
  }
  carouselOutsidePending = {
    canvas,
    width,
    height,
    ratio,
    region,
    left,
    top,
    cssWidth,
    cssHeight,
    dx,
    dy,
    objects,
    sources,
    key,
    zoom: carouselZoom,
    project: p,
    editingId: carouselUI.editing?.composing ? carouselUI.editing.id : null,
    generation: ++carouselOutsideGeneration,
  };
  if (!carouselOutsideRunning && !carouselOutsideFrame)
    carouselOutsideFrame = requestAnimationFrame(carouselPaintOutside);
}
async function carouselPaintOutside() {
  carouselOutsideFrame = 0;
  if (carouselOutsideRunning || !carouselOutsidePending) return;
  const job = carouselOutsidePending;
  carouselOutsidePending = null;
  carouselOutsideRunning = true;
  const current = () =>
    job.project === p &&
    job.canvas.isConnected &&
    job.generation === carouselOutsideGeneration;
  let buffer;
  try {
    if (!current()) return;
    if (!job.objects.length) {
      job.canvas.paintEmpty = true;
      job.canvas.width = job.width;
      job.canvas.height = job.height;
      if (carouselOutsideBuffer)
        carouselOutsideBuffer.width = carouselOutsideBuffer.height = 1;
    } else {
      job.canvas.paintEmpty = false;
      buffer = carouselOutsideBuffer ??= makeCanvas(1, 1);
      if (buffer.width !== job.width) buffer.width = job.width;
      if (buffer.height !== job.height) buffer.height = job.height;
      const ctx = buffer.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, buffer.width, buffer.height);
      ctx.scale(job.ratio, job.ratio);
      ctx.translate(job.dx, job.dy);
      await carouselPaint(
        ctx,
        null,
        job.zoom,
        true,
        job.editingId,
        job.objects,
        current,
        previewImage,
        job.project,
        false,
        false,
        true,
        job.region,
      );
      if (!current()) return;
      job.canvas.width = job.width;
      job.canvas.height = job.height;
      job.canvas.getContext("2d").drawImage(buffer, 0, 0);
    }
    Object.assign(job.canvas.style, {
      left: job.left + "px",
      top: job.top + "px",
      width: job.cssWidth + "px",
      height: job.cssHeight + "px",
    });
    job.canvas.hidden = job.canvas.paintEmpty;
    job.canvas.paintKey = job.key;
    job.canvas.paintProject = job.project;
    job.canvas.paintSources = job.sources;
  } catch (error) {
    if (current()) status(error, "error");
  } finally {
    carouselOutsideRunning = false;
    if (carouselOutsidePending && !carouselOutsideFrame)
      carouselOutsideFrame = requestAnimationFrame(carouselPaintOutside);
  }
}
