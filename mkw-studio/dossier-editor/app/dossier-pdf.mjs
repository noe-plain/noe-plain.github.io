import { coverLayout, sheetAngleMm } from "./dossier-cover.mjs";
import { printPalette } from "./dossier-design.mjs";
import { printableBudget } from "./dossier-budget.mjs";
import { contactOffice, readDossier } from "./dossier-model.mjs";

import { applyPdfExceptions } from "./dossier-hyphen.mjs";
import { pdfRaster } from "./dossier-media.mjs";

export function pdfData(project, { deferHyphenation = false } = {}) {
  const model = readDossier(project);
  for (const block of model.blocks)
    if (block.finance) block.pdfBudget = printableBudget(block.finance);
  const printable = model.blocks[0]?.type === "cover" || model.blocks.some(
    (block) =>
      Boolean(block.pdfBudget) ||
      Boolean(block.image) || Boolean(block.photos?.length) ||
      Boolean(block.logos?.length) ||
      Boolean(block.runs?.some((r) => r.text?.trim())) ||
      Boolean(block.items?.some((item) => item.some((r) => r.text?.trim()))) ||
      Boolean(block.rows?.some((row) => row.some((cell) => cell.trim()))) ||
      ["title", "name", "role", "subtitle", "date", "recipient", "caption", ...(model.settings.print.showCredits ? ["credit"] : [])].some(
        (k) => block[k]?.trim(),
      ),
  );
  if (!printable)
    throw new Error("Füge einen Inhalt hinzu, bevor du ein PDF erstellst.");
  const { accent, pageNumbers, showCredits } = model.settings.print;
  const data = {
    title: model.title,
    blocks: model.blocks,
    contactOffice,
    sheetAngleMm,
    print: { palette: printPalette(accent).palette, pageNumbers, showCredits },
  };
  if (deferHyphenation) data.hyphenation = model.settings.hyphenation;
  else applyPdfExceptions(model.blocks, model.settings.hyphenation);
  if (
    new TextEncoder().encode(JSON.stringify(data)).byteLength >
    4 * 1024 * 1024
  )
    throw new Error(
      "Der Inhalt ist zu umfangreich für ein PDF. Teile das Dossier in kleinere Dateien auf.",
    );
  return data;
}

const photoPlacement = ({ asset }) => ({ asset, format: "auto", focus: { x: 0.5, y: 0.5 } });
const logoPlacement = ({ asset }) => ({ asset, focus: { x: 0.5, y: 0.5 }, format: "auto" });
const bodyPlacement = block => block.type === "portrait"
  ? { ...block.image, format: "square" } : block.image;
const cropKey = (placement, cover, profile) => JSON.stringify([placement, cover, profile]);

