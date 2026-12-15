import { bindPdfViewer } from "./editor-pdf-viewer.mjs";
import { makePdfWorker } from "./dossier-pdf.mjs";

export function bindPdf({
  details,
  openPdf,
  viewerControls,
  profile,
  download,
  retry,
  message,
  current,
  media,
}) {
  const engine = makePdfWorker();
  const viewer = bindPdfViewer(viewerControls);
  let model,
    working = false,
    url,
    timer,
    view,
    requested = 0;
  function setStatus(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
    retry.hidden = !error;
  }
  function holdDownload() {
    download.hidden = true;
    download.removeAttribute("href");
  }
  function clearPreview() {
    viewer.clear();
    openPdf.hidden = true;
    openPdf.removeAttribute("href");
    holdDownload();
    if (url) URL.revokeObjectURL(url);
    url = null;
    view = null;
  }
  const previous = () =>
    url ? " Die Vorschau zeigt noch den vorherigen Stand." : "";
  function onChange(project = current()) {
    if (model?.id !== project?.id) clearPreview();
    model = project;
    clearTimeout(timer);
    const version = ++requested;
    holdDownload();
    if (details.open && model) {
      setStatus("PDF wird vorbereitet …" + previous());
      timer = setTimeout(() => render(version), 280);
    }
  }
  async function render(version = requested) {
    if (
      !details.open ||
      !model ||
      working ||
      view === version ||
      version !== requested
    )
      return;
    working = true;
    const snapshot = model;
    const chosen = profile.value;
    setStatus("PDF wird lokal erstellt …" + previous());
    try {
      const pdf = await engine.build(snapshot, media(), chosen);
      if (!details.open || version !== requested) return;
      const title =
        snapshot.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-") ||
        "Dossier";
      const old = url;
      url = URL.createObjectURL(pdf);
      openPdf.href = url;
      if (old) URL.revokeObjectURL(old);
      download.href = url;
      download.download =
        title + (chosen === "mail" ? " – E-Mail" : "") + ".pdf";
      openPdf.hidden = download.hidden = false;
      void viewer.show(pdf);
      view = version;
      const size = new Intl.NumberFormat("de-CH", {
        maximumFractionDigits: 1,
      }).format(pdf.size / 1024);
      setStatus(
        "A4 – " + size + " KB. Vorschau und Download sind dieselbe Datei.",
      );
    } catch (error) {
      if (details.open && version === requested)
        setStatus(error.message + previous(), true);
    } finally {
      working = false;
      if (details.open && version !== requested) {
        clearTimeout(timer);
        timer = setTimeout(render, 120);
      }
    }
  }
  details.addEventListener("toggle", () => {
    if (details.open) onChange();
    else {
      requested++;
      clearTimeout(timer);
      clearPreview();
    }
  });
  profile.addEventListener("change", () => onChange());
  retry.addEventListener("click", () => render());
  return { onChange };
}
