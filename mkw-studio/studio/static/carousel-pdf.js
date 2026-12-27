"use strict";
const carouselPDFPresets = {
  linkedin: {
    name: "LinkedIn · Hochformat",
    w: 1080,
    h: 1350,
    compression: "lossless",
    quality: 92,
    fit: "contain",
    paper: "#ffffff",
  },
  "linkedin-square": {
    name: "LinkedIn · Quadrat",
    w: 1080,
    h: 1080,
    compression: "lossless",
    quality: 92,
    fit: "contain",
    paper: "#ffffff",
  },
  original: {
    name: "Artwork · Originalformat",
    compression: "lossless",
    quality: 95,
    fit: "contain",
    paper: "#ffffff",
  },
  compact: {
    name: "Kleine Datei",
    w: 1080,
    compression: "jpeg",
    quality: 82,
    fit: "contain",
    paper: "#ffffff",
  },
};
function carouselPDFPreset(key) {
  const c = p.carousel || { w: 1080, h: 1350 },
    preset = carouselPDFPresets[key] || carouselPDFPresets.linkedin,
    w = preset.w || c.w,
    h = preset.h || Math.round((w * c.h) / c.w);
  return { ...preset, w, h, preset: key };
}
function carouselPDFPageSettings(settings, board) {
  return board &&
    settings?.preset === "original" &&
    MKWCarouselPolicy.isFree(p.carousel)
    ? { ...settings, w: board.w, h: board.h }
    : settings;
}
function carouselValidatePDF(settings, board) {
  const opts = carouselPDFPageSettings(settings, board);
  if (!opts) return false;
  const originalCampaign = board && p.campaign && opts.preset === "original";
  return (
    (originalCampaign || opts.preset === "quick-linkedin"
      ? MKWCarouselPolicy.validLegacySize(opts.w, opts.h)
      : [opts.w, opts.h].every(
          (n) => Number.isInteger(n) && n >= 240 && n <= 4000,
        )) &&
    ["jpeg", "lossless"].includes(settings.compression) &&
    Number.isFinite(settings.quality) &&
    settings.quality >= 50 &&
    settings.quality <= 100 &&
    ["contain", "cover"].includes(settings.fit) &&
    /^#[0-9a-f]{6}$/i.test(settings.paper)
  );
}
async function carouselEncodePDFPage(
  b,
  settings,
  {
    key = exportKey(b, settings),
    epoch = exportCacheEpoch,
    guard = () => exportEpochGuard(epoch),
  } = {},
) {
  guard();
  if (exportCache.has(key)) return exportCache.get(key);
  const opts = carouselPDFPageSettings(settings.pdf, b);
  if (!carouselValidatePDF(settings.pdf, b))
    throw Error("PDF-Seitengrösse oder Einstellungen sind ungültig.");
  await document.fonts.ready;
  guard();
  const c = makeCanvas(opts.w, opts.h),
    ctx = exportContext(c);
  let data, filter, previewBlob;
  try {
    ctx.fillStyle = opts.paper;
    ctx.fillRect(0, 0, c.width, c.height);
    const scale = (opts.fit === "cover" ? Math.max : Math.min)(
      opts.w / b.w,
      opts.h / b.h,
    );
    ctx.save();
    ctx.translate((opts.w - b.w * scale) / 2, (opts.h - b.h * scale) / 2);
    if (
      opts.preset === "quick-linkedin" &&
      p.carousel &&
      Number.isInteger(b.carouselSlide)
    ) {
      // The renderer can normalize logo ordering. Give that operation a
      // separate carousel object so this quick download never changes the project.
      await carouselPaint(
        ctx,
        b.carouselSlide,
        scale,
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        { ...p, carousel: { ...p.carousel } },
      );
    } else await paint(ctx, b, scale, { transparent: false });
    ctx.restore();
    guard();
    if (opts.compression === "jpeg") {
      previewBlob = await new Promise((resolve) =>
        c.toBlob(resolve, "image/jpeg", opts.quality / 100),
      );
      data = new Uint8Array(await previewBlob.arrayBuffer());
      filter = "DCTDecode";
    } else {
      previewBlob = await new Promise((resolve) =>
        c.toBlob(resolve, "image/png"),
      );
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data,
        rgb = new Uint8Array(c.width * c.height * 3);
      for (let i = 0, j = 0; i < pixels.length; i += 4) {
        rgb[j++] = pixels[i];
        rgb[j++] = pixels[i + 1];
        rgb[j++] = pixels[i + 2];
      }
      if (typeof CompressionStream !== "undefined") {
        data = new Uint8Array(
          await new Response(
            new Blob([rgb])
              .stream()
              .pipeThrough(new CompressionStream("deflate")),
          ).arrayBuffer(),
        );
        filter = "FlateDecode";
      } else data = rgb;
    }
  } finally {
    c.width = c.height = 1;
  }
  guard();
  if (exportCache.has(key)) return exportCache.get(key);
  const text =
    opts.preset === "quick-linkedin" &&
    (!p.carousel || !Number.isInteger(b.carouselSlide))
      ? []
      : carouselPDFText(b, opts);
  const blob = new Blob([data]),
    entry = {
      blob,
      previewBlob,
      url: URL.createObjectURL(previewBlob),
      hasTransparency: false,
      pdfImage: {
        data,
        filter,
        w: opts.w,
        h: opts.h,
        source: previewBlob,
        text,
      },
    };
  while (
    exportCacheBytes + blob.size + previewBlob.size > 128 * 1024 * 1024 &&
    exportCache.size
  ) {
    const k = exportCache.keys().next().value,
      old = exportCache.get(k);
    exportCacheBytes -= old.cacheBytes ?? old.blob.size;
    URL.revokeObjectURL(old.url);
    exportCache.delete(k);
  }
  entry.cacheBytes = blob.size + previewBlob.size;
  exportCache.set(key, entry);
  exportCacheBytes += entry.cacheBytes;
  return entry;
}
// Keep the exact canvas appearance and add real embedded text for selection/search.
function carouselPDFText(board, opts) {
  const c = p.carousel,
    scale = (opts.fit === "cover" ? Math.max : Math.min)(
      opts.w / board.w,
      opts.h / board.h,
    ),
    dx = (opts.w - board.w * scale) / 2,
    dy = (opts.h - board.h * scale) / 2,
    measure = makeCanvas(1, 1).getContext("2d"),
    result = [];
  for (const object of c.objects) {
    const contentFrame = MKWCarouselPolicy.contentFrame(c, object);
    if (
      (contentFrame &&
        !MKWCarouselPolicy.intersects(
          contentFrame,
          MKWCarouselPolicy.frame(c, board.carouselSlide),
        )) ||
      object.type !== "text" ||
      !carouselObjectVisible(object) ||
      !object.text.trim() ||
      (object.opacity ?? 1) === 0
    )
      continue;
    const layout = carouselTextLayout(object, measure),
      offset = carouselTextOffset(object, layout);
    for (const originalLine of layout.lines)
      for (const run of originalLine.runs) {
        const line = { ...originalLine, text: run.text, size: run.size },
          world = carouselToWorld(object, {
            x: originalLine.x + run.x,
            y: originalLine.y + run.dy + offset,
          }),
          frame = MKWCarouselPolicy.frame(c, board.carouselSlide),
          x = world.x - frame.x,
          y = world.y - frame.y;
        const runFont = p.fonts.find((font) => font.role === run.font);
        measure.font = `${line.size}px ${fontFamily(run.font)}`;
        measure.letterSpacing = run.letterSpacing + "px";
        measure.textBaseline = "alphabetic";
        const ascent = measure.measureText("Mg").actualBoundingBoxAscent;
        measure.textBaseline = "top";
        const baseline =
            ascent - measure.measureText("Mg").actualBoundingBoxAscent,
          width = run.width;
        if (
          line.text &&
          x + width > 0 &&
          x < board.w &&
          y + line.size > 0 &&
          y < board.h
        )
          result.push({
            text: line.text,
            angle: -(object.angle || 0),
            x:
              (dx +
                (x -
                  Math.sin(((object.angle || 0) * Math.PI) / 180) * baseline) *
                  scale) *
              0.75,
            y:
              (opts.h -
                dy -
                (y +
                  Math.cos(((object.angle || 0) * Math.PI) / 180) * baseline) *
                  scale) *
              0.75,
            size: line.size * scale * 0.75,
            font: run.font,
            data: runFont?.data,
            tracking: run.letterSpacing * scale * 0.75,
            glyphScale: run.glyphScale || 1,
          });
      }
  }
  return result;
}
let carouselPDFLibraryPromise;
function carouselLoadPDFLibrary() {
  if (typeof MKWPDF !== "undefined") return Promise.resolve(MKWPDF);
  return (carouselPDFLibraryPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = $("#pdf-library").dataset.src;
    script.onload = () => resolve(window.MKWPDF);
    script.onerror = () => {
      script.remove();
      carouselPDFLibraryPromise = null;
      reject(
        Error(
          "Die PDF-Bibliothek konnte nicht geladen werden. Bitte die Verbindung prüfen und erneut exportieren.",
        ),
      );
    };
    document.head.append(script);
  }));
}
async function carouselBuildPDF(pages, title, { signal } = {}) {
  signal?.throwIfAborted();
  await carouselLoadPDFLibrary();
  if (!pages.length || pages.length > 300)
    throw Error("Eine PDF benötigt 1–300 Seiten.");
  const {
      PDFDocument,
      StandardFonts,
      pushGraphicsState,
      popGraphicsState,
      setTextRenderingMode,
      TextRenderingMode,
    } = MKWPDF,
    document = await PDFDocument.create(),
    fonts = new Map(),
    profile = document.context.register(
      document.context.flateStream(await exportSRGBProfile(), {
        N: 3,
        Alternate: "DeviceRGB",
      }),
    ),
    colourSpace = document.context.obj(["ICCBased", profile]);
  document.registerFontkit({
    ...MKWPDF.fontkit,
    create(...args) {
      const font = MKWPDF.fontkit.create(...args);
      if (font.directory?.tables?.["CFF "])
        Object.defineProperty(font, "cff", { value: true });
      return font;
    },
  });
  document.setTitle(title);
  document.setCreator("MKW Studio");
  document.setProducer("MKW Studio / pdf-lib");
  for (const record of pages) {
    if (signal) await new Promise((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const page = document.addPage([record.w * 0.75, record.h * 0.75]);
    if (!record.source)
      throw Error("PDF-Vorschaudaten fehlen. Bitte den Export erneut öffnen.");
    const bytes = await record.source.arrayBuffer(),
      image =
        record.source.type === "image/jpeg"
          ? await document.embedJpg(bytes)
          : await document.embedPng(bytes);
    // The encoded artwork is sRGB already. Tag those RGB numbers explicitly;
    // do not perform a second conversion or claim PDF/A or print-CMYK output.
    await image.embed();
    const embedded = document.context.lookup(image.ref);
    if (
      embedded.dict.get(MKWPDF.PDFName.of("ColorSpace"))?.toString() ===
      "/DeviceRGB"
    )
      embedded.dict.set(MKWPDF.PDFName.of("ColorSpace"), colourSpace);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width: page.getWidth(),
      height: page.getHeight(),
    });
    page.pushOperators(
      pushGraphicsState(),
      setTextRenderingMode(TextRenderingMode.Invisible),
    );
    for (const line of record.text || []) {
      let font = fonts.get(line.font);
      if (!font) {
        font = line.data
          ? await document.embedFont(bytesFromData(line.data), {
              subset: false,
            })
          : await document.embedFont(StandardFonts.Helvetica);
        fonts.set(line.font, font);
      }
      page.pushOperators(
        MKWPDF.setCharacterSpacing(line.tracking || 0),
        MKWPDF.PDFOperator.of(
          MKWPDF.PDFOperatorNames.SetTextHorizontalScaling,
          [MKWPDF.PDFNumber.of((line.glyphScale || 1) * 100)],
        ),
      );
      page.drawText(line.text, {
        x: line.x,
        y: line.y,
        size: line.size,
        font,
        ...(line.angle ? { rotate: MKWPDF.degrees(line.angle) } : {}),
      });
    }
    page.pushOperators(popGraphicsState());
  }
  // pdf-lib labels complete CFF OpenType programs as bare CIDFontType0C streams.
  // Keep the full font program and declare OpenType when its SFNT header is OTTO.
  await document.flush();
  for (const [, value] of document.context.enumerateIndirectObjects())
    if (
      value instanceof MKWPDF.PDFRawStream &&
      value.dict.get(MKWPDF.PDFName.of("Subtype"))?.toString() ===
        "/CIDFontType0C"
    ) {
      const bytes = MKWPDF.decodePDFRawStream(value).decode();
      if (
        bytes[0] === 79 &&
        bytes[1] === 84 &&
        bytes[2] === 84 &&
        bytes[3] === 79
      )
        value.dict.set(
          MKWPDF.PDFName.of("Subtype"),
          MKWPDF.PDFName.of("OpenType"),
        );
    }
  signal?.throwIfAborted();
  const bytes = await document.save();
  signal?.throwIfAborted();
  return new Blob([bytes], { type: "application/pdf" });
}
function quickLinkedInSettings(w, h) {
  return {
    format: "pdf",
    pdf: {
      preset: "quick-linkedin",
      w,
      h,
      compression: "jpeg",
      quality: 92,
      fit: "contain",
      paper: "#ffffff",
    },
  };
}
// LinkedIn document posts require one page size. Use the chosen format
// throughout; the ordinary PDF export still supports mixed original sizes.
async function quickExportPDF(
  boards,
  { w, h },
  { title = "MKW Studio", onProgress, signal } = {},
) {
  signal?.throwIfAborted();
  const selection = [...boards],
    maxBytes = 100_000_000;
  if (!selection.length || selection.length > 300)
    throw Error("Wähle für LinkedIn 1 bis 300 Seiten aus.");
  if (
    !MKWCarouselPolicy.validLegacySize(w, h) ||
    selection.some(
      (board) => !MKWCarouselPolicy.validLegacySize(board.w, board.h),
    )
  )
    throw Error(
      "Dieses Seitenformat ist für den PDF-Schnellexport zu gross oder ungültig.",
    );
  const [first] = selection;
  if (
    selection.every((board) => board.w === first.w && board.h === first.h) &&
    (w !== first.w || h !== first.h)
  )
    throw Error("Gleich grosse Slides behalten ihr Originalformat.");
  const settings = quickLinkedInSettings(w, h);
  const pages = [],
    total = selection.length + 1;
  let bytes = 0;
  onProgress?.(0, total);
  for (const board of selection) {
    // Cached pages can resolve synchronously; allow status and cancellation
    // to reach the screen between them as well as on the uncached path.
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const entry = await encodedBoard(board, settings);
    signal?.throwIfAborted();
    bytes += entry.blob.size;
    if (bytes > maxBytes)
      throw Error(
        "Die PDF überschreitet 100 MB. Wähle weniger Seiten oder nutze die Exportoptionen.",
      );
    pages.push(entry.pdfImage);
    onProgress?.(pages.length, total);
  }
  const blob = await carouselBuildPDF(pages, title, { signal });
  if (blob.size > maxBytes)
    throw Error(
      "Die PDF überschreitet 100 MB. Wähle weniger Seiten oder nutze die Exportoptionen.",
    );
  onProgress?.(total, total);
  return blob;
}
function carouselPDFUI() {
  const pdf = exportOptions.format === "pdf";
  $("#pdfExportSettings").hidden = !pdf;
  $(".export-options").hidden = pdf;
  $("#exportPreset").value = pdf
    ? exportOptions.pdf?.preset || "custom"
    : exportOptions.preset || "custom";
  $("#exportPreset").querySelector("optgroup[data-pdf-presets]").hidden =
    !p.carousel;
  for (const el of document.querySelectorAll(
    "[data-export-format=pdf],#exportFormat option[value=pdf]",
  ))
    el.hidden = !p.carousel;
  $("#folder").hidden = pdf || !window.showDirectoryPicker;
  $("#zip").textContent = pdf
    ? "PDF herunterladen"
    : exportOptions.includeProject === false
      ? "ZIP herunterladen"
      : "ZIP mit Projektdatei";
  $("#qualityField").hidden = pdf || exportOptions.format === "png";
  $("#transparencyField").hidden = pdf || exportOptions.format === "jpg";
  if (!pdf) return;
  exportOptions.pdf ??= carouselPDFPreset(
    studioPreferences.pdfPreset || "linkedin",
  );
  $("#exportPreset").value = exportOptions.pdf.preset || "custom";
  for (const key of ["w", "h", "compression", "quality", "fit", "paper"])
    $("#pdf-" + key).value = exportOptions.pdf[key];
  $("#pdfQualityField").hidden = exportOptions.pdf.compression !== "jpeg";
  $("#pdfQualityValue").textContent = exportOptions.pdf.quality + " %";
  $("#exportFormatHint").textContent =
    "Eine PDF mit einer Seite je ausgewählter Slide · sRGB · originalgetreues Artwork mit auswählbarem Text.";
  $("#pdfFitHint").textContent =
    p.carousel &&
    MKWCarouselPolicy.isFree(p.carousel) &&
    exportOptions.pdf.preset === "original"
      ? "Originalformat: Jede PDF-Seite behält die Grösse ihrer Zeichenfläche. Unterschiedliche Seitenformate sind möglich."
      : p.carousel &&
          Math.abs(
            p.carousel.w / p.carousel.h -
              exportOptions.pdf.w / exportOptions.pdf.h,
          ) > 0.001
        ? exportOptions.pdf.fit === "cover"
          ? "Abweichendes Seitenverhältnis: Die Seiten werden randfüllend beschnitten."
          : "Abweichendes Seitenverhältnis: Das Artwork wird proportional eingepasst; freie Ränder bleiben in der Seitenfarbe."
        : "Das Seitenverhältnis entspricht deinem Artwork.";
}
async function carouselRunPDF() {
  if (busy || !exportPlan.length) return;
  busy = true;
  exportGeneration++;
  clearTimeout(previewTimer);
  const plan = clone(exportPlan),
    settings = exportSettings(),
    disabled = new Map();
  $("#exportDialog")
    .querySelectorAll("input,select,button")
    .forEach((el) => {
      disabled.set(el, el.disabled);
      el.disabled = true;
    });
  try {
    const pages = [];
    let bytes = 0;
    for (const [i, x] of plan.entries()) {
      setExportProgress(
        i,
        plan.length + 1,
        `PDF-Seite ${i + 1} / ${plan.length} vorbereiten …`,
      );
      await new Promise((r) => setTimeout(r, 0));
      const entry = await encodedBoard(x.board, settings);
      pages.push(entry.pdfImage);
      bytes += entry.blob.size;
      if (bytes > 100000000)
        throw Error(
          "Die PDF überschreitet LinkedIns 100-MB-Limit. Wähle „Kleine Datei“ oder reduziere die Auflösung.",
        );
    }
    setExportProgress(
      plan.length,
      plan.length + 1,
      "PDF wird zusammengestellt …",
    );
    const blob = await carouselBuildPDF(pages, p.meta.title || "Designer");
    if (blob.size > 100000000)
      throw Error("PDF zu gross für LinkedIn. Bitte stärker komprimieren.");
    download(blob, MKW.projectName(p.meta) + ".pdf");
    setExportProgress(
      plan.length + 1,
      plan.length + 1,
      `Fertig · ${pages.length} Seiten · ${exportBytes(blob.size)}`,
    );
    MKWFields.notice(
      $("#exportStatus"),
      `PDF mit ${pages.length} Einzelseiten heruntergeladen · ${exportBytes(blob.size)}`,
    );
    status("Designer als PDF exportiert");
  } catch (e) {
    MKWFields.notice($("#exportStatus"), e.message, e.name !== "AbortError");
    hideInterruptedExportProgress();
  } finally {
    busy = false;
    for (const [el, value] of disabled) el.disabled = value;
  }
}
function carouselInitPDF() {
  const host = document.createElement("section");
  host.id = "pdfExportSettings";
  host.hidden = true;
  host.innerHTML = `<div class="carousel-fields"><label>Breite · px<input id="pdf-w" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="240" max="4000"></label><label>Höhe · px<input id="pdf-h" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="240" max="4000"></label></div><label>Komprimierung<select id="pdf-compression"><option value="lossless">Verlustfrei · scharfe Schrift</option><option value="jpeg">JPG · kleinere Datei</option></select></label><label id="pdfQualityField">Bildqualität <output id="pdfQualityValue"></output><input id="pdf-quality" type="range" min="50" max="100" step="1"></label><label>Artwork auf der Seite<select id="pdf-fit"><option value="contain">Einpassen · ganzes Artwork erhalten</option><option value="cover">Füllen · Ränder beschneiden</option></select></label><label>Seitenfarbe<input id="pdf-paper" type="color" value="#ffffff"></label><p id="pdfFitHint"></p><small>LinkedIn: maximal 100 MB / 300 Seiten. <a href="https://www.linkedin.com/help/linkedin/answer/a523054/document-uploads-on-linkedin-faq?lang=en" target="_blank" rel="noopener">Vorgaben ansehen</a></small>`;
  $(".export-options").after(host);
  const label = document.createElement("label");
  label.className = "export-preset-field";
  label.innerHTML = `Preset<select id="exportPreset"><option value="custom">Eigene Einstellungen</option><optgroup label="PDF · Designer" data-pdf-presets>${Object.entries(
    carouselPDFPresets,
  )
    .map(([key, v]) => `<option value="${key}">${v.name}</option>`)
    .join(
      "",
    )}</optgroup><optgroup label="Bilder"><option value="jpg-high">JPG · hohe Qualität</option><option value="png-lossless">PNG · verlustfrei</option><option value="webp-small">WebP · kleine Datei</option></optgroup></select>`;
  $(".export-format-buttons").after(label);
  $("#exportPreset").onchange = () => {
    const key = $("#exportPreset").value;
    if (MKWQuickExport.changePreset(key)) return;
    if (carouselPDFPresets[key] && p.carousel) {
      exportOptions.format = "pdf";
      exportOptions.pdf = carouselPDFPreset(key);
      $("#exportFormat").value = "pdf";
    } else if (key !== "custom") {
      const [format] = key.split("-");
      Object.assign(exportOptions, {
        format,
        quality: format === "jpg" ? 95 : 82,
        png8: false,
        transparent: false,
        preset: key,
      });
      $("#exportFormat").value = format;
      $("#exportQuality").value = exportOptions.quality;
      $("#png8").checked = false;
      $("#exportTransparent").checked = false;
    }
    exportSessions.set(p.projectId, clone(exportOptions));
    syncExportSettings();
    updateExportNames();
    scheduleExportPreviews();
  };
  host.querySelectorAll("input,select").forEach((input) => {
    const update = () => {
      const key = input.id.slice(4);
      const arithmetic = input.hasAttribute("data-arithmetic");
      if (
        arithmetic &&
        (MKWFields.arithmeticDraft(input) || !MKWFields.validate(input, true))
      )
        return;
      exportOptions.pdf = {
        ...exportOptions.pdf,
        [key]: arithmetic
          ? MKWFields.number(input)
          : input.type === "range"
            ? Number(input.value)
            : input.value,
        preset: "custom",
      };
      exportSessions.set(p.projectId, clone(exportOptions));
      carouselPDFUI();
      updateExportNames();
      scheduleExportPreviews();
    };
    if (
      input.hasAttribute("data-arithmetic") ||
      input.type === "range" ||
      input.type === "color"
    )
      input.oninput = update;
    else input.onchange = update;
  });
}
carouselInitPDF();
