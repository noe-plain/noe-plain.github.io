"use strict";
// Only this controller is in the regular editor. IDML drawing and packaging
// load on demand and do not use the editor's global save/busy state.
const idmlRendererURL = "static/studio-idml.mjs?v=5c2480a56d73";
const idmlObjectRendererURL = "static/studio-idml-objects.mjs?v=1f0b19e4fc19";
const idmlWorkerURL = "static/idml-pack-worker.js?v=8e7791d07637";
function idmlPack(document, signal, projectArchive) {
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
      if (projectArchive)
        worker.postMessage({ document, projectArchive }, [projectArchive]);
      else worker.postMessage(document);
    } catch (error) {
      finish(reject, error);
    }
  });
}
function studioIDMLControls(dialog) {
  const host = document.createElement("section");
  host.id = "idmlBetaControls";
  host.hidden = true;
  host.innerHTML = `<button id="saveIDML" type="button" class="save-choice" aria-labelledby="idmlBetaTitle idmlBetaTag" aria-describedby="idmlBetaHint"><span aria-hidden="true">${studioIcon("layers")}</span><div><strong id="idmlBetaTitle">IDML – für Designer Apps exportieren</strong><span id="idmlBetaTag" class="idml-beta-tag">Beta</span><small id="idmlBetaHint">Für InDesign und IDML-kompatible Apps.</small></div><span aria-hidden="true">${studioIcon("export")}</span></button>
    <button type="button" id="idmlCancel" hidden>Nur IDML abbrechen</button>
    <p id="idmlBetaStatus" role="status" aria-live="polite"></p>`;
  const button = host.querySelector("#saveIDML"),
    cancel = host.querySelector("#idmlCancel"),
    status = host.querySelector("#idmlBetaStatus");
  // The test route keeps the current Beta in place; the object export must
  // never silently reroute a normal download to an incomplete implementation.
  const objectPreview =
    new URLSearchParams(location.search).get("idml-preview") === "objects";
  const preview = objectPreview ? button.cloneNode(true) : null;
  if (preview) {
    preview.id = "saveIDMLObjects";
    preview.setAttribute("aria-labelledby", "idmlObjectsTitle idmlObjectsTag");
    preview.setAttribute("aria-describedby", "idmlObjectsHint");
    const title = preview.querySelector("strong");
    title.id = "idmlObjectsTitle";
    title.textContent = "IDML – Objekt-Export";
    const tag = preview.querySelector(".idml-beta-tag");
    tag.id = "idmlObjectsTag";
    tag.textContent = "Test";
    const hint = preview.querySelector("small");
    hint.id = "idmlObjectsHint";
    hint.textContent =
      "ZIP mit bearbeitbarem IDML und vollständiger MKW-Datei. Keine gerasterten Slides.";
    button.after(preview);
  }
  const controls = preview ? [button, preview] : [button];
  const setRunning = (running) => {
    for (const control of controls)
      if (running) control.setAttribute("aria-disabled", "true");
      else control.removeAttribute("aria-disabled");
    cancel.hidden = !running;
  };
  let job;
  const notice = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("save-error", error);
  };
  function cancelJob(message = "") {
    const previous = job;
    job = null;
    previous?.abort();
    setRunning(false);
    notice(message);
  }
  cancel.onclick = () =>
    cancelJob("IDML abgebrochen. Andere Funktionen bleiben verfügbar.");
  dialog.addEventListener("close", () => {
    if (!dialog.open) cancelJob();
  });
  async function start(objectMode = false) {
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
    const suffix = rowIndex ? "_R" + String(rowIndex).padStart(2, "0") : "";
    const name = `${base}${suffix}${objectMode ? "_Objekte-Test.zip" : ".idml"}`;
    job = controller;
    setRunning(true);
    notice(
      "IDML wird vorbereitet … Du kannst weiterhin speichern oder andere Formate exportieren.",
    );
    try {
      const snapshot = MKWProjectAssets.capture(p);
      const progress = (message) => {
        if (job === controller) notice(message);
      };
      let file;
      if (objectMode) {
        const [{ prepareObjectIDML }] = await Promise.all([
          import(new URL(idmlObjectRendererURL, document.baseURI).href),
          document.fonts.ready,
        ]);
        signal.throwIfAborted();
        const documentPlan = await prepareObjectIDML(snapshot, base, {
          pageIds: row?.ids,
          join,
          signal,
          progress,
        });
        file = { document: documentPlan, pages: documentPlan.pages.length };
      } else {
        const { prepareStudioIDML } = await import(
          new URL(idmlRendererURL, document.baseURI).href
        );
        file = await prepareStudioIDML(
          snapshot,
          base,
          progress,
          row?.ids,
          join,
          signal,
        );
      }
      signal.throwIfAborted();
      let projectArchive;
      if (objectMode) {
        progress("Die vollständige MKW-Datei wird für das ZIP vorbereitet …");
        const project = await MKWProjectFile.encodeZip(snapshot);
        signal.throwIfAborted();
        if (project.size > 128 * 1024 * 1024)
          throw Error(
            "Die vollständige MKW-Datei ist zu gross für das IDML-ZIP (maximal 128 MB).",
          );
        projectArchive = await project.arrayBuffer();
      }
      const bytes = await idmlPack(file.document, signal, projectArchive);
      if (job !== controller || !dialog.open || p.projectId !== projectId)
        return;
      download(
        new Blob([bytes], {
          type: objectMode
            ? "application/zip"
            : "application/vnd.adobe.indesign-idml-package",
        }),
        name,
      );
      if (objectMode) {
        notice(
          `IDML-Objekt-Export heruntergeladen: ${file.pages} Seite(n) und vollständige MKW-Datei im ZIP.`,
        );
        return;
      }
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
        setRunning(false);
      }
    }
  }
  button.onclick = () => start();
  if (preview) preview.onclick = () => start(true);
  return host;
}
