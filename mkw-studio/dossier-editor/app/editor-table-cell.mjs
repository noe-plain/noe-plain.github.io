// Use native autosizing where available, with a same-grid text mirror in
// browsers that do not implement field-sizing for textareas.
export function tableTextCell(input) {
  const wrapper = document.createElement("div");
  wrapper.className = "table-cell-editor";
  input.rows = 1;
  input.cols = 1;
  input.wrap = "soft";
  wrapper.append(input);
  const nativeSizing = CSS.supports("field-sizing", "content");
  if (nativeSizing) return { wrapper, sync() {} };
  const mirror = document.createElement("span");
  mirror.className = "table-cell-mirror";
  mirror.setAttribute("aria-hidden", "true");
  wrapper.append(mirror);
  function sync() { mirror.textContent = input.value + "\u200b"; }
  sync();
  input.addEventListener("input", sync);
  return { wrapper, sync };
}
