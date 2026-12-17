// The two columns in the middle share the width left after visible rails.
export const workspaceMode = (width) =>
  width >= 1728 ? "wide" : width >= 1320 ? "single" : width >= 912 ? "overlay" : "tabs";

export function bindShell({ workspace, header, leftToggle, rightToggle, exportAction, viewEditor, viewPdf, preflight }) {
  let mode, left, right, pane = "editor";
  const triggers = new Map();
  function sync() {
    const next = workspaceMode(innerWidth);
    if (next !== mode) {
      mode = next;
      left = mode === "wide" || mode === "single";
      right = false;
    }
    if (workspace.hidden) right = false;
    workspace.dataset.layout = mode;
    workspace.dataset.left = String(left);
    workspace.dataset.right = String(right);
    workspace.dataset.pane = pane;
    leftToggle.setAttribute("aria-expanded", String(left));
    rightToggle.setAttribute("aria-expanded", String(right));
    exportAction.setAttribute("aria-expanded", String(right));
    viewEditor.setAttribute("aria-pressed", String(pane === "editor"));
    viewPdf.setAttribute("aria-pressed", String(pane === "pdf"));
    header.hidden = workspace.hidden;
    if (!left) {
      const picker = document.getElementById("element-picker");
      if (picker) picker.open = false;
    }
  }
  function showRail(side, trigger, force = false) {
    const show = force || !(side === "left" ? left : right);
    if (show && side === "left") right = false;
    if (show && side === "right" && (mode === "overlay" || mode === "tabs")) left = false;
    if (side === "left") left = show;
    else right = show;
    if (show) triggers.set(side, trigger);
    else triggers.delete(side);
    sync();
  }
  function closeRail(side) {
    if (side === "left") left = false;
    else right = false;
    const trigger = triggers.get(side);
    triggers.delete(side);
    sync();
    (trigger ?? (side === "left" ? leftToggle : rightToggle)).focus();
  }
  leftToggle.addEventListener("click", () => showRail("left", leftToggle));
  rightToggle.addEventListener("click", () => {
    showRail("right", rightToggle, right && !preflight?.open);
    if (right && preflight) {
      preflight.open = true;
      preflight.querySelector("summary").focus({ preventScroll: true });
      preflight.parentElement.scrollTop = 0;
    }
  });
  exportAction.addEventListener("click", () => {
    showRail("right", exportAction, true);
    if (preflight) preflight.open = false;
    document.getElementById("pdf-profile")?.focus();
  });
  function returnToWork(event) {
    if (!right || event.target.closest(".footer-actions, #right-rail")) return;
    if (mode !== "tabs" && mode !== "overlay" && !event.target.closest("#left-rail")) return;
    if (event.type === "focusin" && !event.target.closest("#editor-content, #left-rail")) return;
    right = false;
    triggers.delete("right");
    sync();
  }
  document.addEventListener("pointerdown", returnToWork);
  document.addEventListener("focusin", returnToWork);
  const showPane = (next) => { pane = next; sync(); };
  viewEditor.addEventListener("click", () => showPane("editor"));
  viewPdf.addEventListener("click", () => showPane("pdf"));
  workspace.querySelectorAll("[data-close-rail]").forEach(control => {
    control.addEventListener("click", () => closeRail(control.dataset.closeRail));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && (right || left &&
        (mode === "overlay" || mode === "tabs")) && !document.querySelector("dialog[open]")) {
      event.preventDefault();
      closeRail(right ? "right" : "left");
    }
  });
  window.addEventListener("resize", sync, { passive: true });
  new MutationObserver(sync).observe(workspace, { attributes: true, attributeFilter: ["hidden"] });
  const bar = header.closest("header");
  if (bar) new ResizeObserver(() =>
    document.documentElement.style.setProperty("--bar-size", Math.ceil(bar.getBoundingClientRect().height + 8) + "px")
  ).observe(bar);
  sync();
  return {
    showPane,
    showField() {
      right = false;
      if (mode === "overlay" || mode === "tabs") left = false;
      showPane("editor");
    },
    revealPicker(trigger) { showRail("left", trigger, true); },
    afterInsertion() {
      if (mode === "overlay" || mode === "tabs") { left = false; showPane("editor"); }
    },
  };
}
