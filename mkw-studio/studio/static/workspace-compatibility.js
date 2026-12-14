(function (root) {
  "use strict";

  // Below 761px the editor switches to its compact inspector. Below 520px
  // the desktop chrome and editing controls leave little room for the canvas.
  const minWidth = 761;
  const minHeight = 520;

  function reason({ userAgent, brandNames = [], essentials, width, height }) {
    const allowedBrowser =
      /\b(?:Chromium|Chrome|CriOS|Firefox|FxiOS)\/\d/i.test(userAgent) ||
      brandNames.some((name) =>
        /^(?:Chromium|Google Chrome|Microsoft Edge)$/i.test(name),
      );
    if (!allowedBrowser || !essentials) return "browser";
    if (width < minWidth || height < minHeight) return "size";
    return null;
  }

  function start(boot) {
    const overlay = document.querySelector("#workspaceCompatibility"),
      title = overlay.querySelector("h1"),
      proceed = overlay.querySelector("button");
    const compactNote = document.querySelector("#compactWorkspaceNote");
    let dismissed = false,
      started = false,
      previousFocus = null,
      frame = 0;
    const modal = typeof overlay.showModal === "function";
    function begin() {
      if (started) return;
      started = true;
      boot();
    }
    function hide() {
      const wasOpen = overlay.hasAttribute("open");
      overlay.hidden = true;
      if (wasOpen) {
        if (modal) overlay.close();
        else overlay.removeAttribute("open");
        if (
          started &&
          previousFocus instanceof HTMLElement &&
          previousFocus !== document.body &&
          previousFocus.isConnected
        )
          previousFocus.focus({ preventScroll: true });
        else if (started)
          document.querySelector("#open")?.focus({ preventScroll: true });
      }
      previousFocus = null;
    }
    function current() {
      return reason({
        userAgent: navigator.userAgent,
        brandNames: navigator.userAgentData?.brands?.map(
          (value) => value.brand,
        ),
        essentials:
          modal &&
          typeof HTMLElement.prototype.showPopover === "function" &&
          typeof ResizeObserver === "function" &&
          typeof indexedDB !== "undefined",
        width: window.innerWidth,
        height: window.innerHeight,
      });
    }
    function check() {
      const issue = dismissed ? null : current();
      // Keep the initial compatibility choice, but never interrupt an open
      // workspace or steal focus when someone resizes or zooms their browser.
      if (compactNote) compactNote.hidden = !(started && issue === "size");
      if (started && issue === "size") {
        hide();
        return;
      }
      if (!issue) {
        hide();
        begin();
        return;
      }
      title.textContent =
        issue === "browser"
          ? "Leider wird dein Browser nicht unterstützt"
          : "Dein Gerät oder Browserfenster ist zu klein";
      overlay.dataset.reason = issue;
      overlay.querySelector("[data-compatibility-advice]").textContent =
        issue === "browser"
          ? "Nutze am Computer einen Chromium-Browser oder Firefox."
          : "Vergrössere das Fenster, damit die Werkzeuge und die Arbeitsfläche Platz haben.";
      if (overlay.hasAttribute("open")) return;
      previousFocus = document.activeElement;
      overlay.hidden = false;
      if (modal) overlay.showModal();
      else overlay.setAttribute("open", "");
      proceed.focus({ preventScroll: true });
    }
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        check();
      });
    }
    overlay.addEventListener("cancel", (event) => event.preventDefault());
    overlay.addEventListener("keydown", (event) => event.stopPropagation());
    proceed.addEventListener("click", () => {
      dismissed = true;
      window.removeEventListener("resize", schedule);
      hide();
      begin();
    });
    window.addEventListener("resize", schedule, { passive: true });
    check();
  }

  const api = { reason, start, minWidth, minHeight };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MKWWorkspaceCompatibility = api;
})(globalThis);
