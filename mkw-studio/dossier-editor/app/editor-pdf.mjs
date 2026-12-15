import { makePdfWorker } from "./dossier-pdf.mjs";

export function bindPdf({
  details,
  frame,
  summary,
  download,
  retry,
  message,
  current,
  media,
}) {
  const engine = makePdfWorker();
  let model,
    working = false,
    url,
    timer,
    view;
  function setStatus(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
    retry.hidden = !error;
  }
  function clearPreview() {
    frame.hidden = true;
    frame.removeAttribute("src");
    download.hidden = true;
    download.removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = null;
    view = null;
  }
  function onChange(project = current()) {
    model = project;
    summary.textContent = "PDF-Vorschau";
    clearTimeout(timer);
    clearPreview();
    if (details.open && model) {
      setStatus("PDF wird vorbereitet …");
      timer = setTimeout(render, 280);
    }
  }
  async function render() {
    if (!details.open || !model || working || view === model) return;
    const snapshot = model;
    working = true;
    setStatus("PDF wird lokal erstellt …");
    try {
      const pdf = await engine.build(snapshot, media());
      if (!details.open || snapshot !== model) return;
      const title =
        snapshot.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-") ||
        "Dossier";
      url = URL.createObjectURL(pdf);
      frame.src = url;
      download.href = url;
      download.download = title + ".pdf";
      frame.hidden = download.hidden = false;
      view = snapshot;
      setStatus("A4 – Vorschau und Download sind dieselbe Datei.");
    } catch (error) {
      if (details.open && snapshot === model) setStatus(error.message, true);
    } finally {
      working = false;
      if (details.open && model !== snapshot) timer = setTimeout(render, 120);
    }
  }
  details.addEventListener("toggle", () => {
    if (details.open) onChange();
    else {
      clearTimeout(timer);
      clearPreview();
    }
  });
  retry.addEventListener("click", render);
  return { onChange };
}
