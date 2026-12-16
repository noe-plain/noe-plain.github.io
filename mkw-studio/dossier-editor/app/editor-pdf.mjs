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
  onLayoutChange = () => {},
  onFontsChange = () => {},
}) {
  const engine = makePdfWorker();
  const viewer = bindPdfViewer(viewerControls);
  let model,
    working = false,
    url,
    timer,
    view,
    loaded,
    anchor,
    positions = new Map(),
    layout = null,
    fonts,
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
    view = loaded = null;
    positions.clear();
    layout = null;
  }
  function revealAnchor() {
    if (!anchor || loaded !== requested) return;
    const target = positions.get(anchor);
    const shown = viewer.jump(target);
    anchor = null;
    if (!shown)
      setStatus("Für diesen Abschnitt ist keine Stelle in der Vorschau verfügbar.");
  }
  function jumpTo(id) {
    anchor = id;
    if (!details.open) details.open = true;
    else if (loaded === requested) revealAnchor();
    else if (!working) {
      clearTimeout(timer);
      void render();
    }
    details.scrollIntoView({ block: "nearest" });
  }
  const previous = () =>
    url ? " Die Vorschau zeigt noch den vorherigen Stand." : "";
  function onChange(project = current()) {
    if (model?.id !== project?.id) {
      anchor = null;
      clearPreview();
    }
    model = project;
    clearTimeout(timer);
    const version = ++requested;
    layout = null;
    onLayoutChange();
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
      const { blob: pdf, positions: anchors, hyphenation, studio, layout: report } = await engine.build(snapshot, media(), chosen, fonts);
      if (!details.open || version !== requested) return;
      const title =
        snapshot.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-") ||
        "Dossier";
      onFontsChange(studio, fonts);
      const old = url;
      url = URL.createObjectURL(pdf);
      openPdf.href = url;
      if (old) URL.revokeObjectURL(old);
      download.href = url;
      download.download =
        title + (chosen === "mail" ? " – E-Mail" : "") + ".pdf";
      openPdf.hidden = download.hidden = false;
      positions = new Map((Array.isArray(anchors) ? anchors : [])
        .filter((p) => typeof p?.id === "string" && Number.isInteger(p.page) && Number.isFinite(p.y))
        .map((p) => [p.id, p]));
      void viewer.show(pdf).then(() => {
        if (!details.open || version !== requested) return;
        loaded = version;
        revealAnchor();
      });
      view = version;
      layout = report ? { ...report, profile: chosen } : null;
      onLayoutChange();
      const size = new Intl.NumberFormat("de-CH", {
        maximumFractionDigits: 1,
      }).format(pdf.size / 1024);
      const mode = {
        swiss: "Schweizer Silbentrennung aktiv.",
        manual: "Nur manuelle Trennausnahmen.",
        unavailable: "Schweizer Trennmuster konnten nicht geladen werden. Nur manuelle Trennausnahmen.",
        off: "Automatische Trennung und Trennausnahmen sind aus.",
      }[hyphenation] || "";
      const flowNote = layout?.split.length ? " Mindestens ein Abschnitt kann nicht zusammengehalten werden. Details unter Dokumentprüfung." : "";
      setStatus("A4 – " + size + " KB. Vorschau und Download sind dieselbe Datei. " + mode + flowNote);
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
      anchor = null;
      clearTimeout(timer);
      clearPreview();
      onLayoutChange();
    }
  });
  profile.addEventListener("change", () => onChange());
  retry.addEventListener("click", () => render());
  return { onChange, jumpTo, layoutReport: () => layout, setFonts(next) {
    fonts = next;
    engine.reset();
    // Never leave an earlier PDF that used a removed font available to open.
    clearPreview();
    onChange();
  } };
}
