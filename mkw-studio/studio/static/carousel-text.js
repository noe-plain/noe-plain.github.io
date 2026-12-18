"use strict";
// Designer text: see ARCHITECTURE.md for ownership and load order.
const carouselTextAlignments = [
  { value: "left", label: "Linksbündig", icon: "alignLeft", factor: 0 },
  { value: "center", label: "Zentriert", icon: "alignCenter", factor: 0.5 },
  { value: "right", label: "Rechtsbündig", icon: "alignRight", factor: 1 },
  { value: "justify", label: "Blocksatz", icon: "alignJustify", factor: 0 },
];
function carouselValidTextAlign(value) {
  return carouselTextAlignments.some((item) => item.value === value);
}
function carouselTextAlign(o, paragraph) {
  const value = o.textStyles?.[paragraph]?.align ?? o.textAlign;
  return (
    carouselTextAlignments.find((item) => item.value === value) ||
    carouselTextAlignments[0]
  );
}
function carouselTextAlignButtons(value, attribute, label, locked = false) {
  return `<div class="type-alignment" role="group" aria-label="${label}">${carouselTextAlignments.map((item) => `<button ${attribute}="${item.value}" aria-label="${item.label}" title="${item.label}" aria-pressed="${value === item.value}" ${locked ? "disabled" : ""}>${studioIcon(item.icon)}</button>`).join("")}</div>`;
}
const MKWJustificationWarning =
  "Blocksatz erreicht die Rahmenbreite innerhalb der Satzgrenzen nicht. Text, Schriftgrösse oder Rahmenbreite anpassen.";
function carouselJustificationHint(
  hidden = false,
  attribute = "data-text-hyphenate",
  enabled = true,
) {
  return `<details class="typo-details justification-settings" ${hidden ? "hidden" : ""}><summary>Blocksatz · Satzwerte</summary><label class="justification-hyphen"><input type="checkbox" ${attribute} ${enabled ? "checked" : ""}>Automatische Silbentrennung</label><p>Deutsch (Schweiz) · reformierte Rechtschreibung 2006</p><table><thead><tr><th></th><th>Min.</th><th>Optimal</th><th>Max.</th></tr></thead><tbody><tr><th>Wortabstand</th><td>80 %</td><td>100 %</td><td>120 %</td></tr><tr><th>Zeichenabstand</th><td>−2 %</td><td>0 %</td><td>+2 %</td></tr><tr><th>Glyphenbreite</th><td>98 %</td><td>100 %</td><td>102 %</td></tr></tbody></table><p>Letzte Absatzzeile linksbündig. Bei zu schmalen Zeilen werden die Grenzen eingehalten; ein Hinweis zeigt unvollständig ausgeglichene Zeilen.</p></details>`;
}
function carouselTextFramePanel(o) {
  return `<section class="carousel-property-section" data-inspector-section="layout" data-property-order="8"><h4>Text im Rahmen</h4>${MKWTextResize.markup()}</section>`;
}

function carouselBindTextAlignment(o, panel) {
  const hyphen = panel.querySelector("[data-text-hyphenate]");
  if (hyphen) {
    hyphen.disabled = carouselObjectLocked(o);
    hyphen.onchange = () => {
      if (carouselObjectLocked(o)) return;
      checkpoint();
      o.hyphenate = hyphen.checked;
      if (hyphen.checked)
        MKWTextHyphen.ensure(true).catch((error) =>
          MKWProjects.notice(error.message),
        );
      changed(false);
      carouselPanel();
    };
  }
  panel.querySelectorAll("[data-text-align]").forEach((button) => {
    button.onclick = () => {
      if (carouselObjectLocked(o) || o.textAlign === button.dataset.textAlign)
        return;
      checkpoint();
      o.textAlign = button.dataset.textAlign;
      changed(false);
      carouselPanel();
    };
  });
}
const carouselMeasureContext = makeCanvas(1, 1).getContext("2d"),
  carouselTextLayouts = new WeakMap();
