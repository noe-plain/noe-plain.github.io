"use strict";
const MKWDateFields = (() => {
  const monthTitle = new Intl.DateTimeFormat("de-CH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const dayTitle = new Intl.DateTimeFormat("de-CH", {
    dateStyle: "full",
    timeZone: "UTC",
  });
  const first = Date.UTC(2000, 0, 1);
  const last = Date.UTC(2099, 11, 31);
  const day = 86400000;
  const dialogCalendars = new WeakMap();
  const mondayOffset = (time) => (new Date(time).getUTCDay() + 6) % 7;
  function monthStep(time, amount) {
    const date = new Date(time);
    const y = date.getUTCFullYear(),
      m = date.getUTCMonth() + amount;
    const maximum = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Date.UTC(y, m, Math.min(date.getUTCDate(), maximum));
  }
  function committedDate(value) {
    try {
      const { year, month, day } = MKW.dateParts(value);
      return Date.UTC(year, month - 1, day);
    } catch {
      return null;
    }
  }
  function dockCalendar(field) {
    const label = field.closest("label");
    if (!label) return;
    const dock = document.createElement("div");
    dock.className = "studio-calendar-dock";
    if (field.id === "date") dock.classList.add("export-naming-date");
    label.before(dock);
    dock.append(label);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "icon-button studio-calendar-toggle";
    toggle.setAttribute("aria-label", "Kalender öffnen");
    toggle.setAttribute("aria-expanded", "false");
    toggle.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7.5 3.5v4m9-4v4m-13 2.5h17m-13 4h2m3 0h2m3 0h0m-10 3h2m3 0h2"/></svg>';
    const panel = document.createElement("section");
    panel.id = field.id + "Calendar";
    panel.className = "studio-calendar-panel";
    panel.hidden = true;
    toggle.setAttribute("aria-controls", panel.id);
    const heading = panel.id + "Month";
    panel.setAttribute("aria-label", "Konzertdatum im Kalender wählen");
    panel.innerHTML = `
      <div class="studio-calendar-header">
        <button type="button" class="icon-button" aria-label="Vorheriger Monat"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 7-5 5 5 5"/></svg></button>
        <strong id="${heading}" aria-live="polite"></strong>
        <button type="button" class="icon-button" aria-label="Nächster Monat"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 7 5 5-5 5"/></svg></button>
      </div>
      <table class="studio-calendar-grid" role="grid" aria-labelledby="${heading}">
        <thead><tr>${["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"].map((name) => `<th scope="col" abbr="${name}">${name.slice(0, 2)}</th>`).join("")}</tr></thead>
        <tbody></tbody>
      </table>
      <div class="studio-calendar-actions">
        <button type="button" data-calendar-clear>Datum entfernen</button>
        <button type="button" data-calendar-cancel>Abbrechen</button>
      </div>`;
    const title = panel.querySelector("strong");
    const body = panel.querySelector("tbody");
    const [prev, next, clear, cancel] = panel.querySelectorAll("button");
    dock.append(toggle, panel);
    let active;
    const today = () => {
      const now = new Date();
      return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    };
    const close = (restore) => {
      panel.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Kalender öffnen");
      if (restore) toggle.focus();
    };
    function update(value) {
      if (field.value !== value) {
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        validate(field);
      }
      close(true);
    }
    function render(focusDay) {
      const selected = committedDate(field.value),
        now = today();
      const current = new Date(active);
      const year = current.getUTCFullYear(),
        month = current.getUTCMonth();
      const start = Date.UTC(year, month, 1);
      const lead = mondayOffset(start);
      const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const label = monthTitle.format(active);
      if (title.textContent !== label) title.textContent = label;
      prev.disabled = start === first;
      next.disabled = year === 2099 && month === 11;
      clear.disabled = !field.value;
      const rows = document.createDocumentFragment();
      for (let row = 0; row < Math.ceil((lead + count) / 7); row++) {
        const week = document.createElement("tr");
        for (let col = 0; col < 7; col++) {
          const cell = document.createElement("td");
          const n = row * 7 + col - lead;
          if (n >= 0 && n < count) {
            const time = start + n * day;
            cell.setAttribute("aria-selected", String(time === selected));
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.day = String(time);
            button.textContent = String(n + 1);
            button.setAttribute("aria-label", dayTitle.format(time));
            if (time === now) button.setAttribute("aria-current", "date");
            button.tabIndex = time === active ? 0 : -1;
            cell.append(button);
          }
          week.append(cell);
        }
        rows.append(week);
      }
      body.replaceChildren(rows);
      if (focusDay) body.querySelector('[tabindex="0"]')?.focus();
    }
    const move = (time, focusDay = true) => {
      active = Math.min(last, Math.max(first, time));
      render(focusDay);
    };
    prev.addEventListener("click", () => {
      move(monthStep(active, -1), false);
      if (prev.disabled) next.focus();
    });
    next.addEventListener("click", () => {
      move(monthStep(active, 1), false);
      if (next.disabled) prev.focus();
    });
    clear.addEventListener("click", () => update(""));
    cancel.addEventListener("click", () => close(true));
    toggle.addEventListener("click", () => {
      if (field.disabled || field.readOnly) return;
      if (!panel.hidden) return close(true);
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Kalender schliessen");
      move(committedDate(field.value) ?? today(), false);
      body.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
      // Reveal the month controls as well as the focused date in short dialogs.
      panel.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    body.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-day]");
      if (!button) return;
      const date = new Date(+button.dataset.day);
      update(
        `${String(date.getUTCDate()).padStart(2, "0")}.${String(date.getUTCMonth() + 1).padStart(2, "0")}.${date.getUTCFullYear()}`,
      );
    });
    dock.addEventListener("keydown", (event) => {
      if (panel.hidden || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      }
      if (!event.target.matches("button[data-day]")) return;
      const step = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -7,
        ArrowDown: 7,
        Home: -mondayOffset(active),
        End: 6 - mondayOffset(active),
      }[event.key];
      const months = event.shiftKey ? 12 : 1;
      const target =
        step !== undefined
          ? active + step * day
          : event.key === "PageUp"
            ? monthStep(active, -months)
            : event.key === "PageDown"
              ? monthStep(active, months)
              : null;
      if (target !== null) {
        event.preventDefault();
        event.stopPropagation();
        move(target);
      }
    });
    const dialog = field.closest("dialog");
    if (dialog && !dialogCalendars.has(dialog)) {
      dialog.addEventListener("close", () => dialogCalendars.get(dialog)?.());
    }
    if (dialog) dialogCalendars.set(dialog, () => close(false));
    const sync = () => {
      toggle.disabled = field.disabled || field.readOnly;
      if (toggle.disabled && !panel.hidden) close(false);
    };
    // Observe the field only: export recreates the date controls on each open.
    new MutationObserver(sync).observe(field, {
      attributes: true,
      attributeFilter: ["disabled", "readonly"],
    });
    sync();
  }
  function attach(field) {
    field.maxLength = 48;
    field.autocomplete = "off";
    field.spellcheck = false;
    field.setAttribute("aria-label", "Konzertdatum");
    const hint = document.createElement("small");
    hint.id = field.id + "Formats";
    hint.className = "studio-date-hint";
    hint.textContent = "Freiwillig · z. B. 151126, 15.11.2026 oder 2026-11-15.";
    field.after(hint);
    const ids = new Set(
      (field.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter(Boolean),
    );
    ids.add(hint.id);
    field.setAttribute("aria-describedby", [...ids].join(" "));
    field.addEventListener("blur", () => validate(field));
    dockCalendar(field);
  }
  function message(value) {
    if (!String(value || "").trim()) return "";
    try {
      MKW.dateName(value);
      return "";
    } catch (error) {
      return error.message;
    }
  }
  function validate(field) {
    let error = message(field.value);
    if (error && field.id === "saveDate")
      error +=
        " Die MKW-Sicherung bleibt möglich; der Dateiname enthält vorerst kein Datum.";
    return MKWFields.error(field, error);
  }
  return { attach, message, validate };
})();
