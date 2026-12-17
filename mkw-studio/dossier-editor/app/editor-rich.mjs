import {
  formatRuns,
  insertRuns,
  replaceChangedText,
  replaceRuns,
  runText,
  sliceRuns,
} from "./dossier-rich.mjs";

import { arrangeIcon } from "./editor-arrange.mjs";
import { clipboardRuns, readClipboard } from "./dossier-paste.mjs";

// Project exceptions accept individual letter-only words, with optional
// combining marks. Use textarea UTF-16 offsets, then normalize for the model.
export function protectionWord(text, start, end = start) {
  const selected = text.slice(start, end);
  if (selected) {
    const trimmed = selected.trim();
    if (!/^\p{L}[\p{L}\p{M}]*$/u.test(trimmed)) return null;
    start += selected.indexOf(trimmed);
    end = start + trimmed.length;
  }
  const left = text.slice(0, start).match(/[\p{L}\p{M}]+$/u)?.[0] ?? "";
  const right = text.slice(end).match(/^[\p{L}\p{M}]+/u)?.[0] ?? "";
  const word = (left + text.slice(start, end) + right).normalize("NFC");
  // Do not silently protect just the alphabetic portion of an identifier.
  const neighbour = text.slice(0, start - left.length).match(/[\p{N}_]$/u)
    || text.slice(end + right.length).match(/^[\p{N}_]/u);
  return !neighbour && word.length <= 160 && /^\p{L}[\p{L}\p{M}]*$/u.test(word)
    && Array.from(word).length >= 2 ? word : null;
}