function carouselTextLayout(o, ctx = carouselMeasureContext) {
  if (MKWTextHyphen.requires(o)) MKWTextHyphen.ensure().catch(() => {});
  const kerning = ctx.fontKerning;
  if (o.familyStrokeOnTop) ctx.fontKerning = "none";
  const key = JSON.stringify([
      o.text,
      o.font,
      o.color,
      o.family,
      o.campaignFamily,
      o.familyOffset,
      o.familyStrokeOnTop,
      fontStatus,
      o.size,
      o.w,
      o.lineHeight,
      o.textAlign,
      o.opticalAlign,
      o.hyphenate,
      MKWTextHyphen.version,
      o.textStyles,
      o.uppercase,
      o.script,
      o.characterStyles,
      o.tracking,
      o.baselineShift,
      o.underline,
      o.strike,
      ctx.fontKerning,
      ctx.fontStretch,
      ctx.fontVariantCaps,

      ctx.wordSpacing,
    ]),
    cached = carouselTextLayouts.get(o);
  if (cached?.key === key && cached.fonts === fontStatus) {
    ctx.fontKerning = kerning;
    return cached.layout;
  }
  const lines = [];
  let y = 0,
    offset = 0;
  for (const [paragraph, text] of o.text.split("\n").entries()) {
    const style = o.textStyles?.[paragraph],
      size = style?.size ?? o.size;
    y += style?.spaceBefore || 0;
    ctx.font = `${size}px "${o.font}"`;
    const alignment = carouselTextAlign(o, paragraph),
      justified = alignment.value === "justify",
      measurements = new Map(),
      measure = (t, start = 0, hyphen = false) => {
        const key = start + ":" + t + ":" + hyphen;
        if (!measurements.has(key))
          measurements.set(
            key,
            carouselJustifyRuns(o, t, offset + start, size, ctx, hyphen),
          );
        return measurements.get(key);
      },
      wrapped = justified
        ? MKWJustify.wrap(
            text,
            o.w,
            measure,
            (style?.hyphenate ?? o.hyphenate) !== false
              ? MKWTextHyphen.points
              : null,
          )
        : carouselWrapText(
            text,
            o.w,
            (t, start) =>
              carouselTypeRuns(o, t, offset + (start || 0), size, ctx).width,
          );
    wrapped.forEach((part, index) => {
      const automatic = style?.lineHeight ?? o.lineHeight ?? 0.95;
      const raw = part.raw.trimEnd(),
        display = o.uppercase ? raw.toLocaleUpperCase("de-CH") : raw,
        natural = justified ? measure(raw, part.start, !!part.hyphen) : null,
        justification = justified
          ? MKWJustify.fit(natural, o.w, index === wrapped.length - 1)
          : null,
        styled = justified
          ? carouselApplyJustification(natural, justification)
          : carouselTypeRuns(o, raw, offset + part.start, size, ctx),
        width = styled.width,
        extent = Math.max(
          size * 1.12,
          ...styled.runs.map((run) => run.dy + run.size * 1.12),
        ),
        leading =
          style?.leading?.[index] ??
          Math.max(size, ...styled.runs.map((run) => run.size)) * automatic;
      const opticalAlign =
          (style?.opticalAlign ?? o.opticalAlign) === true && !justified,
        ink = opticalAlign
          ? carouselTextInk(styled.runs, ctx, !!o.campaignFamily)
          : null,
        x = ink
          ? alignment.value === "right"
            ? o.w - ink.right + ink.overhangRight
            : alignment.value === "center"
              ? (o.w -
                  ink.left -
                  ink.right -
                  ink.overhangLeft +
                  ink.overhangRight) /
                2
              : ink.indent - ink.left - ink.overhangLeft
          : alignment.factor
            ? (o.w - width) * alignment.factor
            : 0;
      lines.push({
        text: styled.runs.map((run) => run.text).join(""),
        runs: styled.runs,
        ...(justification ? { justification } : {}),
        width,
        x,
        opticalAlign,
        ...(ink ? { ink } : {}),
        align: alignment.value,
        raw: part.raw,
        hyphen: !!part.hyphen,
        start: offset + part.start,
        end: offset + part.end,
        paragraph,
        index,
        size,
        leading,
        extent,
        y,
      });
      y += leading;
    });
    y += style?.spaceAfter || 0;
    offset += text.length + 1;
  }
  const layout = {
    lines,
    height:
      Math.max(0, ...lines.map((line) => line.y + line.extent)) +
      (o.textStyles?.[o.text.split("\n").length - 1]?.spaceAfter || 0),
  };
  carouselTextLayouts.set(o, { key, fonts: fontStatus, layout });
  ctx.fontKerning = kerning;
  return layout;
}

function carouselTextHeight(o) {
  return carouselTextLayout(o).height;
}

// Keep typographic alignment independent of actual descenders, accents and
// punctuation. The renderer uses a top Canvas baseline; measure its distance
// to the alphabetic baseline using the same font stack as the painted text.
const carouselAnchorContext = makeCanvas(1, 1).getContext("2d"),
  carouselAnchorMetrics = new Map(),
  carouselOpticalTextCenters = new WeakMap();
