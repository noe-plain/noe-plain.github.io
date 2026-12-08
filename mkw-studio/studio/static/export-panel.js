"use strict";
const MKWExportPanel = (() => {
  const dialog = $("#exportDialog"),
    scroll = dialog.querySelector(".export-settings-scroll"),
    footer = dialog.querySelector(".export-download"),
    formatHeading = scroll.querySelector("h3"),
    buttons = scroll.querySelector(".export-format-buttons"),
    format = $("#exportFormat"),
    preset = scroll.querySelector(".export-preset-field"),
    options = scroll.querySelector(".export-options"),
    pdf = $("#pdfExportSettings"),
    hint = $("#exportFormatHint"),
    namingHeading = scroll.querySelector(".export-naming-heading"),
    fields = $("#exportFields"),
    settings = document.createElement("section"),
    naming = document.createElement("details"),
    summary = document.createElement("div"),
    progress = $("#exportProgress"),
    actions = footer.querySelector(".export-download-buttons");
  settings.className = naming.className = "export-settings-card";
  settings.setAttribute("aria-labelledby", "exportSettingsTitle");
  formatHeading.id = "exportSettingsTitle";
  formatHeading.textContent = "Dateiformat & Qualität";
  settings.append(formatHeading, buttons, format, preset, options, pdf, hint);
  const projectFile = document.createElement("label");
  projectFile.className = "export-project-option";
  projectFile.innerHTML =
    '<input type="checkbox" id="exportIncludeProject" checked><span>MKW-Projekt im ZIP</span>';
  settings.append(projectFile);
  projectFile.querySelector("input").onchange = (e) => {
    exportOptions.includeProject = e.target.checked;
    exportSessions.set(p.projectId, clone(exportOptions));
    $("#zip").textContent = e.target.checked
      ? "ZIP mit Projektdatei"
      : "ZIP herunterladen";
  };
  naming.setAttribute("aria-labelledby", "exportNamingTitle");
  namingHeading.id = "exportNamingTitle";
  const namingSummary = document.createElement("summary"),
    filenamePreview = document.createElement("output");
  filenamePreview.id = "exportFilenamePreview";
  filenamePreview.setAttribute("aria-label", "Beispiel-Dateiname");
  namingSummary.append(namingHeading);
  naming.append(namingSummary, filenamePreview, fields);
  const comments = document.createElement("details");
  comments.id = "exportCommentPanel";
  comments.className = "export-settings-card";
  comments.hidden = true;
  comments.innerHTML = "<summary>Bildkommentar</summary>";
  scroll.replaceChildren(settings, comments, naming);
  preset.firstChild.textContent = "Voreinstellung";
  summary.className = "export-footer-summary";
  summary.append($("#exportTotal"), $("#exportStatus"));
  footer.replaceChildren(summary, progress, actions);
  footer.classList.add("export-task-footer");
  dialog.append(footer);
  $("#exportDialogTitle").textContent = "Exportieren";
  $("#closeExport").setAttribute("aria-label", "Exportfenster schliessen");
  dialog.querySelector(".dialog-heading p").textContent = "";
  dialog.querySelector(".dialog-heading p").hidden = true;
  const views = document.createElement("div"),
    choose = $("#closeReview"),
    reviewDialog = $("#reviewDialog"),
    reviewButton = $("#reviewExport");
  views.className = "export-view-switch";
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "Exportansicht");
  choose.textContent = "Auswahl";
  choose.setAttribute("aria-label", "Auswahl anzeigen");
  reviewButton.textContent = "Vorschau";
  views.append(choose, reviewButton);
  const viewbar = document.createElement("div");
  viewbar.className = "export-viewbar";
  viewbar.append(views);
  dialog.querySelector(".export-selection").after(viewbar);
  const messages = document.createElement("details");
  messages.className = "export-messages";
  messages.id = "exportMessages";
  messages.innerHTML = `<summary aria-label="Meldungen">${studioIcon("info")}<span class="export-message-label">Meldungen</span><span id="exportMessageCount"></span></summary><div id="exportMessageList" role="list"></div>`;
  $("#closeExport").before(messages);

  reviewDialog.querySelector(".dialog-heading").hidden = true;
  dialog.querySelector(".export-images").append(reviewDialog);
  const stage = reviewDialog.querySelector(".review-stage"),
    hero = document.createElement("div"),
    track = document.createElement("div");
  hero.className = "review-hero";
  hero.setAttribute("role", "group");
  hero.setAttribute("aria-roledescription", "Karussell");
  hero.setAttribute("aria-label", "Exportvorschau der Sujets");
  track.className = "review-track";
  stage.before(hero);
  const peeks = ["vorher", "nachher"].map((position) => {
    const peek = document.createElement("button"),
      img = new Image(),
      fallback = document.createElement("span");
    peek.className = "review-peek";
    peek.dataset.position = position;
    const action = $(position === "vorher" ? "#reviewPrevious" : "#reviewNext");
    peek.type = "button";
    peek.setAttribute("aria-label", action.getAttribute("aria-label"));
    peek.onclick = () => action.click();
    fallback.setAttribute("aria-hidden", "true");
    peek.hidden = true;
    img.alt = "";
    img.draggable = false;
    img.hidden = true;
    img.onerror = () => (img.hidden = true);
    peek.append(img, fallback);
    return { peek, img, fallback };
  });
  track.append(peeks[0].peek, stage, peeks[1].peek);
  hero.append(track);
  stage.setAttribute("aria-label", "Exportbild");
  stage.setAttribute("role", "group");
  const positionLabel = $("#reviewPosition"),
    reviewMeta = document.createElement("div"),
    pagination = document.createElement("div");
  reviewMeta.className = "review-carousel-meta";
  pagination.className = "review-pagination";
  pagination.setAttribute("role", "group");
  pagination.setAttribute("aria-label", "Zu einem Sujet wechseln");
  pagination.hidden = true;
  positionLabel.replaceWith(reviewMeta);
  reviewMeta.append(pagination, positionLabel);
  positionLabel.setAttribute("role", "status");

  function syncPagination(size, index) {
    // Keep most-used navigation compact. Long selections already have arrows
    // and the full set of independently selectable cards in the Selection view.
    const count = size > 1 && size <= 5 ? size : 0;
    pagination.hidden = !count;
    if (pagination.childElementCount !== count) {
      const indicators = Array.from({ length: count }, (_, i) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-label", `Sujet ${i + 1} von ${count}`);
        button.onclick = () => {
          if (reviewIndex === i) return;
          reviewIndex = i;
          showReview();
        };
        return button;
      });
      pagination.replaceChildren(...indicators);
    }
    const position = (index + size) % size;
    for (const [i, button] of [...pagination.children].entries())
      button.setAttribute("aria-current", String(i === position));
  }
  $("#reviewPrevious").innerHTML = studioIcon("chevron_left");
  $("#reviewNext").innerHTML = studioIcon("chevron_right");
  function updatePeek(item, source) {
    if (!source || item.img.getAttribute("src") === source.src) return;
    item.img.src = source.src;
    item.img.hidden = false;
    item.peek.classList.toggle(
      "checkerboard",
      source.parentElement.classList.contains("checkerboard"),
    );
  }
  let lastGeneration;
  function neighbours(boards, index, generation) {
    const size = boards.length;
    hero.classList.toggle("has-neighbours", size > 1);
    syncPagination(size, index);
    for (const [i, item] of peeks.entries()) {
      const position = (index + size + (i === 0 ? -1 : 1)) % size,
        board = size > (i === 0 ? 2 : 1) ? boards[position] : null;
      item.peek.hidden = !board;
      item.peek.disabled = !board;
      if (
        lastGeneration === generation &&
        item.peek.dataset.boardId === (board?.id || "")
      )
        continue;
      item.peek.dataset.boardId = board?.id || "";
      item.img.removeAttribute("src");
      item.img.hidden = true;
      item.peek.classList.remove("checkerboard");
      item.fallback.textContent = board ? String(position + 1) : "";
      if (board) {
        const card = $("#exportNames").querySelector(
          `[data-id="${CSS.escape(board.id)}"]`,
        );
        updatePeek(
          item,
          card?.querySelector(
            `.export-preview img[data-generation="${generation}"]`,
          ),
        );
      }
    }
    lastGeneration = generation;
  }
  function thumbnail(boardId, source) {
    if (!reviewDialog.open) return;
    const item = peeks.find((item) => item.peek.dataset.boardId === boardId);
    if (item) updatePeek(item, source);
  }
  let swipe;
  stage.addEventListener("pointerdown", (event) => {
    if (
      event.pointerType === "touch" &&
      event.isPrimary &&
      !stage.classList.contains("review-original-pixels")
    )
      swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  stage.addEventListener("pointercancel", () => (swipe = null));
  stage.addEventListener("pointerup", (event) => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x,
      dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > 1.5 * Math.abs(dy))
      $(dx < 0 ? "#reviewNext" : "#reviewPrevious").click();
  });
  const cancel = document.createElement("button");
  cancel.id = "cancelImageExport";
  cancel.type = "button";
  cancel.textContent = "Abbrechen";
  cancel.hidden = true;
  cancel.onclick = () => {
    exportAbort = true;
    MKWJXL.cancel();
  };
  actions.prepend(cancel);
  dialog.addEventListener("cancel", (event) => {
    if (messages.open) {
      event.preventDefault();
      messages.open = false;
      messages.querySelector("summary").focus();
    } else if (busy) {
      event.preventDefault();
      if (!cancel.hidden) cancel.click();
    } else if (reviewDialog.open) {
      event.preventDefault();
      if (window.MKWReviewCommentsUI?.editing())
        $("#reviewCommentCancel").click();
      else $("#closeReview").click();
    }
  });
  dialog.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || busy) return;
      if (messages.open) {
        event.preventDefault();
        event.stopPropagation();
        messages.open = false;
        messages.querySelector("summary").focus();
        return;
      }
      if (!reviewDialog.open) return;
      event.preventDefault();
      event.stopPropagation();
      if (window.MKWReviewCommentsUI?.editing())
        $("#reviewCommentCancel").click();
      else $("#closeReview").click();
    },
    true,
  );
  function review(open) {
    comments.hidden = !open;
    dialog.querySelector(".export-images").classList.toggle("is-preview", open);
    const tools = $("#reviewImageTools");
    if (tools) tools.hidden = !open;
    $("#selectAllExports").parentElement.hidden = open;
    const rowScope = $("#exportRowScopeLabel");
    if (rowScope) rowScope.hidden = open;
    dialog.querySelector(".export-selection h3").textContent = open
      ? "Exportvorschau"
      : p.carousel && !p.campaign
        ? "Slides auswählen"
        : "Bilder auswählen";
    $("#exportNames").hidden = open;
    const current = $(".review-current-actions");
    if (current) current.hidden = !open;
    choose.setAttribute("aria-pressed", String(!open));
    reviewButton.setAttribute("aria-pressed", String(open));
    if (!open && reviewDialog.open) reviewDialog.close();
  }
  const imageTools = document.createElement("div");
  imageTools.id = "reviewImageTools";
  imageTools.setAttribute("role", "group");
  imageTools.setAttribute("aria-label", "Vorschau vergrössern");
  imageTools.hidden = true;
  imageTools.innerHTML = `<button type="button" class="icon-button" id="reviewFit" aria-label="Vorschau einpassen" title="Vorschau einpassen" aria-pressed="true">${studioIcon("fit")}</button><button type="button" class="icon-button" id="reviewPixels" aria-label="Originalpixel prüfen" title="Originalpixel prüfen" aria-pressed="false">${studioIcon("zoom")}</button>`;
  viewbar.append(imageTools);
  for (const [id, actual] of [
    ["reviewFit", false],
    ["reviewPixels", true],
  ])
    $("#" + id).onclick = () => {
      stage.classList.toggle("review-original-pixels", actual);
      stage.tabIndex = actual ? 0 : -1;
      $("#reviewFit").setAttribute("aria-pressed", String(!actual));
      $("#reviewPixels").setAttribute("aria-pressed", String(actual));
      $(".review-stage").scrollTop = $(".review-stage").scrollLeft = 0;
    };
  function filename(value) {
    filenamePreview.textContent = value;
    filenamePreview.title = value;
  }
  function refreshMessages() {
    const items = studioWarningItems.map((item) => ({
        ...item,
        actionable: true,
      })),
      system = studioSystemMessages();
    $("#exportMessageCount").textContent = items.length
      ? `· ${items.length} ${items.length === 1 ? "Hinweis" : "Hinweise"}`
      : system.some((item) => item.level === "error")
        ? "· Fehler"
        : "";
    $("#exportMessages summary").setAttribute(
      "aria-label",
      "Meldungen " + $("#exportMessageCount").textContent,
    );
    const messages = $("#exportMessageList");
    messages.replaceChildren();
    for (const item of [...items, ...system]) {
      const row = document.createElement("div"),
        title = document.createElement("strong"),
        value = document.createElement("span");
      row.setAttribute("role", "listitem");
      title.textContent =
        item.title || (item.level === "error" ? "Fehler" : "Projektstatus");
      value.textContent = item.message;
      row.append(title, value);
      if (item.actionable) {
        const button = document.createElement("button"),
          projectId = p.projectId;
        button.type = "button";
        button.className = "icon-button";
        button.innerHTML = studioIcon("select");
        button.setAttribute("aria-label", `Im Design anzeigen: ${item.title}`);
        button.onclick = () => {
          if (p.projectId !== projectId) return;
          $("#closeExport").click();
          setTimeout(() => {
            if (p.projectId === projectId) studioFocusWarning(item);
          }, 0);
        };
        row.append(button);
      }
      messages.append(row);
    }
    if (!messages.children.length) {
      const empty = document.createElement("div");
      empty.setAttribute("role", "listitem");
      empty.textContent = "Keine aktuellen Meldungen.";
      messages.append(empty);
    }
  }
  messages.addEventListener("toggle", () => {
    if (messages.open) refreshMessages();
  });
  function sync() {
    const designer = !!p.carousel && !p.campaign;
    refreshMessages();
    $("#exportIncludeProject").checked = exportOptions.includeProject !== false;
    projectFile.hidden = exportOptions.format === "pdf";
    $("#zip").textContent =
      exportOptions.format === "pdf"
        ? "PDF herunterladen"
        : exportOptions.includeProject === false
          ? "ZIP herunterladen"
          : "ZIP mit Projektdatei";
    document.querySelector("#exportRowScopeLabel")?.remove();
    if (p.carousel?.pageStructure && !p.campaign) {
      const label = document.createElement("label"),
        row = carouselRow();
      label.id = "exportRowScopeLabel";
      label.hidden = reviewDialog.open;
      label.innerHTML = `Exportauswahl<select id="exportRowScope"><option value="custom">Ausgewählte Slides</option><option value="row">Diese Reihe: ${esc(row?.info.name || "")}</option><option value="all">Alle Reihen</option></select>`;
      label.querySelector("select").onchange = (e) => {
        const value = e.target.value;
        if (value === "custom") return;
        const group = carouselRow();
        exportSetSelection(
          p.boards
            .filter(
              (b) =>
                value === "all" ||
                group.ids.includes(
                  MKWCarouselPolicy.frame(p.carousel, b.carouselSlide).id,
                ),
            )
            .map((b) => b.id),
        );
        e.target.value = value;
      };
      dialog.querySelector(".export-selection h3").after(label);
    }

    dialog.querySelector(".export-selection h3").textContent = reviewDialog.open
      ? "Exportvorschau"
      : designer
        ? "Slides auswählen"
        : "Bilder auswählen";
    dialog
      .querySelector(".export-images")
      .setAttribute(
        "aria-label",
        designer ? "Slides für den Export" : "Bilder für den Export",
      );
    dialog.querySelector(".dialog-heading p").textContent = designer
      ? "Slides auswählen, Format prüfen und herunterladen."
      : "Bilder auswählen, Format prüfen und herunterladen.";
  }
  function selection(boards) {
    const card = (b) =>
      `<label class="export-card" data-id="${esc(b.id)}"><div class="export-preview"><span>Vorschau wird berechnet …</span></div><input type="checkbox" data-export-id="${esc(b.id)}" ${b.checked ? "checked" : ""}> <small>${MKW.ratio(b.w, b.h)} · ${b.w} × ${b.h} px</small>${p.carousel?.pageStructure && !p.campaign ? `<strong>${esc(MKWCarouselPolicy.slideInfo(p.carousel, b.carouselSlide).label)}</strong>` : ""}<span class="export-name"></span><small class="export-size">Dateigrösse wird berechnet …</small></label>`;
    if (p.campaign)
      return p.campaign.rows
        .map(
          (row, i) =>
            `<section class="export-row"><h4>Bild ${i + 1} · ${esc(p.images.find((im) => im.id === row.imageId)?.name)}</h4><div class="export-row-cards">${boards
              .filter((b) => row.pages.includes(b.campaignPage))
              .map(card)
              .join("")}</div></section>`,
        )
        .join("");
    if (!p.carousel?.pageStructure) return boards.map(card).join("");
    const rows = new Map();
    for (const b of boards) {
      const info = MKWCarouselPolicy.slideInfo(p.carousel, b.carouselSlide);
      if (!rows.has(info.row))
        rows.set(info.row, { name: info.name, boards: [] });
      rows.get(info.row).boards.push(b);
    }
    return [...rows]
      .sort(([a], [b]) => a - b)
      .map(
        ([index, row]) =>
          `<section class="export-row" aria-labelledby="exportRowTitle${index}"><h4 id="exportRowTitle${index}">Reihe ${index + 1} · ${esc(row.name)}</h4><div class="export-row-cards">${row.boards.map(card).join("")}</div></section>`,
      )
      .join("");
  }
  return { sync, selection, review, filename, neighbours, thumbnail };
})();
