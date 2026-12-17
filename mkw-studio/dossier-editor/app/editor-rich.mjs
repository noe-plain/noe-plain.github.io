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

export function richField({ id, label, runs, onCommit, onError }) {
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
    "Text markieren zum Formatieren. Umschalt + Enter fügt einen Zeilenumbruch ein.",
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

  let working = runs,
    saved = runs,
    beforeInput,
    range = [0, 0],
    linkRange, liveTimer;
  function readSelection() {
    range = [input.selectionStart, input.selectionEnd];
  }
  function paint() {
    preview.replaceChildren();
    preview.hidden = !working.some(
      (r) => r.bold || r.italic || r.href || r.break === "soft",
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
  const bold = action("Fett", () => applyMark("bold"));
  const italic = action("Kursiv", () => applyMark("italic"));
  const link = action("Link", openLink);
  for (const [button, content] of [
    [bold, el("strong", "B")], [italic, el("i", "I")], [link, arrangeIcon("link")],
  ]) {
    button.title = button.textContent;
    button.setAttribute("aria-label", button.textContent);
    content.setAttribute("aria-hidden", "true");
    button.replaceChildren(content);
  }
  bar.append(bold, italic, link);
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
      const { selectionStart: start, selectionEnd: end } = input;
      if (input.value.length - (end - start) >= input.maxLength) return;
      working = replaceRuns(working, start, end, "\n", "soft");
      input.setRangeText("\n", start, end, "end");
      readSelection();
      paint();
      queueCommit();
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
  paint();
  return group;
}