let carouselAnchorFontStatus;
function carouselTextAnchorMetrics(font, size) {
  if (carouselAnchorFontStatus !== fontStatus) {
    carouselAnchorFontStatus = fontStatus;
    carouselAnchorMetrics.clear();
  }
  const key = `${size}px ${fontFamily(font)}`;
  const cached = carouselAnchorMetrics.get(key);
  if (cached) return cached;
  const ctx = carouselAnchorContext;
  ctx.font = key;
  ctx.textBaseline = "alphabetic";
  const cap = ctx.measureText("H").actualBoundingBoxAscent || size * 0.7,
    x = ctx.measureText("x").actualBoundingBoxAscent || size * 0.5;
  ctx.textBaseline = "top";
  const top = ctx.measureText("H").actualBoundingBoxAscent;
  const metric = {
    baseline: Number.isFinite(top) ? cap - top : size * 0.8,
    cap,
    body: (cap + x) / 2,
  };
  if (carouselAnchorMetrics.size >= 512)
    carouselAnchorMetrics.delete(carouselAnchorMetrics.keys().next().value);
  carouselAnchorMetrics.set(key, metric);
  return metric;
}

function carouselTextOffset(o, layout = carouselTextLayout(o)) {
  if (o.textAnchor !== "bottom" && o.textAnchor !== "center") {
    const first = layout.lines[0];
    if (!first?.opticalAlign || !first.text.trim()) return 0;
    // Align the first visible line's cap-height reference, not its actual
    // letters. Accents and manual baseline shifts must not move the frame.
    const base = carouselTextAnchorMetrics(o.font, first.size);
    let top = Infinity;
    for (const run of first.runs) {
      if (!run.text.trim() || run.script !== "normal" || run.rise) continue;
      const m = carouselTextAnchorMetrics(run.font, run.size);
      top = Math.min(top, run.dy + m.baseline - m.cap);
    }
    return Number.isFinite(top) ? -top : base.cap - base.baseline;
  }
  const last = layout.lines.at(-1);
  if (!last) return 0;
  if (o.textAnchor === "bottom")
    return o.h - last.y - carouselTextAnchorMetrics(o.font, last.size).baseline;
  const cachedCenter = carouselOpticalTextCenters.get(layout);
  if (cachedCenter !== undefined) return o.h / 2 - cachedCenter;
  let top = Infinity,
    bottom = -Infinity;
  for (const line of layout.lines) {
    if (!line.runs.length) {
      const m = carouselTextAnchorMetrics(o.font, line.size);
      top = Math.min(top, line.y + m.baseline - m.body);
      bottom = Math.max(bottom, line.y + m.baseline);
    }
    for (const run of line.runs) {
      const m = carouselTextAnchorMetrics(run.font, run.size),
        baseline = line.y + run.dy + m.baseline,
        caps = /\p{Lu}/u.test(run.text) && !/\p{Ll}/u.test(run.text);
      top = Math.min(top, baseline - (caps ? m.cap : m.body));
      bottom = Math.max(bottom, baseline);
    }
  }
  const center = (top + bottom) / 2;
  carouselOpticalTextCenters.set(layout, center);
  return o.h / 2 - center;
}

function carouselPositionText(el, o) {
  const layout = carouselTextLayout(o),
    origin = carouselToWorld(o, { x: 0, y: carouselTextOffset(o, layout) });
  Object.assign(el.style, {
    left: origin.x * carouselZoom + "px",
    top: origin.y * carouselZoom + "px",
    width: o.w * carouselZoom + "px",
    height: layout.height * carouselZoom + "px",
    fontFamily: fontFamily(o.font),
    fontSize: o.size * carouselZoom + "px",
    lineHeight: "1.12",
    color: studioPaintRGBA(o.color, o.textAlpha ?? 1),
    textTransform: o.uppercase ? "uppercase" : "none",
    transformOrigin: "0 0",
    transform: o.angle ? `rotate(${o.angle}deg)` : "none",
  });
  el.querySelectorAll("[data-text-size]").forEach((line, index) => {
    line.style.position = "absolute";
    line.style.top = (layout.lines[index]?.y ?? 0) * carouselZoom + "px";
    line.style.left = (layout.lines[index]?.x ?? 0) * carouselZoom + "px";
    line.style.width =
      Math.max(1, o.w - (layout.lines[index]?.x ?? 0)) * carouselZoom + "px";
    line.style.fontSize = line.dataset.textSize * carouselZoom + "px";
    line.style.lineHeight = line.dataset.textSize * 1.12 * carouselZoom + "px";
    line.style.height = line.dataset.textHeight * carouselZoom + "px";
  });
}

