/* Campaign links use the Designer object model; positions are local to each output. */
(function (root) {
  "use strict";
  const textModel =
      typeof module !== "undefined" ? require("./text-model.js") : root.MKWText,
    textEdit =
      typeof module !== "undefined"
        ? require("./text-edit-model.js")
        : root.MKWTextEdit;
  const copy = (value) =>
    value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Relocating a page adds and subtracts montage offsets. Ignore binary
  // rounding noise, but never treat a real subpixel edit as unchanged.
  function sameLocal(key, a, b) {
    if (
      (key === "x" || key === "y") &&
      Number.isFinite(a) &&
      Number.isFinite(b)
    )
      return Math.abs(a - b) <= 1e-9;
    return same(a, b);
  }
  const ignored = new Set([
    "id",
    "pageId",
    "pageFragment",
    "artboardScoped",
    "folderId",
    "imageId",
    "imageSourceId",
    "campaignRole",
    "campaignLocal",
  ]);
  const key = (a) => `${a.w}x${a.h}`;
  function values(o, frame) {
    const v = {};
    for (const [k, value] of Object.entries(o))
      if (!ignored.has(k)) v[k] = copy(value);
    v.x = o.x - frame.x;
    v.y = o.y - frame.y;
    return v;
  }
  function apply(o, v, frame) {
    for (const k of Object.keys(o))
      if (!ignored.has(k) && !(k in v)) delete o[k];
    Object.assign(o, copy(v), { x: v.x + frame.x, y: v.y + frame.y });
  }
  function valid(q) {
    const s = q.campaign;
    if (!s) return true;
    if (
      s.version !== 1 ||
      !Array.isArray(s.rows) ||
      !Array.isArray(s.links) ||
      s.rows.length > 200 ||
      s.links.length > 500
    )
      return false;
    if (!q.carousel) return !s.rows.length && !s.links.length;
    if (
      !Array.isArray(q.carousel.artboards) ||
      !Array.isArray(q.carousel.objects) ||
      !Array.isArray(q.images)
    )
      return false;
    if (
      q.carousel.artboards.some(
        (a) =>
          a.campaignIndependent !== undefined &&
          typeof a.campaignIndependent !== "boolean",
      )
    )
      return false;
    const independent = new Set(
      q.carousel.artboards
        .filter((a) => a.campaignIndependent)
        .map((a) => a.id),
    );
    const frames = new Set(q.carousel.artboards.map((a) => a.id)),
      images = new Set(q.images.map((a) => a.id)),
      assigned = new Set(),
      objects = new Map(q.carousel.objects.map((o) => [o.id, o]));
    for (const row of s.rows) {
      if (
        !images.has(row.imageId) ||
        !Array.isArray(row.pages) ||
        !row.pages.length
      )
        return false;
      for (const id of row.pages) {
        if (!frames.has(id) || assigned.has(id)) return false;
        assigned.add(id);
      }
    }
    if (assigned.size !== frames.size) return false;
    const sources = new Set();
    for (const link of s.links) {
      if (
        !objects.has(link.source) ||
        sources.has(link.source) ||
        !Array.isArray(link.targets) ||
        !link.last ||
        typeof link.last !== "object"
      )
        return false;
      sources.add(link.source);
      const source = objects.get(link.source),
        sourceFrame = q.carousel.artboards.find((a) => a.id === source.pageId);
      if (
        !sourceFrame ||
        independent.has(sourceFrame.id) ||
        link.format !== key(sourceFrame)
      )
        return false;
      const targets = new Set();
      for (const t of link.targets)
        if (
          !frames.has(t.page) ||
          independent.has(t.page) ||
          targets.has(t.page) ||
          !Array.isArray(t.overrides) ||
          t.overrides.some((k) => typeof k !== "string") ||
          !t.last ||
          typeof t.last !== "object" ||
          t.overrides.length > 100 ||
          (t.id && (!objects.has(t.id) || objects.get(t.id).pageId !== t.page))
        )
          return false;
        else targets.add(t.page);
    }
    return true;
  }
  function formats(
    q,
    frames = new Map(q.carousel.artboards.map((a) => [a.id, a])),
  ) {
    const result = new Map();
    for (const row of q.campaign.rows)
      for (const id of row.pages) {
        const frame = frames.get(id);
        if (!frame || frame.campaignIndependent) continue;
        const format = key(frame);
        if (!result.has(format)) result.set(format, []);
        result.get(format).push(frame);
      }
    return result;
  }
  function layoutTransform(from, to) {
    const factor = Math.min(to.w / from.w, to.h / from.h);
    return {
      factor,
      dx: Math.max(0, (to.w - from.w * factor) / 2),
      dy: Math.max(0, (to.h - from.h * factor) / 2),
    };
  }
  function scaleLengths(o, keys, factor) {
    for (const key of keys) if (Number.isFinite(o[key])) o[key] *= factor;
  }
  function scaleLayout(q, frame, format, board, activeSponsors = false) {
    const { factor, dx, dy } = layoutTransform(frame, format);
    if (activeSponsors && format.w * frame.h !== frame.w * format.h)
      throw Error(
        "Bei sichtbaren Sponsorenleisten kann das Layout nur im gleichen Seitenverhältnis skaliert werden.",
      );
    const c = q.carousel,
      layers = c.objects.filter((o) => o.pageId === frame.id),
      locked = new Set(
        (c.folders || []).filter((f) => f.locked).map((f) => f.id),
      );
    if (layers.some((o) => o.locked || locked.has(o.folderId)))
      throw Error(
        "Diese Ausgabe enthält gesperrte Ebenen. Entsperre sie zuerst oder ändere nur die Fläche.",
      );
    if (
      layers.some(
        (o) =>
          o.type === "angle" &&
          (o.thickness * factor < 1 ||
            o.thickness * factor > 100000 ||
            o.glow * factor > 300),
      )
    )
      throw Error(
        "Diese Skalierung überschreitet die unterstützte Schenkelbreite oder den Schein eines Bildwinkels.",
      );
    for (const o of layers) {
      if (o.type === "text" && factor !== 1)
        Object.assign(o, textEdit.scale(o, factor));
      o.x = frame.x + dx + (o.x - frame.x) * factor;
      o.y = frame.y + dy + (o.y - frame.y) * factor;
      scaleLengths(
        o,
        ["w", "h", "panX", "panY", "strokeImageX", "strokeImageY"],
        factor,
      );
      if (o.type === "angle") scaleLengths(o, ["thickness", "glow"], factor);
      if (o.type === "path" || o.type === "shape")
        scaleLengths(
          o,
          ["strokeWidth", "radius", "startSize", "endSize"],
          factor,
        );
      if (o.effects?.blur !== undefined)
        o.effects = { ...o.effects, blur: o.effects.blur * factor };
      // Photo zoom is relative to the frame. Gradient points, masks, Bézier
      // points, typographic tracking, angles and opacities are unitless.
    }
    // Converted legacy files retain hidden text and original geometry in
    // their fallback board. Keep those recoverable at the new layout size.
    if (board.campaignLegacyTexts) {
      const move = (o) => {
        o.x = dx + o.x * factor;
        o.y = dy + o.y * factor;
      };
      const photo = (o) => {
        move(o);
        o.scale *= factor;
      };
      photo(board.image);
      for (const e of Object.values(board.elements)) {
        move(e);
        scaleLengths(e, ["size", "baselineShift"], factor);
        for (const style of [
          ...(e.characterStyles || []),
          ...(e.textStyles || []),
        ]) {
          if (!style) continue;
          scaleLengths(
            style,
            ["size", "baselineShift", "spaceBefore", "spaceAfter"],
            factor,
          );
          if (style.leading)
            style.leading = style.leading.map((v) =>
              v === null ? null : v * factor,
            );
        }
      }
      if (board.textBox) {
        board.textBox.offset *= factor;
        if (board.textBox.gaps)
          scaleLengths(
            board.textBox.gaps,
            Object.keys(board.textBox.gaps),
            factor,
          );
      }
      if (board.angle?.enabled) {
        photo(board.angle.image);
        scaleLengths(board.angle, ["thickness", "glow"], factor);
      }
    }
  }
  function detachOutputs(q, ids) {
    const frames = new Map(q.carousel.artboards.map((a) => [a.id, a])),
      order = new Map(q.carousel.artboards.map((a, index) => [a.id, index])),
      objects = new Map(q.carousel.objects.map((o) => [o.id, o]));
    q.campaign.links = q.campaign.links.filter((link) => {
      link.targets = link.targets.filter((t) => !ids.has(t.page));
      const source = objects.get(link.source);
      if (source && !ids.has(source.pageId)) return true;
      const next = link.targets
        .filter((t) => objects.has(t.id))
        .sort((a, b) => order.get(a.page) - order.get(b.page))[0];
      if (!next) return false;
      link.source = next.id;
      link.last = values(objects.get(next.id), frames.get(next.page));
      link.targets = link.targets.filter((t) => t !== next);
      for (const t of link.targets) {
        if (!objects.has(t.id)) continue;
        const local = values(objects.get(t.id), frames.get(t.page)),
          overrides = new Set(t.overrides),
          keys = new Set([
            ...overrides,
            ...Object.keys(local),
            ...Object.keys(link.last),
          ]);
        t.last = local;
        t.overrides = [...keys].filter(
          (key) =>
            overrides.has(key) || !sameLocal(key, local[key], link.last[key]),
        );
      }
      return true;
    });
  }
  function promoteLeader(link, leader, objects, frames) {
    const source = objects.get(link.source);
    if (!source || source.pageId === leader?.id) return;
    const target = link.targets.find((t) => t.page === leader?.id);
    const next = objects.get(target?.id);
    if (!next) return;
    const prior = values(source, frames.get(source.pageId));
    link.source = next.id;
    link.last = prior;
    link.targets.splice(link.targets.indexOf(target), 1, {
      page: source.pageId,
      id: source.id,
      last: prior,
      overrides: [],
    });
  }
  function reconcile(
    q,
    makeId,
    inheritPages = new Set(),
    { preserveMissingRoles = false } = {},
  ) {
    const c = q.carousel,
      s = q.campaign;
    if (!c || !s) return;
    const frames = new Map(c.artboards.map((a) => [a.id, a])),
      objects = new Map(c.objects.map((o) => [o.id, o]));
    s.rows = s.rows
      .map((r) => ({ ...r, pages: r.pages.filter((id) => frames.has(id)) }))
      .filter((r) => r.pages.length);
    const groups = formats(q, frames);
    for (const link of s.links)
      promoteLeader(link, groups.get(link.format)?.[0], objects, frames);
    const sources = new Set(s.links.map((l) => l.source)),
      followers = new Set(s.links.flatMap((l) => l.targets.map((t) => t.id)));
    for (const o of [...c.objects]) {
      const a = frames.get(o.pageId);
      if (
        !a ||
        groups.get(key(a))?.[0]?.id !== a.id ||
        sources.has(o.id) ||
        followers.has(o.id) ||
        o.campaignLocal ||
        o.campaignRole === "background" ||
        o.type === "image"
      )
        continue;
      if (
        o.type === "gradient" &&
        s.links.some(
          (l) =>
            l.format === key(a) && objects.get(l.source)?.type === "gradient",
        )
      )
        continue;
      s.links.push({
        source: o.id,
        format: key(a),
        last: values(o, a),
        targets: [],
      });
      sources.add(o.id);
    }
    s.links = s.links.filter((l) => {
      if (objects.has(l.source)) return true;
      const removed = new Set(l.targets.map((t) => t.id).filter(Boolean));
      c.objects = c.objects.filter((o) => !removed.has(o.id));
      for (const id of removed) objects.delete(id);
      return false;
    });
    for (const l of s.links) {
      const source = objects.get(l.source),
        frame = frames.get(source.pageId);
      if (!frame) continue;
      const current = values(source, frame),
        changed = new Set(
          [
            ...new Set([...Object.keys(l.last), ...Object.keys(current)]),
          ].filter((k) => !sameLocal(k, current[k], l.last[k])),
        );
      const group = groups.get(l.format) || [],
        groupIds = new Set(group.map((a) => a.id));
      l.targets = l.targets.filter((t) => groupIds.has(t.page));
      for (const a of group) {
        const page = a.id;
        if (page === source.pageId) continue;
        let t = l.targets.find((t) => t.page === page);
        if (!t) {
          let o =
            source.campaignRole &&
            c.objects.find(
              (o) =>
                o.pageId === page &&
                o.campaignRole === source.campaignRole &&
                !followers.has(o.id),
            );
          if (!o && preserveMissingRoles && source.campaignRole) {
            // A missing role is part of the original layout, just like a deleted follower.
            l.targets.push({ page, id: null, last: {}, overrides: [] });
            continue;
          }
          if (!o) {
            if (c.objects.length >= 500)
              throw Error(
                "Die Kampagne erreicht 500 Ebenen. Entferne Ebenen oder verwende weniger Bilder/Formate.",
              );
            o = {
              ...copy(source),
              id: makeId(),
              pageId: page,
              artboardScoped: true,
            };
            delete o.folderId;
            apply(o, current, a);
            if (source.type === "gradient") {
              const at = c.objects.findIndex(
                (item) => item.pageId === page && item.type === "text",
              );
              c.objects.splice(at < 0 ? c.objects.length : at, 0, o);
            } else c.objects.push(o);
            objects.set(o.id, o);
          }
          if (inheritPages.has(page)) apply(o, current, a);
          const initial = values(o, a);
          t = {
            page,
            id: o.id,
            last: initial,
            overrides: Object.keys(initial).filter(
              (k) => !sameLocal(k, initial[k], current[k]),
            ),
          };
          l.targets.push(t);
          followers.add(o.id);
        }
        const o = objects.get(t.id);
        if (!o) {
          t.id = null;
          t.last = {};
          t.overrides = [];
          continue;
        }
        const local = values(o, a),
          overrides = new Set(t.overrides);
        for (const k of new Set([
          ...Object.keys(local),
          ...Object.keys(t.last),
        ]))
          if (!sameLocal(k, local[k], t.last[k])) overrides.add(k);
        let remapped;
        if (
          source.type === "text" &&
          changed.has("text") &&
          (overrides.has("characterStyles") || overrides.has("textStyles")) &&
          !overrides.has("text") &&
          local.text !== current.text
        ) {
          const diff = textModel.diff(local.text, current.text);
          remapped = textEdit.replace(
            local,
            diff.start,
            diff.end,
            { text: diff.insert },
            false,
          );
        }
        for (const k of changed)
          if (!overrides.has(k)) {
            if (k in current) local[k] = copy(current[k]);
            else delete local[k];
          }
        if (source.type === "text") {
          for (const key of ["characterStyles", "textStyles"])
            if (remapped && overrides.has(key)) local[key] = remapped[key];
          if (local.characterStyles)
            local.characterStyles = textModel.merge(
              local.characterStyles.map((run) => ({
                ...run,
                end: Math.min(run.end, local.text.length),
              })),
            );
          if (local.textStyles)
            local.textStyles = local.textStyles.slice(
              0,
              local.text.split("\n").length,
            );
        }
        apply(o, local, a);
        t.last = values(o, a);
        t.overrides = [...overrides];
      }
      l.last = current;
    }
  }
  function reset(q, id) {
    const c = q.carousel;
    for (const l of q.campaign.links) {
      const t = l.targets.find((t) => t.id === id);
      if (!t) continue;
      const source = c.objects.find((o) => o.id === l.source),
        o = c.objects.find((o) => o.id === id),
        a = c.artboards.find((a) => a.id === o.pageId),
        f = c.artboards.find((a) => a.id === source.pageId);
      apply(o, values(source, f), a);
      t.last = values(o, a);
      t.overrides = [];
      return true;
    }
    return false;
  }
  // Legacy "Logo auf alle Bilder übertragen": use the slide width as the
  // reference, not the global montage position or the aspect ratio.
  const logoKeys = ["source", "visible", "x", "y", "w", "h", "angle"];
  function logoTransferPlan(q, sourceId) {
    if (!q.campaign || !q.carousel) return null;
    const c = q.carousel,
      pages = new Map(c.artboards.map((a) => [a.id, a])),
      primary = new Map(),
      lockedFolders = new Set(
        (c.folders || []).filter((f) => f.locked).map((f) => f.id),
      ),
      locked = (o) => o.locked || lockedFolders.has(o.folderId);
    for (const o of c.objects)
      if (
        o.type === "logo" &&
        o.campaignRole === "logo" &&
        !o.campaignLocal &&
        pages.has(o.pageId) &&
        !primary.has(o.pageId)
      )
        primary.set(o.pageId, o);
    const source = [...primary.values()].find((o) => o.id === sourceId);
    if (!source || locked(source)) return null;
    const frame = pages.get(source.pageId),
      changes = [];
    let skipped = 0;
    for (const [page, o] of primary) {
      if (o === source) continue;
      if (locked(o)) {
        skipped++;
        continue;
      }
      const a = pages.get(page),
        factor = a.w / frame.w,
        patch = {
          source: source.source,
          visible: source.visible !== false,
          x: a.x + (source.x - frame.x) * factor,
          y: a.y + (source.y - frame.y) * factor,
          w: source.w * factor,
          h: source.h * factor,
          angle: source.angle || 0,
        };
      if (logoKeys.some((k) => !same(o[k], patch[k])))
        changes.push({ id: o.id, patch });
    }
    return { changes, skipped, missing: pages.size - primary.size };
  }
  function applyLogoTransfer(q, plan) {
    if (!plan?.changes.length) return false;
    const objects = new Map(q.carousel.objects.map((o) => [o.id, o]));
    for (const { id, patch } of plan.changes)
      Object.assign(objects.get(id), patch);
    retainLogoEdits(q, new Set(plan.changes.map((entry) => entry.id)));
    return true;
  }
  function retainLogoEdits(q, changed) {
    const objects = new Map(q.carousel.objects.map((o) => [o.id, o])),
      frames = new Map(q.carousel.artboards.map((a) => [a.id, a]));
    // Explicit multi-layer logo edits must not propagate to other logos
    // or overwrite skipped/locked followers during reconciliation.
    for (const link of q.campaign.links) {
      const source = objects.get(link.source);
      const sourceChanged = changed.has(link.source);
      if (!sourceChanged && !link.targets.some((t) => changed.has(t.id)))
        continue;
      const master = values(source, frames.get(source.pageId));
      for (const t of link.targets) {
        const o = objects.get(t.id);
        if (!o || (!sourceChanged && !changed.has(t.id))) continue;
        const local = values(o, frames.get(o.pageId)),
          overrides = new Set(t.overrides);
        for (const k of logoKeys) {
          // A target that did not participate retains all prior overrides.
          // Add protection only against an actual changed master value.
          if (!changed.has(t.id)) {
            if (
              !sameLocal(k, master[k], link.last[k]) &&
              !sameLocal(k, local[k], master[k])
            )
              overrides.add(k);
            continue;
          }
          if (sameLocal(k, local[k], master[k])) overrides.delete(k);
          else overrides.add(k);
          if (k in local) t.last[k] = copy(local[k]);
          else delete t.last[k];
        }
        t.overrides = [...overrides];
      }
    }
  }
  const api = Object.freeze({
    valid,
    reconcile,
    layoutTransform,
    scaleLayout,
    detachOutputs,
    reset,
    values,
    key,
    formats,
    logoTransferPlan,
    applyLogoTransfer,
    retainLogoEdits,
  });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWCampaignModel = api;
})(globalThis);
