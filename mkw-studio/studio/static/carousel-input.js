"use strict";
// Designer input: see ARCHITECTURE.md for ownership and load order.
function carouselOrigin() {
  return $("#carouselArtwork")?.getBoundingClientRect();
}
function carouselPoint(ev) {
  const rect = carouselOrigin();
  return {
    x: (ev.clientX - rect.left) / carouselZoom,
    y: (ev.clientY - rect.top) / carouselZoom,
  };
}

function carouselHit(
  pt,
  { includeLocked = false, preciseStroke = false } = {},
) {
  return [...p.carousel.objects].reverse().find((o) => {
    const contentFrame = MKWCarouselPolicy.contentFrame(p.carousel, o);
    if (contentFrame) {
      const a = contentFrame;
      if (
        !a ||
        pt.x < a.x ||
        pt.x > a.x + a.w ||
        pt.y < a.y ||
        pt.y > a.y + a.h
      )
        return false;
    }
    if (
      !carouselObjectVisible(o) ||
      (!includeLocked && carouselObjectLocked(o))
    )
      return false;
    const local = carouselToLocal(o, pt),
      hit = { x: o.x + local.x, y: o.y + local.y };
    if (carouselIsVector(o))
      return carouselVectorHit(o, hit, preciseStroke ? 0 : undefined);
    if (local.x < 0 || local.x > o.w || local.y < 0 || local.y > o.h)
      return false;
    if (
      o.type !== "angle" &&
      !(["image", "gradient"].includes(o.type) && o.framePoints)
    )
      return true;
    const ctx = makeCanvas(1, 1).getContext("2d");
    return ctx.isPointInPath(
      o.type === "angle" ? carouselAngleMask(o) : carouselImageMask(o),
      local.x,
      local.y,
    );
  });
}