function carouselEditText(o) {
  if (carouselObjectLocked(o)) return;
  carouselEndText();
  carouselUI.ids = new Set([o.id]);
  carouselSelection = o.id;
  checkpoint();
  const el = document.createElement("div");
  el.className = "carousel-inline-text mkw-inline-input";
  el.dataset.canvasText = String(carouselObjectVisible(o));
  el.onpointerdown = () => MKWInlineText.holdView(el);
  el.contentEditable = "true";
  el.setAttribute("role", "textbox");
  el.setAttribute("aria-multiline", "true");
  el.setAttribute("aria-label", "Text direkt bearbeiten");
  el.spellcheck = false;
  const edit = { id: o.id, el, undo: [], redo: [], composing: false };
  carouselUI.editing = edit;
  $("#carouselEditingOverlay").append(el);
  carouselFormatEditable(el, o);
  carouselPositionText(el, o);
  const apply = (value, caret, styles, remember = true, characters) => {
    const nextStyles = styles ?? carouselTextStylesForInput(o, value);
    if (remember && value !== o.text) {
      edit.undo.push({
        text: o.text,
        styles: clone(o.textStyles || []),
        characters: clone(o.characterStyles || []),
        caret: Math.min(caret, o.text.length),
      });
      if (edit.undo.length > 100) edit.undo.shift();
      edit.redo = [];
    }
    o.characterStyles = characters ?? carouselCharacterStylesForInput(o, value);
    o.text = value;
    o.textStyles = nextStyles;
    carouselFormatEditable(el, o);
    carouselEditableCaret(el, caret);
    changed(false);
    const sidebar = $("#carouselProperties [data-prop=text]");
    if (sidebar) sidebar.value = o.text;
    carouselUpdateWarning(o);
    carouselTrackTextCaret(o, el);
    carouselRefreshTextStyles(o);
  };
  el.oninput = (ev) => {
    if (ev.isComposing || edit.composing) return;
    const caret = carouselEditableSelection(el).end;
    apply(carouselEditableValue(el), caret);
  };
  el.addEventListener("compositionstart", () => {
    edit.composing = true;
    el.classList.add("mkw-composing");
    carouselRefresh();
  });
  el.addEventListener("compositionend", () => {
    edit.composing = false;
    el.classList.remove("mkw-composing");
    apply(carouselEditableValue(el), carouselEditableSelection(el).end);
  });
  el.onbeforeinput = (ev) => {
    MKWInlineText.holdView(el);
    if (ev.isComposing || edit.composing) return;
    const { start, end } = carouselEditableSelection(el);
    let a = start,
      b = end,
      insert = "";
    if (["insertParagraph", "insertLineBreak"].includes(ev.inputType))
      insert = ev.inputType === "insertLineBreak" ? "\u2028" : "\n";
    else if (ev.inputType === "deleteContentBackward") {
      if (a === b && a > 0) a -= Array.from(o.text.slice(0, a)).at(-1).length;
    } else if (ev.inputType === "deleteContentForward") {
      if (a === b && b < o.text.length)
        b += Array.from(o.text.slice(b))[0].length;
    } else return;
    ev.preventDefault();
    apply(
      o.text.slice(0, a) + insert + o.text.slice(b),
      a + insert.length,
      carouselReplaceTextStyles(o, a, b, insert),
    );
  };
  const editingProject = p;
  MKWTextClipboard.bind(el, {
    object: o,
    effective: () => (p.campaign ? MKWCampaignUI.decorate(o) : o),
    isCurrent: () =>
      p === editingProject && el.isConnected && carouselUI.editing?.id === o.id,
    replace: (fragment, selection, rich) => {
      const next = MKWTextEdit.replace(
        o,
        selection.start,
        selection.end,
        fragment,
        rich,
      );
      apply(
        next.text,
        selection.start + fragment.text.length,
        next.textStyles,
        true,
        next.characterStyles,
      );
    },
  });
  MKWInlineText.bindSelection(el);
  el.onmouseup = el.onkeyup = () => carouselTrackTextCaret(o, el);
  el.onkeydown = (ev) => {
    const key = ev.key.toLowerCase();
    if ((ev.metaKey || ev.ctrlKey) && key === "z") {
      ev.preventDefault();
      const from = ev.shiftKey ? edit.redo : edit.undo,
        to = ev.shiftKey ? edit.undo : edit.redo;
      if (from.length) {
        const value = from.pop();
        to.push({
          text: o.text,
          styles: clone(o.textStyles || []),
          characters: clone(o.characterStyles || []),
          caret: carouselEditableSelection(el).end,
        });
        apply(value.text, value.caret, value.styles, false, value.characters);
      }
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      carouselEndText();
      $("#carouselViewport").focus({ preventScroll: true });
    }
  };
  el.onblur = (event) =>
    carouselEndText(!!event.relatedTarget?.closest("#carouselProperties"));
  carouselPanel();
  carouselRefresh();
  MKWInlineText.focus(el);
  carouselEditableCaret(el, o.text.length);
}

