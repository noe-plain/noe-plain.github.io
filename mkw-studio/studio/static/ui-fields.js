"use strict";
/* Native fields keep their values and handlers; feedback belongs to the UI only. */
const MKWFields = (() => {
  const scope =
      "dialog,#toolsSidebar,#carouselProperties,.image-info-card,#studioPaintPicker,#carouselEffectEditor,#carouselZoom",
    selector =
      'input:not([type]),input[type="text"],input[type="number"],input[type="search"],input[type="email"],input[type="url"],textarea,select',
    states = new WeakMap();
  let nextId = 0,
    pendingFocus = false,
    pointerActive = false,
    blurredField = null;
  function eligible(field) {
    return (
      field?.matches?.(selector) &&
      field.closest(scope) &&
      !field.closest(
        ".carousel-layer-name,.layer-name-editor,[data-canvas-text]",
      )
    );
  }
  function describe(field, id, add) {
    const ids = new Set(
      (field.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter(Boolean),
    );
    add ? ids.add(id) : ids.delete(id);
    if (ids.size) {
      const value = [...ids].join(" ");
      if (field.getAttribute("aria-describedby") !== value)
        field.setAttribute("aria-describedby", value);
    } else field.removeAttribute("aria-describedby");
  }
  function clear(field) {
    const state = states.get(field);
    if (!state) return;
    describe(field, state.host.id, false);
    if (
      state.captionId &&
      field.getAttribute("aria-labelledby") === state.captionId
    )
      field.removeAttribute("aria-labelledby");
    field.removeAttribute("data-field-error");
    if (state.previous === null) field.removeAttribute("aria-invalid");
    else field.setAttribute("aria-invalid", state.previous);
    states.delete(field);
    if (state.own) {
      state.host.remove();
      field.dispatchEvent(
        new CustomEvent("mkw-field-feedback", { bubbles: true }),
      );
    }
  }
  function error(field, text, host, native = false) {
    if (!field) return false;
    if (!text) {
      clear(field);
      return true;
    }
    let state = states.get(field);
    const previousText = state?.host.textContent;
    if (state && host && state.host !== host) {
      clear(field);
      state = null;
    }
    if (!state) {
      const own = !host;
      let captionId;
      if (!host) {
        host = document.createElement("span");
        host.className = "studio-field-feedback";
        host.setAttribute("role", "status");
        const label = field.closest("label");
        if (label) {
          // Keeping visual feedback inside the grid's label is useful for
          // layout, but the error belongs to the description, not the name.
          const caption = label.querySelector(
            ":scope > .studio-floating-caption",
          );
          if (
            caption &&
            !field.hasAttribute("aria-label") &&
            !field.hasAttribute("aria-labelledby")
          ) {
            caption.id ||= "studioFieldCaption" + ++nextId;
            captionId = caption.id;
            field.setAttribute("aria-labelledby", captionId);
          }
          label.append(host);
        } else field.after(host);
      }
      if (!host.id) host.id = "studioFieldFeedback" + ++nextId;
      state = {
        host,
        own,
        captionId,
        previous: field.getAttribute("aria-invalid"),
        native,
      };
      states.set(field, state);
    }
    state.native = native;
    if (state.host.textContent !== text) state.host.textContent = text;
    field.setAttribute("data-field-error", "true");
    field.setAttribute("aria-invalid", "true");
    describe(field, state.host.id, true);
    if (state.own && previousText !== text)
      field.dispatchEvent(
        new CustomEvent("mkw-field-feedback", { bubbles: true }),
      );
    return false;
  }
  // Only opted-in numeric fields accept expressions. A native number probe
  // preserves their existing bounds, required state and fractional steps.
  const arithmeticAttributes =
    'type="text" data-arithmetic title="Rechnen: +, −, ×, ÷ (z. B. 1200 ÷ 3)"';
  const numericProbe = document.createElement("input");
  numericProbe.type = "number";
  const plainNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  function number(field) {
    if (!field.matches("[data-arithmetic]")) return field.valueAsNumber;
    const raw = field.value.trim();
    const value = plainNumber.test(raw)
      ? +raw
      : MKWNumericExpression.parse(raw);
    return typeof value === "number" &&
      Math.abs(value) <= Number.MAX_SAFE_INTEGER
      ? value
      : NaN;
  }
  function numberValidity(field, required = false) {
    if (!field.matches("[data-arithmetic]")) return field.validity;
    for (const key of ["min", "max", "step"]) numericProbe[key] = field[key];
    numericProbe.required = required || field.required;
    const value = number(field);
    numericProbe.value = Number.isFinite(value) ? String(value) : "";
    return numericProbe.validity;
  }
  function numberIsValid(field) {
    return (
      numberValidity(field).valid &&
      (!field.matches("[data-arithmetic]") || Number.isFinite(number(field)))
    );
  }
  function calculating(field) {
    return (
      field.matches("[data-arithmetic]") &&
      field.value.trim() &&
      !plainNumber.test(field.value.trim())
    );
  }
  function message(field, required = false) {
    const v = numberValidity(field, required);
    if ((required || field.required) && !field.value.trim())
      return "Bitte einen Wert eingeben.";
    if (calculating(field) && !Number.isFinite(number(field)))
      return "Bitte eine gültige Rechnung eingeben, z. B. 1200 / 3.";
    if (v.badInput) return "Bitte eine gültige Zahl eingeben.";
    if (v.rangeUnderflow || v.rangeOverflow) {
      if (field.min !== "" && field.max !== "")
        return `Bitte einen Wert zwischen ${field.min} und ${field.max} eingeben.`;
      return v.rangeUnderflow
        ? `Mindestens ${field.min} eingeben.`
        : `Höchstens ${field.max} eingeben.`;
    }
    if (v.stepMismatch && field.hasAttribute("step"))
      return field.step === "1"
        ? "Bitte eine ganze Zahl eingeben."
        : `Bitte Schritte von ${field.step} verwenden.`;
    if (v.typeMismatch)
      return field.type === "email"
        ? "Bitte eine gültige E-Mail-Adresse eingeben."
        : "Bitte eine vollständige Adresse eingeben.";
    if (v.tooLong) return `Höchstens ${field.maxLength} Zeichen verwenden.`;
    if (v.patternMismatch)
      return field.title || "Bitte das angegebene Format verwenden.";
    if (v.customError) return field.validationMessage;
    return "";
  }
  function validate(field, required = false) {
    const text = message(field, required);
    if (text) {
      error(field, text, null, true);
      states.get(field).required = required;
      return false;
    }
    clear(field);
    return true;
  }
  function group(fields, text, host) {
    if (host.textContent !== text) host.textContent = text;
    for (const field of fields) text ? error(field, text, host) : clear(field);
    return !text;
  }
  function reset(root) {
    for (const field of root.querySelectorAll("[data-field-error]"))
      clear(field);
  }
  function refresh(root) {
    if (!root) return;
    for (const field of root.querySelectorAll("[data-field-error]")) {
      const state = states.get(field);
      if (state?.native && !message(field, state.required)) clear(field);
    }
  }
  function notice(host, text, failed = false) {
    host.classList.toggle("is-error", failed);
    host.setAttribute("role", failed ? "alert" : "status");
    host.textContent = text;
  }
  function validateBlur(field) {
    if (deferredFloating.delete(field))
      queueMicrotask(() => floatControl(field));
    if (field?.isConnected && eligible(field) && !states.has(field))
      validate(field);
  }
  document.addEventListener(
    "pointerdown",
    () => {
      pointerActive = true;
    },
    true,
  );
  const finishPointer = () => {
    pointerActive = false;
    const field = blurredField;
    blurredField = null;
    // Wait until the original click has run before adding supporting text.
    if (field) setTimeout(() => validateBlur(field), 0);
  };
  document.addEventListener("pointerup", finishPointer, true);
  document.addEventListener("pointercancel", finishPointer, true);
  window.addEventListener("blur", finishPointer);
  document.addEventListener("focusout", (event) => {
    if (pointerActive) blurredField = event.target;
    else validateBlur(event.target);
  });
  document.addEventListener("input", (event) => {
    const state = states.get(event.target);
    if (state?.native) validate(event.target, state.required);
  });
  const arithmeticStart = new WeakMap();
  const calculatingCommit = new WeakSet();
  function arithmeticDraft(field) {
    return document.activeElement === field && !calculatingCommit.has(field);
  }
  document.addEventListener("focusin", (event) => {
    const field = event.target;
    if (
      field.matches("[data-arithmetic]") &&
      (!arithmeticStart.has(field) || !states.has(field))
    )
      arithmeticStart.set(field, field.value);
  });
  function commitCalculation(field) {
    if (!eligible(field) || !field.matches("[data-arithmetic]")) return false;
    const live = field.hasAttribute("data-arithmetic-live"),
      initial = arithmeticStart.get(field);
    if (!calculating(field) && !(live && initial !== field.value)) return false;
    if (validate(field, true)) {
      field.value = String(number(field));
      calculatingCommit.add(field);
      try {
        field.dispatchEvent(new Event("input", { bubbles: true }));
        if (!states.has(field)) arithmeticStart.set(field, field.value);
      } finally {
        calculatingCommit.delete(field);
      }
    }
    return true;
  }
  document.addEventListener(
    "change",
    (event) => {
      commitCalculation(event.target);
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing) return;
      const field = event.target;
      if (event.key === "Enter" && commitCalculation(field)) {
        event.preventDefault();
      } else if (event.key === "Escape" && arithmeticStart.has(field)) {
        const initial = arithmeticStart.get(field);
        // A group error can describe an untouched field. Escape must still
        // reach its dialog when this field has no draft to cancel.
        if (field.value === initial) return;
        field.value = initial;
        clear(field);
        event.preventDefault();
        event.stopPropagation();
        field.dispatchEvent(new Event("mkw-arithmetic-cancel"));
        if (!field.hasAttribute("data-arithmetic-live"))
          field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },
    true,
  );
  document.addEventListener(
    "invalid",
    (event) => {
      if (!eligible(event.target)) return;
      event.preventDefault();
      validate(event.target);
      if (!pendingFocus) {
        pendingFocus = true;
        const field = event.target;
        setTimeout(() => {
          pendingFocus = false;
          if (
            field.isConnected &&
            !field.disabled &&
            field.getClientRects().length &&
            states.has(field)
          )
            field.focus({ preventScroll: false });
        }, 0);
      }
    },
    true,
  );
  document.addEventListener(
    "close",
    (event) => {
      if (event.target.matches?.("dialog")) reset(event.target);
    },
    true,
  );
  // Keep the same native control and its listeners, constraints and label. The
  // browser owns focus and the populated state (including autofill and .value).
  const floatingSelector =
    'input:not([type]),input:is([type="text"],[type="number"],[type="search"],[type="date"],[type="datetime-local"],[type="email"],[type="url"],[type="tel"],[type="password"]),textarea,select';
  const floatingExclusions =
    ".carousel-layer-name,.layer-name-editor,[data-canvas-text],.inline-text-editor,[data-no-floating-label]";
  const floatingRegions = scope + ",[popover],.carousel-view-actions";
  const artworkOnly =
    "#carouselCanvas,#carouselGuides,#carouselSnapOverlay,#carouselSelectionOverlay";
  const prepared = new WeakSet(),
    deferredFloating = new WeakSet();
  const floatControl = (field) => {
    if (
      !field.isConnected ||
      prepared.has(field) ||
      field.closest(".studio-zoom-value") ||
      field.closest(floatingExclusions) ||
      field.matches("[hidden], select[multiple], select[size]:not([size='1'])")
    )
      return;
    let caption, host;
    const label = field.labels?.[0],
      wrapped = label?.contains(field);
    // Reparenting a focused input would blur it and could commit a draft.
    // For these fields, let the original interaction finish before enhancing.
    if (!wrapped && field === document.activeElement) {
      deferredFloating.add(field);
      return;
    }
    if (wrapped) {
      if (label.querySelectorAll("input,textarea,select").length !== 1) return;
      host = label;
      // Preserve the position of the caption for code that updates firstChild.
      caption = [...label.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      if (caption) {
        const span = document.createElement("span");
        span.textContent = caption.textContent.trim();
        caption.replaceWith(span);
        caption = span;
      } else
        caption = [...label.children].find(
          (child) =>
            child.matches("span:not(.studio-field-feedback)") &&
            !child.contains(field) &&
            child.textContent.trim(),
        );
      if (!caption) return;
    } else if (label && label.nextElementSibling === field) {
      host = document.createElement("span");
      label.before(host);
      host.append(label, field);
      caption = label;
      caption.classList.remove("sr-only", "visually-hidden");
    } else if (!label && field.getAttribute("aria-label")?.trim()) {
      // A short caption for fields previously named only through ARIA.
      // Keep the full existing accessible name, including context or units.
      const id = field.id || `studioFloatingControl${++nextId}`;
      field.id ||= id;
      host = document.createElement("span");
      field.before(host);
      caption = document.createElement("label");
      caption.htmlFor = id;
      caption.textContent = field.getAttribute("aria-label");
      host.append(caption, field);
    } else return;
    prepared.add(field);
    host.classList.add("studio-floating-field");
    // Compact grid cells in the properties sidebar cannot fit long captions
    // above their value on a single line. Keep the same native label in flow.
    if (
      field.closest("#carouselProperties,#stepPanel") &&
      caption.textContent.trim().length > 26
    )
      host.classList.add("inspector-flow-caption");
    caption.classList.add("studio-floating-caption");
    field.classList.add("studio-floating-control");
    if (
      (field.matches("textarea") ||
        (field.matches("input") &&
          !field.matches('input:is([type="date"],[type="datetime-local"])'))) &&
      !field.getAttribute("placeholder")?.trim()
    )
      field.setAttribute("placeholder", " ");
  };
  const scan = (node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches(floatingSelector)) floatControl(node);
    if (node.childElementCount)
      for (const field of node.querySelectorAll(floatingSelector))
        floatControl(field);
  };
  // Rendered artwork, thumbnails and text layers can add many DOM nodes.
  // Only inspect new controls in form regions; outside them, look for newly
  // mounted dialogs, panels and popovers, not for arbitrary field descendants.
  function scanRegions(root) {
    if (root.matches(floatingRegions)) scan(root);
    else
      for (const region of root.querySelectorAll(floatingRegions)) scan(region);
  }
  scanRegions(document.body);
  new MutationObserver((records) => {
    for (const { target, addedNodes } of records) {
      if (!addedNodes.length) continue;
      const inForm = target.closest?.(floatingRegions);
      if (!inForm && target.closest?.(artworkOnly)) continue;
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE || !node.isConnected) continue;
        if (inForm) scan(node);
        else if (node.matches(floatingRegions) || node.childElementCount)
          scanRegions(node);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  function floating(label, value, attributes = "") {
    const escape = (value) =>
      String(value).replace(
        /[&<>"']/g,
        (char) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[char],
      );
    return `<label class="studio-floating-field"><textarea class="studio-floating-control" placeholder=" " rows="1" ${attributes}>${escape(value)}</textarea><span class="studio-floating-caption">${escape(label)}</span></label>`;
  }
  return Object.freeze({
    floating,
    number,
    numberIsValid,
    calculating,
    arithmeticAttributes,
    arithmeticDraft,
    error,
    clear,
    validate,
    group,
    reset,
    refresh,
    notice,
  });
})();
