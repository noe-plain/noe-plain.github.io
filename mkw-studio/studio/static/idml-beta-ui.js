"use strict";
// Only this controller is in the regular editor. IDML drawing and packaging
// load on demand and do not use the editor's global save/busy state.
const idmlRendererURL = "static/studio-idml.mjs?v=c26245822a03";
const idmlWorkerURL = "static/idml-pack-worker.js?v=ae904e0256c7";
function idmlPack(document, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(idmlWorkerURL);
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      fn(value);
    };
    const abort = () => finish(reject, signal.reason);
    const timeout = setTimeout(
      () => finish(reject, Error("Der IDML-Export hat zu lange gedauert.")),
      60000,
    );
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data?.bytes instanceof ArrayBuffer) finish(resolve, data.bytes);
      else
        finish(
          reject,
          Error(data?.error || "Die IDML-Datei konnte nicht erstellt werden."),
        );
    };
    worker.onerror = (e) => {
      e.preventDefault();
      finish(
        reject,
        Error(
          "Der IDML-Export konnte nicht geladen werden. Bitte Studio neu laden.",
        ),
      );
    };
    worker.onmessageerror = () =>
      finish(reject, Error("Die IDML-Daten konnten nicht übertragen werden."));
    try {
      worker.postMessage(document);
    } catch (error) {
      finish(reject, error);
    }
  });
}
function studioIDMLControls(dialog) {
  const host = document.createElement("section");
  host.id = "idmlBetaControls";
  host.hidden = true;
  host.innerHTML = `<button id="saveIDML" type="button" class="save-choice" aria-describedby="idmlBetaHint"><span aria-hidden="true">${studioIcon("layers")}</span><div><strong>IDML – für Designer Apps exportieren</strong><span class="idml-beta-tag">Beta</span></div><span aria-hidden="true">${studioIcon("export")}</span></button>
    <p id="idmlBetaHint">Für InDesign und IDML-kompatible Apps. Nicht übertragbare Inhalte werden im Ergebnis genannt. Dein MKW-Projekt bleibt unverändert.</p>
    <button type="button" id="idmlCancel" hidden>Nur IDML abbrechen</button>
    <p id="idmlBetaStatus" role="status" aria-live="polite"></p>`;
  const button = host.querySelector("#saveIDML"),
    cancel = host.querySelector("#idmlCancel"),
    status = host.querySelector("#idmlBetaStatus");
  let job;
  const notice = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("save-error", error);
  };
  function cancelJob(message = "") {
    const previous = job;
    job = null;
    previous?.abort();
    button.removeAttribute("aria-disabled");
    cancel.hidden = true;
    notice(message);
  }
  cancel.onclick = () =>
    cancelJob("IDML abgebrochen. Andere Funktionen bleiben verfügbar.");
  dialog.addEventListener("close", () => {
    if (!dialog.open) cancelJob();
  });
  button.onclick = async () => {
    if (job || !p.carousel || !dialog.open) return;
    const controller = new AbortController(),
      { signal } = controller;
    const projectId = p.projectId;
    const row =
      $("#psdRowScope")?.value === "row" && p.carousel.pageStructure
        ? carouselRow()
        : null;
    const rowIndex = row
      ? p.carousel.pageStructure.artboardInfo.findIndex(
          ({ id }) => id === row.info.id,
        ) + 1
      : 0;
    const join = $("#idmlJoinSpreads")?.checked === true;
    const base = saveFileName("idml").replace(/(?:\.idml)+$/i, "");
    const name = `${base}${rowIndex ? "_R" + String(rowIndex).padStart(2, "0") : ""}.idml`;
    job = controller;
    button.setAttribute("aria-disabled", "true");
    cancel.hidden = false;
    notice(
      "IDML wird vorbereitet … Du kannst weiterhin speichern oder andere Formate exportieren.",
    );
    try {
      const snapshot = MKWProjectAssets.capture(p);
      const { prepareStudioIDML } = await import(
        new URL(idmlRendererURL, document.baseURI).href
      );
      const file = await prepareStudioIDML(
        snapshot,
        base,
        (message) => {
          if (job === controller) notice(message);
        },
        row?.ids,
        join,
        signal,
      );
      signal.throwIfAborted();
      const bytes = await idmlPack(file.document, signal);
      if (job !== controller || !dialog.open || p.projectId !== projectId)
        return;
      download(
        new Blob([bytes], {
          type: "application/vnd.adobe.indesign-idml-package",
        }),
        name,
      );
      const limitations = file.rasterReasons.length
        ? ` Als Bild erhalten: ${file.rasterReasons.join(", ")}.`
        : "";
      notice(
        `IDML heruntergeladen: ${file.pages} Seite(n), ${file.texts} separate Texte, ${file.images} separate Bilder, ${file.shapes} separate Formen.${limitations}`,
      );
    } catch (error) {
      if (job === controller) {
        if (signal.aborted)
          notice("IDML abgebrochen. Andere Funktionen bleiben verfügbar.");
        else
          notice(
            "IDML fehlgeschlagen: " +
              (error.message || "Unbekannter Fehler") +
              " Dein Projekt bleibt unverändert.",
            true,
          );
      }
    } finally {
      if (job === controller) {
        job = null;
        button.removeAttribute("aria-disabled");
        cancel.hidden = true;
      }
    }
  };
  return host;
}
