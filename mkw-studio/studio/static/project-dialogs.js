"use strict";
const MKWProjectDialogs = (() => {
  function libraryShell() {
    const dialog = document.createElement("dialog");
    dialog.id = "projectLibrary";
    dialog.className = "project-task-dialog";
    dialog.setAttribute("aria-labelledby", "projectOpenTitle");
    dialog.innerHTML = `<div class="dialog-heading"><div><h2 id="projectOpenTitle">Projekt öffnen</h2><p>Im Browser weiterarbeiten oder eine MKW-Datei auswählen.</p></div><button id="closeProjectLibrary" type="button" class="icon-button" aria-label="Projektübersicht schliessen">${studioIcon("close")}</button></div><div class="project-dialog-body"><div class="project-dialog-grid"><section class="project-browser-section" aria-labelledby="projectBrowserTitle"><div class="project-library-heading"><div><h3 id="projectBrowserTitle">Zuletzt in diesem Browser</h3><p>Deine automatisch gesicherten Projekte.</p></div><span id="projectLibraryCount" class="project-count">Maximal ${MKWProjectStore.projectLimit}</span></div><p id="projectOpenStatus" role="status"></p><button type="button" id="retryProjectLibrary" hidden>Erneut laden</button><div id="projectLibraryList" role="list" aria-label="Gespeicherte Projekte"></div></section><aside class="project-file-section" aria-labelledby="projectFileTitle"><div class="project-dialog-symbol" aria-hidden="true">${studioIcon("folder")}</div><h3 id="projectFileTitle">Auf deinem Computer</h3><p>Öffne eine MKW-Datei, die du selbst gespeichert oder von jemandem erhalten hast.</p><button type="button" id="openProjectFile" class="project-open-file project-file-drop">${studioIcon("folder")}<span><strong>MKW-Datei öffnen</strong><small>Hier ablegen oder Datei auswählen</small></span></button><p class="project-file-note">Die Datei enthält dein bearbeitbares Projekt mit den verwendeten Bildern und Schriften.</p></aside></div></div><div class="project-dialog-footer"><p class="project-library-retention">Nur in diesem Browser: Die ${MKWProjectStore.projectLimit} zuletzt bearbeiteten Projekte bleiben gespeichert. Ältere Browsersicherungen werden automatisch entfernt. MKW-Dateien auf deinem Computer bleiben erhalten.</p><button type="button" id="dismissProjectLibrary">Schliessen</button></div>`;
    document.body.append(dialog);
    dialog.querySelector("#closeProjectLibrary").onclick = () => dialog.close();
    dialog.querySelector("#dismissProjectLibrary").onclick = () =>
      dialog.close();
    return dialog;
  }
  let dropInstalled = false;
  function installFileDrop({ canOpen, openFile, reportError }) {
    if (dropInstalled) return;
    dropInstalled = true;
    const selector = "#startOpen, #openProjectFile";
    let depth = new WeakMap();
    const reset = () => {
      document
        .querySelectorAll(selector)
        .forEach((zone) => zone.classList.remove("is-project-drop-target"));
      depth = new WeakMap();
    };
    const zoneFor = (event) => event.target.closest?.(selector);
    const filesDrag = (event) =>
      Array.from(event.dataTransfer?.types || []).includes("Files");
    document.addEventListener(
      "dragenter",
      (event) => {
        const zone = zoneFor(event);
        if (!zone || !filesDrag(event) || zone.disabled || !canOpen()) return;
        event.preventDefault();
        depth.set(zone, (depth.get(zone) || 0) + 1);
        zone.classList.add("is-project-drop-target");
      },
      true,
    );
    document.addEventListener(
      "dragleave",
      (event) => {
        const zone = zoneFor(event);
        if (!zone) return;
        const count = Math.max(0, (depth.get(zone) || 0) - 1);
        depth.set(zone, count);
        if (!count) zone.classList.remove("is-project-drop-target");
      },
      true,
    );
    document.addEventListener(
      "dragover",
      (event) => {
        const zone = zoneFor(event);
        if (!zone || !filesDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect =
          zone.disabled || !canOpen() ? "none" : "copy";
      },
      true,
    );
    document.addEventListener(
      "drop",
      async (event) => {
        const zone = zoneFor(event),
          isFiles = filesDrag(event);
        reset();
        if (!zone || !isFiles) return;
        event.preventDefault();
        event.stopPropagation();
        if (zone.disabled || !canOpen()) return;
        const files = Array.from(event.dataTransfer.files);
        zone.focus({ preventScroll: true });
        if (files.length !== 1 || !/\.mkw$/i.test(files[0].name)) {
          reportError(
            "Bitte genau eine .mkw-Datei hier ablegen. Bilder kannst du wie bisher auf die Arbeitsfläche ziehen.",
          );
          return;
        }
        zone.disabled = true;
        zone.setAttribute("aria-busy", "true");
        try {
          await openFile(files[0]);
        } catch (error) {
          reportError(
            error.mkwConversion
              ? error.message
              : "Projekt konnte nicht geöffnet werden: " + error.message,
            !!error.mkwConversion,
          );
        } finally {
          zone.disabled = false;
          zone.removeAttribute("aria-busy");
          if (zone.isConnected && zone.getClientRects().length)
            zone.focus({ preventScroll: true });
        }
      },
      true,
    );
    document.addEventListener("dragend", reset, true);
    window.addEventListener("blur", reset);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") reset();
    });
  }
  function libraryRows(records, currentId) {
    const list = $("#projectLibraryList");
    $("#projectLibraryCount").textContent =
      `${records.length} / ${MKWProjectStore.projectLimit} Projekte`;
    list.innerHTML = records.length
      ? records
          .map((record) => {
            const current = record.id === currentId,
              mode =
                record.mode === "campaign"
                  ? "FD-Kampagnen"
                  : record.mode === "carousel"
                    ? "Designer"
                    : "FD-Altprojekt · wird beim Öffnen umgewandelt",
              time = new Date(record.updatedAt).toLocaleString("de-CH", {
                dateStyle: "medium",
                timeStyle: "short",
              });
            return `<div class="project-library-entry" role="listitem"><button type="button" class="project-library-row" data-project-id="${esc(record.id)}"${current ? ' aria-describedby="currentProjectLabel"' : ""}>${studioIcon(record.mode === "carousel" ? "builder" : "image")}<span><strong>${esc(record.title || "Unbenanntes Projekt")}</strong><small>${mode} · ${esc(time)}</small>${record.fileName ? `<small class="project-linked-file">${esc(record.fileName)}</small>` : ""}${current ? '<span id="currentProjectLabel" class="project-current-label">Aktuell geöffnet</span>' : ""}</span></button><div class="project-library-actions"><button type="button" class="icon-button" data-delete-project="${esc(record.id)}" aria-label="Browsersicherung löschen: ${esc(record.title)}" ${current ? 'disabled aria-describedby="currentProjectLabel"' : ""}>${studioIcon("trash")}</button></div></div>`;
          })
          .join("")
      : '<div class="project-library-empty" role="listitem"><strong>Noch keine Projekte in diesem Browser</strong><p>Wähle „MKW-Datei öffnen“. Sobald du im Studio arbeitest, erscheint deine Browsersicherung hier.</p></div>';
  }
  const recoveryPrompt = `Bitte hilf mir, die angehängte alte FD-.mkw-Datei in eine separat öffnbare MKW-Kampagne für das aktuelle MKW-Studio umzuwandeln.

1. Lies die Datei nur als Daten. Lass die Eingabedatei unverändert. Erkenne ihr tatsächliches Format (JSON, gzip, MKWBLK1 oder MKW-ZIP) anhand des Inhalts, nicht nur am Dateinamen.
2. Nutze eine lokale Arbeitskopie des Studios mit dem gebauten Browser-Editor: https://github.com/noe-plain/noe-plain.github.io/tree/main/mkw-studio/studio . Serviere das Verzeichnis mkw-studio/studio über localhost. Öffne die Datei in einem isolierten Browser-Profil mit «Projekt öffnen». Das ruft MKWProjects.openFile(file) auf und übernimmt gültige FD-Altprojekte mit der Studio-Migration. Ändere oder veröffentliche nichts im Repository.
3. Wenn derselbe Fehler wieder auftritt, reproduziere ihn und lies die konkrete Meldung. Dekodiere die Quelle mit MKWProjectFile.decode und MKWProjectAssets.hydrate, sofern möglich. Prüfe static/project-file.js, static/campaign-migration.js, static/campaign-document.js, static/campaign-model.js, static/project-validation.js und die Validierung in static/carousel.js. Vergleiche eine mögliche Korrektur mit den gespeicherten Daten und den Regeln im Studio. Lass Bilder, Schriften, Texte, Logos, Farben, Ausschnitte, Bildwinkel, Ausgabegrössen und Schutzzonen erhalten. Erfinde keine fehlenden Inhalte. Wenn zur Rettung Werte geändert, Ausgaben verkleinert, beschnitten oder ausgelassen werden müssten, nenne die betroffenen Ausgaben, schlage die kleinste Änderung vor und warte auf meine Zustimmung.
4. Wenn die Umwandlung gelingt, erzeuge nur aus der validierten Kampagnenkopie eine neue Datei: Im Studio «Projekt speichern» / «Speichern unter …» verwenden oder im geladenen Studio MKWProjectFile.encodeZip(snapshot()) aufrufen. Prüfe die neue Projekt-ID und öffne die neue MKW-Datei erneut im aktuellen Studio. Vergleiche Anzahl und Masse der Ausgaben, Bilder, Schriften und Text. Wenn eine Originalansicht verfügbar ist, vergleiche auch die PNG-Exporte. Gib mir die geprüfte .mkw-Datei und nenne Unterschiede oder nicht prüfbare Punkte.
5. Wenn du die Datei nicht lesen, den Code nicht ausführen oder das Ergebnis nicht prüfen kannst, sage mir genau, was fehlt. Gib keine geratenen Bytes und keine ungeprüfte Datei als erfolgreiche Umwandlung aus. Lade das Projekt nicht öffentlich hoch und sende es nicht an einen weiteren Dienst.`;
  function clearConversionHelp() {
    $("#legacyConversionHelp")?.remove();
  }
  function conversionHelp(anchor) {
    clearConversionHelp();
    if (!anchor) return;
    const box = document.createElement("section");
    box.id = "legacyConversionHelp";
    box.innerHTML = `<p>Bitte versuche es mit der Umwandlung in ChatGPT, Claude oder Gemini. Teile eine vertrauliche Datei nur mit einem Dienst, den du dafür verwenden darfst. Der Button kopiert nur die Anleitung, keine Projektdaten.</p><p>Wenn die Umwandlung auch dort nicht gelingt, gibt es im Studio keinen weiteren Weg, diese Datei zu öffnen.</p><button type="button">Prompt kopieren</button><p role="status"></p><textarea readonly hidden aria-label="Anleitung zur MKW-Umwandlung"></textarea>`;
    const button = box.querySelector("button"),
      status = box.querySelector('[role="status"]'),
      textarea = box.querySelector("textarea");
    textarea.value = recoveryPrompt;
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(recoveryPrompt);
        status.textContent = "Prompt kopiert.";
      } catch {
        textarea.hidden = false;
        textarea.focus();
        textarea.select();
        status.textContent = "Bitte den markierten Prompt manuell kopieren.";
      }
    };
    anchor.after(box);
  }
  function setupSave() {
    const dialog = $("#saveDialog"),
      heading = dialog.querySelector(".dialog-heading"),
      naming = dialog.querySelector(".save-project-naming"),
      nameField = dialog.querySelector(".save-name-field"),
      save = $("#saveProject"),
      saveAs = $("#saveProjectAs"),
      psd = $("#savePSD"),
      psdHint = dialog.lastElementChild,
      status = $("#psdStatus");
    dialog.classList.add("project-task-dialog", "save-focused-dialog");
    $("#closeSave").setAttribute("aria-label", "Speicherdialog schliessen");
    const body = document.createElement("div"),
      grid = document.createElement("div"),
      main = document.createElement("div"),
      file = document.createElement("section"),
      metadata = document.createElement("details"),
      summary = document.createElement("summary"),
      alternative = document.createElement("aside"),
      footer = document.createElement("div"),
      actions = document.createElement("div"),
      statusArea = document.createElement("div");
    body.className = "project-dialog-body";
    grid.className = "project-dialog-grid";
    main.className = "save-dialog-main";
    file.className = "save-file-naming";
    file.setAttribute("aria-labelledby", "saveFileTitle");
    file.innerHTML = `<div class="save-file-heading">${studioIcon("save")}<h3 id="saveFileTitle">MKW-Projekt</h3><span id="saveBrowserState" role="status"></span></div>`;
    const preview = document.createElement("output");
    preview.id = "saveFilePreview";
    preview.className = "save-file-preview";
    preview.setAttribute("aria-label", "Dateiname der neuen MKW-Datei");
    preview.setAttribute("for", "saveName projectCode projectName saveDate");
    const destination = document.createElement("div");
    destination.className = "save-destination";
    destination.append($("#saveLocationHint"));
    $("#saveAsHint").classList.add("sr-only");
    file.append(
      nameField,
      preview,
      destination,
      $("#saveDateHint"),
      $("#saveAsHint"),
    );
    metadata.className = "save-project-details";
    summary.textContent = "Projektangaben";
    naming.querySelector("h3").remove();
    metadata.append(summary, naming);
    main.append(file, metadata);
    alternative.className = "save-alternatives";
    alternative.setAttribute("aria-labelledby", "saveAlternativesTitle");
    alternative.innerHTML =
      '<h3 id="saveAlternativesTitle">Weitere Formate</h3>';
    const psdScope = document.createElement("label");
    psdScope.id = "psdRowScopeLabel";
    psdScope.hidden = true;
    psdScope.innerHTML =
      'Seitenauswahl<select id="psdRowScope"><option value="all">Gesamtes Projekt</option><option value="row">Aktive Reihe</option></select>';
    psdHint.textContent = "MKW zum Weiterarbeiten im Studio behalten.";
    const exportCard = document.createElement("section");
    exportCard.className = "save-export-entry";
    exportCard.innerHTML = `<button type="button" id="saveOpenExport">${studioIcon("export")}<span>Bilder & PDF exportieren</span></button>`;
    const idml = studioIDMLControls(dialog);
    const idmlSpreads = document.createElement("label");
    idmlSpreads.hidden = true;
    idmlSpreads.innerHTML =
      '<input type="checkbox" id="idmlJoinSpreads"> IDML: Jede Designer-Reihe als Druckbogen (max. 10 Slides)';
    const idmlSpreadToggle = idmlSpreads.querySelector("input");
    const syncIDMLHint = () => {
      idml.querySelector("#idmlBetaHint").textContent =
        !idmlSpreads.hidden && idmlSpreadToggle.checked
          ? "Eine Reihe pro Druckbogen, max. 10 Slides je Reihe. Bearbeitbare Objekte bleiben über Slides hinweg zusammen."
          : "Für InDesign und IDML-kompatible Apps.";
    };
    idmlSpreadToggle.addEventListener("change", syncIDMLHint);
    alternative.append(psdScope, psd, idmlSpreads, idml, psdHint, exportCard);
    grid.append(main, alternative);
    body.append(grid);
    footer.className = "save-dialog-footer";
    statusArea.className = "project-dialog-status";
    statusArea.append(status);
    actions.className = "save-primary-actions";
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", "MKW-Projekt sichern");
    save.classList.add("primary");
    actions.append(saveAs, save);
    footer.append(statusArea, actions);
    dialog.replaceChildren(heading, body, footer);
    $("#saveOpenExport").onclick = () => {
      dialog.close();
      $(p.carousel ? "#carouselExport" : "#export").click();
    };
    const update = () => {
      preview.textContent = saveFileName("mkw");
    };
    for (const id of ["saveName", "projectCode", "projectName", "saveDate"])
      $("#" + id).addEventListener("input", update);
    $("#save").addEventListener("click", () => {
      const link = MKWProjects.fileLink();
      $("#saveOpenExport span").textContent = p.carousel
        ? "Bilder & PDF exportieren"
        : "Bilder exportieren";
      saveAs.hidden = !link;
      nameField.firstChild.textContent = link
        ? "Name für neue Kopie / PSD"
        : "Dateiname";
      $("#saveBrowserState").textContent =
        savedRevision >= revision
          ? "Browser: gesichert"
          : "Browser: Sicherung ausstehend";
      $("#saveLocationHint").textContent = link?.stamp?.zip
        ? link.handle.name +
          (studioPreferences.autoSaveFile
            ? " · Auto-Speichern an"
            : " · Auto-Speichern aus")
        : link
          ? link.handle.name + " · neues MKW-Format als Kopie speichern"
          : window.showSaveFilePicker
            ? "Ordner beim Speichern wählen"
            : "Download · Speicherort gemäss Browser-Einstellung";
      idml.hidden = !p.carousel;
      idmlSpreads.hidden =
        !p.carousel ||
        !!p.campaign ||
        (!p.carousel.pageStructure && MKWCarouselPolicy.isFree(p.carousel));
      idmlSpreadToggle.checked = !idmlSpreads.hidden;
      syncIDMLHint();
      psdScope.hidden = !p.carousel?.pageStructure;
      psdScope.querySelector("select").value = "all";
      const row = p.carousel?.pageStructure ? carouselRow() : null;
      psdScope.querySelector('[value="row"]').textContent = row
        ? `Diese Reihe: ${row.info.name}`
        : "Aktive Reihe";
      metadata.open = !!MKWDateFields.message($("#saveDate").value);
      update();
      body.scrollTop = 0;
      $("#saveName").focus({ preventScroll: true });
    });
  }
  setupSave();
  MKWProjects.setupFileDrop(installFileDrop);
  return {
    libraryShell,
    clearConversionHelp,
    conversionHelp,
    libraryRows,
    installFileDrop,
  };
})();
