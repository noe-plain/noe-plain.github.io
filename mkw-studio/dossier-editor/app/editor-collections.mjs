// Keep native inputs and the same change/undo boundary as the other blocks.
export function collectionFields(body, block, { assets, previewUrl, add, current, update }) {
  const label = document.createElement("label");
  const select = document.createElement("select");
  const toc = block.type === "contents";
  const key = toc ? "depth" : "galleryColumns";
  label.textContent = toc ? "Überschriften übernehmen" : "Spalten";
  for (const value of (toc ? [1, 2, 3] : [2, 3])) {
    select.add(new Option(toc ? (value === 1 ? "Nur Ebene 1" : "Bis Ebene " + value) : String(value), value));
  }
  select.value = block[key];
  select.addEventListener("change", () => {
    if (!update({ [key]: Number(select.value) })) select.value = current()[key];
  });
  label.append(select);
  body.append(label);
  if (toc) {
    const toggle = document.createElement("label");
    toggle.className = "cover-title-mode";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = block.numbers;
    check.onchange = () => { if (!update({ numbers: check.checked })) check.checked = current().numbers; };
    toggle.append(check, "Seitenzahlen anzeigen");
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "Das PDF übernimmt die Überschriften in der Reihenfolge des Dossiers.";
    body.append(toggle, note);
    return;
  }
  const picker = document.createElement("input");
  picker.type = "file";
  picker.id = block.id + "-picture-file";
  picker.multiple = true;
  picker.accept = "image/png,image/jpeg,image/webp";
  picker.disabled = block.photos.length >= 20;
  picker.onchange = () => { const files = [...picker.files]; picker.value = ""; add(files); };
  const upload = document.createElement("label");
  upload.textContent = "Bilder hinzufügen (" + block.photos.length + "/20)";
  upload.append(picker);
  body.prepend(upload);
  block.photos.forEach(({ asset, alt }, i) => {
    const row = document.createElement("div");
    row.className = "gallery-entry";
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.loading = "lazy";
    if (assets.has(asset)) thumb.src = previewUrl(assets.get(asset));
    const text = document.createElement("input");
    text.type = "text";
    text.maxLength = 500;
    text.id = block.id + "-photo-alt-" + i;
    text.placeholder = "Alternativtext";
    text.setAttribute("aria-label", "Alternativtext Bild " + (i + 1));
    text.value = alt;
    text.onchange = () => update({ photos: current().photos.map((p, j) =>
      i === j ? { ...p, alt: text.value } : p) });
    row.append(thumb, text);
    for (const [offset, icon, action] of [[-1, "↑", "nach oben"], [1, "↓", "nach unten"], [0, "×", "entfernen"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = icon;
      button.title = "Bild " + (i + 1) + " " + action;
      button.setAttribute("aria-label", button.title);
      button.disabled = i + offset < 0 || i + offset >= block.photos.length;
      button.onclick = () => {
        const photos = [...current().photos];
        const [moved] = photos.splice(i, 1);
        if (offset) photos.splice(i + offset, 0, moved);
        update({ photos }, photos.length ? block.id + "-photo-alt-" + Math.min(i + offset, photos.length - 1) : picker.id);
      };
      row.append(button);
    }
    body.append(row);
  });
}
