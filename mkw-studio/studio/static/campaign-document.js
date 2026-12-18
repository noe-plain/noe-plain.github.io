"use strict";
/* Imports and transactions for campaign projects; Designer rendering remains authoritative. */
const MKWCampaignDocument = (() => {
  const rowGap = 320;
  const active = () => !!p.campaign;
  const base = (type, a, values = {}) => ({
    id: uid(),
    type,
    name: {
      image: "Hintergrundbild",
      logo: "MKW Logo",
      text: "Text",
      gradient: "Verlauf",
      angle: "Bildwinkel",
    }[type],
    x: a.x,
    y: a.y,
    w: a.w,
    h: a.h,
    opacity: 1,
    visible: true,
    locked: false,
    artboardScoped: true,
    pageId: a.id,
    angle: 0,
    rotation: 90,
    scale: 1,
    panX: 0,
    panY: 0,
    flipX: 1,
    flipY: 1,
    text: "",
    size: 70,
    font: "Replica LL",
    color: "#ffffff",
    textAlign: "left",
    textAnchor: "top",
    lineHeight: 0.95,
    blend: "source-over",
    startAlpha: 1,
    endColor: "#000000",
    endAlpha: 1,
    kind: "linear",
    direction: "left",
    thickness: MKWAnglePolicy.defaults.thickness,
    glow: MKWAnglePolicy.defaults.glow,
    glowColor: "#ffffff",
    glowAlpha: MKWAnglePolicy.defaults.glowAlpha,
    ...values,
  });
  function newState() {
    return { version: 1, rows: [], links: [] };
  }
  function rowFor(page, q = p) {
    return q.campaign?.rows.find((r) => r.pages.includes(page));
  }
  function candidate() {
    return {
      ...p,
      images: [...p.images],
      boards: clone(p.boards),
      carousel: p.carousel ? clone(p.carousel) : undefined,
      campaign: clone(p.campaign),
    };
  }
  function sync() {
    if (!active() || !p.carousel) return;
    const q = {
      ...p,
      carousel: clone(p.carousel),
      campaign: clone(p.campaign),
    };
    try {
      MKWCampaignModel.reconcile(q, uid);
      validate(q);
      validateCarousel(q);
    } catch (error) {
      status("Verknüpfung nicht aktualisiert: " + error.message);
      return;
    }
    const objects = new Map(p.carousel.objects.map((o) => [o.id, o]));
    p.carousel.objects = q.carousel.objects.map((next) => {
      const o = objects.get(next.id);
      if (!o) return next;
      for (const k of Object.keys(o)) if (!(k in next)) delete o[k];
      Object.assign(o, next);
      return o;
    });
    p.campaign = q.campaign;
  }
  function room(type, a) {
    if (!active() || !a || type === "image") return carouselCanAddObjects(1);
    const peers = MKWCampaignModel.formats(p).get(MKWCampaignModel.key(a)),
      first = peers?.[0];
    const count =
      first?.id === a.id && type !== "gradient"
        ? peers.length
        : first?.id === a.id &&
            type === "gradient" &&
            !p.carousel.objects.some(
              (o) => o.pageId === a.id && o.type === "gradient",
            )
          ? peers.length
          : 1;
    if (p.carousel.objects.length + count > 500) {
      status(
        `Diese Änderung benötigt ${count} freie Ebenen. Eine Kampagne unterstützt maximal 500 Ebenen.`,
      );
      return false;
    }
    return true;
  }
  function place(q) {
    const c = q.carousel;
    const artboards = new Map(c.artboards.map((frame) => [frame.id, frame])),
      objects = new Map();
    for (const object of c.objects) {
      if (!objects.has(object.pageId)) objects.set(object.pageId, []);
      objects.get(object.pageId).push(object);
    }
    let y = 160,
      column = 0,
      columnWidth = 0;
    for (const row of q.campaign.rows) {
      const frames = row.pages.map((id) => artboards.get(id));
      const height = Math.max(...frames.map((a) => a.h)),
        width = 1000 + frames.reduce((sum, a) => sum + a.w + 200, 0);
      if (y && y + height > 100000) {
        column += columnWidth + 500;
        columnWidth = 0;
        y = 160;
      }
      if (column + width > 100000)
        throw Error(
          "Die Montagefläche ist voll. Verwende weniger Bilder oder Formate.",
        );
      let x = column + 1000;
      for (const a of frames) {
        const dx = x - a.x,
          dy = y - a.y;
        for (const o of objects.get(a.id) || []) {
          o.x += dx;
          o.y += dy;
        }
        a.x = x;
        a.y = y;
        x += a.w + 200;
      }
      y += height + rowGap;
      columnWidth = Math.max(columnWidth, width);
    }
    c.artboards = q.campaign.rows.flatMap((r) =>
      r.pages.map((id) => artboards.get(id)),
    );
    const boards = new Map(q.boards.map((b) => [b.campaignPage, b]));
    q.boards = c.artboards.map((a, i) => ({
      ...boards.get(a.id),
      carouselSlide: i,
    }));
    c.n = c.artboards.length;
    c.pageStructure.groups = c.artboards.map((a) => [a.id]);
    c.pageStructure.artboardInfo = c.artboards.map((a) => ({
      id: "campaign-" + a.id,
      name: a.name,
    }));
  }
  function resizeOutput(q, id, format, scale) {
    const frame = q.carousel.artboards.find((a) => a.id === id),
      board = q.boards.find((b) => b.campaignPage === id),
      row = rowFor(id, q),
      resized = format.w !== frame.w || format.h !== frame.h;
    if (resized) {
      MKWCampaignModel.detachOutputs(q, new Set([id]));
      if (scale)
        MKWCampaignModel.scaleLayout(
          q,
          frame,
          format,
          board,
          !!MKWSponsors.layout(board),
        );
      frame.campaignIndependent = true;
      const name =
        q.images.find((im) => im.id === row.imageId)?.name || "Ausgabe";
      frame.name = `${name} – ${MKW.ratio(format.w, format.h)}`
        .slice(0, 80)
        .replace(/[\uD800-\uDBFF]$/, "");
    }
    Object.assign(frame, format);
    const { w, h, ...safe } = format;
    Object.assign(board, { w, h, safe });
    place(q);
    MKWCampaignModel.reconcile(q, uid);
    validate(q);
    validateCarousel(q);
  }
  function duplicateOutput(q, id) {
    const c = q.carousel,
      row = rowFor(id, q),
      source = c.artboards.find((a) => a.id === id),
      board = q.boards.find((b) => b.campaignPage === id);
    if (!row || !source || !board) return null;
    if (c.n >= 200) throw Error("Maximal 200 Ausgaben pro Kampagne.");
    const originals = c.objects.filter((o) => o.pageId === id);
    if (c.objects.length + originals.length > 500)
      throw Error("Diese Kopie würde die Grenze von 500 Ebenen überschreiten.");
    const frame = {
      ...clone(source),
      id: uid(),
      name:
        source.name.slice(0, 72).replace(/[\uD800-\uDBFF]$/, "") + " – Kopie",
      campaignIndependent: true,
    };
    const copies = originals.map((o) => ({
      ...clone(o),
      id: uid(),
      pageId: frame.id,
    }));
    // Internal image links and folder membership should work in the copy,
    // but changes in a different output must not change the copied layers.
    const layerIds = new Set(copies.map((o) => o.id)),
      usedFolders = new Set(originals.map((o) => o.folderId)),
      folders = (c.folders || []).filter(
        (f) => usedFolders.has(f.id) || f.pageId === id,
      );
    if ((c.folders?.length || 0) + folders.length > 500)
      throw Error(
        "Diese Kopie würde die Grenze von 500 Ordnern überschreiten.",
      );
    const folderIds = new Map(folders.map((f) => [f.id, uid()])),
      objectIds = new Map(originals.map((o, i) => [o.id, copies[i].id]));
    MKWTemplateModel.remapLinks(originals, copies);
    for (const o of copies) {
      if (o.imageSourceId && !layerIds.has(o.imageSourceId))
        delete o.imageSourceId;
      if (o.folderId) o.folderId = folderIds.get(o.folderId);
    }
    if (folders.length)
      c.folders.push(
        ...folders.map((f) => {
          const target = f.before?.startsWith("folder:")
            ? folderIds.get(f.before.slice(7))
            : objectIds.get(f.before?.slice(6));
          return {
            ...clone(f),
            id: folderIds.get(f.id),
            pageId: frame.id,
            before: target
              ? f.before.slice(0, f.before.indexOf(":") + 1) + target
              : null,
          };
        }),
      );
    row.pages.splice(row.pages.indexOf(id) + 1, 0, frame.id);
    c.artboards.push(frame);
    c.objects.push(...copies);
    q.boards.push({ ...clone(board), id: uid(), campaignPage: frame.id });
    place(q);
    return frame.id;
  }
  function checkBoards(boards, legacy = false) {
    if (boards.length > 200) throw Error("Maximal 200 Ausgaben pro Kampagne.");
    const margin = legacy ? (value) => value : Math.round;
    const formats = boards.map((b) => {
      const safe = MKWLayout.safeRect({ ...b, sponsors: undefined });
      return {
        w: b.w,
        h: b.h,
        top: margin(safe.top),
        bottom: margin(safe.bottom),
        left: margin(safe.left),
        right: margin(safe.right),
      };
    });
    const invalid = formats.flatMap((f, i) =>
      MKWCarouselPolicy.validFormat(f, legacy)
        ? []
        : [`Ausgabe ${i + 1} (${f.w} × ${f.h} px)`],
    );
    if (invalid.length)
      throw Error(
        invalid.slice(0, 3).join(", ") +
          (invalid.length > 3 ? ` und ${invalid.length - 3} weitere` : "") +
          (legacy
            ? ": Das Altformat benötigt 16–10’000 px je Seite, höchstens 40 Mio. Pixel und gültige Schutzzonen. "
            : ": FD-Kampagnen benötigt 240–4000 px je Seite und gültige Schutzzonen. ") +
          "Es wurde nichts umgewandelt oder verkleinert.",
      );
    return formats;
  }
  async function append(
    q,
    im,
    boards,
    { legacy = false, deferPlacement = false } = {},
  ) {
    if (!boards.length) return;
    if ((q.carousel?.artboards.length || 0) + boards.length > 200)
      throw Error("Maximal 200 Ausgaben pro Kampagne.");
    const formats = checkBoards(boards, legacy);
    q.carousel ??= {
      ...formats[0],
      bg: "#ffffff",
      layout: "free",
      n: 0,
      objects: [],
      artboards: [],
      pageStructure: {
        version: 1,
        mode: "single",
        shuffle: false,
        binding: "left",
        gap: 320,
        bleed: 0,
        startNumber: 1,
        groups: [],
        artboardInfo: [],
      },
    };
    const row = { imageId: im.id, pages: [], family: false, direction: "left" };
    q.campaign.rows.push(row);
    const logo = await image("mkw-logo-bold-neg.svg");
    for (const [i, b] of boards.entries()) {
      const a = {
        ...formats[i],
        id: uid(),
        name: `${im.name} – ${MKW.ratio(b.w, b.h)}`
          .slice(0, 80)
          .replace(/[\uD800-\uDBFF]$/, ""),
        x: 0,
        y: 0,
        bg: b.family?.enabled ? b.family.background : b.bg,
      };
      q.carousel.artboards.push(a);
      row.pages.push(a.id);
      b.campaignPage = a.id;
      q.boards.push(b);
      const fit = Math.max(a.w / im.width, a.h / im.height),
        t = b.image;
      q.carousel.objects.push(
        base("image", a, {
          campaignRole: "background",
          imageId: im.id,
          scale: t.scale / fit,
          panX: t.x - a.w / 2,
          panY: t.y - a.h / 2,
          flipX: t.flipX,
          flipY: t.flipY,
          imageAngle: t.angle,
        }),
      );
      const e = b.elements.logo;
      const source = e.visible ? e.source : "white";
      const logoAsset =
        legacy && e.visible ? await carouselLogoImage({ source }, q) : logo;
      if (legacy && e.visible)
        MKWLayout.constrainLogo(b, logoAsset.width / logoAsset.height);
      const lw = e.visible ? e.size : Math.min(600, a.w - a.left - a.right);
      q.carousel.objects.push(
        base("logo", a, {
          campaignRole: "logo",
          name: "MKW Logo",
          x: e.visible ? e.x : a.w - a.right - lw,
          y: e.visible ? e.y : a.top,
          w: lw,
          h: (lw * logoAsset.height) / logoAsset.width,
          source,
          angle: e.angle || 0,
        }),
      );
      if (b.family?.enabled && !row.family) {
        row.family = true;
        row.background = b.family.background;
      }
      if (b.angle?.enabled) {
        const geometry = MKWPostAngle.geometry(
            b,
            MKWSponsors.layout(b)?.content || b,
          ),
          g = geometry.o,
          bg = q.carousel.objects.find(
            (o) => o.pageId === a.id && o.campaignRole === "background",
          );
        q.carousel.objects.push(
          base("angle", a, {
            ...g,
            x: a.x + g.x,
            y: a.y + g.y,
            campaignRole: "angle",
            campaignLocal: true,
            imageId: im.id,
            imageSourceId: bg.id,
            ...MKWPhotoTransform.fromLegacy(g, im, b.angle.image),
          }),
        );
        row.angle = true;
        row.direction = b.angle.direction;
      }
    }
    if (!deferPlacement) place(q);
  }
  function setCredit(q, row, value) {
    const text = MKWLayout.copyrightText(value);
    for (const page of row.pages) {
      const a = q.carousel.artboards.find((frame) => frame.id === page),
        b = q.boards.find((board) => board.campaignPage === page);
      b.elements.copyright.text = text;
      b.elements.copyright.visible = true;
      let o = q.carousel.objects.find(
        (object) =>
          object.pageId === page && object.campaignRole === "copyright",
      );
      if (!o) {
        if (!text) continue;
        const standard = textBlock(b).copyright;
        o = base("text", a, {
          name: "Copyright",
          campaignRole: "copyright",
          campaignLocal: true,
          x: a.x + standard.x,
          y: a.y + standard.y,
          h: standard.h,
          angle: standard.angle,
          size: standard.size,
          font: standard.role,
          textAlign: "left",
          color: standard.color,
        });
        q.carousel.objects.push(o);
      }
      o.text = text;
      o.w = Math.max(1, measureTextWidth(o.text, o.size, o.font) + 1);
    }
  }
  async function importPhotos(files) {
    if (busy || !files.length) return;
    busy = true;
    const q = candidate();
    let added = 0;
    const failures = [];
    $("#importDialog").showModal();
    MKWSubject.beginBatch();
    try {
      for (const [index, file] of [...files].entries()) {
        showImportStage(index, files.length, file.name, 0);
        try {
          if (file.size > 100 * 1024 * 1024)
            throw Error("Maximal 100 MB pro Bild.");
          const normalized = await (await api("/api/import", file)).json(),
            im = {
              ...normalized,
              id: uid(),
              name: file.name,
              original: normalized.data,
            };
          await image(im.data);
          showImportStage(index, files.length, file.name, 1);
          try {
            im.people = await MKWSubject.detect(im);
          } catch {
            im.people = [];
          }
          showImportStage(index, files.length, file.name, 2);
          const next = {
            ...q,
            boards: clone(q.boards),
            images: [...q.images, im],
            carousel: q.carousel ? clone(q.carousel) : undefined,
            campaign: clone(q.campaign),
          };
          const boards = (q.formats || MKWFormats.defaults().slice(0, 2)).map(
            (f) => {
              const b = basicBoard(im, f.w, f.h, q.meta);
              b.safe = MKWFormats.safe(f);
              MKWSubject.crop(b, im);
              return b;
            },
          );
          await append(next, im, boards, { legacy: true });
          MKWCampaignModel.reconcile(
            next,
            uid,
            new Set(next.campaign.rows.at(-1)?.pages),
          );
          validate(next);
          validateCarousel(next);
          Object.assign(q, next);
          added++;
        } catch (error) {
          failures.push(file.name + ": " + error.message);
        }
        markImportFileProcessed(index, files.length);
      }
      if (added) {
        checkpoint();
        p.images = q.images;
        p.boards = q.boards;
        p.carousel = q.carousel;
        p.campaign = q.campaign;
        carouselUI.ids.clear();
        carouselSelection = null;
        carouselUI.slide = 0;
        changed();
        MKWCampaignUI.fit();
      }
      status(
        `${added} Bilder importiert${failures.length ? " – " + failures.join(" – ") : ""}`,
      );
    } finally {
      $("#importDialog").close();
      busy = false;
      $("#files").value = "";
    }
    if (failures.length)
      await MKWFeedback.ask({
        title: "Nicht alle Bilder importiert",
        message: failures.join("\n"),
      });
  }

  return {
    rowGap,
    base,
    newState,
    rowFor,
    candidate,
    sync,
    room,
    place,
    resizeOutput,
    duplicateOutput,
    append,
    setCredit,
    checkBoards,
    importPhotos,
  };
})();