export function richField({ id, label, runs, onCommit, onError, wordProtection }) {
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  const group = el("div", undefined, "rich-field");
  const caption = el("label", label);
  const input = el("textarea");
  const bar = el("div", undefined, "actions rich-actions");
  const preview = el("div", undefined, "rich-preview");
  const hint = el(
    "small",
    "Text markieren zum Formatieren. Enter beginnt einen Absatz, Umschalt + Enter fügt einen Zeilenumbruch ein.",
    "visually-hidden",
  );
  const linkRow = el("div", undefined, "rich-link");
  const linkInput = el("input");
  const linkLabel = el("label", "Linkadresse");
  input.id = id;
  caption.htmlFor = id;
  hint.id = id + "-hint";
  input.setAttribute("aria-describedby", hint.id);
  input.rows = 4;
  input.dataset.previewCaret = "";
  input.value = runText(runs);
  input.maxLength = Math.max(24000, input.value.length);
  input.dataset.savedValue = input.value;
  preview.setAttribute("aria-label", "Formatierte Textvorschau");
  linkInput.type = "url";
  linkInput.id = id + "-link";
  linkInput.maxLength = 2048;
  linkLabel.htmlFor = linkInput.id;
  linkRow.hidden = true;

  // Prefer intrinsic form-control sizing. The fallback only measures the
  // edited/inserted field once per frame, never every field during typing.
  const intrinsic = CSS.supports("field-sizing", "content");
  let heightFrame = 0;
  if (intrinsic) input.style.fieldSizing = "content";
  input.style.minHeight = "8rem";
  input.style.maxHeight = "min(24rem, 55dvh)";
  function grow() {
    if (intrinsic || heightFrame) return;
    heightFrame = requestAnimationFrame(() => {
      heightFrame = 0;
      if (!input.isConnected) return;
      const scroll = input.scrollTop;
      input.style.height = "";
      const borders = input.offsetHeight - input.clientHeight;
      input.style.height = Math.ceil(input.scrollHeight + borders) + "px";
      input.scrollTop = scroll;
    });
  }
  input.addEventListener("focus", grow);
  input.addEventListener("input", grow);
  let working = runs,
    saved = runs,
    beforeInput,
    range = [0, 0],
    hasCaret = false,
    rangeDirection = "none",
    linkRange, liveTimer, protectButton;
  function readSelection() {
    range = [input.selectionStart, input.selectionEnd];
    hasCaret = true;
    rangeDirection = input.selectionDirection;
    const selection = sliceRuns(working, ...range).filter(run => !run.break);
    for (const [button, key] of [[bold, "bold"], [italic, "italic"], [accent, "accent"]]) {
      const count = selection.filter(run => run[key]).length;
      button.setAttribute("aria-pressed", !count ? "false" : count === selection.length ? "true" : "mixed");
    }
    if (protectButton) paintProtection();
  }
  function paint() {
    preview.replaceChildren();
    preview.hidden = !working.some(
      (r) => r.bold || r.italic || r.accent || r.href || r.break === "soft",
    );
    if (preview.hidden) return;
    for (const run of working) {
      if (run.break) {
        preview.append(
          el(
            run.break === "soft" ? "br" : "span",
            run.break === "soft" ? undefined : "\n",
            run.break === "paragraph" ? "run-paragraph-break" : undefined,
          ),
        );
      } else {
        const mark = el("span", run.text, "preview-run");
        if (run.bold) mark.classList.add("is-bold");
        if (run.italic) mark.classList.add("is-italic");
        if (run.accent) mark.classList.add("is-accent");
        if (run.href) mark.classList.add("is-link");
        preview.append(mark);
      }
    }
  }
  function commit() {
    clearTimeout(liveTimer);
    if (saved === working) return true;
    try {
      if (!onCommit(working)) {
        working = saved;
        input.value = runText(saved);
        grow();
        paint();
        return false;
      }
      saved = working;
      input.dataset.savedValue = runText(saved);
      return true;
    } catch (error) {
      onError(error.message);
      return false;
    }
  }
  function applyMark(key, value, selected = range) {
    const [start, end] = selected;
    if (start === end) {
      onError("Markiere zuerst den Text, den du formatieren möchtest.");
      input.focus();
      return false;
    }
    try {
      working = formatRuns(working, start, end, key, value);
      paint();
      commit();
      input.focus();
      input.setSelectionRange(start, end);
      readSelection();
      return true;
    } catch (error) {
      onError(error.message);
      return false;
    }
  }
  function action(text, handler) {
    const button = el("button", text);
    button.type = "button";
    button.addEventListener("pointerdown", (event) => {
      if (document.activeElement === input) {
        readSelection();
        event.preventDefault();
      }
    });
    button.addEventListener("click", handler);
    return button;
  }
  function openLink() {
    if (range[0] === range[1]) return applyMark("href", "");
    linkRange = [...range];
    linkInput.value =
      sliceRuns(working, ...linkRange).find((r) => r.href)?.href ?? "";
    linkRow.hidden = false;
    linkInput.focus();
  }
  const saveLink = () => {
    if (applyMark("href", linkInput.value.trim(), linkRange))
      linkRow.hidden = true;
  };
  linkInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveLink();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      linkRow.hidden = true;
      input.focus();
    }
  });
  linkRow.append(
    linkLabel,
    linkInput,
    action("Übernehmen", saveLink),
    action("Entfernen", () => {
      linkInput.value = "";
      saveLink();
    }),
    action("Abbrechen", () => {
      linkRow.hidden = true;
      input.focus();
    }),
  );
  function insertBreak(kind, immediately = false) {
    if (document.activeElement === input) readSelection();
    const [start, end] = range;
    if (input.value.length - (end - start) >= input.maxLength) return;
    working = replaceRuns(working, start, end, "\n", kind);
    input.focus();
    input.setRangeText("\n", start, end, "end");
    grow();
    readSelection();
    paint();
    if (immediately) commit();
    else queueCommit();
  }
  function paintProtection() {
    const word = hasCaret ? protectionWord(input.value, ...range) : null;
    const active = word !== null && wordProtection.isProtected(word);
    const name = active ? "Wortschutz entfernen" : "Wort schützen";
    protectButton.setAttribute("aria-label", name);
    protectButton.title = name;
    protectButton.setAttribute("aria-pressed", String(active));
  }
  const protectionStatus = wordProtection
    ? el("span", "", "visually-hidden") : null;
  if (protectionStatus) protectionStatus.setAttribute("role", "status");
  function toggleProtection() {
    if (document.activeElement === input) readSelection();
    const word = hasCaret ? protectionWord(input.value, ...range) : null;
    if (word === null) {
      onError("Setze den Cursor in ein Wort oder markiere ein einzelnes Wort.");
      input.focus({ preventScroll: true });
      return;
    }
    if (!commit()) return;
    const [start, end] = range;
    const direction = rangeDirection;
    const protect = !wordProtection.isProtected(word);
    if (!wordProtection.set(word, protect)) return;
    protectionStatus.textContent = protect
      ? "«" + word + "» wird im Dossier nicht getrennt."
      : "Wortschutz für «" + word + "» entfernt.";
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, end, direction);
    readSelection();
  }
  const bold = action("Fett", () => applyMark("bold"));
  const italic = action("Kursiv", () => applyMark("italic"));
  const link = action("Link", openLink);
  const line = action("Zeilenumbruch einfügen", () => insertBreak("soft", true));
  const paragraph = action("Absatzumbruch einfügen", () => insertBreak("paragraph", true));
  for (const [button, content] of [
    [bold, el("strong", "B")], [italic, el("i", "I")], [link, arrangeIcon("link")],
    [line, el("span", "↵")], [paragraph, el("span", "¶")],
  ]) {
    button.title = button.textContent;
    button.setAttribute("aria-label", button.textContent);
    content.setAttribute("aria-hidden", "true");
    button.replaceChildren(content);
  }
  const accent = action("Akzentfarbe", () => applyMark("accent"));
  accent.textContent = "A";
  accent.className = "ink-action";
  accent.title = "Dokumentfarbe anwenden oder entfernen";
  accent.setAttribute("aria-label", "Akzentfarbe");
  bar.append(bold, italic, accent, link, line, paragraph);
  if (wordProtection) {
    protectButton = action("Wort schützen", toggleProtection);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key, value] of Object.entries({
      viewBox: "0 0 24 24", width: "20", height: "20", fill: "none",
      stroke: "currentColor", "stroke-width": "1.7", "aria-hidden": "true",
      focusable: "false",
    })) icon.setAttribute(key, value);
    const shackle = document.createElementNS(icon.namespaceURI, "path");
    shackle.setAttribute("d", "M8 10V8a4 4 0 0 1 8 0v2M12 14v3");
    const body = document.createElementNS(icon.namespaceURI, "rect");
    for (const [key, value] of Object.entries({ x: "5", y: "10", width: "14", height: "10", rx: "2" }))
      body.setAttribute(key, value);
    icon.append(shackle, body);
    protectButton.replaceChildren(icon);
    paintProtection();
    bar.append(protectButton);
    input.addEventListener("focus", readSelection);
    protectButton.addEventListener("focus", paintProtection);
  }
  input.addEventListener("select", readSelection);
  input.addEventListener("keyup", readSelection);
  input.addEventListener("pointerup", readSelection);
  input.addEventListener("beforeinput", (e) => {
    beforeInput = {
      start: input.selectionStart,
      end: input.selectionEnd,
      type: e.inputType,
    };
  });
  function queueCommit() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (input.isConnected && document.activeElement === input) commit();
    }, 500);
  }
  input.addEventListener("input", (event) => {
    working = replaceChangedText(working, input.value, beforeInput);
    beforeInput = null;
    readSelection();
    paint();
    if (!event.isComposing) queueCommit();
  });
  input.addEventListener("compositionend", queueCommit);
  input.addEventListener("paste", (event) => {
    if (!event.clipboardData) return;
    event.preventDefault();
    try {
      const inserted = clipboardRuns(readClipboard(event.clipboardData));
      if (!inserted.length) return;
      const { selectionStart: start, selectionEnd: end } = input;
      const selectedLength = end - start;
      const text = runText(inserted);
      if (input.value.length - selectedLength + text.length > input.maxLength)
        throw new Error("Der Text wäre zu lang. Füge ihn in kleineren Abschnitten ein.");
      if (!commit()) return;
      const baseline = saved;
      working = insertRuns(working, start, end, inserted);
      input.value = runText(working);
      grow();
      paint();
      commit();
      const cursor = saved === baseline ? Math.min(start, input.value.length) : start + text.length;
      input.setSelectionRange(cursor, cursor);
      readSelection();
    } catch (error) {
      onError(error.message);
    }
  });
  input.addEventListener("blur", () => {
    readSelection();
    commit();
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      insertBreak("soft");
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ["b", "i", "k"].includes(event.key.toLowerCase())
    ) {
      event.preventDefault();
      readSelection();
      const key = event.key.toLowerCase();
      if (key === "k") openLink();
      else applyMark(key === "b" ? "bold" : "italic");
    }
  });
  group.append(caption, input, bar, hint, linkRow, preview);
  if (protectionStatus) group.append(protectionStatus);
  paint();
  grow();
  return group;
}
