import { coverLayout } from "./dossier-cover.mjs";
import { formats, ratios } from "./dossier-media.mjs";

export function cropAxes(width, height, ratio) {
  if (!(width > 0 && height > 0 && ratio > 0)) return { x: false, y: false };
  return {
    x: width - height * ratio > 1,
    y: height - width / ratio > 1,
  };
}

export function imageFields(
  parent,
  block,
  { assets, library, attach, place, change, error, previewUrl, fullPage = false },
) {
  const portrait = block.type === "portrait";
  const group = document.createElement("section");
  group.className = portrait ? "image-tools is-portrait" : "image-tools";
  group.setAttribute("aria-label", "Bild und Ausschnitt");
  const title = document.createElement("h4");
  title.textContent = "Bild und Ausschnitt";
  group.append(title);
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/jpeg,image/png,image/webp";
  file.id = block.id + "-picture-file";
  const label = document.createElement("label");
  label.htmlFor = file.id;
  label.textContent = block.image ? "Bild ersetzen" : "Bild auswählen";
  const picker = document.createElement("div");
  picker.className = "photo-file-target";
  picker.append(label, file);
  group.append(picker);
  const addFile = async (files) => {
    if (!files.length) return;
    if (files.length !== 1)
      return error("Wähle für diesen Abschnitt genau ein Bild.");
    file.disabled = true;
    try {
      await attach(files[0]);
    } catch (err) {
      error(err.message);
    } finally {
      file.value = "";
      file.disabled = false;
    }
  };
  file.addEventListener("change", () => addFile([...file.files]));
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Bild hierher ziehen";
  picker.append(hint);
  if (library.length) {
    const reuse = document.createElement("select");
    const reuseLabel = document.createElement("label");
    reuse.id = block.id + "-reuse";
    reuseLabel.htmlFor = reuse.id;
    reuseLabel.textContent = "Bild aus diesem Dossier verwenden";
    reuse.append(new Option("Bild wählen …", ""));
    for (const meta of library) reuse.append(new Option(meta.name, meta.hash));
    reuse.value = block.image?.asset || "";
    reuse.addEventListener("change", () => {
      if (reuse.value) place(reuse.value, reuse.id);
      else reuse.value = block.image?.asset || "";
    });
    group.append(reuseLabel, reuse);
  }
  if (block.image && assets.has(block.image.asset)) {
    const preview = document.createElement("div");
    preview.className = "image-crop";
    const image = document.createElement("img");
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = block.alt;
    image.src = previewUrl(assets.get(block.image.asset));
    preview.append(image);
    const cropRatio = (next) => fullPage ? coverLayout.ratio : portrait ? 1 : ratios[next.format];
    const positioning = (next) => {
      const ratio = cropRatio(next);
      preview.style.aspectRatio = ratio ? String(ratio) : "auto";
      preview.classList.toggle("is-cropped", Boolean(ratio));
      image.style.objectPosition =
        next.focus.x * 100 + "% " + next.focus.y * 100 + "%";
    };
    group.append(preview);
    const format = document.createElement("select");
    const formatLabel = document.createElement("label");
    format.id = block.id + "-crop-format";
    formatLabel.htmlFor = format.id;
    formatLabel.textContent = "Bildformat";
    for (const [key, value] of Object.entries(formats))
      format.append(new Option(value, key));
    format.value = block.image.format;
    if (!fullPage && !portrait) group.append(formatLabel, format);
    const axes = document.createDocumentFragment();
    const controls = [];
    let value = block.image;
    const syncAxes = () => {
      const possible = cropAxes(image.naturalWidth, image.naturalHeight, cropRatio(value));
      for (const { axis, label, slider } of controls) {
        label.hidden = slider.hidden = !possible[axis];
        slider.disabled = !possible[axis];
      }
    };
    const write = (next) => {
      if (change(next)) value = next;
      format.value = value.format;
      for (const { axis, slider } of controls)
        slider.value = Math.round(value.focus[axis] * 100);
      positioning(value);
      syncAxes();
    };
    for (const [axis, axisName] of [
      ["x", "Horizontaler Ausschnitt"],
      ["y", "Vertikaler Ausschnitt"],
    ]) {
      const label = document.createElement("label");
      const slider = document.createElement("input");
      slider.id = block.id + "-focus-" + axis;
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.value = Math.round(value.focus[axis] * 100);
      label.textContent = axisName;
      label.htmlFor = slider.id;
      slider.addEventListener("input", () =>
        positioning({
          ...value,
          focus: { ...value.focus, [axis]: +slider.value / 100 },
        }),
      );
      slider.addEventListener("change", () =>
        write({
          ...value,
          focus: { ...value.focus, [axis]: +slider.value / 100 },
        }),
      );
      controls.push({ axis, label, slider });
      axes.append(label, slider);
    }
    format.addEventListener("change", () =>
      write({ ...value, format: format.value }),
    );
    group.append(axes);
    positioning(value);
    image.addEventListener("load", syncAxes);
    image.addEventListener("error", syncAxes);
    syncAxes();
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Bild aus Abschnitt entfernen";
    remove.addEventListener("click", () => place(null, file.id));
    group.append(remove);
  }
  parent.append(group);
}