function carouselEndText(preservePanel = false) {
  const edit = carouselUI.editing;
  if (!edit) return;
  carouselUI.editing = null;
  MKWInlineText.refreshPanel($("#carouselProperties"));
  if (!preservePanel) {
    const o = p.carousel?.objects.find((o) => o.id === edit.id);
    if (o) MKWTypography.clear(o);
    carouselUI.typeRange = null;
  }
  edit.el.onblur = null;
  edit.el.remove();
  if (carouselActive() && $("#carouselProperties")) {
    if (!preservePanel) carouselPanel();
    carouselRefresh();
  }
}

function carouselTextContentPanel(o) {
  return `<section class="carousel-property-section type-content" data-inspector-section="content" data-property-order="0"><div class="type-section-heading"><h4>Text</h4><button id="carouselTextEdit" title="Text direkt auf der Zeichenfläche bearbeiten">${studioIcon("text")}<span>Auf der Fläche</span></button></div><label class="type-content-label">Textinhalt<textarea data-prop="text" aria-label="Designer-Text eingeben" placeholder="Dein Text …" rows="3">${esc(o.text)}</textarea></label></section>`;
}

function carouselTextStylePanel(o) {
  const paragraphs = o.text.split("\n");
  carouselUI.textParagraph = Math.max(
    0,
    Math.min(paragraphs.length - 1, carouselUI.textParagraph),
  );
  const paragraph = carouselUI.textParagraph,
    lines = carouselTextLayout(o).lines.filter(
      (line) => line.paragraph === paragraph,
    );
  carouselUI.textLine = Math.max(
    0,
    Math.min(lines.length - 1, carouselUI.textLine),
  );
  const line = lines[carouselUI.textLine],
    style = o.textStyles?.[paragraph],
    custom = style?.size !== undefined,
    auto = style?.leading?.[carouselUI.textLine] == null;
  const label = (text) => text.trim().slice(0, 60) || "Leerer Absatz",
    round = (value) => Math.round(value * 100) / 100;
  const stepper = (id, value, min, max, name) =>
    `<div class="type-stepper"><button data-type-target="${id}" data-type-step="-1" aria-label="${name} verkleinern">${studioIcon("minus")}</button><span class="type-unit"><input id="${id}" ${MKWFields.arithmeticAttributes} aria-label="${name}" min="${min}" max="${max}" step="any" value="${round(value)}"><span>px</span></span><button data-type-target="${id}" data-type-step="1" aria-label="${name} vergrössern">${studioIcon("plus")}</button></div>`;
  return `<section id="carouselTextStyles" class="carousel-property-section" data-inspector-section="style"><h4>Absätze & Abstände</h4><div class="type-paragraphs" role="group" aria-label="Absatz auswählen">${paragraphs.map((text, i) => `<button data-paragraph="${i}" aria-pressed="${i === paragraph}" title="Absatz ${i + 1}: ${esc(text || "Leer")}"><span class="type-paragraph-number">${i + 1}</span><span class="type-paragraph-preview">${esc(label(text))}</span><span class="type-paragraph-size">${round(o.textStyles?.[i]?.size ?? o.size)} px</span></button>`).join("")}</div><p class="type-context" id="carouselTypographyContext">Absatz ${paragraph + 1} von ${paragraphs.length} ausgewählt</p><div class="type-control-heading"><span>Ausrichtung dieses Absatzes</span><button id="carouselParagraphAlignReset" ${style?.align === undefined ? "disabled" : ""}>Vom Textfeld</button></div>${carouselTextAlignButtons(carouselTextAlign(o, paragraph).value, "data-paragraph-align", "Ausrichtung des ausgewählten Absatzes", carouselObjectLocked(o))}<div class="type-control-heading"><label for="carouselParagraphSize">Schriftgrösse</label><button id="carouselParagraphReset" title="Grundgrösse (${o.size} px) übernehmen" ${!custom ? "disabled" : ""}>Grundgrösse</button></div>${stepper("carouselParagraphSize", style?.size ?? o.size, 1, 1000, "Schriftgrösse des Absatzes")}<label class="type-line-picker" ${lines.length === 1 ? "hidden" : ""}>Zeile im Absatz<select id="carouselTextLine">${options(
    lines.map((line, i) => [String(i), `${i + 1} · ${label(line.text)}`]),
    String(carouselUI.textLine),
  )}</select></label><div class="type-control-heading type-leading-heading"><label for="carouselLineLeading">Zeilenabstand</label><button id="carouselLeadingReset" aria-pressed="${auto}" title="Automatisch: Schriftgrösse × ${o.lineHeight ?? 0.95}">Automatisch</button></div>${stepper("carouselLineLeading", line.leading, 1, 3000, "Zeilenabstand")}<p class="type-hint type-leading-summary" id="carouselLeadingHint">Standard: ${round(line.size * (o.lineHeight ?? 0.95))} px · ${Math.round((o.lineHeight ?? 0.95) * 100)} %</p></section>`;
}

