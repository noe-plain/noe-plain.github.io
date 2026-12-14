"use strict";
function studioApplyDensity() {
  const density = studioPreferences.density;
  document.documentElement.dataset.density = density;
  document.querySelectorAll("[data-ui-density]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.uiDensity === density),
    );
  });
}
function studioDensitySettings(section) {
  section.insertAdjacentHTML(
    "beforeend",
    `<fieldset class="settings-density"><legend>Bedienelemente</legend><div class="settings-density-options" role="group" aria-label="Grösse der Bedienelemente"><button type="button" data-ui-density="comfortable" aria-pressed="true">Komfortabel</button><button type="button" data-ui-density="compact" aria-pressed="false">Kompakt</button></div><p>Kompakt zeigt mehr Eigenschaften auf einmal.</p></fieldset>`,
  );
  section.querySelectorAll("[data-ui-density]").forEach((button) => {
    button.onclick = () => {
      studioPreferences.density = button.dataset.uiDensity;
      studioApplyDensity();
      studioPersistPreferences();
    };
  });
  studioApplyDensity();
}
/* Delegation adds feedback without replacing the editors' click/drag handlers. */
const MKWUIControls = (function () {
  const excluded =
      ".handle,.carousel-handle,.carousel-point-handle,.carousel-rotate-handle,.vector-node,.vector-control,.frame-point-choice,.picker-stop,.picker-mid,.paint-fill,.paint-stroke,.paint-wells,.paint-wells button,.paint-actions button",
    reduced = matchMedia("(prefers-reduced-motion: reduce)"),
    ripples = new WeakMap();
  function ripple(button, event) {
    if (
      button.disabled ||
      button.getAttribute("aria-disabled") === "true" ||
      button.matches(excluded) ||
      reduced.matches
    )
      return;
    ripples.get(button)?.cancel();
    const rect = button.getBoundingClientRect(),
      motion = getComputedStyle(button);
    if (!rect.width || !rect.height) return;
    const layer = document.createElement("mkw-state-ripple"),
      wave = document.createElement("mkw-state-wave"),
      size = Math.hypot(rect.width, rect.height) * 2,
      x =
        event.type === "pointerdown"
          ? event.clientX - rect.left
          : rect.width / 2,
      y =
        event.type === "pointerdown"
          ? event.clientY - rect.top
          : rect.height / 2;
    layer.setAttribute("aria-hidden", "true");
    wave.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
    layer.append(wave);
    button.append(layer);
    const animation = wave.animate(
      [
        { transform: "scale(0)", opacity: 0.14 },
        { transform: "scale(0.8)", opacity: 0.12, offset: 0.6 },
        { transform: "scale(1)", opacity: 0 },
      ],
      {
        duration:
          parseFloat(motion.getPropertyValue("--studio-motion-press")) || 450,
        easing: motion.getPropertyValue("--studio-ease-effects").trim(),
      },
    );
    ripples.set(button, animation);
    const remove = () => {
      layer.remove();
      if (ripples.get(button) === animation) ripples.delete(button);
    };
    animation.finished.then(remove, remove);
  }
  const toolHints = {
    select: ["Elemente auswählen und auf der Arbeitsfläche verschieben.", "V"],
    text: ["Einen Textrahmen aufziehen und Text eingeben.", "T"],
    image: ["Einen Rahmen für ein Bild aufziehen.", "F"],
    angle: ["Einen angewinkelten Bildrahmen aufziehen.", "W"],
    gradient: ["Eine Fläche mit einem Farbverlauf aufziehen.", "G"],
    path: ["Punkte setzen und zu einem Pfad verbinden.", "P"],
    curve: ["Punkte und Griffe eines Pfads bearbeiten.", "C"],
    shape: ["Form aufziehen. M für Rechteck, L für Ellipse.", "M L"],
    builder: ["Überlappende Formen verbinden oder Teile entfernen.", "B"],
    hand: ["Die Ansicht verschieben, ohne Elemente zu bewegen.", "H"],
  };
  const campaignHints = {
    import: "Bilder zur Kampagne hinzufügen.",
    text: "Titel, Datum und weitere Texte auf den Slides bearbeiten.",
    logo: "Das Logo auf den Slides auswählen und einstellen.",
    sponsors: "Die Sponsorenleiste für die Slides einstellen.",
    crop: "Den sichtbaren Ausschnitt eines Bildes verschieben.",
    export: "Slides prüfen und als Dateien herunterladen.",
  };
  const focusDelay = 250;
  let tooltip, target, trigger, showTimer, hideTimer, savedTitle;
  let touchPress, suppressTouchClick;
  const targetObserver = new MutationObserver(() => {
    if (
      !target?.isConnected ||
      unavailable(target) ||
      !target.getClientRects().length
    )
      hideTooltip();
  });
  function unavailable(button) {
    return button.disabled || button.getAttribute("aria-disabled") === "true";
  }
  function explain(root) {
    root.querySelectorAll(".studio-commandbar button").forEach((button) => {
      const [description, keys] =
        toolHints[button.dataset.tool] ||
        (button.id === "designerSponsors"
          ? ["Sponsorenlogos auf der ausgewählten Slide einstellen.", "S"]
          : button.id === "carouselExport"
            ? [campaignHints.export]
            : button.id === "campaignAdd"
              ? [campaignHints.import]
              : [campaignHints[button.dataset.step]]);
      if (!description) return;
      button.dataset.toolHint = description;
      if (keys) button.setAttribute("aria-keyshortcuts", keys);
      // Give assistive tech the action detail at focus time, not just after the
      // visual hover delay. The open tooltip temporarily supplies this detail.
      button.setAttribute("aria-description", description);
      button.removeAttribute("title");
    });
  }
  function hideTooltip() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    targetObserver.disconnect();
    if (target) {
      const ids = (target.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== "studioTooltip");
      if (ids.length) target.setAttribute("aria-describedby", ids.join(" "));
      else target.removeAttribute("aria-describedby");
      if (savedTitle !== null && !target.hasAttribute("title"))
        target.setAttribute("title", savedTitle);
    }
    if (tooltip) tooltip.hidden = true;
    target = null;
    trigger = null;
    savedTitle = null;
  }
  function dismissToolHint(event) {
    if (
      event.key !== "Escape" ||
      !target?.dataset.toolHint ||
      !tooltip ||
      tooltip.hidden
    )
      return false;
    hideTooltip();
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }
  function scheduleTooltip(button, origin) {
    if (button === target) {
      clearTimeout(hideTimer);
      // Keyboard focus on an already hovered control uses the focus delay.
      if (
        origin !== "focus" ||
        trigger === "focus" ||
        (tooltip && !tooltip.hidden)
      )
        return;
    }
    hideTooltip();
    const hint = button?.dataset.toolHint;
    if (
      !button ||
      unavailable(button) ||
      button.matches(excluded) ||
      (!hint && button.innerText.trim())
    )
      return;
    const label =
      hint ||
      button.dataset.fileSaved ||
      button.getAttribute("aria-label") ||
      button.getAttribute("title");
    if (!label) return;
    target = button;
    trigger = origin;
    savedTitle = button.getAttribute("title");
    button.removeAttribute("title");
    if (hint) {
      targetObserver.observe(button, {
        attributes: true,
        attributeFilter: ["disabled", "aria-disabled", "hidden"],
      });
      // Watch only the trigger's ancestor chain, not the repainting artwork subtree.
      for (
        let parent = button.parentElement;
        parent;
        parent = parent.parentElement
      )
        targetObserver.observe(parent, { childList: true });
    }
    showTimer = setTimeout(
      () => {
        if (
          !button.isConnected ||
          unavailable(button) ||
          !button.getClientRects().length
        ) {
          hideTooltip();
          return;
        }
        if (!tooltip) {
          tooltip = document.createElement("div");
          tooltip.id = "studioTooltip";
          tooltip.setAttribute("role", "tooltip");
        }
        const host =
          button.closest("dialog,[popover]") ||
          button.closest("header,nav,main,aside,footer,[role=region]") ||
          document.body;
        if (tooltip.parentElement !== host) host.append(tooltip);
        if (hint) {
          const name =
              button.getAttribute("aria-label") || button.textContent.trim(),
            keys = button.getAttribute("aria-keyshortcuts"),
            shortcut = keys
              ?.replace(/Shift\+/g, "Umschalt+")
              .replace(/\s+/g, " / "),
            heading = document.createElement("span"),
            description = document.createElement("span");
          heading.textContent =
            name && shortcut ? `${name} – ${shortcut}` : name;
          // The button already exposes its name and shortcut. Do not repeat
          // either as part of its description in the accessibility tree.
          heading.className = "studio-tool-hint-heading";
          heading.setAttribute("aria-hidden", "true");
          description.className = "studio-tool-hint-description";
          description.textContent = label;
          tooltip.replaceChildren(heading, description);
        } else tooltip.textContent = label;
        tooltip.toggleAttribute("data-tool-hint", !!hint);
        tooltip.style.left = "0px";
        tooltip.style.top = "0px";
        tooltip.hidden = false;
        if (origin === "touch" && touchPress?.button === button)
          touchPress.shown = true;
        const rect = button.getBoundingClientRect(),
          // A translated command bar is the containing block for this fixed
          // tooltip. Measure its origin instead of assuming the viewport.
          box = tooltip.getBoundingClientRect();
        let top = button.closest("header")
          ? rect.bottom + 4
          : rect.top - box.height - 4;
        if (top < 8) top = rect.bottom + 4;
        top = Math.max(8, Math.min(innerHeight - box.height - 8, top));
        tooltip.style.left =
          Math.max(
            8,
            Math.min(
              innerWidth - box.width - 8,
              rect.left + (rect.width - box.width) / 2,
            ),
          ) -
          box.left +
          "px";
        tooltip.style.top = top - box.top + "px";
        const ids = (button.getAttribute("aria-describedby") || "")
          .split(/\s+/)
          .filter(Boolean);
        button.setAttribute("aria-describedby", [...ids, tooltip.id].join(" "));
      },
      origin === "focus"
        ? hint
          ? focusDelay
          : 0
        : Math.max(
            500,
            Math.min(2000, Number(button.dataset.tooltipDelay) || 500),
          ),
    );
  }
  function cancelTouchPress() {
    if (!touchPress) return;
    touchPress = null;
    if (trigger === "touch") hideTooltip();
  }
  document.addEventListener(
    "pointerdown",
    (event) => {
      hideTooltip();
      touchPress = suppressTouchClick = null;
      const button = event.target.closest?.("button");
      if (button && event.button === 0) ripple(button, event);
      if (
        event.pointerType !== "touch" ||
        !event.isPrimary ||
        !button?.dataset.toolHint ||
        unavailable(button)
      )
        return;
      touchPress = {
        button,
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        shown: false,
      };
      scheduleTooltip(button, "touch");
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (event) => {
      if (touchPress?.id !== event.pointerId) return;
      if (
        Math.hypot(event.clientX - touchPress.x, event.clientY - touchPress.y) >
        10
      )
        cancelTouchPress();
    },
    { passive: true },
  );
  document.addEventListener("pointercancel", cancelTouchPress);
  document.addEventListener(
    "pointerup",
    (event) => {
      if (touchPress?.id !== event.pointerId) return;
      const { button, shown } = touchPress;
      touchPress = null;
      if (!shown) {
        if (trigger === "touch") hideTooltip();
        return;
      }
      // A held hint must not activate its tool when the finger is released.
      // A subsequent deliberate tap starts at pointerdown and works normally.
      suppressTouchClick = button;
      hideTimer = setTimeout(hideTooltip, 4000);
    },
    { passive: true },
  );
  document.addEventListener(
    "click",
    (event) => {
      if (
        !suppressTouchClick ||
        !event.detail ||
        !suppressTouchClick.contains(event.target)
      )
        return;
      suppressTouchClick = null;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  document.addEventListener("contextmenu", (event) => {
    if (
      touchPress?.button.contains(event.target) ||
      suppressTouchClick?.contains(event.target)
    )
      event.preventDefault();
  });
  document.addEventListener(
    "keydown",
    (event) => {
      if (dismissToolHint(event)) return;
      hideTooltip();
      const button = event.target.closest?.("button");
      if (button && !event.repeat && ["Enter", " "].includes(event.key))
        ripple(button, event);
    },
    true,
  );
  const triggerSelector = "button,a.icon-button";
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    if (tooltip?.contains(event.target)) {
      clearTimeout(hideTimer);
      return;
    }
    const button = event.target.closest?.(triggerSelector);
    if (button?.contains(event.relatedTarget)) return;
    if (!button && (trigger === "focus" || hideTimer)) return;
    scheduleTooltip(button, "hover");
  });
  document.addEventListener("pointerout", (event) => {
    if (!target || trigger === "focus") return;
    const leavingTrigger = target.contains(event.target),
      leavingTooltip = tooltip?.contains(event.target);
    if (
      (!leavingTrigger && !leavingTooltip) ||
      target.contains(event.relatedTarget) ||
      tooltip?.contains(event.relatedTarget)
    )
      return;
    if (!tooltip || tooltip.hidden) {
      hideTooltip();
      return;
    }
    // Allow crossing the small gap from the button to its plain hint.
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTooltip, target.dataset.toolHint ? 350 : 1500);
  });
  document.addEventListener("focusin", (event) => {
    const button = event.target.closest?.(triggerSelector);
    if (button?.dataset.toolHint && !button.matches(":focus-visible")) return;
    scheduleTooltip(button, "focus");
  });
  document.addEventListener("focusout", (event) => {
    if (target?.contains(event.target)) hideTooltip();
  });
  document.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);
  window.addEventListener("blur", hideTooltip);
  document.addEventListener("mkw-ui-theme-change", hideTooltip);
  queueMicrotask(() => explain(document));

  const loadingStates = new WeakMap();
  function loading(target) {
    const el =
      typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return () => {};
    let state = loadingStates.get(el);
    if (!state) {
      state = { count: 0, busy: el.getAttribute("aria-busy") };
      loadingStates.set(el, state);
    }
    state.count++;
    el.classList.add("studio-loading");
    el.setAttribute("aria-busy", "true");
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      if (--state.count) return;
      el.classList.remove("studio-loading");
      if (state.busy === null) el.removeAttribute("aria-busy");
      else el.setAttribute("aria-busy", state.busy);
      loadingStates.delete(el);
    };
  }
  function progress(target, value, max = 1) {
    const el =
      typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return;
    el.max = max > 0 ? max : 1;
    el.value = Math.max(0, Math.min(value, el.max));
    const surface = el.closest(".studio-progress");
    if (surface) {
      const ratio = el.value / el.max;
      surface.style.setProperty("--studio-progress", ratio * 100 + "%");
      surface.classList.toggle("is-complete", ratio === 1);
    }
  }
  const rangeSelector = 'input[type="range"]:not(#paintAlphaSlider)';
  function syncRanges(root) {
    const ranges = root.matches?.(rangeSelector)
      ? [root]
      : root.querySelectorAll?.(rangeSelector) || [];
    for (const input of ranges) {
      const min = input.min === "" ? 0 : Number(input.min),
        max = input.max === "" ? 100 : Number(input.max),
        percent =
          max > min
            ? Math.max(
                0,
                Math.min(
                  100,
                  ((Number(input.value) - min) * 100) / (max - min),
                ),
              )
            : 0;
      if (input.style.getPropertyValue("--range-percent") !== percent + "%")
        input.style.setProperty("--range-percent", percent + "%");
    }
  }
  for (const name of ["input", "change", "focusin", "pointerover"])
    document.addEventListener(name, (event) => {
      if (event.target.matches?.(rangeSelector)) syncRanges(event.target);
    });
  document.addEventListener("click", (event) => {
    const root = event.target.closest?.(
      "dialog,#toolsSidebar,#carouselSidebar,[popover]",
    );
    if (root) queueMicrotask(() => syncRanges(root));
  });
  document.addEventListener(
    "toggle",
    (event) => syncRanges(event.target),
    true,
  );
  reduced.addEventListener("change", () => {
    if (reduced.matches)
      document.querySelectorAll("mkw-state-wave").forEach((wave) => {
        for (const animation of wave.getAnimations()) animation.cancel();
      });
  });
  // Observe fixed inspectors only, never artwork or per-frame path overlays.
  const onInserted = (records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node.nodeType === 1) syncRanges(node);
    },
    designerObserver = new MutationObserver(onInserted);
  function designer(root) {
    designerObserver.disconnect();
    if (!root) return;
    syncRanges(root);
    designerObserver.observe(root, { childList: true, subtree: true });
  }
  queueMicrotask(() => {
    const observer = new MutationObserver(onInserted);
    for (const root of document.querySelectorAll(
      "#toolsSidebar,#settingsDialog,#projectSetup,#exportDialog,#saveDialog",
    )) {
      syncRanges(root);
      observer.observe(root, { childList: true, subtree: true });
    }
  });
  for (const name of ["input", "change"])
    document.addEventListener(name, (event) => {
      if (
        !event.target.matches?.(
          'input[type="number"],input[data-arithmetic],select',
        )
      )
        return;
      const root = event.target.closest?.(
        "dialog,#toolsSidebar,#carouselSidebar,[popover]",
      );
      if (root) syncRanges(root);
    });
  return Object.freeze({
    designer,
    loading,
    progress,
    explain,
    dismissToolHint,
  });
})();