function carouselListen(ev, move, finish, cancel = finish, shape = false) {
  ev.preventDefault();
  let pending = null,
    last = ev,
    frame = 0;
  const flush = () => {
    frame = 0;
    if (!pending) return;
    const event = pending;
    pending = null;
    last = event;
    move(event);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };
  const onMove = (e) => {
    if (e.pointerId !== ev.pointerId) return;
    pending = e;
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const onUp = (e) => {
    if (e.pointerId !== ev.pointerId) return;
    stop();
    // A release may carry a newer position than the last coalesced move.
    const position = pending || last;
    if (
      e.type === "pointerup" &&
      (e.clientX !== position.clientX || e.clientY !== position.clientY)
    )
      pending = e;
    flush();
    carouselUI.drag = null;
    carouselUI.snapLines = [];
    carouselDrawSnap();
    finish(e);
  };
  const onCancel = (e) => {
    if (e.pointerId !== ev.pointerId) return;
    if (shape) carouselUI.drag.cancel();
    else onUp(e);
  };
  carouselUI.drag = {
    shape,
    cancel: () => {
      stop();
      pending = null;
      carouselUI.drag = null;
      carouselUI.snapLines = [];
      carouselDrawSnap();
      cancel(ev);
    },
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}

function carouselPointer(ev) {
  if (!p.carousel.n) return;
  if (
    busy ||
    carouselUI.drag ||
    ev.button !== 0 ||
    ev.target.closest(
      "textarea,button,input,select,.carousel-inline-text,.campaign-card",
    )
  )
    return;
  carouselEndText();
  const pt = carouselPoint(ev),
    tool = carouselUI.space ? "hand" : carouselUI.tool;
  if (tool === "hand") {
    const v = $("#carouselViewport"),
      x = ev.clientX,
      y = ev.clientY,
      sx = v.scrollLeft,
      sy = v.scrollTop;
    carouselListen(
      ev,
      (e) => {
        v.scrollLeft = sx - (e.clientX - x);
        v.scrollTop = sy - (e.clientY - y);
      },
      () => {},
    );
    return;
  }
  if (tool === "zoom") {
    carouselSetZoom(carouselZoom * (ev.altKey ? 0.8 : 1.25), ev);
    return;
  }
  if (tool === "builder") {
    carouselBuilderPointer(ev, pt);
    return;
  }
  if (tool === "curve") {
    carouselCurvePointer(ev, pt);
    return;
  }
  if (
    carouselUI.vectorPoints &&
    tool === "select" &&
    carouselSelected()[0]?.type === "path"
  ) {
    carouselPathMarquee(ev, pt);
    return;
  }
  if (tool === "path") {
    if (!carouselPathDraft) {
      if (!ev.altKey && carouselPathEndpointHit(pt)) {
        carouselPathPointer(ev, pt);
        return;
      }
      const selected = carouselSelected()[0];
      if (selected?.type === "path") {
        const segment = carouselNearestSegment(selected, pt);
        if (segment) {
          if (!ev.altKey) carouselInsertPathPointAt(selected, segment);
          return;
        }
      }
      const o = carouselHit(pt);
      if (carouselIsVector(o)) {
        carouselSelect([o.id]);
        carouselStartPointEditing(o);
        return;
      }
    }
    carouselPathPointer(ev, pt);
    return;
  }
  if (tool === "shape") {
    carouselCreateDrag(ev, tool, pt);
    return;
  }
  const hit = carouselHit(pt);
  if (p.carousel.pageStructure) {
    const page = MKWCarouselPolicy.frames(p.carousel).find(
      (a) => pt.x >= a.x && pt.x < a.x + a.w && pt.y >= a.y && pt.y < a.y + a.h,
    );
    if (page) {
      carouselUI.slide = null;
      carouselRow({ pageId: page.id });
    }
  }
  if (tool === "text" && hit?.type === "text") {
    carouselSelect([hit.id]);
    carouselEditText(hit);
    return;
  }
  if (tool === "gradient" && hit?.type === "gradient") {
    carouselSelect([hit.id]);
    if (["linear", "radial"].includes(studioPaintRead(hit).kind))
      carouselGradientDrag(ev, hit);
    return;
  }
  if (["text", "image", "gradient", "angle"].includes(tool)) {
    carouselCreateDrag(ev, tool, pt);
    return;
  }
  if (hit) {
    if (ev.shiftKey) {
      const ids = new Set(carouselSelected().map((o) => o.id));
      ids.has(hit.id) ? ids.delete(hit.id) : ids.add(hit.id);
      carouselSelect([...ids]);
      return;
    }
    if (!carouselUI.ids.has(hit.id)) carouselSelect([hit.id]);
    carouselUI.content = tool === "content" || carouselUI.content;
    carouselMove(ev);
    return;
  }
  if (!ev.shiftKey) carouselSelect([]);
  carouselMarquee(ev, pt, ev.shiftKey);
}

function carouselCreateDrag(ev, type, start) {
  const page =
    p.carousel.pageStructure &&
    (MKWCarouselPolicy.pageAtPoint(p.carousel, start) || carouselRow()?.page);
  const anchor = carouselSnap(
    start.x,
    start.y,
    { w: 0, h: 0 },
    ev.ctrlKey || ev.metaKey,
    [],
  );
  start = { x: anchor.x, y: anchor.y };
  const project = p,
    shape = type === "shape" ? carouselVectorDefaults(type) : null,
    preview = shape ? carouselShapePreview(project) : null,
    sketch = preview ? null : document.createElement("div");
  if (sketch) {
    sketch.className = "carousel-marquee";
    $("#carouselSelectionOverlay").append(sketch);
  }
  const clear = () => {
    preview?.remove();
    sketch?.remove();
  };
  let rect = { x: start.x, y: start.y, w: 1, h: 1 },
    moved = false;
  const drawable = () =>
    (!shape || moved) &&
    rect.w * carouselZoom >= 5 &&
    rect.h * carouselZoom >= 5;
  carouselListen(
    ev,
    (e) => {
      if (p !== project) return;
      const end = carouselPoint(e);
      moved ||= Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) >= 5;
      let w = Math.abs(end.x - start.x),
        h = Math.abs(end.y - start.y);
      if (e.shiftKey) w = h = Math.max(w, h);
      rect = {
        x: end.x < start.x ? start.x - w : start.x,
        y: end.y < start.y ? start.y - h : start.y,
        w: Math.max(1, w),
        h: Math.max(1, h),
      };
      rect = carouselSnapResize(
        rect,
        (end.y < start.y ? "n" : "s") + (end.x < start.x ? "w" : "e"),
        e.ctrlKey || e.metaKey,
        e.shiftKey,
        false,
        [],
      );
      if (type === "angle") {
        rect.direction = MKWAnglePolicy.drawingDirection(rect.w, rect.h);
        if (rect.direction === "left") {
          // The left profile projects 45° arms across half this height.
          // Keep room for the full stroke even when the drag is narrow.
          rect.w = Math.max(
            rect.w,
            rect.h / 2 + MKWAnglePolicy.defaults.thickness * Math.SQRT2,
          );
        }
        sketch.textContent =
          rect.direction === "down" ? "Spitze unten" : "Spitze links";
        sketch.classList.add("carousel-angle-draft");
        sketch.setAttribute("aria-hidden", "true");
      }
      carouselUI.snapLines = [...anchor.guides, ...rect.guides];
      carouselDrawSnap();
      if (preview) {
        preview.draw(
          drawable() ? { type, ...shape, ...rect, pageId: page?.id } : null,
        );
        return;
      }
      Object.assign(sketch.style, {
        left: rect.x * carouselZoom + "px",
        top: rect.y * carouselZoom + "px",
        width: rect.w * carouselZoom + "px",
        height: rect.h * carouselZoom + "px",
      });
    },
    async () => {
      clear();
      if (p !== project || (shape && busy)) return;
      if (!drawable()) {
        status("Rahmen durch Ziehen aufziehen.");
        return;
      }
      const inherited =
        p.campaign && type === "text"
          ? await MKWCampaignUI.textChoice(rect)
          : {};
      if (p !== project || inherited === null) return;
      const o = carouselObject(type, {
        ...shape,
        ...inherited,
        ...(page ? { pageId: page.id } : {}),
        ...(type === "angle" ? { direction: rect.direction } : {}),
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
      });
      carouselUI.tool = type === "shape" ? "shape" : "select";
      carouselToolUI();
      if (!o) return;
      if (type === "text") carouselEditText(o);
      else if (type === "image") carouselFile(o.id);
    },
    clear,
    !!shape || type === "angle",
  );
}

function carouselMarquee(ev, start, add) {
  const existing = add ? carouselSelected().map((o) => o.id) : [],
    sketch = document.createElement("div");
  sketch.className = "carousel-marquee";
  $("#carouselSelectionOverlay").append(sketch);
  let end = start;
  carouselListen(
    ev,
    (e) => {
      end = carouselPoint(e);
      Object.assign(sketch.style, {
        left: Math.min(start.x, end.x) * carouselZoom + "px",
        top: Math.min(start.y, end.y) * carouselZoom + "px",
        width: Math.abs(end.x - start.x) * carouselZoom + "px",
        height: Math.abs(end.y - start.y) * carouselZoom + "px",
      });
    },
    () => {
      const x = Math.min(start.x, end.x),
        y = Math.min(start.y, end.y),
        w = Math.abs(end.x - start.x),
        h = Math.abs(end.y - start.y);
      const found = p.carousel.objects.filter((o) => {
        const bounds = carouselObjectBounds(o);
        return (
          !carouselObjectLocked(o) &&
          carouselObjectVisible(o) &&
          bounds.x < x + w &&
          bounds.x + bounds.w > x &&
          bounds.y < y + h &&
          bounds.y + bounds.h > y
        );
      });
      carouselSelect([...new Set([...existing, ...found.map((o) => o.id)])]);
    },
    () => sketch.remove(),
  );
}

function carouselSnapLines(excluded = [...carouselUI.ids]) {
  const c = p.carousel,
    extent = MKWCarouselPolicy.extent(c),
    xs = [0, extent.w],
    ys = [0, extent.h];
  for (let i = 0; i < c.n; i++) {
    const a = MKWCarouselPolicy.frame(c, i);
    xs.push(a.x, a.x + a.w, a.x + a.w / 2, ...MKWDesignerGrid.lines(c, i).x);
    ys.push(a.y, a.y + a.h, a.y + a.h / 2, ...MKWDesignerGrid.lines(c, i).y);
  }
  for (const o of c.objects)
    if (carouselObjectVisible(o) && !excluded.includes(o.id)) {
      const bounds = carouselObjectBounds(o);
      xs.push(bounds.x, bounds.x + bounds.w, bounds.x + bounds.w / 2);
      ys.push(bounds.y, bounds.y + bounds.h, bounds.y + bounds.h / 2);
    }
  carouselVectorSnapTargets(xs, ys, excluded);
  return { x: [...new Set(xs)], y: [...new Set(ys)] };
}

function carouselNearestSnap(values, lines) {
  const tolerance = studioPreferences.snapDistance / carouselZoom;
  let best = null;
  for (const value of values)
    for (const line of lines) {
      const delta = line - value;
      if (
        Math.abs(delta) <= tolerance &&
        (!best || Math.abs(delta) < Math.abs(best.delta))
      )
        best = { delta, line };
    }
  return best;
}

function carouselSnap(x, y, bounds, disabled = false, excluded, anchors = []) {
  const guides = [];
  if (disabled || !carouselUI.snap) return { x, y, guides };
  const lines = carouselSnapLines(excluded),
    sx = carouselNearestSnap(
      [
        x,
        x + bounds.w,
        x + bounds.w / 2,
        ...anchors.map((point) => x + point.x),
      ],
      lines.x,
    ),
    sy = carouselNearestSnap(
      [
        y,
        y + bounds.h,
        y + bounds.h / 2,
        ...anchors.map((point) => y + point.y),
      ],
      lines.y,
    );
  if (sx) {
    x += sx.delta;
    guides.push({ axis: "x", value: sx.line });
  }
  if (sy) {
    y += sy.delta;
    guides.push({ axis: "y", value: sy.line });
  }
  return { x, y, guides };
}

function carouselSnapResize(
  rect,
  corner,
  disabled = false,
  preserve = false,
  symmetric = false,
  excluded,
) {
  // Snap the dragged edge; the opposite edge (or Alt centre) remains the anchor.
  const result = { ...rect, guides: [] };
  if (disabled || !carouselUI.snap) return result;
  const lines = carouselSnapLines(excluded),
    horizontal = /[ew]/.test(corner),
    vertical = /[ns]/.test(corner),
    west = corner.includes("w"),
    north = corner.includes("n");
  const sx = horizontal
      ? carouselNearestSnap([west ? rect.x : rect.x + rect.w], lines.x)
      : null,
    sy = vertical
      ? carouselNearestSnap([north ? rect.y : rect.y + rect.h], lines.y)
      : null;
  const setSize = (w, h) => ({
    x: symmetric
      ? rect.x + (rect.w - w) / 2
      : west
        ? rect.x + rect.w - w
        : rect.x,
    y: symmetric
      ? rect.y + (rect.h - h) / 2
      : north
        ? rect.y + rect.h - h
        : rect.y,
    w,
    h,
  });
  if (preserve) {
    const candidates = [];
    if (sx) {
      const w = rect.w + sx.delta * (west ? -1 : 1) * (symmetric ? 2 : 1);
      candidates.push({
        w,
        h: (w * rect.h) / rect.w,
        delta: Math.abs(sx.delta),
      });
    }
    if (sy) {
      const h = rect.h + sy.delta * (north ? -1 : 1) * (symmetric ? 2 : 1);
      candidates.push({
        w: (h * rect.w) / rect.h,
        h,
        delta: Math.abs(sy.delta),
      });
    }
    const best = candidates
      .filter((r) => r.w >= 10 && r.h >= 10)
      .sort((a, b) => a.delta - b.delta)[0];
    if (best) Object.assign(result, setSize(best.w, best.h));
  } else {
    const w =
        rect.w + (sx ? sx.delta * (west ? -1 : 1) * (symmetric ? 2 : 1) : 0),
      h = rect.h + (sy ? sy.delta * (north ? -1 : 1) * (symmetric ? 2 : 1) : 0);
    Object.assign(result, setSize(w >= 10 ? w : rect.w, h >= 10 ? h : rect.h));
  }
  if (sx && Math.abs((west ? result.x : result.x + result.w) - sx.line) < 0.001)
    result.guides.push({ axis: "x", value: sx.line });
  if (
    sy &&
    Math.abs((north ? result.y : result.y + result.h) - sy.line) < 0.001
  )
    result.guides.push({ axis: "y", value: sy.line });
  return result;
}

function carouselDrawSnap() {
  const root = $("#carouselSnapOverlay");
  if (!root) return;
  const c = p.carousel,
    s = carouselZoom;
  const extent = MKWCarouselPolicy.extent(c),
    key = JSON.stringify([s, extent.w, extent.h, carouselUI.snapLines]);
  if (root.dataset.lines === key) return;
  root.dataset.lines = key;
  root.innerHTML = carouselUI.snapLines
    .map(
      (line) =>
        `<div class="carousel-snap-line ${line.axis === "x" ? "vertical" : "horizontal"}" style="${line.axis === "x" ? `left:${line.value * s}px;height:${extent.h * s}px` : `top:${line.value * s}px;width:${extent.w * s}px`}"></div>`,
    )
    .join("");
}

function carouselMove(ev) {
  let objects = carouselSelected().filter((o) => !carouselObjectLocked(o));
  if (!objects.length) return;
  const project = p,
    selectedBefore = new Set(carouselUI.ids),
    selectionBefore = carouselSelection,
    start = carouselPoint(ev),
    content =
      carouselUI.content &&
      objects.length === 1 &&
      carouselHasImage(objects[0]);
  let begun = false,
    rejected = false,
    original,
    bounds,
    anchors,
    historyBefore,
    futureBefore;
  let dropHint = null,
    dropPage = null;
  const clearDrop = () => {
    dropHint?.remove();
    dropHint = null;
    dropPage = null;
  };
  const targetAt = (event) => {
    if (
      content ||
      p.campaign ||
      !p.carousel.pageStructure ||
      objects.some((o) => o.pageFragment)
    )
      return null;
    const page = MKWCarouselPolicy.pageAtPoint(
      p.carousel,
      carouselPoint(event),
    );
    if (
      !page ||
      objects.every((o) =>
        p.carousel.pageStructure?.groups.some(
          (ids) => ids.includes(o.pageId) && ids.includes(page.id),
        ),
      )
    )
      return null;
    return page;
  };
  const showDrop = (event) => {
    const page = targetAt(event);
    if (page?.id === dropPage?.id) return;
    clearDrop();
    if (!page) return;
    dropPage = page;
    const frame = MKWCarouselPolicy.contentFrame(p.carousel, {
      pageId: page.id,
      artboardScoped: true,
    });
    if (!frame) return;
    dropHint = document.createElement("div");
    dropHint.className = "carousel-row-drop-hint";
    dropHint.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = "Hierher verschieben";
    dropHint.append(label);
    Object.assign(dropHint.style, {
      left: frame.x * carouselZoom + "px",
      top: frame.y * carouselZoom + "px",
      width: frame.w * carouselZoom + "px",
      height: frame.h * carouselZoom + "px",
    });
    $("#carouselSelectionOverlay").append(dropHint);
  };
  carouselListen(
    ev,
    (e) => {
      if (rejected || p !== project) return;
      const pt = carouselPoint(e);
      let dx = pt.x - start.x,
        dy = pt.y - start.y;
      if (!begun && Math.hypot(dx, dy) * carouselZoom < 3) return;
      if (!begun) {
        if (ev.altKey && !content && !carouselCanAddObjects(objects.length)) {
          rejected = true;
          return;
        }
        historyBefore = history.slice();
        futureBefore = future;
        checkpoint();
        if (ev.altKey && !content) {
          const originals = objects;
          objects = originals.map((o) => {
            const copy = clone(o);
            copy.id = uid();
            p.carousel.objects.push(copy);
            return copy;
          });
          MKWTemplateModel.remapLinks(originals, objects);
          carouselUI.ids = new Set(objects.map((o) => o.id));
          carouselSelection = objects.at(-1).id;
        }
        original = objects.map(clone);
        bounds = carouselBounds(original);
        anchors = original
          .filter((o) => o.type === "angle")
          .map((o) => {
            const tip = carouselAngleTip(o);
            return { x: tip.x - bounds.x, y: tip.y - bounds.y };
          });
        begun = true;
      }
      if (e.shiftKey) {
        const angle =
            (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4,
          length = Math.hypot(dx, dy);
        dx = Math.cos(angle) * length;
        dy = Math.sin(angle) * length;
      }
      carouselUI.snapLines = [];
      if (content) {
        const o = objects[0],
          base = original[0];
        const delta = carouselRotatePoint({ x: dx, y: dy }, -(o.angle || 0));
        o.panX = base.panX + delta.x;
        o.panY = base.panY + delta.y;
      } else {
        const snap = e.shiftKey
          ? carouselSnapConstrained(
              bounds,
              dx,
              dy,
              bounds,
              e.ctrlKey || e.metaKey,
              anchors,
            )
          : carouselSnap(
              bounds.x + dx,
              bounds.y + dy,
              bounds,
              e.ctrlKey || e.metaKey,
              undefined,
              anchors,
            );
        carouselUI.snapLines = snap.guides;
        objects.forEach((o, i) => {
          o.x = original[i].x + snap.x - bounds.x;
          o.y = original[i].y + snap.y - bounds.y;
        });
      }
      showDrop(e);
      carouselRefreshMove();
      carouselCoordinates(objects);
    },
    (event) => {
      const target =
        p === project && begun && event.type === "pointerup"
          ? targetAt(event)
          : null;
      clearDrop();
      if (p !== project) return;
      if (begun) {
        for (const o of objects) {
          if (
            target &&
            !p.carousel.pageStructure.groups.some(
              (ids) => ids.includes(o.pageId) && ids.includes(target.id),
            )
          )
            o.pageId = target.id;
          carouselAssignArtboard(o);
        }
        changed(false);
        if (target) status("Auswahl in andere Reihe verschoben.");
      }
      carouselPanel();
    },
    () => {
      clearDrop();
      if (!begun || p !== project) return;
      if (ev.altKey && !content) {
        const copies = new Set(objects.map((o) => o.id));
        p.carousel.objects = p.carousel.objects.filter(
          (o) => !copies.has(o.id),
        );
      } else
        objects.forEach((o, i) => {
          for (const key of Object.keys(o))
            if (!(key in original[i])) delete o[key];
          Object.assign(o, original[i]);
        });
      history = historyBefore;
      future = futureBefore;
      carouselUI.ids = selectedBefore;
      carouselSelection = selectionBefore;
      carouselRefreshMove();
      carouselPanel();
    },
    true,
  );
}

function carouselResize(ev, corner) {
  const objects = carouselSelected().filter((o) => !carouselObjectLocked(o));
  if (!objects.length) return;
  const rotation = objects.length === 1 ? objects[0].angle || 0 : 0,
    projectPoint = (e) => carouselRotatePoint(carouselPoint(e), -rotation),
    start = projectPoint(ev),
    originals = objects.map(clone),
    base = originals.map((o) => {
      const copy = clone(o);
      if (rotation) {
        const q = carouselRotatePoint(copy, -rotation);
        copy.x = q.x;
        copy.y = q.y;
        copy.angle = 0;
      }
      return copy;
    }),
    singleAngle = base.length === 1 && base[0].type === "angle",
    angleBounds = singleAngle ? carouselSelectionLocalBounds(base[0]) : null,
    b = angleBounds
      ? {
          ...angleBounds,
          x: base[0].x + angleBounds.x,
          y: base[0].y + angleBounds.y,
        }
      : carouselBounds(base);
  let begun = false;
  carouselListen(
    ev,
    (e) => {
      if (!begun) {
        checkpoint();
        begun = true;
      }
      const pt = projectPoint(e),
        dx = pt.x - start.x,
        dy = pt.y - start.y;
      let w = Math.max(
          10,
          b.w + (corner.includes("e") ? dx : corner.includes("w") ? -dx : 0),
        ),
        h = Math.max(
          10,
          b.h + (corner.includes("s") ? dy : corner.includes("n") ? -dy : 0),
        );
      const scaleText =
        e.shiftKey || (corner.length === 2 && MKWTextResize.active(objects));
      const preserve =
        scaleText ||
        objects.some(
          (o) =>
            o.type === "angle" || o.type === "logo" || (!rotation && o.angle),
        );
      if (preserve) {
        if (corner === "n" || corner === "s") w = (h * b.w) / b.h;
        else if (corner === "e" || corner === "w") h = (w * b.h) / b.w;
        else {
          const scale = Math.max(w / b.w, h / b.h);
          w = b.w * scale;
          h = b.h * scale;
        }
      }
      let x = corner.includes("w") ? b.x + b.w - w : b.x,
        y = corner.includes("n") ? b.y + b.h - h : b.y;
      if (e.altKey) {
        x = b.x + (b.w - w) / 2;
        y = b.y + (b.h - h) / 2;
      }
      const snap = carouselSnapResize(
        { x, y, w, h },
        corner,
        !!rotation || e.ctrlKey || e.metaKey,
        preserve,
        e.altKey,
      );
      ({ x, y, w, h } = snap);
      carouselUI.snapLines = snap.guides;
      let typography;
      try {
        typography = objects.map((o, i) =>
          scaleText && o.type === "text"
            ? MKWTextEdit.scale(base[i], w / b.w)
            : null,
        );
      } catch (error) {
        status(error, "error");
        return;
      }
      objects.forEach((o, i) => {
        const old = base[i];
        o.x = x + ((old.x - b.x) * w) / b.w;
        o.y = y + ((old.y - b.y) * h) / b.h;
        o.w = (old.w * w) / b.w;
        o.h = (old.h * h) / b.h;
        if (singleAngle) {
          // Thickness stays in artwork pixels; re-anchor to the actual resized
          // shape rather than assuming the old visual bounds scaled linearly.
          const tight = carouselSelectionLocalBounds(o);
          const anchorX = e.altKey ? 0.5 : corner.includes("w") ? 1 : 0;
          const anchorY = e.altKey ? 0.5 : corner.includes("n") ? 1 : 0;
          o.x = x + anchorX * (w - tight.w) - tight.x;
          o.y = y + anchorY * (h - tight.h) - tight.y;
        }
        if (rotation) {
          const q = carouselRotatePoint(o, rotation);
          o.x = q.x;
          o.y = q.y;
        }
        if (typography[i]) Object.assign(o, typography[i]);
      });
      carouselRefresh();
      carouselCoordinates(objects);
    },
    () => {
      if (begun) {
        changed(false);
      }
      carouselPanel();
    },
    () => {
      objects.forEach((o, i) => {
        for (const key of Object.keys(o))
          if (!(key in originals[i])) delete o[key];
        Object.assign(o, clone(originals[i]));
      });
      carouselRefresh();
      carouselPanel();
    },
  );
}

function carouselCoordinates(objects) {
  const b = carouselBounds(objects);
  if (b)
    $("#carouselCoordinates").textContent =
      `X ${Math.round(b.x)} · Y ${Math.round(b.y)} · ${Math.round(b.w)} × ${Math.round(b.h)} px`;
}

function carouselGradientDrag(ev, o, key = null) {
  checkpoint();
  const update = (e) => {
    const pt = carouselToLocal(o, carouselPoint(e)),
      point = { x: pt.x / o.w, y: pt.y / o.h };
    if (key) o[key] = point;
    else o.gradientEnd = point;
    carouselRefresh();
  };
  if (!key) {
    const pt = carouselToLocal(o, carouselPoint(ev));
    o.gradientStart = { x: pt.x / o.w, y: pt.y / o.h };
    o.gradientEnd = { ...o.gradientStart };
  }
  carouselListen(ev, update, () => {
    changed(false);
    carouselPanel();
  });
}

let carouselGestureZoom = null;
