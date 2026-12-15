// Render the PDF that is downloaded, not a second HTML/Typesetting preview.
const assets = new URL("./pdf-engine/runtime/viewer/", import.meta.url);
const moduleUrl = new URL("pdf.mjs", assets).href;
let library;
function pdfLibrary() {
  // A failed network load must not force a page reload to retry the preview.
  return (library ??= import(moduleUrl)
    .then((pdf) => {
      pdf.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.mjs", assets).href;
      return pdf;
    })
    .catch((error) => {
      library = undefined;
      throw error;
    }));
}

export function bindPdfViewer({
  root, surface, canvas, previous, next, pages, zoom, status,
}) {
  let loading, pending, documentPdf, painting, page = 1;
  let generation = 0, drawing = 0, resizeFrame = 0;
  const cancelDrawing = () => {
    drawing++;
    painting?.cancel();
    painting = undefined;
  };
  function destroy(task) {
    if (task) void task.destroy().catch(() => {});
  }
  function clear() {
    generation++;
    cancelDrawing();
    destroy(pending);
    destroy(loading);
    pending = loading = documentPdf = undefined;
    root.hidden = true;
    status.textContent = "";
    pages.replaceChildren();
    canvas.width = canvas.height = 1;
    delete canvas.dataset.page;
    page = 1;
    zoom.value = "fit";
  }
  function nav() {
    previous.disabled = page <= 1;
    next.disabled = page >= documentPdf.numPages;
    pages.value = String(page);
  }
  async function draw(targetY) {
    if (!documentPdf || root.hidden) return;
    cancelDrawing();
    const rev = drawing, doc = documentPdf, number = page;
    try {
      const rendered = await doc.getPage(number);
      if (rev !== drawing) return;
      const natural = rendered.getViewport({ scale: 1 });
      const scale =
        zoom.value === "fit"
          ? Math.max(0.1, Math.min(
              (surface.clientWidth - 12) / natural.width,
              (surface.clientHeight - 12) / natural.height,
              1.25,
            ))
          : Number(zoom.value) * (96 / 72);
      const viewport = rendered.getViewport({ scale });
      const pixelRatio = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(6000000 / (viewport.width * viewport.height)),
      );
      // Swap only completed pixels. No flashing blank page during fast edits.
      const staging = document.createElement("canvas");
      staging.width = Math.max(1, Math.ceil(viewport.width * pixelRatio));
      staging.height = Math.max(1, Math.ceil(viewport.height * pixelRatio));
      painting = rendered.render({
        canvas: staging,
        viewport,
        transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
        background: "#fff",
      });
      await painting.promise;
      if (rev !== drawing) return;
      painting = undefined;
      canvas.width = staging.width;
      canvas.height = staging.height;
      canvas.style.width = viewport.width + "px";
      canvas.style.height = viewport.height + "px";
      canvas.getContext("2d").drawImage(staging, 0, 0);
      canvas.dataset.page = String(number);
      if (Number.isFinite(targetY))
        surface.scrollTo(0, Math.max(0, targetY * scale - 12));
      canvas.setAttribute("aria-label", `Seite ${number} von ${doc.numPages}`);
      status.textContent = "";
    } catch {
      if (rev === drawing) {
        status.textContent = "Diese Seite konnte nicht angezeigt werden. Öffne das PDF im PDF-Reader.";
      }
    }
  }
  async function show(blob) {
    const rev = ++generation;
    destroy(pending);
    pending = undefined;
    status.textContent = "PDF-Vorschau wird geladen …";
    let candidate;
    try {
      const [pdfjs, data] = await Promise.all([pdfLibrary(), blob.arrayBuffer()]);
      if (rev !== generation) return;
      // Only our generated PDF; no actions, documents or external fonts execute.
      // A4 dossiers currently embed all fonts used and use PNG/JPEG pictures.
      candidate = pending = pdfjs.getDocument({
        data: new Uint8Array(data),
        useWasm: false,
        useSystemFonts: false,
        stopAtErrors: true,
      });
      const doc = await candidate.promise;
      if (rev !== generation) return;
      cancelDrawing();
      destroy(loading);
      loading = candidate;
      pending = undefined;
      documentPdf = doc;
      page = Math.min(page, doc.numPages);
      const list = document.createDocumentFragment();
      for (let number = 1; number <= doc.numPages; number++)
        list.append(new Option(`Seite ${number} von ${doc.numPages}`, String(number)));
      pages.replaceChildren(list);
      nav();
      root.hidden = false;
      await draw();
    } catch {
      destroy(candidate);
      if (rev === generation) {
        pending = undefined;
        root.hidden = true;
        status.textContent = "Die Vorschau ist nicht verfügbar. Das PDF kann trotzdem geöffnet oder heruntergeladen werden.";
      }
    }
  }
  function go(number) {
    if (!documentPdf || number < 1 || number > documentPdf.numPages || page === number)
      return;
    page = number;
    nav();
    surface.scrollTo(0, 0);
    void draw();
  }
  previous.addEventListener("click", () => go(page - 1));
  next.addEventListener("click", () => go(page + 1));
  pages.addEventListener("change", () => go(Number(pages.value)));
  zoom.addEventListener("change", () => {
    surface.scrollTo(0, 0);
    void draw();
  });
  new ResizeObserver(() => {
    if (root.hidden || zoom.value !== "fit") return;
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => void draw());
  }).observe(surface);
  function jump(position) {
    if (!documentPdf || root.hidden) return false;
    const number = position?.page;
    if (!Number.isInteger(number) || number < 1 || number > documentPdf.numPages)
      return false;
    page = number;
    nav();
    surface.focus();
    void draw(position.y);
    return true;
  }
  return { show, clear, jump };
}