function carouselTextStyleValues(o) {
  const lines = carouselTextLayout(o).lines.filter(
    (line) => line.paragraph === carouselUI.textParagraph,
  );
  carouselUI.textLine = Math.min(carouselUI.textLine, lines.length - 1);
  const line = lines[carouselUI.textLine],
    style = o.textStyles?.[carouselUI.textParagraph],
    auto = style?.leading?.[carouselUI.textLine] == null;
  $("#carouselTextLine").innerHTML = options(
    lines.map((line, i) => [
      String(i),
      `${i + 1} · ${line.text.trim().slice(0, 60) || "Leere Zeile"}`,
    ]),
    String(carouselUI.textLine),
  );
  $("#carouselTextLine").closest("label").hidden = lines.length === 1;
  $("#carouselLineLeading").value = Math.round(line.leading * 100) / 100;
  $("#carouselParagraphReset").disabled =
    carouselObjectLocked(o) || style?.size === undefined;
  $("#carouselLeadingReset").setAttribute("aria-pressed", String(auto));
  $("#carouselLeadingHint").textContent =
    `Standard: ${Math.round(line.size * (o.lineHeight ?? 0.95) * 100) / 100} px · ${Math.round((o.lineHeight ?? 0.95) * 100)} %`;
  document
    .querySelectorAll("#carouselTextStyles [data-paragraph]")
    .forEach(
      (button) =>
        (button.querySelector(".type-paragraph-size").textContent =
          Math.round(
            (o.textStyles?.[+button.dataset.paragraph]?.size ?? o.size) * 100,
          ) /
            100 +
          " px"),
    );
}

function carouselBindTextStyles(o, panel) {
  const section = panel.querySelector("#carouselTextStyles");
  if (!section) return;
  for (const id of [
    "carouselTextLine",
    "carouselParagraphSize",
    "carouselLineLeading",
  ])
    $("#" + id).disabled = carouselObjectLocked(o);
  section.querySelectorAll("[data-paragraph]").forEach((button) => {
    button.disabled = carouselObjectLocked(o);
    button.onclick = () => {
      carouselUI.textParagraph = +button.dataset.paragraph;
      carouselUI.textLine = 0;
      carouselRefreshTextStyles(o);
    };
  });
  $("#carouselTextLine").onchange = (ev) => {
    carouselUI.textLine = +ev.target.value;
    carouselRefreshTextStyles(o);
  };
  const edit = (input, key) => {
    input.onfocus = () => (carouselUI.propertyUndo = false);
    input.oninput = () => {
      if (
        carouselObjectLocked(o) ||
        MKWFields.calculating(input) ||
        !MKWFields.validate(input, true)
      )
        return;
      const value = MKWFields.number(input);
      if (!Number.isFinite(value) || value < +input.min || value > +input.max)
        return;
      if (!carouselUI.propertyUndo) {
        checkpoint();
        carouselUI.propertyUndo = true;
      }
      o.textStyles ??= [];
      const style = (o.textStyles[carouselUI.textParagraph] ??= {});
      if (key === "size") style.size = value;
      else {
        style.leading ??= [];
        style.leading[carouselUI.textLine] = value;
      }
      changed(false);
      carouselUpdateWarning(o);
      carouselTextStyleValues(o);
    };
  };
  edit($("#carouselParagraphSize"), "size");
  edit($("#carouselLineLeading"), "leading");
  section.querySelectorAll("[data-type-step]").forEach(
    (button) =>
      (button.onclick = () => {
        if (carouselObjectLocked(o)) return;
        const input = $("#" + button.dataset.typeTarget),
          next = Math.max(
            +input.min,
            Math.min(+input.max, +input.value + +button.dataset.typeStep),
          );
        if (next === +input.value) return;
        input.value = next;
        carouselUI.propertyUndo = false;
        input.oninput();
      }),
  );
  section.querySelectorAll("[data-paragraph-align]").forEach((button) => {
    button.onclick = () => {
      if (carouselObjectLocked(o)) return;
      const value = button.dataset.paragraphAlign;
      if (o.textStyles?.[carouselUI.textParagraph]?.align === value) return;
      checkpoint();
      o.textStyles ??= [];
      (o.textStyles[carouselUI.textParagraph] ??= {}).align = value;
      changed(false);
      carouselRefreshTextStyles(o);
    };
  });
  $("#carouselParagraphAlignReset").onclick = () => {
    if (
      carouselObjectLocked(o) ||
      o.textStyles?.[carouselUI.textParagraph]?.align === undefined
    )
      return;
    checkpoint();
    delete o.textStyles[carouselUI.textParagraph].align;
    changed(false);
    carouselRefreshTextStyles(o);
  };
  const reset = (key) => {
    if (carouselObjectLocked(o)) return;
    checkpoint();
    const style = o.textStyles?.[carouselUI.textParagraph];
    if (style) {
      if (key === "size") delete style.size;
      else if (style.leading) style.leading[carouselUI.textLine] = null;
    }
    changed(false);
    carouselRefreshTextStyles(o);
    carouselUpdateWarning(o);
  };
  $("#carouselParagraphReset").onclick = () => reset("size");
  $("#carouselLeadingReset").onclick = () => reset("leading");
  if (carouselObjectLocked(o))
    section
      .querySelectorAll("button")
      .forEach((button) => (button.disabled = true));
}

