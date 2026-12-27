import { bindPdfViewer } from "./editor-pdf-viewer.mjs";
import { bindLivePreview } from "./editor-live-preview.mjs";
import { bindFirstView } from "./editor-first-view.mjs";
import { makePdfWorker } from "./dossier-pdf.mjs";

export function bindPdf({
  panel, edit,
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
  const mode = panel.querySelector("#preview-mode");
  const title = panel.querySelector("#pdf-summary");
  const live = bindLivePreview({
    root: panel.querySelector("#live-view"), changed:onLayoutChange, manual:stopFollowing, edit,
  });
  let exact = false;
  const engine = makePdfWorker(mb => {
    if (exact && working && mb != null) title.textContent = "PDF lädt · " + mb + " MB";
  });
  function showMode() {
    const ready = exact && loaded === requested && !viewerControls.root.hidden;
    panel.toggleAttribute("data-live", !ready);
    title.textContent = ready ? "PDF-Vorschau" : exact && working ? "PDF wird erstellt …" : "Live-Vorschau";
    mode.textContent = exact ? "Live-Ansicht" : "PDF prüfen";
    mode.title = exact ? "Zur direkten Ansicht zurückkehren" : "Seitenumbrüche im fertigen PDF prüfen";
    if (!ready) live.schedule();
  }
  function requestPdf() {
    if (!model) return;
    exact = true;
    showMode();
    if (view === requested && url) {
      if (loaded === requested && !viewerControls.root.hidden) {
        viewer.jump({page:live.page}, {focus:false});
        onLayoutChange();
        return;
      }
      if (!viewerControls.root.hidden) return;
      view = null;
    }
    if (!working) { clearTimeout(timer); void render(); }
  }
  mode.onclick = () => {
    if (!exact) return requestPdf();
    exact = false;
    clearTimeout(timer);
    live.update(model, media());
    showMode();
    onLayoutChange();
  };
  for (const id of ["export-action", "toggle-output"])
    document.getElementById(id).addEventListener("click", () => {
      if (document.getElementById("workspace").dataset.right === "true") requestPdf();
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
    if (panel.hasAttribute("data-live")) {
      live.jump({id});
      if (focus) panel.querySelector(".live-paper").focus({preventScroll:true});
      if (scroll) panel.scrollIntoView({block:"nearest"});
      return;
    }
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
    live.clearHighlight();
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
    if (!target || suspended) return;
    if (panel.hasAttribute("data-live")) {
      if ((followEnabled && target.current()) || (force && target.available?.())) {
        live.jump(target,true);
        resumeWhenReady = false;
      }
      return;
    }
    if (loaded !== requested) return;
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
    url ? " Das PDF vom vorherigen Stand ist gesperrt." : "";
  function onChange(project = current()) {
    engine.cancelPreparation();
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
    if (opening) {
      exact = !!model && document.getElementById("workspace").dataset.right === "true";
      viewerControls.status.textContent = "";
    }
    live.update(model, model && media());
    if (model) void first.show(model, media());
    clearTimeout(timer);
    const version = ++requested;
    showMode();
    layout = null;
    onLayoutChange();
    holdExports();
    viewer.clearHighlight();
    if (model && exact) {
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
    showMode();
    void viewer.prepare();
    const snapshot = model;
    const chosen = profile.value;
    viewerControls.status.textContent = "";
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
        loaded = version;
        showMode();
        if (!exact) return;
        onLayoutChange();
        if (anchor) revealAnchor();
        else if (following && followEnabled && following.current()) void followPosition();
        else viewer.jump({ page: Math.min(live.page, viewerControls.pages.length) }, {focus:false});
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
        showMode();
        viewerControls.status.textContent = error.message;
        setStatus(error.message + previous(), true);
      }
    } finally {
      working = false;
      showMode();
      if (model && exact && version !== requested) {
        clearTimeout(timer);
        timer = setTimeout(render, 0);
      }
    }
  }
  profile.addEventListener("change", () => onChange());
  retry.addEventListener("click", requestPdf);
  return { onChange, jumpTo, follow, stopFollowing, setSuspended,
    getPosition: id => panel.hasAttribute("data-live") ? live.getPosition(id)
      : view === requested && !suspended ? positions.get(id) ?? null : null,
    hasPosition: (id) => positions.has(id), layoutReport: () => layout, setFonts(next) {
    fonts = next;
    live.setFonts(next);
    engine.reset();
    // Never leave an earlier PDF that used a removed font available to open.
    clearPreview();
    onChange();
  } };
}
