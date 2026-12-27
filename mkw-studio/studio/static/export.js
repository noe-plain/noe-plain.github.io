"use strict";
// The same encoded bytes drive the preview, size display and download.
const exportSessions = new Map();
let exportOptions = {
    format: "jpg",
    quality: 90,
    png8: false,
    colours: 256,
    transparent: false,
  },
  exportGeneration = 0,
  previewTimer;
let pendingPreviewGeneration = null,
  previewRefreshTask = null,
  previewScrollRevision = 0;
const exportCache = new Map();
let exportCacheBytes = 0,
  exportCacheEpoch = 0,
  reviewIndex = 0,
  reviewURL,
  reviewGeneration = 0;
function clearExportCache() {
  exportCacheEpoch++;
  pendingPreviewGeneration = null;
  MKWJXL.cancel();
  for (const entry of exportCache.values()) URL.revokeObjectURL(entry.url);
  exportCache.clear();
  exportCacheBytes = 0;
}
function exportBytes(n) {
  return n < 1024
    ? `${n} B`
    : n < 1048576
      ? `${(n / 1024).toFixed(0)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;
}
function exportKey(b, settings) {
  return JSON.stringify([
    exportCacheEpoch,
    p.projectId,
    revision,
    b,
    settings,
    MKWTextHyphen.version,
  ]);
}
function exportSettings() {
  const { includeProject, ...settings } = exportOptions;
  return {
    ...settings,
    transparent: exportOptions.format !== "jpg" && exportOptions.transparent,
  };
}
function encodePNG8(canvas, colours) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("static/png-worker.js"),
      pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data.buffer;
    const timer = setTimeout(() => {
      worker.terminate();
      reject(
        Error(
          "PNG-8 benötigt zu lange. Bitte weniger Pixel oder PNG ohne Farbreduktion verwenden.",
        ),
      );
    }, 120000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onerror = () => {
      finish();
      reject(Error("PNG-8 konnte nicht erstellt werden."));
    };
    worker.onmessage = ({ data }) => {
      finish();
      data.error
        ? reject(Error(data.error))
        : resolve(new Blob([data.buffer], { type: "image/png" }));
    };
    worker.postMessage(
      { pixels, width: canvas.width, height: canvas.height, colours },
      [pixels],
    );
  });
}
// Export canvases are read back immediately for encoding. On Firefox's accelerated
// canvas backend, large decoded photos can otherwise disappear from that readback.
function exportContext(canvas) {
  return canvas.getContext("2d", {
    colorSpace: "srgb",
    willReadFrequently: true,
  });
}
let exportSRGBProfilePromise;
function exportSRGBProfile() {
  return (exportSRGBProfilePromise ??= fetch("static/srgb.icc")
    .then(async (response) => {
      if (!response.ok)
        throw Error("sRGB-Farbprofil konnte nicht geladen werden.");
      const bytes = new Uint8Array(await response.arrayBuffer()),
        tag = (offset) =>
          String.fromCharCode(...bytes.subarray(offset, offset + 4));
      if (bytes.length < 128 || tag(36) !== "acsp" || tag(16) !== "RGB ")
        throw Error("Ungültiges sRGB-Farbprofil.");
      return bytes;
    })
    .catch((error) => {
      exportSRGBProfilePromise = null;
      throw error;
    }));
}
const exportEncodings = new Map();
let activeExportEncoding = null;
const exportCancelled = () =>
  new DOMException("Vorschau abgebrochen.", "AbortError");
function exportEpochGuard(epoch) {
  if (epoch !== exportCacheEpoch) throw exportCancelled();
}
// One encoder at a time, with real downloads and the review ahead of the grid.
// Identical requests share the same result. A newer consumer can rescue an
// already queued request when the older preview no longer needs it.
function encodedBoard(
  b,
  settings,
  { priority = 2, current = () => true } = {},
) {
  if (!current()) return Promise.reject(exportCancelled());
  const key = exportKey(b, settings);
  if (exportCache.has(key)) return Promise.resolve(exportCache.get(key));
  const existing = exportEncodings.get(key);
  if (existing) {
    existing.priority = Math.max(existing.priority, priority);
    existing.consumers.push(current);
    return existing.promise;
  }
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  exportEncodings.set(key, {
    key,
    b,
    settings,
    epoch: exportCacheEpoch,
    priority,
    consumers: [current],
    promise,
    resolve,
    reject,
  });
  queueMicrotask(pumpExportEncodings);
  return promise;
}
function pumpExportEncodings() {
  if (activeExportEncoding) return;
  for (const job of [...exportEncodings.values()]) {
    if (
      job.epoch !== exportCacheEpoch ||
      !job.consumers.some((check) => check())
    ) {
      exportEncodings.delete(job.key);
      job.reject(exportCancelled());
    }
  }
  const job = [...exportEncodings.values()].sort(
    (a, b) => b.priority - a.priority,
  )[0];
  if (!job) return;
  activeExportEncoding = job;
  const guard = () => {
    exportEpochGuard(job.epoch);
    if (!job.consumers.some((check) => check())) throw exportCancelled();
  };
  Promise.resolve()
    .then(async () => {
      guard();
      return encodeBoardFile(job.b, job.settings, { key: job.key, guard });
    })
    .then(job.resolve, job.reject)
    .finally(() => {
      if (exportEncodings.get(job.key) === job) exportEncodings.delete(job.key);
      activeExportEncoding = null;
      pumpExportEncodings();
    });
}
async function encodeBoardFile(
  b,
  settings,
  {
    key = exportKey(b, settings),
    guard = () => exportEpochGuard(epoch),
    epoch = exportCacheEpoch,
  } = {},
) {
  guard();
  if (settings.format === "pdf")
    return carouselEncodePDFPage(b, settings, { key, guard });
  if (exportCache.has(key)) return exportCache.get(key);
  await document.fonts.ready;
  guard();
  const c = makeCanvas(b.w, b.h);
  const mime = {
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    jxl: "image/jxl",
  }[settings.format];
  let blob,
    previewBlob,
    hasTransparency = false;
  try {
    await paint(exportContext(c), b, 1, {
      transparent: settings.transparent,
    });
    guard();
    if (settings.format === "jxl") {
      const encoded = await MKWJXL.encode(c, settings.quality),
        ctx = c.getContext("2d");
      blob = new Blob([encoded.buffer], { type: "image/jxl" });
      ctx.putImageData(
        new ImageData(
          new Uint8ClampedArray(encoded.preview),
          c.width,
          c.height,
        ),
        0,
        0,
      );
      previewBlob = await new Promise((resolve, reject) =>
        c.toBlob(
          (b) =>
            b
              ? resolve(b)
              : reject(Error("JPG+-Vorschau konnte nicht erstellt werden.")),
          "image/png",
        ),
      );
    } else
      blob =
        settings.format === "png" && settings.png8
          ? await encodePNG8(c, settings.colours)
          : await new Promise((resolve, reject) =>
              c.toBlob(
                (blob) =>
                  blob
                    ? resolve(blob)
                    : reject(Error("Bild konnte nicht exportiert werden.")),
                mime,
                settings.quality / 100,
              ),
            );
    guard();
    if (settings.transparent) {
      const pixels = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < pixels.length; i += 4)
        if (pixels[i] < 255) {
          hasTransparency = true;
          break;
        }
    }
  } finally {
    c.width = c.height = 1;
  }
  guard();
  if (blob.type !== mime)
    throw Error("Dieses Bildformat wird von deinem Browser nicht unterstützt.");
  if (exportCache.has(key)) return exportCache.get(key);
  const cacheBytes = blob.size + (previewBlob?.size || 0);
  const entry = {
    blob,
    previewBlob,
    cacheBytes,
    url: URL.createObjectURL(previewBlob || blob),
    hasTransparency,
  };
  // Bound memory while keeping recent preview files ready for download.
  while (
    exportCacheBytes + cacheBytes > 128 * 1024 * 1024 &&
    exportCache.size
  ) {
    const oldest = exportCache.keys().next().value,
      old = exportCache.get(oldest);
    exportCacheBytes -= old.cacheBytes ?? old.blob.size;
    URL.revokeObjectURL(old.url);
    exportCache.delete(oldest);
  }
  exportCache.set(key, entry);
  exportCacheBytes += cacheBytes;
  return entry;
}
async function openExport(preset) {
  MKWQuickExport.reset();
  if (!p.boards.length) {
    status("Zuerst Bilder importieren.");
    return;
  }
  if (
    MKW.syncHeadingDate(
      p.meta,
      p.boards.find((b) => b.imageId === p.images[0]?.id)?.elements.date.text ||
        "",
    )
  )
    touchMeta();
  exportOptions = {
    format: studioPreferences.exportFormat,
    quality: 90,
    png8: false,
    colours: 256,
    transparent: false,
    ...exportSessions.get(p.projectId),
  };
  if (
    !["jpg", "jxl", "png", "webp", ...(p.carousel ? ["pdf"] : [])].includes(
      exportOptions.format,
    )
  )
    exportOptions.format = "jpg";
  exportOptions.quality = Math.max(
    10,
    Math.min(100, Number(exportOptions.quality) || 90),
  );
  if (![2, 4, 8, 16, 32, 64, 128, 256].includes(exportOptions.colours))
    exportOptions.colours = 256;
  $("#exportFields").innerHTML =
    field(
      "Konzertdatum",
      "date",
      p.meta.date,
      "text",
      'placeholder="15.11.26"',
    ) +
    field("Projektkürzel", "code", p.meta.code) +
    field("Projekttitel", "title", p.meta.title) +
    field(
      "Erste Bildnummer",
      "start",
      p.meta.start,
      "number",
      'min="0" step="1"',
    );
  MKWDateFields.attach($("#date"));
  $("#date").closest("label").classList.add("export-naming-date");
  for (const key of ["date", "code", "title", "start"])
    on(key, "input", (ev) => {
      p.meta[key] = key === "start" ? +ev.target.value : ev.target.value;
      if (key === "date") p.meta.dateSource = "manual";
      touchMeta();
      updateExportNames();
    });
  $("#exportFormat").value = exportOptions.format;
  $("#exportQuality").value = exportOptions.quality;
  $("#png8").checked = exportOptions.png8;
  $("#pngColours").value = exportOptions.colours;
  $("#exportTransparent").checked = exportOptions.transparent;
  $("#exportNames").innerHTML = MKWExportPanel.selection(orderedBoards());
  $("#exportNames").onchange = (ev) => {
    if (ev.target.dataset.exportId) {
      exportSetSelection(
        p.boards
          .filter((b) =>
            b.id === ev.target.dataset.exportId ? ev.target.checked : b.checked,
          )
          .map((b) => b.id),
      );
    }
  };
  setExportProgress(0, 1, "Bereit zum Exportieren");
  $("#exportProgress").classList.remove("is-running");
  MKWExportPanel.review(false);
  MKWSignatureBanner.sync();
  $("#exportDialog").showModal();
  if (MKWQuickExport.changePreset(preset)) return;
  syncExportSettings();
  updateExportNames();
  scheduleExportPreviews();
}
function syncExportSettings() {
  MKWExportPanel.sync();
  document
    .querySelectorAll("[data-export-format]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        button.dataset.exportFormat === exportOptions.format,
      ),
    );
  const jpg = exportOptions.format === "jpg",
    png = exportOptions.format === "png";
  $("#qualityField").hidden = png;
  $("#pngSettings").hidden = !png;
  $("#pngColoursField").hidden = !exportOptions.png8;
  $("#transparencyField").hidden = jpg;
  $("#qualityValue").textContent = exportOptions.quality + " %";
  $("#exportFormatHint").textContent = jpg
    ? "JPG · deckender Hintergrund · sRGB"
    : exportOptions.format === "jxl"
      ? "JPEG-XL · .jxl · für Instagram normales JPG verwenden"
      : "Transparenz entfernt die Zeichenflächenfarbe. Fotos werden dadurch nicht freigestellt.";
  $("#start")
    ?.closest("label")
    .toggleAttribute("hidden", exportOptions.format === "pdf");
  carouselPDFUI();
  MKWQuickExport.sync();
}
function exportOptionsChanged() {
  exportOptions = {
    ...exportOptions,
    preset: "custom",
    format: $("#exportFormat").value,
    quality: +$("#exportQuality").value,
    png8: $("#png8").checked,
    colours: +$("#pngColours").value,
    transparent: $("#exportTransparent").checked,
  };
  exportSessions.set(p.projectId, clone(exportOptions));
  syncExportSettings();
  updateExportNames();
  scheduleExportPreviews();
}
for (const id of ["exportFormat", "png8", "pngColours", "exportTransparent"])
  $("#" + id).onchange = exportOptionsChanged;
$("#exportQuality").oninput = exportOptionsChanged;
document.querySelectorAll("[data-export-format]").forEach(
  (button) =>
    (button.onclick = () => {
      $("#exportFormat").value = button.dataset.exportFormat;
      exportOptionsChanged();
    }),
);
function selectExports(checked) {
  exportSetSelection(checked ? p.boards.map((b) => b.id) : []);
}
$("#selectAllExports").onclick = () => selectExports(true);
$("#deselectAllExports").onclick = () => selectExports(false);
function scheduleExportPreviews() {
  MKWJXL.cancel();
  exportGeneration++;
  clearTimeout(previewTimer);
  const generation = exportGeneration;
  document.querySelectorAll(".export-size").forEach((el) => {
    el.textContent = "Wird berechnet …";
    delete el.dataset.bytes;
    delete el.dataset.exportError;
  });
  $("#exportTotal").textContent = "Dateigrössen werden berechnet …";
  previewTimer = setTimeout(() => {
    refreshExportPreviews(generation);
    if ($("#reviewDialog").open) showReview();
  }, 220);
}
function refreshExportPreviews(generation) {
  if (generation !== exportGeneration || busy || !$("#exportDialog").open)
    return Promise.resolve();
  pendingPreviewGeneration = generation;
  if (previewRefreshTask) return previewRefreshTask;
  previewRefreshTask = Promise.resolve()
    .then(async () => {
      while (pendingPreviewGeneration !== null) {
        const requested = pendingPreviewGeneration;
        pendingPreviewGeneration = null;
        await performExportPreviewRefresh(requested);
      }
    })
    .finally(() => {
      previewRefreshTask = null;
      if (pendingPreviewGeneration !== null)
        refreshExportPreviews(pendingPreviewGeneration);
    });
  return previewRefreshTask;
}
async function performExportPreviewRefresh(generation) {
  const epoch = exportCacheEpoch,
    project = p;
  const current = () =>
    epoch === exportCacheEpoch &&
    p === project &&
    generation === exportGeneration &&
    !busy &&
    $("#exportDialog").open;
  if (!current()) return;
  const finishLoading = MKWUIControls.loading("#exportTotal");
  try {
    const settings = exportSettings();
    const cells = new Map(
      [...document.querySelectorAll(".export-card")].map((cell) => [
        cell.dataset.id,
        cell,
      ]),
    );
    const queue = orderedBoards().filter((b) => {
      const size = cells.get(b.id)?.querySelector(".export-size");
      return size && size.dataset.generation !== String(generation);
    });
    let sortedAt = -1;
    function visible(cell, root) {
      const rect = cell.getBoundingClientRect();
      return (
        root.height > 0 &&
        rect.bottom > root.top &&
        rect.top < root.bottom &&
        rect.right > root.left &&
        rect.left < root.right
      );
    }
    while (queue.length && current()) {
      const root = $("#exportNames").getBoundingClientRect();
      if (sortedAt !== previewScrollRevision) {
        // Read each rectangle once per scroll revision, not once per
        // comparator. Keep requested/visible slides ahead of the rest.
        const scores = new Map(
          queue.map((b) => [
            b.id,
            Number(visible(cells.get(b.id), root)) * 2 + Number(b.checked),
          ]),
        );
        queue.sort((a, b) => scores.get(b.id) - scores.get(a.id));
        sortedAt = previewScrollRevision;
      }
      const b = queue.shift(),
        cell = cells.get(b.id);
      const boardSettings = MKWQuickExport.preview(b, settings);
      if (boardSettings.format === "jxl" && !visible(cell, root)) continue;
      const size = cell.querySelector(".export-size");
      try {
        const entry = await encodedBoard(clone(b), boardSettings, {
          priority: 0,
          current,
        });
        if (!current()) return;
        const img = new Image();
        img.src = entry.url;
        img.alt = asset(b).name;
        img.dataset.generation = generation;
        cell.querySelector(".export-preview").replaceChildren(img);
        cell
          .querySelector(".export-preview")
          .classList.toggle("checkerboard", entry.hasTransparency);
        MKWExportPanel.thumbnail(b.id, img);
        size.textContent = "ca. " + exportBytes(entry.blob.size);
        size.dataset.bytes = entry.blob.size;
      } catch (e) {
        if (!current()) return;
        size.textContent = e.message;
        size.dataset.exportError = "true";
      }
      size.dataset.generation = generation;
      updateExportTotal();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    finishLoading();
  }
}
function updateExportTotal() {
  let total = 0,
    missing = 0,
    failed = 0;
  for (const cell of document.querySelectorAll(".export-card"))
    if (cell.querySelector("input").checked) {
      const bytes = cell.querySelector(".export-size").dataset.bytes;
      if (cell.querySelector(".export-size").dataset.exportError) failed++;
      else if (bytes === undefined) missing++;
      else total += +bytes;
    }
  $("#exportTotal").textContent =
    `Auswahl: ca. ${exportBytes(total)}${missing ? " · weitere Dateigrössen offen" : ""}${failed ? ` · ${failed} Vorschau${failed === 1 ? "" : "en"} nicht verfügbar` : ""}${MKWQuickExport.active ? " · zzgl. MKW-Projekt" : ""}`;
}
function updateExportNames() {
  $("#exportSelectionCount").textContent =
    `${p.boards.filter((b) => b.checked).length} von ${p.boards.length} ausgewählt`;
  let error = "",
    names = [];
  const bs = orderedBoards().filter((b) => b.checked);
  const dateError = MKWDateFields.message(p.meta.date);
  MKWDateFields.validate($("#date"));
  if (dateError) $("#exportFields").closest("details").open = true;
  try {
    if (dateError) throw Error(dateError);
    if (
      !MKWQuickExport.active &&
      exportOptions.format === "jxl" &&
      bs.some((b) => b.w * b.h > 16000000)
    )
      throw Error(
        "JPG+ unterstützt bis zu 16 Megapixel pro Bild. Wähle für grössere Ausgaben JPG oder PNG.",
      );
    const quick = MKWQuickExport.plan(bs);
    if (quick) names = quick.names;
    else if (exportOptions.format === "pdf") {
      if (!bs.every((board) => carouselValidatePDF(exportOptions.pdf, board)))
        throw Error("Bitte PDF-Seitengrösse und Einstellungen prüfen.");
      const name = MKW.projectName(p.meta);
      names = bs.map((_, i) => name + ".pdf · Seite " + (i + 1));
    } else
      names = MKW.names(p.meta, bs).map((name) =>
        name.replace(/\.jpg$/, "." + exportOptions.format),
      );
    if (
      !quick &&
      p.carousel?.pageStructure &&
      !p.campaign &&
      exportOptions.format !== "pdf"
    )
      names = names.map((name, i) => {
        const info = MKWCarouselPolicy.slideInfo(
          p.carousel,
          bs[i].carouselSlide,
        );
        return MKWExportNames.row(p.meta, bs[i], info, exportOptions.format);
      });
    if (!bs.length) throw Error("Wähle mindestens ein Sujet.");
  } catch (e) {
    error = e.message;
  }
  exportPlan = error
    ? []
    : bs.map((b, i) => ({ board: clone(b), name: names[i] }));
  const plannedNames = new Map(
    exportPlan.map((item) => [item.board.id, item.name]),
  );
  document.querySelectorAll(".export-card").forEach((el) => {
    el.querySelector(".export-name").textContent =
      plannedNames.get(el.dataset.id) ||
      (el.querySelector("input").checked
        ? "Dateiname nach Korrektur verfügbar"
        : "Nicht ausgewählt");
  });
  MKWFields.notice(
    $("#exportStatus"),
    error ||
      `${bs.length} Sujets bereit.${!String(p.meta.date || "").trim() ? " Hinweis: Kein Datum angegeben; die Dateinamen enthalten kein Datum." : ""}`,
    !!error,
  );
  MKWExportPanel.filename(names[0] || "—");
  $("#zip").disabled = $("#folder").disabled = !!error;
  $("#reviewExport").disabled = !bs.length;
  MKWQuickExport.button();
}
function setExportProgress(done, total, text) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  $("#exportProgress").hidden = false;
  $("#exportProgress").classList.toggle("is-running", done < total);
  MKWUIControls.progress("#downloadProgress", done, total);
  $("#progressPercent").textContent = percent + " %";
  $("#progressText").textContent = text;
}
function hideInterruptedExportProgress() {
  // The persistent feedback below the settings explains what happened.
  // Do not keep a halfway-filled progress indicator after the task stops.
  const indicator = $("#exportProgress");
  indicator.hidden = true;
  indicator.classList.remove("is-running");
}
let exportAbort = false;
async function runExport(mode) {
  if (MKWQuickExport.active && mode === "zip") return MKWQuickExport.run();
  if (exportOptions.format === "pdf") return carouselRunPDF();
  if (busy || !exportPlan.length) return;
  busy = true;
  exportAbort = false;
  $("#cancelImageExport").hidden = false;
  MKWJXL.cancel();
  exportGeneration++;
  clearTimeout(previewTimer);
  window.MKWFooterFeedback?.report("", "info", "export");
  const plan = clone(exportPlan),
    settings = exportSettings(),
    projectSnapshot =
      mode === "zip" && exportOptions.includeProject !== false
        ? snapshot()
        : null,
    disabled = new Map();
  $("#exportDialog")
    .querySelectorAll("input,select,button")
    .forEach((el) => {
      disabled.set(el, el.disabled);
      el.disabled = el.id !== "cancelImageExport";
    });
  const failures = [],
    items = [],
    archive = mode === "zip",
    total = plan.length + Number(!!projectSnapshot) + Number(archive);
  let folder,
    done = 0;
  try {
    if (projectSnapshot)
      setExportProgress(0, total, "Projektdatei für ZIP wird vorbereitet …");
    const projectFile = projectSnapshot
      ? await MKWProjectFile.encodeZip(projectSnapshot)
      : null;
    if (projectFile) done++;
    if (mode === "folder")
      folder = await window.showDirectoryPicker({ mode: "readwrite" });
    setExportProgress(done, total, "Bilder werden vorbereitet …");
    for (const [i, x] of plan.entries()) {
      if (exportAbort)
        throw new DOMException("Export abgebrochen.", "AbortError");
      setExportProgress(done, total, `${i + 1} / ${plan.length} · ${x.name}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
      try {
        const { blob } = await encodedBoard(x.board, settings);
        if (exportAbort)
          throw new DOMException("Export abgebrochen.", "AbortError");
        if (mode === "folder") {
          try {
            await folder.getFileHandle(x.name);
            throw Error("Datei existiert bereits.");
          } catch (e) {
            if (e.name !== "NotFoundError") throw e;
          }
          const handle = await folder.getFileHandle(x.name, { create: true }),
            stream = await handle.createWritable();
          try {
            await stream.write(blob);
            await stream.close();
          } catch (e) {
            await stream.abort().catch(() => {});
            throw e;
          }
        } else
          items.push({
            name: x.name,
            bytes: new Uint8Array(await blob.arrayBuffer()),
          });
      } catch (e) {
        if (e.name === "AbortError") throw e;
        failures.push(`${x.name}: ${e.message}`);
      }
      setExportProgress(++done, total, `${i + 1} / ${plan.length} verarbeitet`);
    }
    if (exportAbort)
      throw new DOMException("Export abgebrochen.", "AbortError");
    if (mode === "zip" && items.length) {
      if (projectFile)
        items.push({
          name: "Projekt/" + MKW.projectName(projectSnapshot.meta) + ".mkw",
          bytes: new Uint8Array(await projectFile.arrayBuffer()),
        });
      setExportProgress(done, total, "ZIP wird zusammengestellt …");
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (exportAbort)
        throw new DOMException("Export abgebrochen.", "AbortError");
      download(
        MKWBrowser.zip(items),
        MKW.projectName(p.meta) + "_" + settings.format.toUpperCase() + ".zip",
      );
      done++;
    }
    const successes = plan.length - failures.length;
    MKWFields.notice(
      $("#exportStatus"),
      `${successes} von ${plan.length} Dateien ${mode === "zip" ? "als ZIP an den Browser übergeben" : "gespeichert"}.${projectSnapshot && successes ? " Vollständiges MKW-Projekt enthalten." : ""}${failures.length ? " " + failures.join(" · ") : ""}`,
      failures.length > 0,
    );
    if (successes)
      setExportProgress(
        done,
        total,
        failures.length
          ? "Abgeschlossen mit Hinweisen"
          : "Fertig · " + successes + " Dateien",
      );
    else hideInterruptedExportProgress();
    status(`${successes} Bilder exportiert`);
    if (failures.length)
      window.MKWFooterFeedback?.report(failures.join("\n"), "error", "export");
  } catch (e) {
    window.MKWFooterFeedback?.report(
      e.name === "AbortError" ? "Export abgebrochen." : e.message,
      e.name === "AbortError" ? "info" : "error",
      "export",
    );
    MKWFields.notice(
      $("#exportStatus"),
      e.name === "AbortError" ? "Export abgebrochen." : e.message,
      e.name !== "AbortError",
    );
    hideInterruptedExportProgress();
  } finally {
    $("#cancelImageExport").hidden = true;
    busy = false;
    for (const [el, value] of disabled) el.disabled = value;
    updateExportTotal();
    if ($("#exportDialog").open) refreshExportPreviews(++exportGeneration);
  }
}
$("#closeExport").onclick = () => {
  exportGeneration++;
  clearTimeout(previewTimer);
  $("#exportDialog").close();
  step = "text";
  renderPanel();
  updateDock();
  syncOverlays(true);
};
$("#exportDialog").addEventListener("close", () => {
  exportGeneration++;
  clearTimeout(previewTimer);
  clearExportCache();
  if ($("#reviewDialog").open) $("#reviewDialog").close();
  MKWExportPanel.review(false);
});
$("#folder").hidden = !window.showDirectoryPicker;
let exportScrollTimer;
$("#exportNames").addEventListener(
  "scroll",
  () => {
    if (busy) return;
    previewScrollRevision++;
    clearTimeout(exportScrollTimer);
    exportScrollTimer = setTimeout(
      () => refreshExportPreviews(exportGeneration),
      120,
    );
  },
  { passive: true },
);
function exportSetSelection(ids) {
  if (busy) return;
  const selected = new Set(ids),
    dirty = p.boards.some((b) => b.checked !== selected.has(b.id));
  for (const b of p.boards) b.checked = selected.has(b.id);
  for (const input of document.querySelectorAll(
    "[data-export-id],[data-review-export-id]",
  ))
    input.checked = selected.has(
      input.dataset.exportId || input.dataset.reviewExportId,
    );
  const scope = document.querySelector("#exportRowScope");
  if (scope) scope.value = "custom";
  if (dirty) changed(false);
  updateExportNames();
  updateExportTotal();
  if (MKWQuickExport.active === "linkedin") scheduleExportPreviews();
  if ($("#reviewDialog").open) showReview();
}
function reviewBoards() {
  return orderedBoards();
}
async function showReview(direction = 0) {
  const generation = ++reviewGeneration,
    boards = reviewBoards();
  const current = $("#reviewCurrentExport");
  current.disabled = !boards.length;
  $("#reviewSelectedCount").textContent =
    `${p.boards.filter((b) => b.checked).length} von ${p.boards.length} ausgewählt`;
  $("#reviewPrevious").disabled = $("#reviewNext").disabled = boards.length < 2;
  window.MKWReviewCommentsUI?.show(
    boards[(reviewIndex + boards.length) % boards.length],
  );
  const image = $("#reviewImage"),
    motion = MKWExportPanel.captureMotion(image, direction);
  if (!motion) MKWExportPanel.neighbours(boards, reviewIndex, exportGeneration);
  if (!boards.length) {
    $("#reviewImage").hidden = true;
    $("#reviewPosition").textContent = "Keine Auswahl";
    $("#reviewMessage").textContent =
      "Im Projekt sind noch keine Bilder vorhanden.";
    return;
  }
  reviewIndex = (reviewIndex + boards.length) % boards.length;
  const b = boards[reviewIndex],
    index = reviewIndex,
    settings = MKWQuickExport.preview(b, exportSettings()),
    target =
      MKWQuickExport.active === "linkedin" && settings.format === "pdf"
        ? settings.pdf
        : b;
  current.dataset.boardId = b.id;
  current.checked = b.checked;
  const stage = document.querySelector(".review-stage");
  if (!motion) {
    stage.style.setProperty("--review-ratio", String(target.w / target.h));
    stage.classList.remove("checkerboard");
  }
  const label =
    p.carousel && !p.campaign
      ? MKWCarouselPolicy.slideInfo(p.carousel, b.carouselSlide).label
      : asset(b).name;
  $("#reviewPosition").textContent =
    `${index + 1} / ${boards.length} · ${label}${b.checked ? "" : " · Nicht ausgewählt"} · ${target === b ? "" : "PDF · "}${MKW.ratio(target.w, target.h)} · ${target.w} × ${target.h} px`;
  image.hidden = true;
  if (!motion) $("#reviewMessage").textContent = "Vorschau wird erstellt …";
  const finishLoading = motion
    ? () => {}
    : MKWUIControls.loading("#reviewMessage");
  const epoch = exportCacheEpoch,
    project = p;
  const isCurrent = () =>
    epoch === exportCacheEpoch &&
    p === project &&
    generation === reviewGeneration &&
    index === reviewIndex &&
    $("#reviewDialog").open;
  let pendingURL;
  try {
    const entry = await encodedBoard(clone(b), settings, {
        priority: 1,
        current: isCurrent,
      }),
      blob = entry.previewBlob || entry.blob,
      hasTransparency = entry.hasTransparency;
    if (!isCurrent()) return;

    // Decode on a fresh element: reassigning the shared image while its last
    // decode is still in flight can reject the new Firefox request as well.
    pendingURL = URL.createObjectURL(blob);
    const pendingImage = new Image();
    pendingImage.src = pendingURL;
    await pendingImage.decode();
    if (!isCurrent()) return;

    const previousURL = reviewURL;
    reviewURL = pendingURL;
    pendingURL = null;
    pendingImage.id = "reviewImage";
    pendingImage.alt = asset(b).name;
    image.replaceWith(pendingImage);
    if (previousURL) URL.revokeObjectURL(previousURL);
    stage.style.setProperty(
      "--review-ratio",
      String(pendingImage.naturalWidth / pendingImage.naturalHeight),
    );
    stage.classList.toggle("checkerboard", hasTransparency);
    $("#reviewMessage").textContent = "";
    if (motion) {
      MKWExportPanel.neighbours(boards, reviewIndex, exportGeneration);
      MKWExportPanel.playMotion(motion, pendingImage);
    }
  } catch (e) {
    if (generation === reviewGeneration) {
      MKWExportPanel.cancelMotion();
      image.hidden = true;
      if (motion)
        MKWExportPanel.neighbours(boards, reviewIndex, exportGeneration);
      $("#reviewMessage").textContent = e.message;
    }
  } finally {
    if (pendingURL) URL.revokeObjectURL(pendingURL);
    finishLoading();
  }
}
function openReview(boardId) {
  reviewIndex = Math.max(
    0,
    orderedBoards().findIndex((b) => (boardId ? b.id === boardId : b.checked)),
  );
  if (!$("#reviewCurrentExport")) {
    const actions = document.createElement("div");
    actions.className = "review-current-actions";
    actions.innerHTML =
      '<label><input id="reviewCurrentExport" type="checkbox"><span>Dieses Bild exportieren</span></label><span id="reviewSelectedCount" role="status"></span>';
    document.querySelector(".export-viewbar").append(actions);
    $("#reviewCurrentExport").onchange = (e) =>
      exportSetSelection(
        p.boards
          .filter((b) =>
            b.id === e.target.dataset.boardId ? e.target.checked : b.checked,
          )
          .map((b) => b.id),
      );
  }
  MKWExportPanel.review(true);
  if (!$("#reviewDialog").open) $("#reviewDialog").show();
  showReview();
}
$("#reviewExport").onclick = () => openReview();
$("#reviewPrevious").onclick = () => {
  reviewIndex--;
  showReview(-1);
};
$("#reviewNext").onclick = () => {
  reviewIndex++;
  showReview(1);
};
$("#closeReview").onclick = () => {
  $("#reviewDialog").close();
  MKWExportPanel.review(false);
  $("#closeReview").focus();
};
$("#reviewDialog").addEventListener("keydown", (ev) => {
  if (
    ev.target.closest(
      "input,textarea,select,[contenteditable=true],.review-original-pixels",
    ) ||
    window.MKWReviewCommentsUI?.editing()
  )
    return;
  if (
    reviewBoards().length > 1 &&
    (ev.key === "ArrowLeft" || ev.key === "ArrowRight")
  ) {
    ev.preventDefault();
    const direction = ev.key === "ArrowRight" ? 1 : -1;
    reviewIndex += direction;
    showReview(direction);
  }
});
$("#reviewDialog").addEventListener("close", () => {
  reviewGeneration++;
  URL.revokeObjectURL(reviewURL);
  reviewURL = null;
  MKWExportPanel.review(false);
  $("#reviewImage").removeAttribute("src");
});