function carouselWrapText(text, width, measure) {
  if (text.includes("\u2028")) {
    let offset = 0;
    return text.split("\u2028").flatMap((part) => {
      const base = offset;
      const lines = carouselWrapText(part, width, (value, start = 0) =>
        measure(value, base + start),
      ).map((line) => ({
        ...line,
        start: base + line.start,
        end: base + line.end,
      }));
      offset += part.length + 1;
      return lines;
    });
  }
  if (!text.length) return [{ raw: "", start: 0, end: 0 }];
  const parts = [];
  let start = 0;
  while (start < text.length) {
    let end = start,
      fit = start,
      space = -1;
    for (const char of Array.from(text.slice(start))) {
      end += char.length;
      if (
        fit > start &&
        measure(text.slice(start, end).trimEnd(), start) > width
      )
        break;
      fit = end;
      if (/\s/u.test(char)) space = end;
    }
    const stop = fit < text.length && space > start ? space : fit;
    parts.push({ raw: text.slice(start, stop), start, end: stop });
    start = stop;
  }
  return parts;
}

function carouselSyncInlineOutline(el, o) {
  const effective = p.campaign ? MKWCampaignUI.decorate(o) : o,
    { colour, width } = MKWFamily.textOutline(effective),
    stroke = `${width * carouselZoom}px ${colour}`;
  el.style.setProperty("--family-inline-outline", stroke);
  el.style.webkitTextStroke = effective.campaignFamily ? stroke : "";
}

function carouselFormatEditable(el, o) {
  if (p.campaign) o = MKWCampaignUI.decorate(o);
  el.style.fontKerning = o.familyStrokeOnTop ? "none" : "";
  el.style.paintOrder = o.familyStrokeOnTop ? "fill stroke" : "";
  carouselSyncInlineOutline(el, o);
  const layout = carouselTextLayout(o),
    paragraphs = o.text.split("\n");
  el.innerHTML = paragraphs
    .map(
      (_, paragraph) =>
        `<div data-text-paragraph="${paragraph}">${layout.lines
          .filter((line) => line.paragraph === paragraph)
          .map(
            (line) =>
              `<span class="carousel-text-line" data-text-start="${line.start}" data-text-end="${line.end}" data-text-x="${line.x}" data-text-size="${line.size}" data-text-height="${line === layout.lines.at(-1) ? line.size * 1.12 : line.leading}">${line.raw ? carouselEditableRuns(o, line) : MKWInlineText.empty(o, line, carouselZoom)}</span>${o.text[line.end] === "\u2028" ? '<br data-soft-break="true" contenteditable="false">' : ""}`,
          )
          .join("")}</div>`,
    )
    .join("");
  carouselPositionText(el, o);
}