export function makePdfWorker(onProgress = () => {}) {
  // Keep compressed crops, never decoded bitmaps. A text-only edit should
  // not decode and encode every image in the document again.
  const crops = new Map();
  const limit = 24 * 1024 ** 2;
  let cachedBytes = 0;
  // Share the exact export crop with the first view, even during a cold
  // compiler download. Keep only the latest cover and discard failed work.
  let front;
  function coverRaster(blob, placement, profile) {
    const key = JSON.stringify([placement, profile]);
    if (front?.blob !== blob || front?.key !== key) {
      const task = pdfRaster(blob, placement, profile, { cover: true });
      front = { key, blob, task };
      task.catch(() => { if (front?.task === task) front = null; });
    }
    return front.task;
  }
  // Only invalidate image preparation. A running compiler keeps its warm
  // fonts and WASM; the editor separately rejects obsolete PDF results.
  function cancelPreparation() { generation++; }
  function clearCrops() { cancelPreparation(); front = null; crops.clear(); cachedBytes = 0; }
  let worker, withItalics,
    nextId = 0,
    active, generation = 0, preparing = false;
  function stop(message) {
    worker?.terminate();
    worker = null;
    if (active) finish(null, new Error(message));
  }
  function finish(bytes, error, positions, hyphenation, layout, studio) {
    const request = active;
    if (!request) return;
    active = null;
    clearTimeout(request.timeout);
    if (error) request.reject(error);
    else request.resolve({ blob: new Blob([bytes], { type: "application/pdf" }), positions, hyphenation, layout, studio });
  }
  function watchWorker(delay) {
    clearTimeout(active.timeout);
    active.timeout = setTimeout(() => stop(
      "Die PDF-Erstellung hat zu lange gedauert. Versuche es erneut.",
    ), delay);
  }
  function ensureWorker() {
    if (worker) return;
    worker = new Worker(
      new URL("./pdf-engine/runtime/worker.mjs" + (typeof __PDF_REV__ === "undefined" ? "" : __PDF_REV__), import.meta.url),
      { type: "module" },
    );
    worker.addEventListener("error", () =>
      stop("Die lokale PDF-Engine konnte nicht gestartet werden."),
    );
    worker.addEventListener("messageerror", () =>
      stop("Das PDF konnte nicht aus der lokalen Engine gelesen werden."),
    );
    worker.addEventListener("message", ({ data }) => {
      if (!active || data.id !== active.id) return;
      if ("loadedMB" in data) {
        watchWorker(240000);
        onProgress(data.loadedMB);
        return;
      }
      if (data.error) {
        console.warn("Dossier PDF:", data.error);
        stop(
          "Der Satz des PDFs ist fehlgeschlagen. Dein Dossier bleibt unverändert.",
        );
      } else if (
        !(data.bytes instanceof ArrayBuffer) ||
        data.bytes.byteLength < 6 ||
        new TextDecoder().decode(data.bytes.slice(0, 5)) !== "%PDF-"
      ) {
        stop("Die lokale Engine hat keine gültige PDF-Datei geliefert.");
      } else finish(data.bytes, null, data.positions, data.hyphenation, data.layout, data.studio);
    });
  }
  return {
    clearCrops, coverRaster, cancelPreparation,
    reset() { cancelPreparation(); stop("Der Schriftsatz wurde geändert."); },
    async build(project, media, profile, fonts) {
      if (active || preparing) throw new Error("Ein PDF wird bereits erstellt.");
      const version = generation;
      const checkCurrent = () => {
        if (version !== generation) throw new Error("Der Schriftsatz wurde geändert.");
      };
      preparing = true;
      try {
        const model = pdfData(project, { deferHyphenation: true });
        if (!model.blocks[0]?.image) front = null;
        const rasters = [];
        const reuse = new Map();
        for (const [key, cached] of crops) {
          if (media.get(cached.asset) !== cached.blob) {
            cachedBytes -= cached.raster.bytes.byteLength;
            crops.delete(key);
          }
        }
        // Protect crops needed by this build. A document larger than the cache
        // must not evict its own useful entries on every text edit.
        const requested = new Set();
        for (const [index, block] of model.blocks.entries()) {
          for (const photo of block.photos ?? []) requested.add(cropKey(photoPlacement(photo), false, profile));
          if (block.image && !(index === 0 && block.type === "cover"))
            requested.add(cropKey(bodyPlacement(block), false, profile));
          for (const logo of block.logos ?? []) requested.add(cropKey(logoPlacement(logo), false, profile));
        }
        let byteCount = 0;
        async function prepareImage(placement, cover = false) {
          checkCurrent();
          const key = cropKey(placement, cover, profile);
          let raster = reuse.get(key);
          if (!raster) {
            const blob = media.get(placement.asset);
            const cached = crops.get(key);
            const result = cover ? await coverRaster(blob, placement, profile)
              : cached?.raster ?? await pdfRaster(blob, placement, profile, { checkCurrent });
            // A project/font change during the decode must not repopulate
            // a cleared cache or trigger further raster work.
            checkCurrent();
            const { bytes, ext, ratio, pixels, sourcePixels, coverInks } = result;
            if (!cover && !cached && bytes.byteLength <= limit) {
              for (const [oldKey, old] of crops) {
                if (cachedBytes + bytes.byteLength <= limit) break;
                if (requested.has(oldKey)) continue;
                cachedBytes -= old.raster.bytes.byteLength;
                crops.delete(oldKey);
              }
              if (cachedBytes + bytes.byteLength <= limit) {
                crops.set(key, { asset: placement.asset, blob, raster: result });
                cachedBytes += bytes.byteLength;
              }
            }
            byteCount += bytes.byteLength;
            if (byteCount > 80 * 1024 ** 2)
              throw new Error("Die Bilder für das PDF sind zu umfangreich.");
            raster = {
              path: "/media-" + rasters.length + "." + ext,
              // The worker takes ownership of the transferred buffer.
              bytes: cover || crops.has(key) ? bytes.slice() : bytes,
              ratio,
              pixels,
              sourcePixels,
              coverInks,
            };
            rasters.push(raster);
            reuse.set(key, raster);
          }
          return { path: raster.path, ratio: raster.ratio, pixels: raster.pixels, sourcePixels: raster.sourcePixels, coverInks: raster.coverInks };
        }
        for (const [index, block] of model.blocks.entries()) {
          if (block.photos) {
            block.pdfPhotos = [];
            for (const photo of block.photos) {
              const raster = await prepareImage(photoPlacement(photo));
              block.pdfPhotos.push({ ...raster, alt: photo.alt });
            }
          }
          if (block.image) {
            if (index === 0 && block.type === "cover") {
              const image = await prepareImage(block.image, true);
              model.cover = { image, layout: coverLayout };
            } else block.pdfImage = await prepareImage(bodyPlacement(block));
          }
          if (block.logos?.length) {
            block.pdfLogos = [];
            for (const { asset, alt } of block.logos) {
              const raster = await prepareImage(logoPlacement({ asset }));
              block.pdfLogos.push({ ...raster, alt });
            }
          }
        }
        checkCurrent();
        // Typst fixes the font set at initialization. Upgrade once, only for
        // explicit italic text. Subsequent edits keep the same worker and crops.
        const italic = run => run.italic === true;
        const needsItalics = fonts === undefined && model.blocks.some(block =>
          block.runs?.some(italic) || block.items?.some(item => item.some(italic)));
        if (worker && needsItalics && !withItalics) stop();
        if (!worker) withItalics = needsItalics;
        const pdfFonts = worker ? undefined : [fonts?.heading, fonts?.body].flatMap((slot) => slot?.faces ?? []);
        model.fonts = Object.fromEntries(["heading", "body"].flatMap((name) => fonts?.[name] ? [[name, fonts[name].family]] : []));
        const starting = !worker;
        ensureWorker();
        return new Promise((resolve, reject) => {
          const id = ++nextId;
          active = { id, resolve, reject };
          watchWorker(starting ? 240000 : 45000);
          try {
            worker.postMessage(
              { id, model, rasters, pdfFonts, useStudioFonts: fonts === undefined, withItalics },
              rasters.map((r) => r.bytes.buffer),
            );
          } catch {
            stop(
              "Der Inhalt konnte nicht an die lokale PDF-Engine übergeben werden.",
            );
          }
        });
      } finally {
        preparing = false;
      }
    },
  };
}
