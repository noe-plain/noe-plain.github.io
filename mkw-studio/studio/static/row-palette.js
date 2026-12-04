"use strict";

const MKWRowPaletteUI = (() => {
  const maxSources = 20,
    sampleEdge = 96;
  function context() {
    const row = carouselRow();
    if (!row) return null;
    const sourceRow = MKWCampaignDocument.rowFor(row.page.id);
    const ids = new Set(sourceRow ? [sourceRow.imageId] : []);
    for (const object of carouselRowObjects()) {
      if (carouselObjectVisible(object) && carouselHasImage(object))
        ids.add(object.imageId);
    }
    ids.delete(undefined);
    const assets = new Map(p.images.map((asset) => [asset.id, asset]));
    const sources = [
      ...new Set([...ids].map((id) => assets.get(id)?.data).filter(Boolean)),
    ];
    return { project: p, signature: JSON.stringify(row.ids), sources };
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
    const box = document.createElement("details");
    box.id = "paintRowPalette";
    box.innerHTML = `<summary>Farben aus der Bildreihe</summary>
      <button id="paintRowAnalyze" type="button">Bildreihe analysieren</button>
      <p id="paintRowPaletteStatus" role="status"></p>
      <div class="row-palette-fields"></div>`;
    const list = box.querySelector(".row-palette-fields"),
      analyseButton = box.querySelector("#paintRowAnalyze"),
      message = box.querySelector("#paintRowPaletteStatus"),
      fields = [];
    let session = null;
    const notice = (value) => {
      MKWFields.notice(message, value);
      studioPositionPicker();
    };
    function hex(raw) {
      const value = raw.trim().replace(/^#/, "");
      return /^[a-f0-9]{6}$/i.test(value) ? "#" + value.toLowerCase() : "";
    }
    function refresh(field) {
      const colour = hex(field.input.value);
      field.swatch.style.backgroundColor = colour;
      field.use.disabled = !colour || !session?.context || !!session.loading;
      field.input.setAttribute(
        "aria-invalid",
        String(!!field.input.value && !colour),
      );
    }
    function reset() {
      session = null;
      analyseButton.disabled = false;
      for (const field of fields) {
        field.input.value = "";
        field.input.disabled = true;
        refresh(field);
      }
      notice("");
    }
    for (let number = 1; number <= MKWRowPalette.maxColours; number++) {
      const line = document.createElement("div");
      line.className = "row-palette-field";
      line.innerHTML = `<span class="paint-chip" aria-hidden="true"></span>
        <label>Farbe ${number}<input maxlength="7" type="text" spellcheck="false" placeholder="#RRGGBB" aria-label="Vorschlag ${number} als HEX"></label>
        <button type="button" aria-label="Farbe ${number} übernehmen">Übernehmen</button>`;
      const field = {
        input: line.querySelector("input"),
        swatch: line.querySelector("span"),
        use: line.querySelector("button"),
      };
      field.input.oninput = () => refresh(field);
      field.use.onclick = () => {
        const colour = hex(field.input.value);
        if (!colour || !session || !currentTarget(session.state)) return;
        if (!matches(session.context, context())) {
          reset();
          notice("Die Bildreihe hat sich geändert. Bitte erneut analysieren.");
          return;
        }
        studioPicker.sampling?.abort();
        studioPickerUseColour(colour);
        notice("Farbe übernommen.");
      };
      fields.push(field);
      list.append(line);
    }
    async function analyse() {
      const state = studioPicker;
      if (!state || state.sampling || !currentTarget(state)) return;
      reset();
      const scope = context();
      const work = { state, context: scope, loading: true };
      session = work;
      if (!scope) {
        notice("Wähle zuerst eine Bildreihe aus.");
        return;
      }
      analyseButton.disabled = true;
      notice("Bildreihe wird lokal analysiert …");
      const alive = () =>
        session === work && currentTarget(state) && matches(scope, context());
      const canvas = document.createElement("canvas"),
        pixels = [];
      let unreadable = 0;
      try {
        for (const source of scope.sources.slice(0, maxSources)) {
          if (!alive()) return;
          try {
            const bitmap = await previewImage(source, scope.project);
            if (!alive()) return;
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
            unreadable++;
          }
        }
        if (!alive()) return;
        const colours = MKWRowPalette.analyse(pixels);
        work.loading = false;
        fields.forEach((field, i) => {
          field.input.value = colours[i]?.toUpperCase() || "";
          field.input.disabled = false;
          refresh(field);
        });
        const details = [];
        if (!scope.sources.length)
          details.push("Keine Bilder in dieser Reihe.");
        else if (!colours.length)
          details.push("Keine geeigneten Bildfarben gefunden.");
        else if (colours.length < fields.length)
          details.push("Weniger als fünf unterschiedliche Farben gefunden.");
        if (unreadable)
          details.push("Einzelne Bilder konnten nicht gelesen werden.");
        if (scope.sources.length > maxSources)
          details.push(
            "Die ersten 20 verschiedenen Bilder wurden ausgewertet.",
          );
        if (colours.length < fields.length)
          details.push("Leere Felder kannst du selbst ausfüllen.");
        notice(
          details.join(" ") || "Vorschläge bearbeiten oder einzeln übernehmen.",
        );
      } finally {
        canvas.width = canvas.height = 1;
        if (session === work) {
          analyseButton.disabled = false;
          if (work.loading && studioPicker === state) {
            reset();
            notice(
              "Die Bildreihe hat sich geändert. Bitte erneut analysieren.",
            );
          }
        }
      }
    }
    analyseButton.onclick = analyse;
    box.addEventListener("toggle", () => {
      if (box.open && !session && studioPicker) void analyse();
      else studioPositionPicker();
    });
    picker.querySelector("#paintColourArea").append(box);
    return { reset, box };
  }
  return { bind };
})();
