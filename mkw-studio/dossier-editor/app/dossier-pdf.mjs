import { readDossier } from "./dossier-model.mjs";

export function pdfData(project) {
  const model = readDossier(project);
  if (model.blocks.some((block) => block.image || block.logos?.length)) {
    throw new Error(
      "Dieses Dossier enthält Bilder oder Logos. Der PDF-Export dafür ist noch nicht verfügbar. Die Projektdatei behält alle Bilder.",
    );
  }
  const printable = model.blocks.some(
    (block) =>
      Boolean(block.runs?.some((r) => r.text?.trim())) ||
      Boolean(block.items?.some((item) => item.some((r) => r.text?.trim()))) ||
      Boolean(block.rows?.some((row) => row.some((cell) => cell.trim()))) ||
      ["title", "name", "role", "subtitle", "date", "caption", "credit"].some(
        (k) => block[k]?.trim(),
      ),
  );
  if (!printable)
    throw new Error("Füge einen Inhalt hinzu, bevor du ein PDF erstellst.");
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
  function finish(bytes, error) {
    const request = active;
    if (!request) return;
    active = null;
    clearTimeout(request.timeout);
    if (error) request.reject(error);
    else request.resolve(new Blob([bytes], { type: "application/pdf" }));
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
      } else finish(data.bytes);
    });
  }
  return {
    build(project) {
      const model = pdfData(project);
      if (active) throw new Error("Ein PDF wird bereits erstellt.");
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
          worker.postMessage({ id, model });
        } catch {
          stop(
            "Der Inhalt konnte nicht an die lokale PDF-Engine übergeben werden.",
          );
        }
      });
    },
  };
}
