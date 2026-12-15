import { clipboardText, plainClipboardBlocks, readClipboard } from "./dossier-paste.mjs";

export function bindPaste({ names, apply, focus }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("paste-dialog"), input = $("paste-input"), error = $("paste-error"),
    preview = $("paste-preview"), submit = $("paste-apply");
  let prepared = null, inserted;
  function update() {
    error.textContent = "";
    const blocks = prepared ?? plainClipboardBlocks(input.value);
    submit.disabled = !input.value.trim() || !blocks.length;
    const counts = new Map();
    for (const { type } of blocks) counts.set(type, (counts.get(type) ?? 0) + 1);
    preview.textContent = submit.disabled ? "" : (prepared ? "Bereit: " : "Als unformatierter Text: ") +
      Array.from(counts, ([type, count]) => count + " × " + names[type]).join(", ");
  }
  $("paste-open").addEventListener("click", () => {
    prepared = null;
    inserted = undefined;
    input.value = "";
    input.readOnly = false;
    update();
    dialog.showModal();
  });
  input.addEventListener("input", () => {
    prepared = null;
    update();
  });
  input.addEventListener("paste", (event) => {
    if (!event.clipboardData) return;
    event.preventDefault();
    try {
      const blocks = readClipboard(event.clipboardData);
      const text = clipboardText(blocks);
      if (!text.trim()) throw new Error("In der Zwischenablage ist kein Text zum Einfügen.");
      if (text.length > input.maxLength) throw new Error("Die Zwischenablage ist zu lang. Teile den Text auf.");
      prepared = event.clipboardData.getData("text/html") ? blocks : null;
      input.value = text;
      // Keep the preview faithful to the original marks; edited input would
      // drop all marks. To stage different text, reopen or clear the preview.
      input.readOnly = Boolean(prepared);
      update();
    } catch (err) {
      error.textContent = err.message;
    }
  });
  $("paste-clear").addEventListener("click", () => {
    prepared = null;
    input.value = "";
    input.readOnly = false;
    update();
    input.focus();
  });
  $("paste-cancel").addEventListener("click", () => dialog.close());
  $("paste-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    try {
      inserted = apply(prepared ?? plainClipboardBlocks(input.value));
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
    }
  });
  dialog.addEventListener("close", () => {
    if (inserted) focus(inserted);
    input.value = "";
    input.readOnly = false;
    prepared = inserted = undefined;
  });
}
