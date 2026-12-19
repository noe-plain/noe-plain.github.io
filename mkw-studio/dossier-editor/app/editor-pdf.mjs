import { bindPdfViewer } from "./editor-pdf-viewer.mjs";
import { bindFirstView } from "./editor-first-view.mjs";
import { makePdfWorker } from "./dossier-pdf.mjs";

export function bindPdf({
  panel,
  openPdf,
  viewerControls,
  followSwitch,
  writingJump,
  profile,
  download,
  retry,
  message,
  current,
  media,
  onLayoutChange = () => {},
  onFontsChange = () => {},
}) {
  const hint = panel.querySelector("#first-view .hint");
  const defaultHint = hint.textContent;
  const engine = makePdfWorker(mb => {
    hint.textContent = mb === null ? defaultHint
      : "Vorläufige Titelseite · PDF-Modul lädt" + (mb ? " (" + mb + " MB)" : "") + " …";
  });
  const first = bindFirstView(panel.querySelector("#first-view"), engine.coverRaster, profile);
  const viewer = bindPdfViewer({ ...viewerControls, onManualNavigation: stopFollowing });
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
    requested = 0,
    following,
    followRevision = 0,
    followEnabled = followSwitch?.checked ?? true,
    resumeWhenReady = false,
    suspended = false;
  function setStatus(text, error = false) {
    message.textContent = text;
    message.toggleAttribute("data-error", error);
    retry.hidden = !error;
  }
  function holdExports() {
    // Keep the prior canvas available as a marked preview, not as an export.
    for (const link of [download, openPdf]) {
      link.hidden = true;
      link.removeAttribute("href");
    }
  }
  function clearPreview() {
    first.clear();
    hint.textContent = defaultHint;
    viewer.clear();
    holdExports();
    if (url) URL.revokeObjectURL(url);
    url = null;
    view = loaded = null;
    positions.clear();
    layout = null;
  }
  function revealAnchor() {
    if (!anchor || loaded !== requested) return;
    const target = positions.get(anchor.id);
    const shown = viewer.jump(target, { focus: anchor.focus });
    anchor = null;
    if (!shown)
      setStatus("Für diesen Abschnitt ist keine Stelle in der Vorschau verfügbar.");
  }
  function jumpTo(id, { focus = true, manual = true, scroll = focus } = {}) {
    if (manual) stopFollowing();
    anchor = { id, focus };
    if (loaded === requested) revealAnchor();
    else if (!working) {
      clearTimeout(timer);
      void render();
    }
    if (scroll) panel.scrollIntoView({ block: "nearest" });
  }
  function syncFollowing() {
    if (followSwitch) followSwitch.checked = followEnabled;
    if (writingJump) {
      writingJump.hidden = false;
      writingJump.disabled = !following || suspended;
    }
  }
  function stopFollowing() {
    followEnabled = false;
    resumeWhenReady = false;
    followRevision++;
    viewer.clearHighlight();
    syncFollowing();
  }
  function setSuspended(next) {
    next = Boolean(next);
    if (suspended === next) return;
    suspended = next;
    followRevision++;
    if (suspended) {
      holdExports();
      viewer.clearHighlight();
    } else if (view === requested && url) exposeExports();
    syncFollowing();
    if (!suspended) void followPosition();
  }
  function exposeExports() {
    if (suspended || !url) return;
    for (const link of [download, openPdf]) {
      link.href = url;
      link.hidden = false;
    }
  }
  async function followPosition(force = resumeWhenReady) {
    const target = following;
    const revision = ++followRevision;
    if (!target || suspended || loaded !== requested) return;
    const from = positions.get(target.id);
    if (!from) return;
    if (!followEnabled && !force) return;
    const targetCurrent = () => target.current() || (force && (target.available?.() ?? true));
    const valid = () => followRevision === revision && !suspended && loaded === requested && targetCurrent();
    if (!valid()) return;
    let result = from;
    if (target.value && Number.isInteger(target.cursor)) {
      const blockIndex = model.blocks.findIndex(({ id }) => id === target.id);
      const until = model.blocks.slice(blockIndex + 1).map(({ id }) => positions.get(id)).find(Boolean);
      result = await viewer.findTextPosition({ ...target, from, until, active: valid });
    }
    if (!valid()) return;
    resumeWhenReady = false;
    if (result) viewer.jump(result, { focus: false, highlight: true });
  }
  function follow(target) {
    following = target;
    if (followEnabled) anchor = null;
    syncFollowing();
    void followPosition();
  }
  function resumeFollowing() {
    followEnabled = true;
    anchor = null;
    resumeWhenReady = Boolean(following);
    syncFollowing();
    void followPosition();
  }
  followSwitch?.addEventListener("change", () => {
    if (followSwitch.checked) resumeFollowing();
    else stopFollowing();
  });
  writingJump?.addEventListener("click", resumeFollowing);
  syncFollowing();
  const previous = () =>
    url ? " Die Vorschau zeigt noch den vorherigen Stand." : "";
  function onChange(project = current()) {
    if (model?.id !== project?.id) {
      engine.clearCrops();
      anchor = null;
      following = null;
      resumeWhenReady = false;
      followRevision++;
      syncFollowing();
      clearPreview();
    }
    const opening = model?.id !== project?.id;
    model = project;
    if (opening && model) void viewer.prepare();
    if (model && !url && !fonts) void first.show(model, media());
    clearTimeout(timer);
    const version = ++requested;
    layout = null;
    onLayoutChange();
    holdExports();
    viewer.clearHighlight();
    if (model) {
      setStatus("PDF wird vorbereitet …" + previous());
      // The rich editor already waits for a typing pause before committing.
      timer = setTimeout(() => render(version), url ? 30 : 0);
    }
  }
  async function render(version = requested) {
    if (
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
      if (version !== requested) return;
      const title =
        snapshot.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-") ||
        "Dossier";
      onFontsChange(studio, fonts);
      const old = url;
      url = URL.createObjectURL(pdf);
      if (old) URL.revokeObjectURL(old);
      download.download =
        title + (chosen === "mail" ? " – E-Mail" : "") + ".pdf";
      exposeExports();
      positions = new Map((Array.isArray(anchors) ? anchors : [])
        .filter((p) => typeof p?.id === "string" && Number.isInteger(p.page) && Number.isFinite(p.y))
        .map((p) => [p.id, p]));
      void viewer.show(pdf).then(() => {
        if (version !== requested) return;
        first.clear();
        loaded = version;
        if (anchor) revealAnchor();
        else void followPosition();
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
      setStatus("A4 – " + size + " KB." + (mode ? " " + mode : "") + flowNote);
    } catch (error) {
      if (version === requested) {
        first.clear();
        viewerControls.status.textContent = error.message;
        setStatus(error.message + previous(), true);
      }
    } finally {
      working = false;
      if (model && version !== requested) {
        clearTimeout(timer);
        timer = setTimeout(render, 0);
      }
    }
  }
  profile.addEventListener("change", () => onChange());
  retry.addEventListener("click", () => render());
  return { onChange, jumpTo, follow, stopFollowing, setSuspended,
    getPosition: (id) => view === requested && !suspended ? positions.get(id) ?? null : null,
    hasPosition: (id) => positions.has(id), layoutReport: () => layout, setFonts(next) {
    fonts = next;
    engine.reset();
    // Never leave an earlier PDF that used a removed font available to open.
    clearPreview();
    onChange();
  } };
}
