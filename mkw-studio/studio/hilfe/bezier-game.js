(function (root) {
  "use strict";
  const lessonIconSprite = "../static/icons/material-symbols.svg?v=24ae3f1d4b14";
  const geometryField =
    'type="text" data-geometry aria-describedby="bezierGeometryHint"';
  function mount(host) {
    const M = root.MKWBezierLessonModel,
      Path = root.MKWPath;
    let state = M.create(),
      drag = null,
      frame = 0,
      advanceTimer = 0,
      hints = false;
    host.innerHTML = `
<div class="bezier-heading">
  <label>Übung<select data-lesson></select></label>
  <fieldset class="bezier-tool-picker"><legend>Werkzeug</legend><div class="bezier-tool-pill">${[
    ["select", "arrow_selector_tool", "Auswählen · V"],
    ["draw", "polyline", "Pfad zeichnen · P"],
    ["edit", "gesture", "Kurven bearbeiten · C"],
  ]
    .map(
      ([value, icon, title]) =>
        `<label class="bezier-tool" title="${title}"><input type="radio" name="bezier-tool" value="${value}" data-tool-choice aria-label="${title}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use width="24" height="24" href="${lessonIconSprite}#${icon}"></use></svg></label>`,
    )
    .join("")}</div></fieldset>
</div>
<p data-goal id="bezierTask"></p>
<p class="bezier-legend">Zeichne entlang der gestrichelten Linie im getönten Bereich.</p>
<svg
  class="bezier-stage"
  viewBox="0 -70 600 560"
  role="group"
  aria-label="Zeichenübung. Tab führt zu Punkten und Griffen; Pfeiltasten verschieben sie."
  tabindex="0"
  aria-describedby="bezierTask"
>
  <g data-corridor aria-hidden="true"></g>
  <g data-target aria-hidden="true"></g>
  <g data-lines aria-hidden="true"></g>
  <g data-comb aria-hidden="true"></g><g data-nodes></g>
</svg>
<details class="wiki-reference bezier-numbers">
  <summary>Punkte und Griffe ohne Ziehen bearbeiten</summary>
  <p id="bezierGeometryHint">Ganze Pixelwerte oder Rechnungen eingeben, z. B. 100 + 25. Enter übernimmt den Wert.</p>
  <label
    >Ausgewählter Punkt<select data-point>
      <option value="">Noch kein Punkt</option>
    </select></label
  >
  <div class="bezier-point-fields">
    <label
      >X<input ${geometryField} data-value="x" min="0" max="600" step="1" /></label
    ><label
      >Y<input ${geometryField} data-value="y" min="0" max="360" step="1" /></label
    ><label
      >Punktart<select data-kind>
        <option value="corner">Ecke</option>
        <option value="curve">Kurve</option>
      </select></label
    >
  </div>
  <div class="bezier-point-fields" data-handle-fields>
    <label
      >Eingang X<input
        ${geometryField}
        data-value="in.x"
        min="-1200"
        max="1800"
        step="1" /></label
    ><label
      >Eingang Y<input
        ${geometryField}
        data-value="in.y"
        min="-1200"
        max="1800"
        step="1" /></label
    ><label
      >Ausgang X<input
        ${geometryField}
        data-value="out.x"
        min="-1200"
        max="1800"
        step="1" /></label
    ><label
      >Ausgang Y<input
        ${geometryField}
        data-value="out.y"
        min="-1200"
        max="1800"
        step="1"
    /></label>
  </div>
  <div class="bezier-controls">
    <label
      >Griffe<select data-link>
        <option value="mirror">Spiegelsymmetrisch</option>
        <option value="direction">Richtung verbunden</option>
        <option value="free">Frei</option>
      </select></label
    ><label><input type="checkbox" data-snap />45° einrasten</label>
  </div>
  <form data-add class="bezier-controls" novalidate>
    <label
      >Neuer Punkt X<input
        name="x"
        ${geometryField}
        value="100"
        min="0"
        max="600"
        required /></label
    ><label
      >Neuer Punkt Y<input
        name="y"
        ${geometryField}
        value="90"
        min="0"
        max="360"
        required /></label
    >
    <p>Enter setzt den Punkt. Auf der Fläche beendet Enter die offene Linie.</p>
  </form>
</details>
<div class="bezier-controls bezier-view-options" role="group" aria-label="Ansicht">
  <label><input type="checkbox" data-hints />Zielpunkte</label><label><input type="checkbox" data-energy />Kurvenenergie</label><span data-count></span>
</div>
<details class="wiki-reference bezier-help">
  <summary>Zeichnen &amp; Tastenkürzel</summary>
  <p data-tip></p>
  <p>Gestrichelt ist die Zielkontur, durchgezogen deine Linie. Ausserhalb liegende Zeichenschritte werden beim Loslassen zurückgenommen. Deine bisherigen Punkte bleiben erhalten; Griffe dürfen ausserhalb liegen.</p>
  <p>Offene Enden anklicken: fortsetzen oder verbinden. Den ersten Punkt anklicken: schliessen. Escape bricht den Entwurf ab. Cmd/Ctrl + Shift + Z stellt einen zurückgenommenen Schritt wieder her.</p>
</details>
<p class="bezier-key-hint"><kbd>P</kbd> Pfad · <kbd>C</kbd> Kurven · <kbd>Enter</kbd> Linie beenden · <kbd>Cmd/Ctrl + Z</kbd> zurück</p>
<p class="bezier-feedback" role="status" aria-live="polite" data-feedback>
  Setze den ersten Punkt auf die gestrichelte Linie.
</p>
`;
    const $ = (selector) => host.querySelector(selector),
      svg = $(".bezier-stage"),
      feedback = $("[data-feedback]");
    const icon = (name) =>
        `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use width="24" height="24" href="${lessonIconSprite}#${name}"></use></svg>`,
      exercise = document.createElement("div");
    exercise.className = "bezier-frame";
    exercise.innerHTML = `<div class="bezier-frame-heading"><div><span data-progress></span><h3 data-title></h3></div><button type="button" data-info-toggle aria-label="Übungshilfen" aria-controls="bezierInfo" aria-expanded="false" title="Übungshilfen">${icon("info")}</button></div><div class="bezier-board"><button type="button" data-previous aria-label="Vorherige Aufgabe" title="Vorherige Aufgabe">${icon("chevron_left")}</button><button type="button" data-next aria-label="Nächste Aufgabe / überspringen" title="Nächste Aufgabe / überspringen">${icon("chevron_right")}</button></div><div class="bezier-frame-footer"></div><aside id="bezierInfo" class="bezier-info" aria-label="Übungshilfen" tabindex="-1" hidden></aside>`;
    host.append(exercise);
    const info = exercise.querySelector(".bezier-info"),
      infoToggle = exercise.querySelector("[data-info-toggle]"),
      tools = $(".bezier-tool-picker");
    exercise.querySelector(".bezier-board").append(svg);
    exercise.querySelector(".bezier-frame-footer").append(tools, feedback);
    info.append(
      $("[data-lesson]").closest("label"),
      $("[data-goal]"),
      $(".bezier-view-options"),
      $(".bezier-help"),
      $(".bezier-numbers"),
    );
    $(".bezier-help").append($(".bezier-legend"), $(".bezier-key-hint"));
    $(".bezier-heading").remove();
    function showInfo(open, returnFocus = false) {
      info.hidden = !open;
      infoToggle.setAttribute("aria-expanded", String(open));
      if (open) info.focus({ preventScroll: true });
      else if (returnFocus) infoToggle.focus({ preventScroll: true });
    }
    infoToggle.onclick = () => showInfo(info.hidden, !info.hidden);
    exercise.querySelector("[data-previous]").onclick = () =>
      switchLesson(state.lesson - 1);
    exercise.querySelector("[data-next]").onclick = () =>
      switchLesson(state.lesson + 1);
    host.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !info.hidden &&
          !info.contains(event.target) &&
          !infoToggle.contains(event.target)
        )
          showInfo(false);
      },
      { capture: true },
    );

    for (const [i, l] of M.lessons.entries())
      $("[data-lesson]").add(new Option(`${i + 1} · ${l.name}`, i));
    function cancelAdvance() {
      clearTimeout(advanceTimer);
      advanceTimer = 0;
    }
    host.addEventListener("pointerdown", cancelAdvance, { capture: true });
    host.addEventListener("input", cancelAdvance);
    function announce(message) {
      cancelAdvance();
      feedback.textContent = message;
      feedback.dataset.result = "";
    }
    function node() {
      const s = state.selected;
      return s ? state.paths[s.path]?.points[s.node] : null;
    }
    const hit = (pi, ni, key = "node") => `${pi}:${ni}:${key}`;
    function renderStage() {
      frame = 0;
      const focus = svg.contains(document.activeElement)
        ? document.activeElement.dataset.hit
        : null;
      const radius = Math.max(14, 22 / (svg.getScreenCTM()?.a || 1));
      $("[data-corridor]").innerHTML = M.lessons[state.lesson].target
        .map(
          (p) =>
            `<path class="bezier-corridor" style="stroke-width:${2 * M.corridorRadius}" d="${M.d(p)}"/>`,
        )
        .join("");
      $("[data-target]").innerHTML = M.lessons[state.lesson].target
        .map(
          (p) =>
            `<path class="bezier-target" d="${M.d(p)}"/>${
              hints
                ? p.points
                    .map(
                      (n, i) =>
                        `${["in", "out"]
                          .filter((k) => n[k])
                          .map(
                            (k) =>
                              `<path class="bezier-target" d="M${n.x} ${n.y}L${n[k].x} ${n[k].y}"/><circle class="bezier-target-node" cx="${n[k].x}" cy="${n[k].y}" r="4"/>`,
                          )
                          .join(
                            "",
                          )}<circle class="bezier-target-node" cx="${n.x}" cy="${n.y}" r="7"/><text x="${n.x + 13}" y="${n.y - 12}">${i + 1}</text>`,
                    )
                    .join("")
                : ""
            }`,
        )
        .join("");
      $("[data-lines]").innerHTML = state.paths
        .map((p) => `<path class="bezier-line" d="${M.d(p)}"/>`)
        .join("");
      let comb = "";
      const selectedPath = state.paths[state.selected?.path];
      if ($("[data-energy]").checked && selectedPath) {
        const points = selectedPath.points,
          segments = points.length - (selectedPath.closed ? 0 : 1),
          samples = [];
        for (let i = 0; i < segments; i++)
          samples.push(
            ...Path.curvatureSamples(
              points[i],
              points[(i + 1) % points.length],
              Math.max(3, Math.min(20, Math.floor(240 / segments))),
            ),
          );
        const peak = Math.max(1e-9, ...samples.map((p) => Math.abs(p.k)));
        for (const p of samples) {
          const length = (42 * p.k) / peak;
          comb += `M${p.x} ${p.y}L${p.x + p.nx * length} ${p.y + p.ny * length}`;
        }
      }
      $("[data-comb]").innerHTML = comb
        ? `<path class="bezier-comb" d="${comb}"/>`
        : "";
      let markup = "";
      const grip = (p, pi, ni, key, selected) =>
        `<g role="button" tabindex="0" data-hit="${hit(pi, ni, key)}" aria-label="${key === "node" ? "Punkt" : key === "in" ? "Eingangsgriff" : "Ausgangsgriff"} ${ni + 1}, Pfad ${pi + 1}; X ${Math.round(p.x)}, Y ${Math.round(p.y)}"><circle class="bezier-hit" cx="${p.x}" cy="${p.y}" r="${radius}"/>${key === "node" ? `<rect class="bezier-node ${selected ? "is-selected" : ""}" x="${p.x - 6}" y="${p.y - 6}" width="12" height="12"/>` : `<circle class="bezier-handle" cx="${p.x}" cy="${p.y}" r="6"/>`}</g>`;
      state.paths.forEach((p, pi) =>
        p.points.forEach((n, ni) => {
          const selected =
            state.selected?.path === pi && state.selected.node === ni;
          if (selected)
            for (const key of ["in", "out"])
              if (n[key]) {
                markup += `<path class="bezier-guide" d="M${n.x} ${n.y}L${n[key].x} ${n[key].y}"/>`;
                markup += grip(n[key], pi, ni, key, false);
              }
          markup += grip(n, pi, ni, "node", selected);
        }),
      );
      $("[data-nodes]").innerHTML = markup;
      if (focus)
        svg
          .querySelector(`[data-hit="${focus}"]`)
          ?.focus({ preventScroll: true });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(renderStage);
    }
    function render(forceValues = false) {
      const lesson = M.lessons[state.lesson],
        n = node(),
        p = state.paths[state.selected?.path];
      $("[data-title]").textContent = lesson.name;
      $("[data-progress]").textContent =
        state.lesson === M.lessons.length - 1
          ? "Freies Üben"
          : `Aufgabe ${state.lesson + 1} von ${M.lessons.length - 1}`;
      $("[data-previous]").disabled = state.lesson === 0;
      $("[data-next]").disabled = state.lesson === M.lessons.length - 1;
      $("[data-goal]").textContent = lesson.goal;
      $("[data-tip]").textContent = lesson.tip;
      $("[data-count]").textContent =
        `${state.paths.reduce((sum, p) => sum + p.points.length, 0)} Punkte · ${lesson.target.reduce((sum, p) => sum + p.points.length, 0) || "keine"} Zielpunkte`;
      for (const input of host.querySelectorAll("[data-tool-choice]"))
        input.checked = input.value === state.tool;
      const options = state.paths
        .flatMap((p, pi) =>
          p.points.map(
            (n, ni) =>
              `<option value="${pi}:${ni}"${state.selected?.path === pi && state.selected.node === ni ? " selected" : ""}>Pfad ${pi + 1} · Punkt ${ni + 1}${ni === 0 ? " · Anfang" : ni === p.points.length - 1 ? " · Ende" : ""}</option>`,
          ),
        )
        .join("");
      const list = $("[data-point]");
      list.innerHTML = options || '<option value="">Noch kein Punkt</option>';
      list.disabled = !options;
      for (const input of host.querySelectorAll("[data-value]")) {
        const [key, axis] = input.dataset.value.split("."),
          value = axis ? n?.[key]?.[axis] : n?.[key];
        input.disabled = value === undefined;
        if (forceValues || document.activeElement !== input) {
          input.value =
            value === undefined ? "" : Math.round(value * 100) / 100;
          input.setCustomValidity("");
          input.removeAttribute("aria-invalid");
        }
      }
      $("[data-kind]").disabled = !n;
      $("[data-kind]").value = n && (n.in || n.out) ? "curve" : "corner";
      $("[data-handle-fields]").hidden = !n || !(n.in || n.out);
      schedule();
    }
    function modifiers(event = {}) {
      const mode = $("[data-link]").value;
      return {
        shiftKey: event.shiftKey || $("[data-snap]").checked,
        ctrlKey: event.ctrlKey || mode === "direction",
        altKey: event.altKey || mode === "free",
      };
    }
    function change(fn, message) {
      const result = M.change(state, fn);
      render(!result.accepted);
      if (!result.accepted) {
        announce(result.message);
        feedback.dataset.result = "rollback";
        return false;
      }
      completeFeedback(
        message ||
          "Punkt gesetzt. Zeichne weiter oder beende die Linie mit Enter.",
      );
      return true;
    }
    function select(pi, ni) {
      state.selected = { path: pi, node: ni };
      render();
    }
    function switchLesson(index) {
      showInfo(false);
      if (drag) cancelDrag();
      state = M.create(index);
      hints = false;
      $("[data-link]").value = "mirror";
      $("[data-snap]").checked = false;
      $("[data-energy]").checked = false;
      $("[data-hints]").checked = false;
      $("[data-lesson]").value = index;
      render();
      svg.focus({ preventScroll: true });
      announce(
        index === M.lessons.length - 1
          ? "Freies Üben."
          : `Aufgabe ${index + 1}: ${M.lessons[index].name}.`,
      );
    }
    $("[data-lesson]").onchange = (e) => switchLesson(+e.target.value);
    $("[data-hints]").onchange = (e) => {
      hints = e.target.checked;
      schedule();
    };
    $("[data-energy]").onchange = () => {
      schedule();
      announce(
        $("[data-energy]").checked
          ? "Kurvenenergie: Die Hilfslinien zeigen die relative Krümmung des gewählten Pfads. Sie verändern die Linie nicht."
          : "Kurvenenergie ausgeblendet.",
      );
    };
    $("[data-point]").onchange = (e) => {
      const [pi, ni] = e.target.value.split(":").map(Number);
      select(pi, ni);
    };
    $("[data-kind]").onchange = (e) =>
      change(() => {
        const n = node();
        if (!n) return;
        if (e.target.value === "corner") {
          delete n.in;
          delete n.out;
        } else {
          n.in = { x: n.x - 65, y: n.y };
          n.out = { x: n.x + 65, y: n.y };
        }
      }, "Punktart geändert.");
    function validateCoordinate(input) {
      const value = root.MKWNumericExpression.parse(input.value);
      const minimum = Number(input.getAttribute("min")),
        maximum = Number(input.getAttribute("max"));
      const valid =
        Number.isInteger(value) && value >= minimum && value <= maximum;
      input.setCustomValidity(
        valid
          ? ""
          : `Bitte eine ganze Zahl von ${minimum} bis ${maximum} eingeben.`,
      );
      if (valid) input.removeAttribute("aria-invalid");
      else input.setAttribute("aria-invalid", "true");
      return valid ? value : null;
    }
    for (const input of host.querySelectorAll("[data-geometry]")) {
      let original = input.value;
      input.addEventListener("focus", () => {
        if (!input.hasAttribute("aria-invalid")) original = input.value;
      });
      input.addEventListener("input", () => input.setCustomValidity(""));
      input.addEventListener("keydown", (e) => {
        if (e.isComposing) return;
        if (
          e.key === "Escape" &&
          (input.value !== original || input.hasAttribute("aria-invalid"))
        ) {
          input.value = original;
          input.setCustomValidity("");
          input.removeAttribute("aria-invalid");
          e.preventDefault();
          e.stopPropagation();
        } else if (e.key === "Enter" && input.hasAttribute("data-value")) {
          e.preventDefault();
          e.stopPropagation();
          commitPoint();
        }
      });
      function commitPoint() {
        if (input.value === original) return;
        const value = validateCoordinate(input);
        if (value === null) return input.reportValidity();
        const [key, axis] = input.dataset.value.split(".");
        const accepted = change(() => {
          const n = node();
          if (!n) return;
          if (!axis)
            M.moveNode(n, key === "x" ? value : n.x, key === "y" ? value : n.y);
          else {
            const position = { ...n[key], [axis]: value };
            Path.linkedHandle(n, key, position, modifiers(), M.copy(n), false);
          }
        }, "Punkt oder Griff geändert.");
        if (accepted) input.value = value;
        original = input.value;
      }
      if (input.hasAttribute("data-value")) input.onchange = commitPoint;
      else
        input.addEventListener("change", () => {
          const value = validateCoordinate(input);
          if (value !== null) {
            input.value = value;
            original = input.value;
          } else input.reportValidity();
        });
    }
    $("[data-add]").onsubmit = (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const x = validateCoordinate(form.elements.x),
        y = validateCoordinate(form.elements.y);
      if (x === null || y === null) {
        (x === null ? form.elements.x : form.elements.y).reportValidity();
        return;
      }
      let ok;
      const accepted = change(() => {
        state.tool = "draw";
        ok = M.add(state, x, y);
      }, null);
      if (!accepted) return;
      announce(
        ok
          ? "Punkt gesetzt. Beende die Linie oder setze weitere Punkte."
          : "Maximal 80 Punkte und acht Pfade pro Übung.",
      );
    };
    $("[data-add]").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }
    });
    function setTool(tool) {
      state.tool = tool;
      render();
      announce(
        tool === "draw"
          ? "Pfadwerkzeug · P"
          : tool === "edit"
            ? "Kurvenbearbeitung · C"
            : "Auswählen · V",
      );
    }
    for (const input of host.querySelectorAll("[data-tool-choice]"))
      input.onchange = (event) => setTool(event.target.value);
    function completeFeedback(message) {
      if (
        state.draft === null &&
        state.paths.length &&
        state.lesson !== M.lessons.length - 1
      ) {
        const result = M.check(state);
        const next = state.lesson + 1,
          hasNextTask = !!M.lessons[next]?.target.length;
        announce(
          result.ok
            ? hasNextTask
              ? "Geschafft! Gleich geht es zur nächsten Aufgabe."
              : "Letzte Aufgabe geschafft. Frei üben findest du unter Info."
            : result.message,
        );
        feedback.dataset.result = result.ok ? "success" : "retry";
        if (result.ok && hasNextTask) {
          const completed = state;
          advanceTimer = setTimeout(() => {
            advanceTimer = 0;
            if (state !== completed || drag || !M.check(state).ok) return;
            const focusOnStage = svg.contains(document.activeElement);
            switchLesson(next);
            if (focusOnStage) svg.focus({ preventScroll: true });
          }, 1200);
        }
      } else announce(message);
    }
    function useEndpoint(pi, ni) {
      const p = state.paths[pi];
      if (state.tool !== "draw" || p.closed) return false;
      if (state.draft === pi && ni === 0 && p.points.length >= 3)
        change(() => M.finish(state, true), "Pfad geschlossen.");
      else if (
        state.draft !== null &&
        state.draft !== pi &&
        [0, p.points.length - 1].includes(ni)
      )
        change(() => M.connect(state, pi, ni), "Linien verbunden.");
      else if (state.draft === null && [0, p.points.length - 1].includes(ni))
        change(
          () => M.resume(state, pi, ni),
          "Offenes Ende gewählt. Zeichne weiter.",
        );
      else return false;
      return true;
    }
    function position(e) {
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
      return {
        x: Math.max(0, Math.min(600, point.x)),
        y: Math.max(0, Math.min(360, point.y)),
      };
    }
    function cancelDrag() {
      if (!drag) return;
      const id = drag.id;
      Object.assign(state, drag.before);
      drag = null;
      if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
      render();
      announce("Ziehen abgebrochen. Der vorherige Stand bleibt erhalten.");
    }
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || drag) return;
      e.preventDefault();
      svg.focus({ preventScroll: true });
      const pt = position(e),
        before = M.snapshot(state);
      let target = e.target.closest("[data-hit]");
      if (target) {
        let nearest = Infinity;
        for (const candidate of svg.querySelectorAll("[data-hit]")) {
          const [pi, ni, key] = candidate.dataset.hit.split(":"),
            n = state.paths[+pi].points[+ni],
            point = key === "node" ? n : n[key],
            distance = (point.x - pt.x) ** 2 + (point.y - pt.y) ** 2;
          if (distance < nearest) {
            nearest = distance;
            target = candidate;
          }
        }
      }
      let kind = "new";
      if (target) {
        const [pi, ni, key] = target.dataset.hit.split(":");
        const p = state.paths[+pi];
        if (key === "node" && useEndpoint(+pi, +ni)) return;
        if (
          e.detail > 1 &&
          state.tool === "draw" &&
          state.draft !== null &&
          state.paths[state.draft].points.length >= 2
        ) {
          change(() => M.finish(state), "Offene Linie beendet.");
          return;
        }
        state.selected = { path: +pi, node: +ni };
        kind = key;
      } else if (state.tool === "draw") {
        if (
          e.detail > 1 &&
          state.draft !== null &&
          state.paths[state.draft].points.length >= 2
        ) {
          change(() => M.finish(state), "Offene Linie beendet.");
          return;
        }
        if (!M.add(state, pt.x, pt.y)) {
          announce("Maximal 80 Punkte und acht Pfade pro Übung.");
          return;
        }
      } else {
        return;
      }
      drag = { id: e.pointerId, before, start: pt, base: M.copy(node()), kind };
      svg.setPointerCapture(e.pointerId);
      render();
    });
    svg.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const pt = position(e),
        n = node();
      if (!n) return;
      if (drag.kind === "node")
        M.moveNode(
          n,
          Math.max(0, Math.min(600, drag.base.x + pt.x - drag.start.x)),
          Math.max(0, Math.min(360, drag.base.y + pt.y - drag.start.y)),
        );
      else if (drag.kind === "new") {
        if (Math.hypot(pt.x - drag.start.x, pt.y - drag.start.y) > 3)
          Path.linkedHandle(n, "out", pt, modifiers(e), drag.base);
      } else
        Path.linkedHandle(n, drag.kind, pt, modifiers(e), drag.base, false);
      schedule();
    });
    svg.addEventListener("pointerup", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const before = drag.before;
      drag = null;
      const result = M.remember(state, before);
      render();
      if (result.accepted)
        completeFeedback(
          "Punkt oder Griff gesetzt. Zeichne weiter oder beende die Linie mit Enter.",
        );
      else {
        announce(result.message);
        feedback.dataset.result = "rollback";
      }
    });
    svg.addEventListener("dblclick", (event) => {
      if (
        state.tool === "draw" &&
        state.draft !== null &&
        state.paths[state.draft].points.length >= 2
      ) {
        event.preventDefault();
        change(() => M.finish(state), "Offene Linie beendet.");
      }
    });
    svg.addEventListener("pointercancel", (event) => {
      if (drag && event.pointerId === drag.id) cancelDrag();
    });
    svg.addEventListener("lostpointercapture", (event) => {
      if (
        drag &&
        event.pointerId === drag.id &&
        !svg.hasPointerCapture(event.pointerId)
      )
        cancelDrag();
    });
    host.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !info.hidden) {
        e.preventDefault();
        e.stopPropagation();
        showInfo(false, true);
        return;
      }
      if (!["Tab", "Shift", "Control", "Meta", "Alt"].includes(e.key))
        cancelAdvance();
      const input = e.target.matches("input,select,textarea");
      if (input) return;
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        ["p", "c", "v"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        setTool(
          e.key.toLowerCase() === "p"
            ? "draw"
            : e.key.toLowerCase() === "c"
              ? "edit"
              : "select",
        );
        return;
      }
      if (e.key === "Escape" && (drag || state.draft !== null)) {
        e.preventDefault();
        e.stopPropagation();
        if (drag) cancelDrag();
        else {
          M.cancel(state);
          render();
          announce("Zeichnen abgebrochen. Vorhandene Linien bleiben erhalten.");
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.stopPropagation();
        if (drag) cancelDrag();
        M.undo(state, e.shiftKey);
        render();
        completeFeedback(
          e.shiftKey ? "Schritt wiederhergestellt." : "Schritt zurückgenommen.",
        );
        return;
      }
      if (e.target === svg && e.key === "Enter" && state.draft !== null) {
        e.preventDefault();
        e.stopPropagation();
        if (state.paths[state.draft].points.length >= 2)
          change(() => M.finish(state), "Offene Linie beendet.");
        else
          announce(
            "Setze mindestens zwei Punkte, bevor du die Linie beendest.",
          );
        return;
      }
      if (["Backspace", "Delete"].includes(e.key) && state.draft !== null) {
        e.preventDefault();
        e.stopPropagation();
        M.undo(state);
        render();
        announce("Letzten Zeichenschritt zurückgenommen.");
        return;
      }
      const hit = e.target.closest("[data-hit]");
      if (!hit) return;
      const [pi, ni, key] = hit.dataset.hit.split(":");
      state.selected = { path: +pi, node: +ni };
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (key === "node" && useEndpoint(+pi, +ni)) return;
        select(+pi, +ni);
        announce(
          "Punkt gewählt. Nutze die Zahlenfelder oder Pfeiltasten zum Bearbeiten.",
        );
        return;
      }
      const delta = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[e.key];
      if (!delta) return;
      e.preventDefault();
      const amount = e.shiftKey ? 10 : 1;
      change(() => {
        const n = node(),
          pt = key === "node" ? n : n[key],
          position = {
            x: pt.x + delta[0] * amount,
            y: pt.y + delta[1] * amount,
          };
        if (key === "node")
          M.moveNode(
            n,
            Math.max(0, Math.min(600, position.x)),
            Math.max(0, Math.min(360, position.y)),
          );
        else
          Path.linkedHandle(
            n,
            key,
            position,
            modifiers({ ctrlKey: e.ctrlKey, altKey: e.altKey }),
            M.copy(n),
            false,
          );
      }, "Punkt oder Griff verschoben.");
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(svg);
    render();
    return {
      close() {
        cancelAdvance();
        if (drag) cancelDrag();
        resize.disconnect();
        if (frame) cancelAnimationFrame(frame);
        host.replaceChildren();
      },
    };
  }
  root.MKWBezierLesson = Object.freeze({ mount });
})(globalThis);
