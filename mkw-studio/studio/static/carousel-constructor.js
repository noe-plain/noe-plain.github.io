"use strict";
let carouselPaperScope = null,
  carouselBuilderCache = null,
  carouselBuilderHover = null,
  carouselBuilderChosen = new Set();
function carouselVectorSnapTargets(xs, ys, excluded) {
  for (const o of p.carousel.objects)
    if (carouselObjectVisible(o) && !excluded.includes(o.id)) {
      if (o.type === "path")
        for (const points of carouselPathContours(o))
          for (const pt of points) {
            const world = carouselToWorld(o, { x: pt.x * o.w, y: pt.y * o.h });
            xs.push(world.x);
            ys.push(world.y);
          }
      else if (["image", "gradient"].includes(o.type) && o.framePoints)
        for (const pt of o.framePoints) {
          xs.push(o.x + pt.x * o.w);
          ys.push(o.y + pt.y * o.h);
        }
    }
}
function carouselSnapPathPoint(pt, points, index, event, excluded) {
  carouselUI.vectorExtension = null;
  if (!carouselUI.snap || event.ctrlKey || event.metaKey || event.shiftKey)
    return { ...pt, guides: [] };
  const targets = carouselSnapLines(excluded),
    selected = carouselUI.vectorNodes || new Set();
  points.forEach((p, i) => {
    if (i !== index && !selected.has(i)) {
      targets.x.push(p.x);
      targets.y.push(p.y);
    }
  });
  const sx = carouselNearestSnap([pt.x], targets.x),
    sy = carouselNearestSnap([pt.y], targets.y);
  let x = pt.x + (sx?.delta || 0),
    y = pt.y + (sy?.delta || 0),
    guides = [];
  if (sx) guides.push({ axis: "x", value: sx.line });
  if (sy) guides.push({ axis: "y", value: sy.line });
  let a, b;
  if (index === 0 && points.length > 1) {
    a = points[1];
    b = points[0];
  } else if (index >= points.length - 1 && points.length > 1) {
    a = points[points.length - 2];
    b = points.at(-1);
  }
  if (a && b) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy),
      projection = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (len * len || 1),
      q = { x: a.x + projection * dx, y: a.y + projection * dy },
      distance = Math.hypot(q.x - pt.x, q.y - pt.y),
      tolerance = studioPreferences.snapDistance / carouselZoom;
    if (projection >= 0.9 && len > 0 && distance <= tolerance) {
      const xyCost = Math.hypot(x - pt.x, y - pt.y);
      if ((!sx && !sy) || distance < xyCost) {
        x = q.x;
        y = q.y;
        guides = [];
      }
      const extend = Math.max(projection, 1) + 80 / (len * carouselZoom);
      carouselUI.vectorExtension = {
        from: a,
        to: { x: a.x + dx * extend, y: a.y + dy * extend },
      };
    }
  }
  return { x, y, guides };
}
function carouselPathMarquee(ev, start) {
  const o = carouselSelected()[0],
    existing = ev.shiftKey ? [...(carouselUI.vectorNodes || [])] : [],
    box = document.createElement("div");
  box.className = "carousel-marquee";
  $("#carouselSelectionOverlay").append(box);
  let end = start;
  carouselListen(
    ev,
    (event) => {
      end = carouselPoint(event);
      Object.assign(box.style, {
        left: Math.min(start.x, end.x) * carouselZoom + "px",
        top: Math.min(start.y, end.y) * carouselZoom + "px",
        width: Math.abs(end.x - start.x) * carouselZoom + "px",
        height: Math.abs(end.y - start.y) * carouselZoom + "px",
      });
    },
    () => {
      const ids = carouselPathWorld(o)
        .map((p, i) =>
          p.x >= Math.min(start.x, end.x) &&
          p.x <= Math.max(start.x, end.x) &&
          p.y >= Math.min(start.y, end.y) &&
          p.y <= Math.max(start.y, end.y)
            ? i
            : null,
        )
        .filter((i) => i !== null);
      carouselUI.vectorNodes = new Set([...existing, ...ids]);
      if (ids.length) carouselUI.vectorNode = ids[0];
      box.remove();
      carouselPanel();
      carouselRefresh();
    },
    () => box.remove(),
  );
}
function carouselPaper() {
  if (!carouselPaperScope) {
    carouselPaperScope = new paper.PaperScope();
    carouselPaperScope.setup(makeCanvas(1, 1));
    carouselPaperScope.settings.insertItems = false;
    carouselPaperScope.view.autoUpdate = false;
  }
  carouselPaperScope.activate();
  return carouselPaperScope;
}
function carouselShapeData(o) {
  const w = o.w,
    h = o.h;
  if (o.type === "path") return carouselPathData(o);
  if (o.shapeKind === "rect") {
    const r = Math.min(o.radius, w / 2, h / 2);
    if (!r) return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
    return `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
  }
  if (o.shapeKind === "ellipse") {
    const k = 0.5522847498307936,
      cx = w / 2,
      cy = h / 2;
    return `M ${w} ${cy} C ${w} ${cy + k * cy} ${cx + k * cx} ${h} ${cx} ${h} C ${cx - k * cx} ${h} 0 ${cy + k * cy} 0 ${cy} C 0 ${cy - k * cy} ${cx - k * cx} 0 ${cx} 0 C ${cx + k * cx} 0 ${w} ${cy - k * cy} ${w} ${cy} Z`;
  }
  const count =
    o.shapeKind === "triangle"
      ? 3
      : o.shapeKind === "star"
        ? o.sides * 2
        : o.sides;
  return (
    Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2,
        r = o.shapeKind === "star" && i % 2 ? o.innerRatio : 1;
      return `${i ? "L" : "M"} ${w / 2 + ((Math.cos(a) * w) / 2) * r} ${h / 2 + ((Math.sin(a) * h) / 2) * r}`;
    }).join(" ") + " Z"
  );
}
function carouselPaperItem(o) {
  const scope = carouselPaper(),
    item = scope.PathItem.create(carouselShapeData(o));
  if (o.angle) item.rotate(o.angle, new scope.Point(0, 0));
  item.translate(new scope.Point(o.x, o.y));
  return item;
}
function carouselPaperValid(item) {
  return (
    (!!item && item.segments?.length > 2 && Math.abs(item.area) > 0.01) ||
    !!item?.children?.some(carouselPaperValid)
  );
}
function carouselPaperObject(item, base, id = uid()) {
  const paths = item.children || [item],
    contours = paths
      .filter((path) => path.segments?.length >= 3)
      .map((path) =>
        path.segments.map((segment) => {
          const p = { x: segment.point.x, y: segment.point.y };
          if (segment.handleIn.length > 0.00001)
            p.in = { x: p.x + segment.handleIn.x, y: p.y + segment.handleIn.y };
          if (segment.handleOut.length > 0.00001)
            p.out = {
              x: p.x + segment.handleOut.x,
              y: p.y + segment.handleOut.y,
            };
          return p;
        }),
      );
  if (!contours.length) return null;
  if (contours.reduce((n, c) => n + c.length, 0) > 4000)
    throw Error(
      "Das Ergebnis ist zu komplex. Bitte weniger Formen kombinieren.",
    );
  const o = {
    ...clone(base),
    id,
    type: "path",
    closed: true,
    startEnd: "none",
    endEnd: "none",
  };
  delete o.contours;
  carouselSetPathContours(o, contours);
  carouselKeepVectorImage(o, base);
  return o;
}
function carouselConstructorSources() {
  return carouselSelected().filter(
    (o) =>
      carouselIsVector(o) &&
      (o.type === "shape" || o.closed) &&
      !carouselObjectLocked(o) &&
      carouselObjectVisible(o),
  );
}
const carouselBooleanActions = [
  ["unite", "Vereinen", "Alle Flächen verbinden.", "M3 3h12v6h6v12H9v-6H3z"],
  [
    "subtract",
    "Abziehen",
    "Die folgenden Formen von der ersten abziehen.",
    "M3 3h12v6H9v6H3z",
  ],
  [
    "intersect",
    "Schnittmenge",
    "Nur die gemeinsame Fläche behalten.",
    "M9 9h6v6H9z",
  ],
  [
    "exclude",
    "Ausschliessen",
    "Nur Flächen ausserhalb der Überschneidung behalten.",
    "M3 3h12v6H9v6H3z M15 9h6v12H9v-6h6z",
  ],
];
function carouselBooleanIcon(result) {
  // Two sample shapes: the retained result is solid; removed pieces are outlines.
  return `<svg class="constructor-result-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="constructor-originals" d="M3 3h12v12H3z M9 9h12v12H9z"/><path d="${result}" fill="currentColor"/></svg>`;
}
function carouselConstructorPanel(panel) {
  const sources = carouselConstructorSources();
  const ready = sources.length >= 2;
  panel.innerHTML = `<section class="carousel-property-section constructor-inspector" data-inspector-section="content">
    <h4>Formen kombinieren</h4>
    <p>${ready ? `${sources.length} geschlossene Formen ausgewählt. Für «Abziehen» bleibt die erste Form die Basis.` : "Wähle mindestens zwei sichtbare, ungesperrte und geschlossene Formen oder Pfade mit Umschalt-Klick."}</p>
    ${
      ready
        ? `<div class="constructor-actions">${carouselBooleanActions
            .map(
              ([key, name, explanation, result]) =>
                `<button type="button" data-boolean="${key}" aria-description="${explanation}">${carouselBooleanIcon(result)}<span>${name}</span></button>`,
            )
            .join(
              "",
            )}</div><p>${sources.length <= 12 ? "Ziehe über Bereiche, um sie direkt zu verbinden. Mit Alt/Option entfernst du Bereiche." : "Direkt auf der Fläche lassen sich 2–12 Formen verbinden. Die Buttons oben wirken auf die ganze Auswahl."}</p>`
        : ""
    }
  </section>`;
  panel
    .querySelectorAll("[data-boolean]")
    .forEach(
      (button) =>
        (button.onclick = () => carouselBoolean(button.dataset.boolean)),
    );
}
function carouselBoolean(operation) {
  const sources = carouselConstructorSources();
  if (sources.length < 2) return;
  try {
    let result = carouselPaperItem(sources[0]);
    for (const source of sources.slice(1))
      result = result[operation](carouselPaperItem(source), { insert: false });
    const object = carouselPaperValid(result)
      ? carouselPaperObject(result, sources[0])
      : null;
    checkpoint();
    const ids = new Set(sources.map((o) => o.id)),
      c = p.carousel,
      index = c.objects.findIndex((o) => ids.has(o.id));
    c.objects = c.objects.filter((o) => !ids.has(o.id));
    if (object) c.objects.splice(index, 0, object);
    carouselSelection = object?.id || null;
    carouselUI.ids = new Set(object ? [object.id] : []);
    carouselUI.tool = "select";
    carouselBuilderCache = null;
    changed();
  } catch (e) {
    status("Formen konnten nicht kombiniert werden: " + e.message);
  }
}
function carouselBuilderRegions() {
  const sources = carouselConstructorSources(),
    key = JSON.stringify(sources);
  if (carouselBuilderCache?.key === key) return carouselBuilderCache;
  if (sources.length < 2 || sources.length > 12) return null;
  const items = sources.map((o) => ({ o, path: carouselPaperItem(o) }));
  let regions = [];
  for (const item of items) {
    let remainder = item.path.clone({ insert: false }),
      next = [];
    for (const region of regions) {
      const overlap = region.path.intersect(item.path, { insert: false }),
        rest = region.path.subtract(item.path, { insert: false });
      if (carouselPaperValid(rest)) next.push({ path: rest, o: region.o });
      if (carouselPaperValid(overlap)) next.push({ path: overlap, o: item.o });
      remainder = remainder.subtract(region.path, { insert: false });
    }
    if (carouselPaperValid(remainder))
      next.push({ path: remainder, o: item.o });
    regions = next;
    if (regions.length > 96)
      throw Error("Bitte weniger überlappende Formen auswählen.");
  }
  return (carouselBuilderCache = { key, items, regions });
}
function carouselBuilderPointer(ev, pt) {
  const hit = carouselHit(pt),
    sources = carouselConstructorSources();
  if (sources.length < 2) {
    if (hit && carouselIsVector(hit) && (hit.type === "shape" || hit.closed)) {
      const ids = new Set(carouselUI.ids);
      ids.add(hit.id);
      carouselSelect([...ids]);
    }
    return;
  }
  try {
    const cache = carouselBuilderRegions();
    if (!cache) {
      status("Bitte 2–12 geschlossene Formen auswählen.");
      return;
    }
    const scope = carouselPaper(),
      hitRegion = (point) =>
        cache.regions.findIndex((region) =>
          region.path.contains(new scope.Point(point.x, point.y)),
        ),
      first = hitRegion(pt);
    if (first < 0) {
      if (hit) {
        const ids = new Set(carouselUI.ids);
        ids.add(hit.id);
        carouselSelect([...ids]);
      }
      return;
    }
    carouselBuilderChosen = new Set([first]);
    carouselBuilderHover = first;
    carouselConstructorOverlay();
    carouselListen(
      ev,
      (event) => {
        const i = hitRegion(carouselPoint(event));
        if (i >= 0) carouselBuilderChosen.add(i);
        carouselBuilderHover = i;
        carouselConstructorOverlay();
      },
      (event) => {
        try {
          let region = null;
          for (const i of carouselBuilderChosen)
            region = region
              ? region.unite(cache.regions[i].path, { insert: false })
              : cache.regions[i].path.clone({ insert: false });
          const replacements = new Map();
          for (const item of cache.items) {
            const rest = item.path.subtract(region, { insert: false });
            replacements.set(
              item.o.id,
              carouselPaperValid(rest)
                ? carouselPaperObject(rest, item.o, item.o.id)
                : null,
            );
          }
          const merged = event.altKey
              ? null
              : carouselPaperObject(region, cache.regions[first].o),
            last = cache.items.at(-1).o.id,
            next = [];
          for (const o of p.carousel.objects) {
            if (replacements.has(o.id)) {
              if (replacements.get(o.id)) next.push(replacements.get(o.id));
            } else next.push(o);
            if (o.id === last && merged) next.push(merged);
          }
          checkpoint();
          p.carousel.objects = next;
          carouselUI.ids = new Set(
            [...replacements.values(), merged].filter(Boolean).map((o) => o.id),
          );
          carouselSelection = merged?.id || [...carouselUI.ids].at(-1) || null;
          carouselBuilderChosen.clear();
          carouselBuilderCache = null;
          changed();
        } catch (e) {
          status(e, "error");
        }
      },
      () => {
        carouselBuilderChosen.clear();
        carouselConstructorOverlay();
      },
    );
  } catch (e) {
    status(e, "error");
  }
}
function carouselConstructorOverlay() {
  const root = $("#carouselSelectionOverlay");
  if (!root) return;
  root.querySelectorAll(".constructor-preview").forEach((el) => el.remove());
  if (carouselUI.tool !== "builder") return;
  let cache;
  try {
    cache = carouselBuilderRegions();
  } catch {
    return;
  }
  if (!cache) return;
  const ids = carouselBuilderChosen.size
    ? [...carouselBuilderChosen]
    : carouselBuilderHover === null
      ? []
      : [carouselBuilderHover];
  if (!ids.length) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("constructor-preview");
  svg.setAttribute(
    "width",
    MKWCarouselPolicy.extent(p.carousel).w * carouselZoom,
  );
  svg.setAttribute(
    "height",
    MKWCarouselPolicy.extent(p.carousel).h * carouselZoom,
  );
  svg.innerHTML = ids
    .filter((i) => cache.regions[i])
    .map(
      (i) =>
        `<path d="${cache.regions[i].path.pathData}" transform="scale(${carouselZoom})" stroke-width="${1.5 / carouselZoom}"/>`,
    )
    .join("");
  root.append(svg);
}
window.addEventListener("pointermove", (event) => {
  if (
    carouselUI.tool !== "builder" ||
    carouselUI.drag ||
    !event.target.closest?.("#carouselViewport")
  )
    return;
  try {
    const cache = carouselBuilderRegions(),
      pt = carouselPoint(event),
      scope = carouselPaper();
    carouselBuilderHover = cache
      ? cache.regions.findIndex((region) =>
          region.path.contains(new scope.Point(pt.x, pt.y)),
        )
      : null;
    carouselConstructorOverlay();
  } catch {}
});
