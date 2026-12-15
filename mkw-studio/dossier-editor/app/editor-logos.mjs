export function logoFields(parent, block, { library, assets, attach, place, update, remove, previewUrl, error }) {
  const create = (tag, text) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const label = (id, text) => {
    const item = create("label", text);
    item.htmlFor = id;
    return item;
  };
  const group = create("section");
  group.className = "logo-tools";
  const title = create("h4", "Partnerlogos");
  title.id = block.id + "-logos-title";
  group.setAttribute("aria-labelledby", title.id);
  group.append(title, create("p", "JPG, PNG oder WebP. Logos werden nicht beschnitten."));
  const file = create("input");
  file.type = "file";
  file.id = block.id + "-logo-file";
  file.accept = "image/jpeg,image/png,image/webp";
  file.disabled = block.logos.length >= 32;
  file.addEventListener("change", async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.disabled = true;
    try {
      await attach(selected);
    } catch (err) {
      error(err.message);
    } finally {
      file.value = "";
      file.disabled = false;
    }
  });
  group.append(label(file.id, "Logo hinzufügen"), file);
  const names = new Map(library.map(({ hash, name }) => [hash, name]));
  const available = library.filter((entry) => !block.logos.some((item) => item.asset === entry.hash));
  if (available.length && block.logos.length < 32) {
    const select = create("select");
    select.id = block.id + "-reuse-logo";
    select.append(new Option("Bild wählen …", ""));
    for (const meta of available) select.append(new Option(meta.name, meta.hash));
    select.addEventListener("change", () => {
      if (!select.value) return;
      try {
        place(select.value, select.id);
      } catch (err) {
        error(err.message);
        select.value = "";
      }
    });
    group.append(label(select.id, "Bild als Logo wiederverwenden"), select);
  }
  const items = create("ul");
  items.className = "logo-list";
  block.logos.forEach((logo, index) => {
    const li = create("li");
    const blob = assets.get(logo.asset);
    if (blob) {
      const image = create("img");
      image.src = previewUrl(blob);
      image.alt = "";
      image.loading = "lazy";
      li.append(image);
    }
    li.append(create("p", names.get(logo.asset) || "Logo " + (index + 1)));
    const name = create("input");
    name.type = "text";
    name.value = name.dataset.savedValue = logo.alt;
    name.id = block.id + "-logo-alt-" + index;
    name.maxLength = 500;
    name.addEventListener("change", () => {
      if (update(index, name.value)) name.dataset.savedValue = name.value;
    });
    const erase = create("button", "Logo entfernen");
    erase.type = "button";
    erase.setAttribute("aria-label", "Logo " + (index + 1) + " entfernen");
    erase.addEventListener("click", () => remove(index));
    li.append(label(name.id, "Name des Partners im Alternativtext"), name, erase);
    items.append(li);
  });
  if (block.logos.length) group.append(items);
  parent.append(group);
}