function carouselEditableValue(root) {
  if (root.nodeType === Node.TEXT_NODE) return root.textContent;
  if (root.nodeName === "BR")
    return root.hasAttribute("data-placeholder")
      ? ""
      : root.hasAttribute("data-soft-break")
        ? "\u2028"
        : "\n";
  return [...root.childNodes]
    .map(
      (child, i) =>
        (i && ["DIV", "P"].includes(child.nodeName) ? "\n" : "") +
        carouselEditableValue(child),
    )
    .join("");
}

function carouselEditableSelection(el) {
  const selection = window.getSelection();
  if (
    !selection.rangeCount ||
    !el.contains(selection.anchorNode) ||
    !el.contains(selection.focusNode)
  ) {
    const end = carouselEditableValue(el).length;
    return { start: end, end };
  }
  const range = selection.getRangeAt(0),
    offset = (node, pos) => {
      const prefix = document.createRange();
      prefix.selectNodeContents(el);
      prefix.setEnd(node, pos);
      return carouselEditableValue(prefix.cloneContents()).length;
    };
  return {
    start: offset(range.startContainer, range.startOffset),
    end: offset(range.endContainer, range.endOffset),
  };
}

function carouselEditableCaret(el, offset) {
  MKWInlineText.holdView(el);
  const lines = [...el.querySelectorAll("[data-text-start]")],
    line =
      lines.find(
        (line) =>
          +line.dataset.textStart <= offset && offset <= +line.dataset.textEnd,
      ) || lines.at(-1);
  if (!line) return;
  const range = document.createRange();
  let remaining = Math.max(0, offset - Number(line.dataset.textStart)),
    target = null;
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    target = walker.currentNode;
    if (remaining <= target.length) break;
    remaining -= target.length;
  }
  if (target) range.setStart(target, Math.min(remaining, target.length));
  else range.setStart(line.querySelector("[data-empty-run]") || line, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function carouselReplaceTextStyles(o, start, end, text) {
  const styles = clone(o.textStyles || []);
  while (styles.length < o.text.split("\n").length) styles.push(null);
  const paragraph = o.text.slice(0, start).split("\n").length - 1,
    removed = o.text.slice(start, end).split("\n").length - 1,
    inserted = text.split("\n").length - 1;
  if (removed) styles.splice(paragraph + 1, removed);
  if (inserted)
    styles.splice(
      paragraph + 1,
      0,
      ...Array.from({ length: inserted }, () => {
        const { leading, ...inherited } = styles[paragraph] || {};
        return Object.keys(inherited).length ? { ...inherited } : null;
      }),
    );
  return styles;
}

function carouselTextStylesForInput(o, value) {
  let start = 0;
  while (
    start < o.text.length &&
    start < value.length &&
    o.text[start] === value[start]
  )
    start++;
  let end = o.text.length,
    next = value.length;
  while (end > start && next > start && o.text[end - 1] === value[next - 1]) {
    end--;
    next--;
  }
  return carouselReplaceTextStyles(o, start, end, value.slice(start, next));
}

function carouselRefreshTextStyles(o) {
  const section = $("#carouselTextStyles");
  if (!section) {
    MKWTypography.sync();
    return;
  }
  const panel = $("#carouselProperties"),
    scroll = panel.scrollTop;
  section.outerHTML = carouselTextStylePanel(o);
  carouselBindTextStyles(o, panel);
  panel.scrollTop = scroll;
}

function carouselSetTextContext(o, offset) {
  offset = Math.max(0, Math.min(o.text.length, offset ?? 0));
  const paragraph = o.text.slice(0, offset).split("\n").length - 1,
    lines = carouselTextLayout(o).lines.filter(
      (line) => line.paragraph === paragraph,
    ),
    index = Math.max(
      0,
      lines.findLastIndex((line) => line.start <= offset),
    );
  if (carouselUI.textParagraph === paragraph && carouselUI.textLine === index)
    return false;
  carouselUI.textParagraph = paragraph;
  carouselUI.textLine = index;
  return true;
}

function carouselTrackTextCaret(o, el) {
  const selection = carouselEditableSelection(el);
  carouselTypeRange(o, selection.start, selection.end);
  if (carouselSetTextContext(o, carouselEditableSelection(el).start))
    carouselRefreshTextStyles(o);
}

function carouselEditableRuns(o, line, zoom = carouselZoom) {
  const composed = line.justification
    ? carouselApplyJustification(
        carouselJustifyRuns(
          o,
          line.raw,
          line.start,
          line.size,
          carouselMeasureContext,
          line.hyphen,
        ),
        line.justification,
      )
    : carouselTypeRuns(
        o,
        line.raw,
        line.start,
        line.size,
        carouselMeasureContext,
      );
  return MKWInlineText.runs(o, composed.runs, zoom);
}
