(function (root) {
  "use strict";
  const policy =
    typeof module !== "undefined"
      ? require("./carousel-policy.js")
      : root.MKWCarouselPolicy;
  const rows =
    typeof module !== "undefined"
      ? require("./row-scope-model.js")
      : root.MKWRowScope;
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const maxPages = 200,
    maxSpreadPages = 20,
    defaultGap = 240;
  const active = (c) => !!c?.pageStructure;
  const fail = (message) => {
    throw Error(message);
  };
  const effectSeed = (o) => {
    if (o.effectSeed !== undefined) return o.effectSeed;
    let seed = 2166136261;
    for (const char of o.id)
      seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
    return seed >>> 0;
  };
  const pageIds = (c) => c.artboards.map((a) => a.id);
  function valid(c, metadata = true) {
    const s = c?.pageStructure;
    if (!s) return true;
    if (
      !Array.isArray(c.artboards) ||
      c.layout !== "free" ||
      s.version !== 1 ||
      !["single", "spreads"].includes(s.mode) ||
      typeof s.shuffle !== "boolean" ||
      !["left", "right"].includes(s.binding) ||
      !Number.isInteger(s.gap) ||
      s.gap < 32 ||
      s.gap > 1000 ||
      !Number.isInteger(s.bleed) ||
      s.bleed < 0 ||
      s.bleed > 100 ||
      !Number.isInteger(s.startNumber) ||
      s.startNumber < 1 ||
      s.startNumber > 999999 ||
      !Array.isArray(s.groups) ||
      c.n < 0 ||
      c.n > maxPages
    )
      return false;
    if (
      metadata &&
      s.artboardInfo !== undefined &&
      (!Array.isArray(s.artboardInfo) ||
        s.artboardInfo.length !== s.groups.length ||
        new Set(s.artboardInfo.map((v) => v?.id)).size !==
          s.artboardInfo.length ||
        s.artboardInfo.some(
          (v) =>
            !v ||
            typeof v.id !== "string" ||
            !/^[-\w]{1,160}$/.test(v.id) ||
            typeof v.name !== "string" ||
            !v.name.trim() ||
            v.name.length > 80,
        ))
    )
      return false;
    const ids = pageIds(c),
      flat = s.groups.flat();
    return (
      s.groups.every(
        (g) =>
          Array.isArray(g) &&
          g.length > 0 &&
          g.length <= maxSpreadPages &&
          (s.mode !== "single" || g.length === 1),
      ) &&
      flat.length === ids.length &&
      new Set(flat).size === ids.length &&
      flat.every((id, i) => id === ids[i])
    );
  }
  function groups(ids, mode) {
    if (mode === "single") return ids.map((id) => [id]);
    return Array.from({ length: Math.ceil(ids.length / 2) }, (_, i) =>
      ids.slice(i * 2, i * 2 + 2),
    );
  }
  function initialise(source, id) {
    const c = copy(source);
    delete c.pageGroups;
    if (!policy.isFree(c)) {
      c.artboards = policy
        .frames(c)
        .map((a, i) => ({ ...a, id: id(), name: `Seite ${i + 1}` }));
      c.layout = "free";
    }
    c.pageStructure = {
      version: 1,
      mode: "single",
      shuffle: true,
      binding: "left",
      gap: defaultGap,
      bleed: 0,
      startNumber: 1,
      groups: groups(pageIds(c), "single"),
    };
    return c;
  }
  function pack(c) {
    const s = c.pageStructure,
      byId = new Map(c.artboards.map((a) => [a.id, a]));
    let x = 0,
      y = 0,
      columnWidth = 0;
    for (const group of s.groups) {
      const pages = group.map((id) => byId.get(id)),
        w = pages.reduce((sum, a) => sum + a.w, 0),
        h = Math.max(...pages.map((a) => a.h));
      if (y && y + h > 100000) {
        x += columnWidth + s.gap;
        y = 0;
        columnWidth = 0;
      }
      let left = x;
      if (s.binding === "right") pages.reverse();
      for (const a of pages) {
        a.x = left;
        a.y = y;
        left += a.w;
      }
      y += h + s.gap;
      columnWidth = Math.max(columnWidth, w);
    }
  }
  const sharedArea = (a, b) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  function carry(
    before,
    after,
    bounds,
    id,
    deleteIds = new Set(),
    deleteContent = false,
    anchorImages = false,
  ) {
    const oldFrames = policy.frames(before),
      frames = new Map(after.artboards.map((a) => [a.id, a])),
      result = [];
    const oldIds =
      before.artboards?.map((a) => a.id) ||
      after.artboards.slice(0, before.n).map((a) => a.id);
    const sourceMap = new Map();
    for (const o of before.objects) {
      const b = bounds(o),
        hits = oldFrames
          .map((a, i) => ({ a, id: oldIds[i], area: sharedArea(a, b) }))
          .filter((v) => (o.pageFragment ? o.pageId === v.id : v.area > 0));
      const oldRow = before.pageStructure?.groups.find((g) =>
          g.includes(o.pageId),
        ),
        newRow = after.pageStructure?.groups.find((g) => g.includes(o.pageId)),
        sameRow =
          oldRow &&
          newRow &&
          oldRow
            .filter((id) => frames.has(id))
            .every((id) => newRow.includes(id));
      if (
        ((anchorImages && o.type === "image") ||
          (o.artboardScoped && sameRow)) &&
        !o.pageFragment
      ) {
        const owner = oldFrames.findIndex((a, i) => oldIds[i] === o.pageId);
        const first =
          owner >= 0 ? { a: oldFrames[owner], id: oldIds[owner] } : hits[0];
        if (first && frames.has(first.id)) {
          const frame = frames.get(first.id);
          const item = {
            ...copy(o),
            pageId: first.id,
            x: o.x + frame.x - first.a.x,
            y: o.y + frame.y - first.a.y,
          };
          if (Math.abs(item.x) > 100000 || Math.abs(item.y) > 100000)
            fail(
              "Das Bild würde ausserhalb des unterstützten Bereichs liegen.",
            );
          sourceMap.set(`${o.id}:${first.id}`, item.id);
          result.push(item);
          continue;
        }
      }
      const kept = hits.filter((v) => frames.has(v.id));
      if (!kept.length) {
        if (
          deleteContent &&
          hits.length &&
          o.type !== "logo" &&
          hits.every((v) => deleteIds.has(v.id))
        )
          continue;
        const item = copy(o);
        if (hits.length && hits.every((v) => deleteIds.has(v.id))) {
          const extent = policy.extent(after),
            shift = extent.w + after.pageStructure.gap - Math.min(0, b.x);
          item.x += shift;
          if (Math.abs(item.x) > 100000)
            fail(
              "Für die behaltenen Inhalte fehlt Platz auf der Montagefläche. Wähle einen kleineren Bogenbereich oder behalte das Original mit Rückgängig.",
            );
        }
        delete item.pageId;
        delete item.pageFragment;
        delete item.artboardScoped;
        result.push(item);
        continue;
      }
      const deltas = kept.map((v) => ({
        ...v,
        dx: frames.get(v.id).x - v.a.x,
        dy: frames.get(v.id).y - v.a.y,
      }));
      const split =
        o.pageFragment ||
        deltas.some((v) => v.dx !== deltas[0].dx || v.dy !== deltas[0].dy);
      const chosen = split
        ? deltas
        : [deltas.reduce((a, b) => (a.area >= b.area ? a : b))];
      chosen.forEach((v, i) => {
        const item = {
          ...copy(o),
          id: i === 0 ? o.id : id(),
          x: o.x + v.dx,
          y: o.y + v.dy,
          pageId: v.id,
        };
        if (split) {
          item.pageFragment = true;
          item.effectSeed = effectSeed(o);
        } else {
          delete item.pageFragment;
          item.artboardScoped = true;
        }
        if (Math.abs(item.x) > 100000 || Math.abs(item.y) > 100000)
          fail(
            "Ein Inhalt würde ausserhalb des unterstützten Bereichs liegen. Verschiebe ihn zuerst näher an seine Seite.",
          );
        sourceMap.set(`${o.id}:${v.id}`, item.id);
        result.push(item);
      });
    }
    for (const o of result)
      if (o.imageSourceId) {
        const target = sourceMap.get(`${o.imageSourceId}:${o.pageId}`);
        if (target) o.imageSourceId = target;
        else if (!result.some((v) => v.id === o.imageSourceId))
          delete o.imageSourceId;
      }
    if (result.length > 500)
      fail(
        "Diese Änderung würde mehr als 500 Ebenen erzeugen. Reduziere übergreifende Inhalte oder teile das Projekt auf. Es wurde nichts verändert.",
      );
    after.objects = result;
  }
  function rowSlides(source, action, bounds, id) {
    const base = source.artboards.find((a) => a.id === action.ids?.[0]),
      group = source.pageStructure?.groups.find((g) => g.includes(base?.id));
    if (!group || mixedGroups(source).some((g) => g === group))
      fail("Wähle eine Reihe mit einheitlichem Slideformat.");
    const scoped = rows.scope(source, base.id, bounds);
    if (scoped.shared.length)
      fail("Mache die geteilten Ordner zuerst für diese Reihe unabhängig.");
    const c = copy(source),
      groupIndex = source.pageStructure.groups.indexOf(group),
      old = group.map((key) => source.artboards.find((a) => a.id === key)),
      order = [...group],
      created = [],
      removed = new Set(),
      selectedIndex = group.indexOf(base.id),
      op = action.operation;
    let insertion = action.index ?? selectedIndex + 1;
    if (["insert", "duplicate"].includes(op)) {
      if (
        !Number.isInteger(insertion) ||
        insertion < 0 ||
        insertion > order.length
      )
        fail("Ungültige Slideposition.");
      if (order.length >= 20 || c.n >= 200)
        fail(
          "Eine Reihe kann höchstens 20 Slides enthalten; ein Projekt höchstens 200.",
        );
      const page = { ...copy(base), id: id(), name: "Neue Slide" };
      if (op !== "duplicate") delete page.reviewComment;
      created.push(page);
      order.splice(insertion, 0, page.id);
    } else if (op === "move") {
      const target = selectedIndex + action.delta;
      if (
        ![-1, 1].includes(action.delta) ||
        target < 0 ||
        target >= order.length
      )
        fail(
          "Die Slide kann innerhalb dieser Reihe nicht weiter verschoben werden.",
        );
      [order[selectedIndex], order[target]] = [
        order[target],
        order[selectedIndex],
      ];
    } else if (op === "remove" || op === "resize") {
      const count = op === "remove" ? order.length - 1 : action.count;
      if (!Number.isInteger(count) || count < 1 || count > 20)
        fail("Eine Reihe enthält 1–20 Slides.");
      if (count > order.length) {
        if (c.n + count - order.length > 200)
          fail("Ein Projekt kann höchstens 200 Slides enthalten.");
        while (order.length < count) {
          const page = { ...copy(base), id: id(), name: "Neue Slide" };
          delete page.reviewComment;
          created.push(page);
          order.push(page.id);
        }
      } else if (count === order.length) return copy(source);
      else if (op === "remove") {
        removed.add(base.id);
        order.splice(selectedIndex, 1);
      } else for (const key of order.splice(count)) removed.add(key);
    } else fail("Unbekannte Slideaktion.");
    const left = Math.min(...old.map((a) => a.x)),
      top = Math.min(...old.map((a) => a.y)),
      byId = new Map([...c.artboards, ...created].map((a) => [a.id, a]));
    let x = left;
    for (const key of c.pageStructure.binding === "right"
      ? [...order].reverse()
      : order) {
      const a = byId.get(key);
      a.x = x;
      a.y = top;
      x += a.w;
    }
    c.pageStructure.groups[groupIndex] = order;
    c.artboards = c.pageStructure.groups.flat().map((key) => byId.get(key));
    c.n = c.artboards.length;
    const after = order.map((key) => byId.get(key)),
      rowObjects = new Set(scoped.view.objects.map((o) => o.id)),
      contains = (a, b) =>
        b.x >= a.x &&
        b.y >= a.y &&
        b.x + b.w <= a.x + a.w &&
        b.y + b.h <= a.y + a.h;
    const stableLogo = source.objects.some(
      (o) =>
        rowObjects.has(o.id) &&
        o.type === "logo" &&
        !removed.has(old.find((a) => contains(a, bounds(o)))?.id),
    );
    let relocatedLogo = false;
    const kept = [];
    for (const original of source.objects) {
      if (!rowObjects.has(original.id)) {
        kept.push(copy(original));
        continue;
      }
      const b = bounds(original),
        owner = old.find((a) =>
          original.pageFragment ? a.id === original.pageId : contains(a, b),
        );
      if (owner && removed.has(owner.id) && original.type !== "logo") continue;
      if (
        owner &&
        removed.has(owner.id) &&
        original.type === "logo" &&
        (stableLogo || relocatedLogo)
      )
        continue;
      const o = copy(original),
        nextOwner = owner && byId.get(owner.id);
      if (owner && !removed.has(owner.id)) {
        o.x += nextOwner.x - owner.x;
        o.y += nextOwner.y - owner.y;
      } else if (op !== "move") {
        const anchor = policy.sourcePage(
            { ...source, n: old.length, artboards: old },
            b,
          ),
          next = anchor && !removed.has(anchor.id) && byId.get(anchor.id);
        if (next) {
          o.x += next.x - anchor.x;
          o.y += next.y - anchor.y;
        }
      }
      if (original.type === "logo" && owner && removed.has(owner.id)) {
        relocatedLogo = true;
        const a = after[0];
        o.x = a.x + a.w - a.right - o.w;
        o.y = a.y + a.top;
      }
      if (!o.pageFragment || removed.has(o.pageId)) {
        const a = policy.sourcePage(
          { ...c, n: after.length, artboards: after },
          bounds(o),
        );
        o.pageId = a.id;
        o.artboardScoped = true;
        delete o.pageFragment;
      }
      kept.push(o);
    }
    if (op === "duplicate") {
      const originals = source.objects.filter(
          (o) =>
            rowObjects.has(o.id) &&
            (o.pageFragment ? o.pageId === base.id : contains(base, bounds(o))),
        ),
        target = created[0],
        map = new Map(originals.map((o) => [o.id, id()]));
      for (const o of originals)
        kept.push({
          ...copy(o),
          id: map.get(o.id),
          effectSeed: effectSeed(o),
          x: o.x + target.x - base.x,
          y: o.y + target.y - base.y,
          pageId: target.id,
          artboardScoped: true,
          ...(map.has(o.imageSourceId)
            ? { imageSourceId: map.get(o.imageSourceId) }
            : {}),
        });
    }
    c.objects = kept;
    for (const folder of c.folders || [])
      if (removed.has(folder.pageId)) folder.pageId = after[0].id;
    if (
      c.objects.length > 500 ||
      c.objects.some((o) => Math.abs(o.x) > 100000 || Math.abs(o.y) > 100000) ||
      !policy.validBoards(c)
    )
      fail(
        "Die Slideänderung passt nicht in den Arbeitsbereich oder überschreitet 500 Ebenen. Es wurde nichts verändert.",
      );
    return c;
  }

  function execute(
    source,
    action,
    bounds = (o) => o,
    id = (() => {
      let n = 0;
      return () => `spread-${++n}`;
    })(),
  ) {
    if (action.type === "format-artboard") {
      const group = source.pageStructure?.groups.find((g) =>
        g.includes(action.ids?.[0]),
      );
      if (
        !group ||
        !policy.validFormat(action.format) ||
        (action.format.bg !== undefined &&
          !/^#[0-9a-f]{6}$/i.test(action.format.bg))
      )
        fail("Wähle ein Artboard und ein gültiges Slideformat.");
      const before = copy(source),
        c = copy(source),
        selected = new Set(group);
      for (const o of before.objects) {
        if (o.pageFragment) continue;
        const owner = o.artboardScoped
          ? before.artboards.find((a) => a.id === o.pageId)
          : policy.sourcePage(before, bounds(o));
        if (owner && selected.has(owner.id)) {
          o.pageId = owner.id;
          o.artboardScoped = true;
        }
      }
      const members = c.artboards.filter((a) => selected.has(a.id)),
        x = Math.min(...members.map((a) => a.x)),
        y = Math.min(...members.map((a) => a.y));
      let left = x;
      for (const a of c.pageStructure.binding === "right"
        ? [...members].reverse()
        : members) {
        Object.assign(a, action.format, { x: left, y });
        left += a.w;
      }
      // Keep manual positions unless a taller/wider row would collide. Following
      // rows then move down as whole units, preserving their local geometry.
      const occupied = [...members];
      for (const ids of c.pageStructure.groups) {
        if (ids === undefined || ids.some((id) => selected.has(id))) continue;
        const row = c.artboards.filter((a) => ids.includes(a.id));
        let dy = 0;
        for (const a of row)
          for (const other of occupied)
            if (policy.intersects({ ...a, y: a.y + dy }, other))
              dy = Math.max(dy, other.y + other.h + c.pageStructure.gap - a.y);
        for (const a of row) a.y += dy;
        occupied.push(...row);
      }
      if (!policy.validBoards(c))
        fail(
          "Das Artboard passt mit diesem Format nicht in den Arbeitsbereich.",
        );
      carry(before, c, bounds, id);
      return c;
    }
    if (action.type === "edit-spread") {
      const base = action.ids?.[0],
        group = source.pageStructure?.groups.find((g) => g.includes(base));
      if (!group) fail("Wähle einen vorhandenen Druckbogen.");
      let result =
        group.length === action.count
          ? copy(source)
          : plan(
              source,
              { type: "resize-spread", ids: [base], count: action.count },
              bounds,
              id,
            );
      if (action.format) {
        const ids = result.pageStructure.groups.find((g) => g.includes(base));
        result = plan(
          result,
          { type: "format", ids, format: action.format },
          bounds,
          id,
        );
      }
      const ids = result.pageStructure.groups.find((g) => g.includes(base)),
        frames = ids.map((id) => result.artboards.find((a) => a.id === id)),
        a = frames[0],
        x = Math.min(...frames.map((a) => a.x)),
        y = Math.min(...frames.map((a) => a.y));
      if (action.x !== x || action.y !== y)
        result = plan(
          result,
          {
            type: "position",
            ids: [base],
            x: a.x + action.x - x,
            y: a.y + action.y - y,
          },
          bounds,
          id,
        );
      return result;
    }
    if (action.type === "batch") {
      let result = copy(source);
      for (const operation of action.actions)
        result = plan(result, operation, bounds, id);
      return result;
    }
    const used = new Set(
      [...(source.artboards || []), ...source.objects].map((v) => v.id),
    );
    const nextId = id;
    id = () => {
      let value = nextId();
      while (used.has(value)) value = nextId();
      used.add(value);
      return value;
    };
    const before = copy(source),
      c = active(source) ? copy(source) : initialise(source, id),
      s = c.pageStructure;
    if (!active(source) && action.type !== "enable" && action.type !== "mode")
      fail("Aktiviere zuerst die Seitenverwaltung.");
    if (active(source) && !valid(c)) fail("Die Seitenstruktur ist beschädigt.");
    const selected = new Set(action.ids || []),
      existing = pageIds(c);
    if ([...selected].some((v) => !existing.includes(v)))
      fail("Eine ausgewählte Seite ist nicht mehr vorhanden.");
    let removed = new Set(),
      deleteContent = false,
      reorder = false;
    switch (action.type) {
      case "enable":
        if (!policy.isFree(source)) {
          s.mode = "spreads";
          s.shuffle = false;
          s.groups = [existing];
          return c;
        }
        break;
      case "mode":
        if (!["single", "spreads"].includes(action.mode))
          fail("Wähle einen gültigen Seitenmodus.");
        s.mode = action.mode;
        if (s.mode === "spreads") {
          s.shuffle = false;
          if (!active(source) && !policy.isFree(source)) s.groups = [existing];
          return c;
        }
        s.groups = groups(existing, s.mode);
        break;
      case "settings": {
        const rearrange =
          action.binding !== undefined ||
          action.gap !== undefined ||
          action.shuffle === true;
        for (const key of ["binding", "gap", "bleed", "startNumber", "shuffle"])
          if (action[key] !== undefined) s[key] = action[key];
        if (action.shuffle === true) s.groups = groups(existing, s.mode);
        if (!rearrange) {
          if (!valid(c, false))
            fail("Ungültige Druckangaben. Es wurde nichts verändert.");
          return c;
        }
        break;
      }
      case "resize-spread": {
        const groupIndex = s.groups.findIndex((g) =>
            g.some((value) => selected.has(value)),
          ),
          group = s.groups[groupIndex],
          count = action.count;
        if (
          !group ||
          !Number.isInteger(count) ||
          count < 1 ||
          count > maxSpreadPages
        )
          fail("Ein Druckbogen kann 1–20 Seiten enthalten.");
        const difference = count - group.length;
        if (c.n + Math.max(0, difference) > maxPages)
          fail("Ein Projekt kann höchstens 200 Seiten enthalten.");
        if (difference > 0) {
          const base = c.artboards.find((a) => a.id === group[0]),
            added = Array.from({ length: difference }, (_, i) => ({
              ...base,
              id: id(),
              name: `Seite ${c.n + i + 1}`,
            })),
            index = c.artboards.findIndex((a) => a.id === group.at(-1)) + 1;
          c.artboards.splice(index, 0, ...added);
          s.groups[groupIndex] = [...group, ...added.map((a) => a.id)];
        } else if (difference < 0)
          s.groups.splice(
            groupIndex,
            1,
            group.slice(0, count),
            ...group.slice(count).map((id) => [id]),
          );
        if (count > 1) s.mode = "spreads";
        s.shuffle = false;
        break;
      }
      case "join": {
        if (selected.size > maxSpreadPages)
          fail(
            "Ein Druckbogen kann höchstens 20 Seiten enthalten. Es wurde nichts verändert.",
          );
        if (selected.size < 2) fail("Wähle mindestens zwei Seiten aus.");
        const chosen = existing.filter((v) => selected.has(v)),
          index = existing.findIndex((v) => selected.has(v));
        const order = existing.filter((v) => !selected.has(v));
        order.splice(index, 0, ...chosen);
        c.artboards = order.map((v) => c.artboards.find((a) => a.id === v));
        s.groups = s.groups
          .map((g) => g.filter((v) => !selected.has(v)))
          .filter((g) => g.length);
        const insert = s.groups.findIndex((g) => order.indexOf(g[0]) > index);
        s.groups.splice(insert < 0 ? s.groups.length : insert, 0, chosen);
        s.mode = "spreads";
        s.shuffle = false;
        break;
      }
      case "detach":
        s.groups = s.groups.flatMap((g) => {
          const result = [];
          let run = [];
          for (const value of g) {
            if (selected.has(value)) {
              if (run.length) result.push(run);
              result.push([value]);
              run = [];
            } else run.push(value);
          }
          if (run.length) result.push(run);
          return result;
        });
        s.shuffle = false;
        break;
      case "split":
        s.groups = s.groups.flatMap((g) =>
          g.some((v) => selected.has(v)) ? g.map((v) => [v]) : [g],
        );
        s.shuffle = false;
        break;
      case "move": {
        const moving = existing.filter((v) => selected.has(v));
        if (
          !moving.length ||
          !Number.isInteger(action.index) ||
          action.index < 0 ||
          action.index > existing.length
        )
          fail("Wähle Seiten und eine gültige Zielposition.");
        const target = existing[action.index],
          order = existing.filter((v) => !selected.has(v));
        let index = target ? order.indexOf(target) : order.length;
        if (index < 0) return copy(source);
        order.splice(index, 0, ...moving);
        c.artboards = order.map((v) => c.artboards.find((a) => a.id === v));
        reorder = true;
        break;
      }
      case "append-page": {
        const group = s.groups.find((g) => g.some((v) => selected.has(v)));
        if (!group || group.length >= maxSpreadPages || c.n >= maxPages)
          fail(
            "Ein Artboard kann höchstens 20 Seiten enthalten; ein Projekt höchstens 200.",
          );
        const members = group.map((v) => c.artboards.find((a) => a.id === v)),
          base = members.at(-1),
          page = {
            ...base,
            id: id(),
            name: `Seite ${c.n + 1}`,
            x:
              s.binding === "right"
                ? Math.min(...members.map((a) => a.x)) - base.w
                : Math.max(...members.map((a) => a.x + a.w)),
            y: members[0].y,
          };
        if (page.x < 0 || page.x + page.w > 100000 || page.y + page.h > 100000)
          fail(
            "Neben diesem Bogen fehlt Platz. Verschiebe ihn zuerst weiter in die Montagefläche.",
          );
        if (
          c.artboards.some(
            (a) => !group.includes(a.id) && sharedArea(a, page) > 0,
          )
        )
          fail(
            "Die neue Seite würde ein anderes Artboard überdecken. Verschiebe dieses zuerst, oder erstelle ein unabhängiges Artboard.",
          );
        c.artboards.splice(
          c.artboards.findIndex((a) => a.id === group.at(-1)) + 1,
          0,
          page,
        );
        group.push(page.id);
        c.n++;
        s.mode = "spreads";
        s.shuffle = false;
        return c;
      }
      case "add": {
        const count = action.count ?? 1;
        if (
          !Number.isInteger(count) ||
          count < 1 ||
          count > maxPages ||
          c.n + count > maxPages
        )
          fail(`Ein Projekt kann höchstens ${maxPages} Seiten enthalten.`);
        const base = c.artboards.find((a) => selected.has(a.id)) ||
          c.artboards.at(-1) || {
            ...Object.fromEntries(policy.formatKeys.map((k) => [k, c[k]])),
            bg: c.bg,
          };
        const added = Array.from({ length: count }, (_, i) => ({
          ...base,
          id: id(),
          name: `Seite ${c.n + i + 1}`,
        }));
        for (const page of added) delete page.reviewComment;
        c.artboards.push(...added);
        if (action.spread) {
          if (count > maxSpreadPages)
            fail("Ein Artboard kann höchstens 20 Seiten enthalten.");
          const extent = policy.extent(source),
            width = added.reduce((sum, a) => sum + a.w, 0),
            height = Math.max(...added.map((a) => a.h));
          let x = 0,
            y = source.n
              ? Math.max(
                  extent.h,
                  ...source.objects
                    .filter((o) => !o.artboardScoped && !o.pageFragment)
                    .map((o) => {
                      const b = bounds(o);
                      return b.y + b.h;
                    }),
                ) + s.gap
              : 0;
          if (y + height > 100000) {
            x = extent.w + s.gap;
            y = 0;
          }
          if (x + width > 100000 || y + height > 100000)
            fail(
              "Für ein weiteres Artboard fehlt Platz auf der Montagefläche.",
            );
          for (const a of s.binding === "right"
            ? [...added].reverse()
            : added) {
            a.x = x;
            a.y = y;
            x += a.w;
          }
          if (count > 1) s.mode = "spreads";
          s.shuffle = false;
          s.groups.push(added.map((a) => a.id));
          c.n = c.artboards.length;
          return c;
        } else s.groups.push(...added.map((a) => [a.id]));
        break;
      }
      case "duplicate": {
        if (!selected.size || c.n + selected.size > maxPages)
          fail(`Wähle Seiten; höchstens ${maxPages} sind möglich.`);
        const added = c.artboards
          .filter((a) => selected.has(a.id))
          .map((a) => ({
            ...a,
            id: id(),
            name: `${a.name} Kopie`.slice(0, 80),
          }));
        c.artboards.push(...added);
        s.groups.push(...added.map((a) => [a.id]));
        break;
      }
      case "delete":
        removed = selected;
        deleteContent = action.content === true;
        c.artboards = c.artboards.filter((a) => !removed.has(a.id));
        s.groups = s.groups
          .map((g) => g.filter((v) => !removed.has(v)))
          .filter((g) => g.length);
        break;
      case "edit": {
        const a = c.artboards.find((a) => selected.has(a.id));
        if (!a || selected.size !== 1) fail("Wähle eine Seite.");
        const changes = action.values;
        if (
          typeof changes.name !== "string" ||
          !changes.name.trim() ||
          changes.name.length > 80 ||
          !/^#[0-9a-f]{6}$/i.test(changes.bg) ||
          !policy.validFormat(changes)
        )
          fail("Prüfe Namen, Farbe, Format und Schutzzonen.");
        const group = s.groups.find((g) => g.includes(a.id)),
          dx = changes.x - a.x,
          dy = changes.y - a.y;
        for (const other of c.artboards)
          if (group.includes(other.id)) {
            other.x += dx;
            other.y += dy;
          }
        const resize = policy.formatKeys.some((k) => a[k] !== changes[k]);
        const backgroundChanged = a.bg !== changes.bg;
        Object.assign(a, changes);
        if (backgroundChanged)
          for (const other of c.artboards)
            if (group.includes(other.id)) other.bg = changes.bg;
        if (resize) pack(c);
        carry(before, c, bounds, id, new Set(), false, true);
        if (!policy.validBoards(c))
          fail("Die Änderung passt nicht in den Arbeitsbereich.");
        return c;
      }
      case "position": {
        if (
          !Number.isInteger(action.x) ||
          !Number.isInteger(action.y) ||
          action.x < 0 ||
          action.y < 0
        )
          fail("Positionen müssen ganze positive Pixelwerte sein.");
        const first = c.artboards.find((a) => selected.has(a.id));
        if (!first) fail("Wähle einen Bogen.");
        const group = s.groups.find((g) => g.includes(first.id)),
          dx = action.x - first.x,
          dy = action.y - first.y;
        for (const a of c.artboards)
          if (group.includes(a.id)) {
            a.x += dx;
            a.y += dy;
          }
        if (!policy.validBoards(c))
          fail(
            "Der Bogen überschneidet eine andere Seite oder liegt zu weit ausserhalb.",
          );
        carry(before, c, bounds, id, new Set(), false, true);
        return c;
      }
      case "rename": {
        if (
          selected.size !== 1 ||
          typeof action.name !== "string" ||
          !action.name.trim() ||
          action.name.trim().length > 80
        )
          fail("Verwende einen Seitennamen mit 1–80 Zeichen.");
        c.artboards.find((a) => selected.has(a.id)).name = action.name.trim();
        return c;
      }
      default:
        fail("Unbekannte Seitenaktion.");
    }
    c.n = c.artboards.length;
    if (
      s.shuffle &&
      (reorder ||
        ["add", "duplicate", "delete", "format"].includes(action.type))
    )
      s.groups = groups(pageIds(c), s.mode);
    else if (reorder) {
      const original = s.groups;
      s.groups = [];
      for (const a of c.artboards) {
        const g = original.find((g) => g.includes(a.id)),
          prev = s.groups.at(-1);
        if (prev && g.includes(prev.at(-1))) prev.push(a.id);
        else s.groups.push([a.id]);
      }
    }
    if (!valid(c, false))
      fail(
        "Ungültige Seitenangaben. Abstand: 32–1000 px, Anschnitt: 0–100 px, Seitennummer: 1–999999.",
      );
    if (action.type !== "enable" || !policy.isFree(source)) pack(c);
    carry(
      before,
      c,
      bounds,
      id,
      removed,
      deleteContent,
      action.type === "move",
    );
    if (action.type === "duplicate") {
      const originals = before.artboards.filter((a) => selected.has(a.id)),
        added = c.artboards.slice(-originals.length);
      const copies = [];
      originals.forEach((a, i) => {
        for (const o of before.objects)
          if (
            o.pageId === a.id ||
            (!o.pageFragment && sharedArea(a, bounds(o)) > 0)
          )
            copies.push({
              ...copy(o),
              id: id(),
              pageId: added[i].id,
              pageFragment: true,
              effectSeed: effectSeed(o),
              x: o.x + added[i].x - a.x,
              y: o.y + added[i].y - a.y,
            });
      });
      for (const a of added) {
        const originalsForPage = before.objects.filter(
          (o) =>
            o.pageId === originals[added.indexOf(a)].id ||
            (!o.pageFragment &&
              sharedArea(originals[added.indexOf(a)], bounds(o)) > 0),
        );
        const copiesForPage = copies.filter((o) => o.pageId === a.id),
          links = new Map(
            originalsForPage.map((o, i) => [o.id, copiesForPage[i].id]),
          );
        for (const o of copiesForPage)
          if (o.imageSourceId) {
            if (links.has(o.imageSourceId))
              o.imageSourceId = links.get(o.imageSourceId);
            else delete o.imageSourceId;
          }
      }
      c.objects.push(...copies);
    }
    if (c.objects.length > 500 || !policy.validBoards(c))
      fail(
        "Die Seiten passen nicht in den unterstützten Arbeitsbereich oder überschreiten 500 Ebenen. Es wurde nichts verändert.",
      );
    return c;
  }
  function sameSize(a, b) {
    return a.w === b.w && a.h === b.h;
  }
  function mixedGroups(c) {
    return (c.pageStructure?.groups || []).filter((ids) => {
      const members = ids.map((id) => c.artboards.find((a) => a.id === id));
      return members.some((a) => !sameSize(a, members[0]));
    });
  }
  function plan(source, action, bounds = (o) => o, id) {
    // Every format entry point edits complete rows, including legacy page fields.
    if (active(source) && action.type === "format") {
      if (
        !action.ids?.length ||
        !action.ids.every((id) => source.artboards.some((a) => a.id === id)) ||
        !policy.validFormat(action.format)
      )
        fail("Wähle vorhandene Slides und ein gültiges Artboard-Format.");
      let result = source;
      for (const group of source.pageStructure.groups.filter((g) =>
        g.some((id) => action.ids.includes(id)),
      ))
        result = plan(
          result,
          { type: "format-artboard", ids: [group[0]], format: action.format },
          bounds,
          id,
        );
      return result;
    }
    if (active(source) && action.type === "edit" && action.ids?.length === 1) {
      const page = source.artboards.find((a) => a.id === action.ids[0]);
      if (
        page &&
        policy.validFormat(action.values) &&
        policy.formatKeys.some((k) => page[k] !== action.values[k])
      ) {
        const formatted = plan(
          source,
          {
            type: "format-artboard",
            ids: [page.id],
            format: Object.fromEntries(
              policy.formatKeys.map((k) => [k, action.values[k]]),
            ),
          },
          bounds,
          id,
        );
        const moved = formatted.artboards.find((a) => a.id === page.id);
        return plan(
          formatted,
          {
            ...action,
            values: {
              ...action.values,
              x: moved.x + action.values.x - page.x,
              y: moved.y + action.values.y - page.y,
            },
          },
          bounds,
          id,
        );
      }
    }
    const next = transition(source, action, bounds, id);
    for (const folder of next.folders || [])
      if (folder.pageId && !next.artboards.some((a) => a.id === folder.pageId))
        delete folder.pageId;
    for (const group of mixedGroups(next)) {
      // Old mixed files remain readable without resizing or cropping any content.
      // They cannot create/extend a mixed row; explicit whole-row format repairs it.
      const old = source.pageStructure?.groups.find(
        (ids) =>
          ids.length === group.length && ids.every((id, i) => id === group[i]),
      );
      const unchanged =
        old &&
        group.every((id) => {
          const a = source.artboards.find((a) => a.id === id),
            b = next.artboards.find((a) => a.id === id);
          return sameSize(a, b);
        });
      if (!unchanged)
        fail(
          "Alle Slides eines Artboards müssen dieselbe Breite und Höhe haben. Gleiche zuerst die Artboard-Formate an; es wurde nichts verändert.",
        );
    }
    return next;
  }
  function transition(source, action, bounds = (o) => o, id) {
    let n = 0;
    const used = new Set(
      [
        ...(source.artboards || []),
        ...(source.objects || []),
        ...(source.folders || []),
        ...(source.pageStructure?.artboardInfo || []),
      ].map((v) => v.id),
    );
    const generate = id || (() => `structure-${++n}`);
    const makeId = () => {
      const base = generate();
      let value = base,
        suffix = 0;
      while (used.has(value)) value = `${base}-${++suffix}`;
      used.add(value);
      return value;
    };
    if (action.type === "row-slide")
      return rowSlides(source, action, bounds, makeId);
    if (action.type === "edit-row") {
      let c = plan(
        source,
        {
          type: "row-slide",
          ids: action.ids,
          operation: "resize",
          count: action.count,
        },
        bounds,
        makeId,
      );
      if (action.format)
        c = plan(
          c,
          { type: "format-artboard", ids: action.ids, format: action.format },
          bounds,
          makeId,
        );
      const group = c.pageStructure.groups.find((g) =>
          g.includes(action.ids[0]),
        ),
        members = group.map((id) => c.artboards.find((a) => a.id === id)),
        first = members[0];
      if (
        action.x === Math.min(...members.map((a) => a.x)) &&
        action.y === Math.min(...members.map((a) => a.y))
      )
        return c;
      return plan(
        c,
        {
          type: "position",
          ids: action.ids,
          x: first.x + action.x - Math.min(...members.map((a) => a.x)),
          y: first.y + action.y - Math.min(...members.map((a) => a.y)),
        },
        bounds,
        makeId,
      );
    }
    if (action.type === "duplicate-to") {
      const originals = new Set(pageIds(source));
      const c = plan(
        source,
        { type: "duplicate", ids: action.ids },
        bounds,
        makeId,
      );
      const ids = pageIds(c).filter((id) => !originals.has(id));
      return plan(
        c,
        action.artboardId
          ? {
              type: "move-to-artboard",
              id: action.artboardId,
              ids,
              beforeId: action.beforeId,
            }
          : { type: "move", ids, index: action.index },
        bounds,
        makeId,
      );
    }
    if (action.type === "move-to-artboard") {
      const info = source.pageStructure?.artboardInfo,
        index = info?.findIndex((a) => a.id === action.id);
      if (index === undefined || index < 0)
        fail("Wähle ein vorhandenes Ziel-Artboard.");
      const target = source.pageStructure.groups[index],
        selected = new Set(action.ids || []),
        moving = pageIds(source).filter((id) => selected.has(id));
      if (!moving.length || moving.length !== selected.size)
        fail("Wähle vorhandene Seiten zum Verschieben.");
      const remaining = target.filter((id) => !selected.has(id));
      if (remaining.length + moving.length > maxSpreadPages)
        fail("In einem Artboard sind höchstens 20 Seiten möglich.");
      if (action.beforeId && selected.has(action.beforeId)) return copy(source);
      const offset = action.beforeId
        ? remaining.indexOf(action.beforeId)
        : remaining.length;
      if (offset < 0) fail("Die Zielseite ist nicht mehr vorhanden.");
      remaining.splice(offset, 0, ...moving);
      const result = copy(source),
        groups = [],
        metadata = [];
      source.pageStructure.groups.forEach((group, i) => {
        const next =
          i === index ? remaining : group.filter((id) => !selected.has(id));
        if (next.length) {
          groups.push(next);
          metadata.push({ ...info[i] });
        }
      });
      result.pageStructure.groups = groups;
      result.pageStructure.artboardInfo = metadata;
      result.pageStructure.shuffle = false;
      result.pageStructure.mode = "spreads";
      const byId = new Map(result.artboards.map((a) => [a.id, a]));
      result.artboards = groups.flat().map((id) => byId.get(id));
      pack(result);
      carry(source, result, bounds, makeId, new Set(), false, true);
      if (!valid(result) || !policy.validBoards(result))
        fail("Die Seiten passen nicht in den Arbeitsbereich.");
      return result;
    }
    if (action.type === "move-artboard") {
      const c = copy(source),
        s = c.pageStructure,
        from = s?.artboardInfo.findIndex((row) => row.id === action.id),
        to = from + action.delta;
      if (from === undefined || from < 0 || ![-1, 1].includes(action.delta))
        fail("Wähle eine Reihe.");
      if (to < 0 || to >= s.groups.length) return c;
      s.groups.splice(to, 0, ...s.groups.splice(from, 1));
      s.artboardInfo.splice(to, 0, ...s.artboardInfo.splice(from, 1));
      const byId = new Map(c.artboards.map((frame) => [frame.id, frame]));
      c.artboards = s.groups.flat().map((id) => byId.get(id));
      pack(c);
      carry(source, c, bounds, makeId, new Set(), false, true);
      if (!valid(c) || !policy.validBoards(c))
        fail("Die Reihen passen nicht in den Arbeitsbereich.");
      return c;
    }
    if (action.type === "rename-artboard") {
      const c = copy(source),
        info = c.pageStructure?.artboardInfo?.find((a) => a.id === action.id);
      if (
        !info ||
        typeof action.name !== "string" ||
        !action.name.trim() ||
        action.name.trim().length > 80
      )
        fail("Gib dem Artboard einen Namen mit 1–80 Zeichen.");
      info.name = action.name.trim();
      return c;
    }
    if (action.type === "duplicate-artboard") {
      const s = source.pageStructure,
        index = s?.artboardInfo?.findIndex((a) => a.id === action.id);
      if (index === undefined || index < 0) fail("Wähle ein Artboard.");
      const group = s.groups[index],
        c = plan(
          source,
          { type: "add", count: group.length, spread: true, ids: group },
          bounds,
          makeId,
        ),
        added = c.pageStructure.groups.at(-1),
        originalFrames = group.map((id) =>
          source.artboards.find((a) => a.id === id),
        ),
        newFrames = added.map((id) => c.artboards.find((a) => a.id === id)),
        x = Math.min(...originalFrames.map((a) => a.x)),
        y = Math.min(...originalFrames.map((a) => a.y)),
        dx = newFrames[0].x - x,
        dy = newFrames[0].y - y,
        pageMap = new Map(group.map((id, i) => [id, added[i]]));
      originalFrames.forEach((a, i) =>
        Object.assign(newFrames[i], a, {
          id: added[i],
          x: a.x + dx,
          y: a.y + dy,
        }),
      );
      const members = source.objects.filter((o) =>
        o.pageId
          ? group.includes(o.pageId)
          : group.includes(policy.sourcePage(source, bounds(o))?.id),
      );
      if (c.objects.length + members.length > 500)
        fail(
          "Die Kopie würde mehr als 500 Ebenen erzeugen. Es wurde nichts verändert.",
        );
      const layerMap = new Map(members.map((o) => [o.id, makeId()])),
        folderMap = new Map(
          (source.folders || [])
            .filter((f) => members.some((o) => o.folderId === f.id))
            .map((f) => [f.id, makeId()]),
        );
      const copies = members.map((o) => {
        const owner = o.pageId || policy.sourcePage(source, bounds(o)).id,
          item = {
            ...copy(o),
            id: layerMap.get(o.id),
            effectSeed: effectSeed(o),
            pageId: pageMap.get(owner),
            artboardScoped: true,
            x: o.x + dx,
            y: o.y + dy,
          };
        if (item.folderId && folderMap.has(item.folderId))
          item.folderId = folderMap.get(item.folderId);
        if (item.imageSourceId) {
          if (layerMap.has(item.imageSourceId))
            item.imageSourceId = layerMap.get(item.imageSourceId);
          else delete item.imageSourceId;
        }
        return item;
      });
      c.objects.push(...copies);
      if (folderMap.size)
        c.folders.push(
          ...source.folders
            .filter((f) => folderMap.has(f.id))
            .map((f) => {
              const item = { ...copy(f), id: folderMap.get(f.id) };
              if (item.pageId)
                item.pageId = pageMap.get(item.pageId) || added[0];
              if (item.before) {
                const [kind, key] = item.before.split(":"),
                  next =
                    kind === "folder" ? folderMap.get(key) : layerMap.get(key);
                if (next) item.before = kind + ":" + next;
                else delete item.before;
              }
              return item;
            }),
        );
      c.pageStructure.artboardInfo.at(-1).name =
        `${s.artboardInfo[index].name} Kopie`.slice(0, 80);
      if (
        !policy.validBoards(c) ||
        copies.some((o) => Math.abs(o.x) > 100000 || Math.abs(o.y) > 100000)
      )
        fail("Die Artboard-Kopie passt nicht in den Arbeitsbereich.");
      return c;
    }
    const next = execute(source, action, bounds, makeId);
    const old = source.pageStructure,
      usedGroups = new Set();
    next.pageStructure.artboardInfo = next.pageStructure.groups.map(
      (group, i) => {
        let best = -1,
          score = 0;
        (old?.groups || []).forEach((g, j) => {
          const shared = g.filter((id) => group.includes(id)).length;
          if (!usedGroups.has(j) && shared > score) {
            score = shared;
            best = j;
          }
        });
        if (best >= 0) {
          usedGroups.add(best);
          const info = old.artboardInfo?.[best];
          if (info) return { ...info };
        }
        return { id: makeId(), name: `Artboard ${i + 1}` };
      },
    );
    if (!valid(next)) fail("Die Artboard-Struktur ist ungültig.");
    return next;
  }
  const api = Object.freeze({
    active,
    valid,
    mixedGroups,
    plan,
    maxPages,
    maxSpreadPages,
    defaultGap,
  });
  if (typeof module !== "undefined") module.exports = api;
  root.MKWSpreadLayoutModel = api;
})(globalThis);
