"use strict";
const MKWQuickExport = (() => {
  let mode = "",
    rows = [],
    fields,
    choices,
    controller = null;
  const sizes = new Map(),
    targets = new Map();
  const dialog = $("#exportDialog");
  const maxZip = 128 * 1024 * 1024;
  const sizeKey = ({ w, h }) => `${w}x${h}`;
  const displaySize = ({ w, h }) => `${w} × ${h} px`;
  function setMode(value) {
    mode = value;
    sizes.clear();
    syncExportSettings();
    updateExportNames();
    scheduleExportPreviews();
    if ($("#reviewDialog").open) showReview();
  }
  const presets = [
    ["quick-instagram", "Instagram – JPG"],
    ["quick-linkedin", "LinkedIn – PDF"],
  ];
  function mountShortcut(primary, open) {
    const split = document.createElement("div"),
      trigger = document.createElement("button");
    split.className = "studio-export-split";
    split.setAttribute("role", "group");
    split.setAttribute("aria-label", "Export");
    primary.setAttribute("aria-haspopup", "dialog");
    primary.setAttribute("aria-label", "Export");
    primary.dataset.toolHint = "Exportdialog öffnen.";
    primary.innerHTML = studioIcon("export");
    trigger.type = "button";
    trigger.className = "studio-action studio-export-preset-trigger";
    trigger.setAttribute("aria-label", "Schnellexport-Presets");
    trigger.dataset.toolHint = "Instagram-JPG oder LinkedIn-PDF vorauswählen.";
    trigger.setAttribute("aria-description", trigger.dataset.toolHint);
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = studioIcon("down");
    primary.replaceWith(split);
    split.append(primary, trigger);
    let menu,
      sequence = 0;
    trigger.onclick = (event) => {
      event.preventDefault();
      if (trigger.disabled) return;
      if (menu?.matches(":popover-open")) {
        menu.hidePopover();
        return;
      }
      const popup = document.createElement("div");
      menu = popup;
      popup.id = primary.id + "PresetMenu-" + ++sequence;
      popup.className = "carousel-effect-menu studio-export-preset-menu";
      popup.setAttribute("popover", "auto");
      popup.setAttribute("role", "menu");
      popup.setAttribute("aria-label", "Schnellexport-Presets");
      const project = p;
      for (const [key, name] of presets) {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.setAttribute("role", "menuitem");
        choice.dataset.exportShortcut = key;
        choice.textContent = name;
        choice.onclick = () => {
          popup.hidePopover();
          if (p !== project || !trigger.getClientRects().length) return;
          trigger.focus({ preventScroll: true });
          open(key);
        };
        popup.append(choice);
      }
      popup.addEventListener("toggle", (event) => {
        if (event.newState !== "closed") return;
        if (menu === popup) {
          trigger.setAttribute("aria-expanded", "false");
          trigger.removeAttribute("popovertarget");
          menu = null;
        }
        popup.remove();
      });
      document.body.append(popup);
      trigger.setAttribute("aria-expanded", "true");
      trigger.setAttribute("popovertarget", popup.id);
      MKWUIMenu.open(popup, trigger);
    };
    MKWUIMenu.trigger(trigger);
  }
  function setShortcutEnabled(primary, enabled) {
    const trigger = primary?.parentElement.querySelector(
      ".studio-export-preset-trigger",
    );
    if (trigger) trigger.disabled = !enabled;
  }
  function mount(preset, manual) {
    const group = document.createElement("optgroup");
    group.label = "Schnellexport";
    group.append(...presets.map(([key, name]) => new Option(name, key)));
    preset.querySelector("select").children[0].after(group);
    for (const node of manual) node.dataset.quickManual = "";
    fields = document.createElement("div");
    fields.className = "quick-preset-panel";
    fields.hidden = true;
    fields.innerHTML = `<p class="quick-preset-hint" id="quickPresetHint"></p>
      <div class="quick-preset-rows" id="quickExportPreview" hidden></div>`;
    choices = fields.querySelector("#quickExportPreview");
    preset.after(fields);
  }
  function changePreset(key) {
    if (key === "quick-instagram" || key === "quick-linkedin") {
      setMode(key.slice(6));
      return true;
    }
    if (mode) reset();
    return false;
  }
  function reset() {
    mode = "";
    rows = [];
    sizes.clear();
    targets.clear();
    if (choices) {
      choices.replaceChildren();
      choices.signature = "";
    }
  }
  function sync() {
    if (!fields) return;
    fields.hidden = !mode;
    dialog.toggleAttribute("data-quick-mode", !!mode);
    if (mode) $("#exportPreset").value = "quick-" + mode;
    const hint = $("#quickPresetHint");
    hint.textContent =
      mode === "instagram"
        ? "JPG in Originalgrösse · Qualität 90 % · sRGB. Die ZIP enthält die ausgewählten JPGs und das vollständige MKW-Projekt."
        : mode === "linkedin"
          ? "Ein PDF pro ausgewählter Reihe plus das vollständige MKW-Projekt als ZIP. Gleich grosse Seiten behalten ihr Format; gemischte Seiten werden ohne Beschnitt in das gewählte Format eingepasst."
          : "";
    choices.hidden = mode !== "linkedin" || !choices.childElementCount;
    if (mode) {
      $("#folder").hidden = true;
      $("#start")
        ?.closest("label")
        .toggleAttribute("hidden", mode === "linkedin");
    }
  }
  function groupBoards(boards) {
    const groups = new Map(),
      campaign = new Map();
    for (const [index, row] of (p.campaign?.rows || []).entries())
      for (const id of row.pages) campaign.set(id, index);
    const imageRows = new Map(
      p.images.map((image, index) => [image.id, index]),
    );
    for (const b of boards) {
      const info =
        p.carousel?.pageStructure &&
        !p.campaign &&
        Number.isInteger(b.carouselSlide)
          ? MKWCarouselPolicy.slideInfo(p.carousel, b.carouselSlide)
          : null;
      const imageRow =
        campaign.get(b.campaignPage) ?? imageRows.get(b.imageId) ?? 0;
      const index = info?.row ?? (p.campaign || !p.carousel ? imageRow : 0);
      const label = info?.name || `Reihe ${index + 1}`;
      if (!groups.has(index)) groups.set(index, { index, label, boards: [] });
      groups.get(index).boards.push(b);
    }
    return [...groups.values()]
      .sort((a, b) => a.index - b.index)
      .map((row) => {
        const formats = new Map(
          row.boards.map((b) => [sizeKey(b), { w: b.w, h: b.h }]),
        );
        const picked =
          formats.size === 1
            ? formats.values().next().value
            : formats.get(sizes.get(row.index));
        return { ...row, formats, picked };
      });
  }
  function rowFilename(meta, row) {
    const base = Array.from(MKW.projectName(meta)).slice(0, 43).join("");
    const label = Array.from(MKW.clean(row.label)).slice(0, 12).join("");
    return `${base}_R${String(row.index + 1).padStart(2, "0")}_${label}.pdf`;
  }
  function showChoices() {
    const mixed = rows.filter((row) => row.formats.size > 1);
    const signature = JSON.stringify(
      mixed.map(({ index, label, formats }) => [
        index,
        label,
        [...formats.keys()],
      ]),
    );
    choices.hidden = !mixed.length;
    if (choices.signature === signature) return;
    choices.signature = signature;
    choices.replaceChildren();
    for (const [i, row] of mixed.entries()) {
      const label = document.createElement("label"),
        select = document.createElement("select");
      label.textContent = `${row.label} · PDF-Seitenformat`;
      select.id = i ? `quickExportSize-${row.index}` : "quickExportSize";
      select.dataset.quickSize = String(row.index);
      select.append(new Option("Format für diese Reihe wählen", ""));
      for (const [key, size] of row.formats)
        select.append(new Option(displaySize(size), key));
      select.value = row.picked ? sizeKey(row.picked) : "";
      select.addEventListener("change", () => {
        sizes.set(row.index, select.value);
        updateExportNames();
        scheduleExportPreviews();
        // Show the output-sized preview in the existing export carousel.
        if (select.value) openReview(row.boards[0].id);
      });
      label.append(select);
      choices.append(label);
    }
  }
  function plan(boards) {
    if (!mode) return null;
    if (mode === "instagram")
      return {
        names: MKW.names(p.meta, boards).map((name, i) => {
          if (!p.carousel?.pageStructure || p.campaign) return name;
          return MKWExportNames.row(
            p.meta,
            boards[i],
            MKWCarouselPolicy.slideInfo(p.carousel, boards[i].carouselSlide),
            "jpg",
          );
        }),
      };
    rows = groupBoards(boards);
    targets.clear();
    for (const row of rows)
      if (row.picked)
        for (const board of row.boards) targets.set(board.id, row.picked);
    showChoices();
    if (rows.some((row) => row.boards.length > 300))
      throw Error("LinkedIn erlaubt höchstens 300 Seiten pro PDF.");
    if (rows.some((row) => !row.picked))
      throw Error("Wähle zuerst ein Seitenformat für jede gemischte Reihe.");
    return {
      names: boards.map((board) => {
        const row = rows.find((entry) => entry.boards.includes(board));
        return `${rowFilename(p.meta, row)} · Seite ${row.boards.indexOf(board) + 1}`;
      }),
    };
  }
  function button() {
    if (mode) $("#zip").textContent = "ZIP mit Projekt herunterladen";
  }
  function preview(board, fallback) {
    if (!mode) return fallback;
    const size = mode === "linkedin" ? targets.get(board.id) : null;
    return size
      ? quickLinkedInSettings(size.w, size.h)
      : { format: "jpg", quality: 90, transparent: false };
  }
  async function run() {
    if (busy || !mode || !exportPlan.length) return;
    const current = mode,
      project = p,
      selected = exportPlan.map(({ board }) => board),
      grouped = current === "linkedin" ? groupBoards(selected) : [],
      total = selected.length + grouped.length + 2; // MKW file and final ZIP.
    if (grouped.some((row) => !row.picked)) return;
    busy = true;
    controller = new AbortController();
    const signal = controller.signal;
    exportGeneration++;
    clearTimeout(previewTimer);
    const cancel = $("#cancelImageExport"),
      disabled = new Map();
    cancel.hidden = false;
    for (const control of dialog.querySelectorAll("button,input,select")) {
      disabled.set(control, control.disabled);
      control.disabled = control !== cancel;
    }
    const progress = (done) =>
      setExportProgress(done, total, "Dateien werden vorbereitet …");
    try {
      const projectSnapshot = snapshot(),
        base = MKW.projectName(projectSnapshot.meta),
        name = base + (current === "linkedin" ? "_LinkedIn.zip" : "_JPG.zip"),
        encoder = new TextEncoder(),
        entries = [];
      if (encoder.encode(name).length > 255)
        throw Error("Der ZIP-Dateiname ist zu lang. Kürze Titel oder Kürzel.");
      if ((current === "linkedin" ? grouped.length : selected.length) >= 0xffff)
        throw Error("Zu viele Dateien für eine ZIP. Wähle weniger Slides.");
      let archiveBytes = 22; // End of central directory in classic ZIP.
      function reserveFile(path, blob) {
        const nameBytes = encoder.encode(path.split("/").at(-1)).length;
        if (nameBytes > 255)
          throw Error("Ein Dateiname ist zu lang. Kürze Titel oder Kürzel.");
        // STORE writes both headers and both copies of the UTF-8 path.
        archiveBytes += blob.size + 76 + 2 * encoder.encode(path).length;
        if (archiveBytes > maxZip)
          throw Error(
            "Die ZIP mit der Projektdatei wäre zu gross (maximal 128 MiB). Nutze bei Bedarf den normalen Export ohne Projektdatei.",
          );
      }
      async function addFile(path, blob, alreadyReserved = false) {
        signal.throwIfAborted();
        if (!alreadyReserved) reserveFile(path, blob);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        signal.throwIfAborted();
        entries.push({ name: path, bytes });
      }
      setExportProgress(0, total, "Projektdatei wird vorbereitet …");
      const projectFile = await MKWProjectFile.encodeZip(projectSnapshot);
      const projectPath = "Projekt/" + base + ".mkw";
      signal.throwIfAborted();
      reserveFile(projectPath, projectFile);
      progress(1);
      // The project Blob is already a valid .mkw; only wrap it, never filter it.
      if (current === "instagram")
        await quickExportJPG(selected, {
          meta: projectSnapshot.meta,
          carousel: projectSnapshot.carousel,
          campaign: projectSnapshot.campaign,
          signal,
          addFile,
          onProgress: (done) => progress(done + 1),
        });
      else {
        let done = 1;
        for (const row of grouped) {
          signal.throwIfAborted();
          const pdf = await quickExportPDF(row.boards, row.picked, {
            title: `${projectSnapshot.meta.title || "MKW Studio"} · ${row.label}`,
            signal,
            onProgress: (count) => progress(done + count),
          });
          await addFile(rowFilename(projectSnapshot.meta, row), pdf);
          done += row.boards.length + 1;
        }
      }
      await addFile(projectPath, projectFile, true);
      setExportProgress(total - 1, total, "ZIP wird zusammengestellt …");
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      if (p !== project || !dialog.open)
        throw new DOMException("Export abgebrochen.", "AbortError");
      download(MKWBrowser.zip(entries), name);
      setExportProgress(total, total, "Download gestartet");
      MKWFields.notice(
        $("#exportStatus"),
        name + " mit vollständigem MKW-Projekt wurde zum Download übergeben.",
      );
    } catch (error) {
      hideInterruptedExportProgress();
      MKWFields.notice(
        $("#exportStatus"),
        error.message,
        error.name !== "AbortError",
      );
    } finally {
      busy = false;
      controller = null;
      cancel.hidden = true;
      for (const [control, old] of disabled) control.disabled = old;
    }
  }
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("#cancelImageExport")) controller?.abort();
  });
  return {
    mount,
    mountShortcut,
    setShortcutEnabled,
    changePreset,
    reset,
    sync,
    plan,
    preview,
    button,
    run,
    get active() {
      return mode;
    },
  };
})();
