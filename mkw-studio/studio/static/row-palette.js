"use strict";

const MKWRowPaletteUI = (() => {
  const maxSources = 20,
    sampleEdge = 96;
  function context() {
    if (!p.carousel) return null;
    const row = carouselRow();
    const slide = row
      ? null
      : (carouselUI.slide ??
        MKWCarouselPolicy.frames(p.carousel).findIndex(
          (_, index) =>
            studioPicker?.object &&
            carouselImageOnSlide(studioPicker.object, index),
        ));
    const activeSlide = Math.max(0, slide ?? 0);
    const sourceRow = row && MKWCampaignDocument.rowFor(row.page.id);
    const ids = new Set(sourceRow ? [sourceRow.imageId] : []);
    const candidates = row ? carouselRowObjects() : p.carousel.objects;
    for (const object of candidates) {
      if (
        carouselObjectVisible(object) &&
        carouselHasImage(object) &&
        (row || carouselImageOnSlide(object, activeSlide))
      )
        ids.add(object.imageId);
    }
    ids.delete(undefined);
    const assets = new Map(p.images.map((asset) => [asset.id, asset]));
    const sources = [
      ...new Set([...ids].map((id) => assets.get(id)?.data).filter(Boolean)),
    ];
    const signature = row ? JSON.stringify(row.ids) : "slide:" + activeSlide;
    return { project: p, signature, sources };
  }

  function matches(a, b) {
    return (
      !!a &&
      !!b &&
      a.project === b.project &&
      a.signature === b.signature &&
      a.sources.length === b.sources.length &&
      a.sources.every((src, i) => src === b.sources[i])
    );
  }

  function currentTarget(state) {
    return (
      studioPicker === state &&
      state.value.kind !== "image" &&
      (state.adapter
        ? state.adapter.isCurrent()
        : state.object === studioPaintTarget() &&
          !carouselObjectLocked(state.object))
    );
  }

  function bind(picker) {
    const box = document.createElement("section");
    box.id = "paintRowPalette";
    box.setAttribute("aria-labelledby", "paintRowPaletteLabel");
    box.innerHTML = `<div class="row-palette-header">
        <strong id="paintRowPaletteLabel">Passt zu deinem Sujet</strong>
        <button type="button" aria-controls="paintRowAlternatives"
          aria-expanded="false" hidden>Weitere</button>
      </div>
      <div class="row-palette-primary"></div>
      <div id="paintRowAlternatives" hidden></div>
      <div class="row-palette-accents" hidden>
        <span id="paintRowAccentsLabel">Kräftige Akzente</span>
        <div role="group" aria-labelledby="paintRowAccentsLabel"></div>
      </div>
      <span class="row-palette-notice" role="status"></span>`;
    const primary = box.querySelector(".row-palette-primary"),
      alternate = box.querySelector("#paintRowAlternatives"),
      button = box.querySelector("button"),
      accentsRow = box.querySelector(".row-palette-accents"),
      accentsGroup = accentsRow.querySelector("[role=group]"),
      status = box.querySelector("[role=status]"),
      // Keep only compact recommendations for a few recent rows, not bitmaps.
      cache = [];
    let session = null;
    function reset() {
      session = null;
      primary.replaceChildren();
      alternate.replaceChildren();
      accentsGroup.replaceChildren();
      accentsRow.hidden = alternate.hidden = button.hidden = true;
      button.setAttribute("aria-expanded", "false");
      box.removeAttribute("aria-busy");
      status.textContent = "";
      button.textContent = "Weitere";
    }
    function chip(colour, label, accessibleName, work) {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "row-palette-swatch";
      element.title = label + " verwenden";
      element.setAttribute("aria-label", accessibleName + " verwenden");
      const face = document.createElement("span");
      face.style.backgroundColor = colour;
      face.setAttribute("aria-hidden", "true");
      element.append(face);
      element.onclick = () => {
        if (!alive(work)) {
          sync();
          return;
        }
        work.state.sampling?.abort();
        studioPickerUseColour(colour);
        status.textContent = label + " übernommen.";
      };
      return element;
    }
    function tile(set, label, work) {
      const row = document.createElement("div");
      row.className = "row-palette-choice";
      const caption = document.createElement("span");
      caption.className = "row-palette-caption";
      caption.textContent = label === "Neutrale Vorschläge" ? "Palette" : label;
      caption.setAttribute("aria-hidden", "true");
      const swatches = document.createElement("div");
      swatches.className = "row-palette-swatches";
      swatches.setAttribute("role", "group");
      swatches.setAttribute("aria-label", label);
      for (const [role, name] of [
        ["background", "Hintergrund"],
        ["text", "Text"],
        ["accent", "Akzent"],
      ])
        swatches.append(chip(set[role], name, set.name + ": " + name, work));
      row.append(caption, swatches);
      return row;
    }
    function show(work, { sets, colours, subject }) {
      const hasPhoto = colours.length > 0;
      if (!alive(work)) return;
      box.removeAttribute("aria-busy");
      work.done = true;
      const label = hasPhoto ? "Empfohlen" : "Neutrale Vorschläge";
      box.querySelector("strong").textContent = hasPhoto
        ? "Passt zu deinem Sujet"
        : "Neutrale Vorschläge";
      const row = document.createElement("div");
      row.className = "row-palette-choice";
      const caption = document.createElement("span");
      caption.className = "row-palette-caption";
      caption.textContent = "Empfohlene Farben";
      const swatches = document.createElement("div");
      swatches.className = "row-palette-swatches";
      swatches.setAttribute("role", "group");
      swatches.setAttribute("aria-label", label + " – Farben");
      swatches.append(
        ...MKWRowPalette.recommended(subject).map(({ name, colour }) =>
          chip(colour, name, name, work),
        ),
      );
      row.append(caption, swatches);
      primary.replaceChildren(row);
      alternate.replaceChildren(
        ...sets.slice(1).map((set) => tile(set, set.name, work)),
      );
      button.hidden = sets.length < 2;
      accentsGroup.replaceChildren(
        ...MKWRowPalette.accents(colours).map(({ colour, name }) =>
          chip(colour, name, "Kräftiger Akzent: " + name, work),
        ),
      );
      accentsRow.hidden = false;
      studioPositionPicker();
    }
    function alive(work) {
      return (
        session === work &&
        currentTarget(work.state) &&
        matches(work.scope, context())
      );
    }
    async function analyse(work) {
      const canvas = document.createElement("canvas"),
        pixels = [];
      let hasFailure = false;
      try {
        for (const source of work.scope.sources.slice(0, maxSources)) {
          if (!alive(work)) return;
          try {
            const bitmap = await previewImage(source, work.scope.project);
            if (!alive(work)) return;
            const scale = Math.min(
              1,
              sampleEdge / Math.max(bitmap.width, bitmap.height),
            );
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const ctx = canvas.getContext("2d", {
              willReadFrequently: true,
              colorSpace: "srgb",
            });
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            pixels.push(
              ctx.getImageData(0, 0, canvas.width, canvas.height).data,
            );
          } catch {
            hasFailure = true;
          }
        }
        if (!alive(work)) return;
        const { colours, subject } = MKWRowPalette.inspect(pixels);
        const entry = {
          scope: work.scope,
          sets: MKWRowPalette.suggest(colours),
          colours,
          subject,
        };
        if (!hasFailure) {
          cache.unshift(entry);
          if (cache.length > 4) cache.pop();
        }
        show(work, entry);
      } finally {
        canvas.width = canvas.height = 1;
        if (session === work && !work.done) sync();
      }
    }
    function sync() {
      const state = studioPicker;
      if (box.hidden || !state || !currentTarget(state)) {
        if (session) reset();
        return;
      }
      const scope = context();
      if (!scope) {
        box.hidden = true;
        reset();
        return;
      }
      if (session?.state === state && matches(session.scope, scope)) return;
      reset();
      if (cache.length && cache[0].scope.project !== scope.project)
        cache.length = 0;
      const work = { state, scope, done: false };
      session = work;
      const cached = cache.find((entry) => matches(entry.scope, scope));
      if (cached) show(work, cached);
      else if (!scope.sources.length)
        show(work, { sets: MKWRowPalette.suggest([]), colours: [] });
      else {
        box.querySelector("strong").textContent = "Farbvorschläge";
        box.setAttribute("aria-busy", "true");
        primary.textContent = "Farben werden geladen …";
        void analyse(work);
      }
    }
    button.onclick = () => {
      alternate.hidden = !alternate.hidden;
      button.setAttribute("aria-expanded", String(!alternate.hidden));
      button.textContent = alternate.hidden ? "Weitere" : "Weniger";
      studioPositionPicker();
    };
    picker.querySelector("#paintView-suggest").append(box);
    return { reset, sync, box };
  }
  return { bind };
})();
