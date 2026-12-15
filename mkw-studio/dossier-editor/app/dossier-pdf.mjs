import { printableBudget } from "./dossier-budget.mjs";
import { readDossier } from "./dossier-model.mjs";

import { applyPdfExceptions } from "./dossier-hyphen.mjs";
import { pdfRaster } from "./dossier-media.mjs";

export function pdfData(project) {
  const model = readDossier(project);
  if (model.blocks.some((block) => block.logos?.length)) {
    throw new Error(
      "Dieses Dossier enthält Logos. Der PDF-Export dafür ist noch nicht verfügbar. Die Projektdatei behält alle Bilder.",
    );
  }
  for (const block of model.blocks)
    if (block.finance) block.pdfBudget = printableBudget(block.finance);
  const printable = model.blocks.some(
    (block) =>
      Boolean(block.pdfBudget) ||
      Boolean(block.image) ||
      Boolean(block.runs?.some((r) => r.text?.trim())) ||
      Boolean(block.items?.some((item) => item.some((r) => r.text?.trim()))) ||
      Boolean(block.rows?.some((row) => row.some((cell) => cell.trim()))) ||
      ["title", "name", "role", "subtitle", "date", "caption", "credit"].some(
        (k) => block[k]?.trim(),
      ),
  );
  if (!printable)
    throw new Error("Füge einen Inhalt hinzu, bevor du ein PDF erstellst.");
  applyPdfExceptions(model.blocks, model.settings.hyphenation);
  const data = { title: model.title, blocks: model.blocks };
  if (
    new TextEncoder().encode(JSON.stringify(data)).byteLength >
    4 * 1024 * 1024
  )
    throw new Error(
      "Der Inhalt ist zu umfangreich für ein PDF. Teile das Dossier in kleinere Dateien auf.",
    );
  return data;
}

export function makePdfWorker() {
  let worker,
    nextId = 0,
    active;
  function stop(message) {
    worker?.terminate();
    worker = null;
    if (active) finish(null, new Error(message));
  }
  function finish(bytes, error, positions) {
    const request = active;
    if (!request) return;
    active = null;
    clearTimeout(request.timeout);
    if (error) request.reject(error);
    else request.resolve({ blob: new Blob([bytes], { type: "application/pdf" }), positions });
  }
  function ensureWorker() {
    if (worker) return;
    worker = new Worker(
      new URL("./pdf-engine/runtime/worker.mjs", import.meta.url),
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
      } else finish(data.bytes, null, data.positions);
    });
  }
  return {
    async build(project, media, profile) {
      const model = pdfData(project);
      if (active) throw new Error("Ein PDF wird bereits erstellt.");
      const rasters = [];
      const reuse = new Map();
      let byteCount = 0;
      for (const block of model.blocks) {
        if (!block.image) continue;
        const key = JSON.stringify(block.image);
        let raster = reuse.get(key);
        if (!raster) {
          const { bytes, ext, ratio } = await pdfRaster(
            media.get(block.image.asset),
            block.image,
            profile,
          );
          byteCount += bytes.byteLength;
          if (byteCount > 80 * 1024 ** 2)
            throw new Error("Die Bilder für das PDF sind zu umfangreich.");
          raster = {
            path: "/media-" + rasters.length + "." + ext,
            bytes,
            ratio,
          };
          rasters.push(raster);
          reuse.set(key, raster);
        }
        block.pdfImage = { path: raster.path, ratio: raster.ratio };
      }
      ensureWorker();
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        active = {
          id,
          resolve,
          reject,
          timeout: setTimeout(
            () =>
              stop(
                "Die PDF-Erstellung hat zu lange gedauert. Versuche es erneut.",
              ),
            45000,
          ),
        };
        try {
          worker.postMessage(
            { id, model, rasters },
            rasters.map((r) => r.bytes.buffer),
          );
        } catch {
          stop(
            "Der Inhalt konnte nicht an die lokale PDF-Engine übergeben werden.",
          );
        }
      });
    },
  };
}
