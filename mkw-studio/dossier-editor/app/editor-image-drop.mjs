import { importRaster } from "./dossier-media.mjs";
import { assertProjectTextSize, blockInsertionSlot, readDossier } from "./dossier-model.mjs";

const maxBatch = 20;
const maxAssets = 122 * 1024 ** 2;
const maxLogos = 32;

function dropMessage(target, count) {
  if (target.kind === "gallery") return (target.used ?? 0) + count > maxBatch
    ? "Eine Galerie kann bis zu 20 Bilder enthalten." : "";
  if (target.full) return "In diesen Abschnitt passen höchstens 32 Logos.";
  if (target.id && count > 1)
    return target.kind === "logo" ? "Für dieses Feld nur ein Logo ziehen." : "Für dieses Feld nur ein Bild ziehen.";
  return "";
}

// Desktop file drags are independent from the editor's pointer-based block sorting.
export function bindImageDrop({ editor, list, model, media, canArrange, mutate, status, undo }) {
  const notice = document.createElement("div");
  notice.className = "image-drop-notice";
  const message = document.createElement("span");
  message.setAttribute("aria-hidden", "true");
  const live = document.createElement("span");
  live.className = "visually-hidden";
  live.setAttribute("role", "status");
  live.setAttribute("aria-atomic", "true");
  const reverse = document.createElement("button");
  reverse.type = "button";
  reverse.className = "image-drop-undo";
  reverse.textContent = "Rückgängig";
  reverse.hidden = true;
  notice.append(message, reverse);
  editor.prepend(notice, live);
  notice.hidden = true;
  const events = new AbortController();
  let marker, expiry, completed, importing = false;
  const setNotice = (next = "", result) => {
    clearTimeout(expiry);
    completed = result;
    notice.hidden = !next;
    reverse.hidden = !result;
    if (message.textContent !== next) {
      message.textContent = next;
      live.textContent = next;
    }
    if (result) expiry = setTimeout(() => {
      if (document.activeElement !== reverse) setNotice();
    }, 9000);
  };
  const showTarget = (target, count) => {
    const invalid = target && dropMessage(target, count);
    const node = invalid ? null : target?.node;
    if (marker !== node) {
      if (marker) delete marker.dataset.fileDrop;
      marker = node;
    }
    if (!target) {
      if (!completed && !importing) setNotice();
      return;
    }
    if (invalid) {
      setNotice(invalid);
      return;
    }
    if (marker.dataset.fileDrop !== target.edge) marker.dataset.fileDrop = target.edge;
    const name = target.node.querySelector("h3")?.textContent?.trim();
    if (target.kind === "gallery") setNotice("Bilder zur Galerie hinzufügen");
    else if (target.id)
      setNotice(target.kind === "logo"
        ? (target.replace ? "Logo hier ersetzen" : "Logo hier hinzufügen")
        : (target.replace ? "Bild hier ersetzen" : "Bild hier einsetzen"));
    else if (target.edge === "before" && name) setNotice("Bilder vor «" + name + "» einfügen");
    else setNotice("Bilder am Ende einfügen");
  };
  function dropTarget(event, current) {
    const card = event.target.closest?.("[data-block-id]");
    const index = card && Number(card.dataset.blockIndex);
    const item = card && current.blocks[index];
    if (!item) return { node: list, edge: "after", slot: current.blocks.length };
    if (item.photos) return { node: card, edge: "image", id: item.id, kind: "gallery", used: item.photos.length };
    // The exact field wins over the generic insert-before/after blocks.
    const logo = event.target.closest?.(".logo-image-target, .logo-file-target");
    if (logo && Array.isArray(item.logos)) {
      const replace = logo.dataset.logoAsset;
      return {
        node: logo, edge: "image", id: item.id, kind: "logo", replace,
        full: !replace && item.logos.length >= maxLogos,
      };
    }
    const photo = event.target.closest?.(".image-crop, .photo-file-target, .image-tools");
    if (photo && Object.hasOwn(item, "image"))
      return { node: photo, edge: "image", id: item.id, kind: "image", replace: Boolean(item.image), previousPhoto: item.image?.asset };
    const rect = card.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    const slot = blockInsertionSlot(current.blocks, "image", index + Number(after));
    const next = list.children[slot];
    return next ? { node: next, edge: "before", slot } : { node: card, edge: "after", slot };
  }
  async function importDrop(files, target) {
    if (!files.length || !canArrange() || importing) return;
    const reason = dropMessage(target, files.length);
    if (reason || files.length > maxBatch) {
      status(reason || "Ziehe höchstens 20 Bilder auf einmal ins Dossier.", true);
      return;
    }
    const activeMedia = media(), anchor = model().blocks[target.slot]?.id;
    importing = true;
    setNotice("Bilder werden eingefügt …");
    try {
      const imported = [];
      for (const file of files) {
        const data = await importRaster(file);
        if (activeMedia !== media() || !canArrange()) return;
        imported.push(data);
      }
      const current = model();
      const catalogue = new Map(current.assets.map(meta => [meta.hash, meta]));
      for (const { meta } of imported) catalogue.set(meta.hash, meta);
      const nextAssets = [...catalogue.values()];
      if (nextAssets.reduce((sum, meta) => sum + meta.bytes, 0) > maxAssets)
        throw Error("Die Bilder in diesem Dossier sind zu umfangreich.");
      const blocks = [...current.blocks];
      let focus, verb;
      if (target.id) {
        const index = blocks.findIndex(({ id }) => id === target.id);
        if (index < 0) return;
        const old = blocks[index];
        const { hash } = imported[0].meta;
        if (target.kind === "gallery") {
          if (!old.photos) return;
          const photos = old.photos.concat(imported.map(({ meta }) => ({ asset: meta.hash, alt: "" })));
          if (photos.length > maxBatch) throw Error("Eine Galerie kann bis zu 20 Bilder enthalten.");
          blocks[index] = { ...old, photos };
          focus = old.id + "-photo-alt-" + old.photos.length;
          verb = imported.length === 1 ? "Bild hinzugefügt." : "Bilder hinzugefügt.";
        } else if (target.kind === "logo") {
          if (!Array.isArray(old.logos)) return;
          const spot = old.logos.findIndex(({ asset }) => asset === target.replace);
          // If the target was changed or removed during decoding, do not overwrite another logo.
          if (target.replace && spot < 0) return;
          if (hash === target.replace) return;
          if (old.logos.some(({ asset }) => asset === hash))
            throw Error("Dieses Logo ist hier schon enthalten.");
          if (!target.replace && old.logos.length >= maxLogos)
            throw Error("In diesen Abschnitt passen höchstens 32 Logos.");
          const logos = [...old.logos];
          if (target.replace) logos[spot] = { ...logos[spot], asset: hash };
          else logos.push({ asset: hash, alt: "" });
          blocks[index] = { ...old, logos };
          focus = old.id + (target.replace ? "-logo-alt-" + spot : "-logo-file");
          verb = target.replace ? "Logo ersetzt." : "Logo hinzugefügt.";
        } else {
          if (!Object.hasOwn(old, "image")) return;
          if (old.image?.asset === hash || old.image?.asset !== target.previousPhoto) return;
          blocks[index] = { ...old, image: { ...old.image, asset: hash } };
          focus = old.id + "-picture-file";
          verb = old.image ? "Bild ersetzt." : "Bild eingesetzt.";
        }
      } else {
        const index = blocks.findIndex(({ id }) => id === anchor);
        const slot = blockInsertionSlot(blocks, "image", index < 0 ? blocks.length : index);
        const images = imported.map(({ meta }) => ({
          id: crypto.randomUUID(), type: "image", image: { asset: meta.hash },
        }));
        blocks.splice(slot, 0, ...images);
        focus = images[0].id;
        verb = images.length === 1 ? "Bild eingefügt." : images.length + " Bilder eingefügt.";
      }
      const next = readDossier({ ...current, assets: nextAssets, blocks });
      assertProjectTextSize(next);
      for (const { meta, blob } of imported)
        if (!activeMedia.has(meta.hash)) activeMedia.set(meta.hash, blob);
      mutate(next, { focus });
      if (model() === next) setNotice(verb, next);
    } catch (error) {
      if (activeMedia === media()) status(error.message, true);
    } finally {
      importing = false;
      if (!completed) setNotice();
    }
  }
  const listen = (element, type, listener) =>
    element.addEventListener(type, listener, { signal: events.signal });
  listen(reverse, "click", () => {
    if (completed && model() === completed && canArrange()) {
      undo();
      setNotice("Änderung rückgängig gemacht.");
      expiry = setTimeout(setNotice, 2600);
    } else setNotice();
  });
  listen(editor, "dragover", (event) => {
    const data = event.dataTransfer;
    if (!data?.types.includes("Files") || !model()) return;
    event.preventDefault();
    if (!canArrange() || importing) { data.dropEffect = "none"; return; }
    const target = dropTarget(event, model());
    const count = [...(data.items ?? [])].filter(item => item.kind === "file").length;
    data.dropEffect = count > maxBatch || dropMessage(target, count) ? "none" : "copy";
    if (count > maxBatch && !target.id) {
      showTarget(null);
      setNotice("Höchstens 20 Bilder auf einmal einfügen.");
    } else showTarget(target, count);
  });
  listen(editor, "dragleave", (event) => {
    if (!(event.relatedTarget instanceof Node) || !editor.contains(event.relatedTarget))
      showTarget(null);
  });
  listen(window, "dragend", () => showTarget(null));
  listen(window, "keydown", (event) => { if (event.key === "Escape" && marker) showTarget(null); });
  listen(editor, "drop", (event) => {
    const data = event.dataTransfer;
    if (!data?.files.length || !model()) return;
    event.preventDefault();
    const target = dropTarget(event, model());
    showTarget(null);
    void importDrop([...data.files], target);
  });
  return {
    addGallery(block, files) {
      return importDrop(files, { id: block.id, kind: "gallery", used: block.photos.length });
    },
    sync() {
      // Never offer an Undo that would revert an unrelated newer edit.
      if (completed && model() !== completed) setNotice();
    },
    destroy() {
      events.abort();
      showTarget(null);
      clearTimeout(expiry);
      notice.remove();
      live.remove();
    },
  };
}
