"use strict";
const carouselFolderColours = [
  "#537ae8",
  "#9170da",
  "#bf65a3",
  "#db7456",
  "#c39739",
  "#5b9d72",
  "#459ca4",
  "#6f8199",
];
function carouselFolderColour(folder) {
  if (/^#[0-9a-f]{6}$/i.test(folder.colour)) return folder.colour;
  // Stable fallback for older files, including after reordering/deleting folders.
  let hash = 0;
  for (const char of folder.id)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return carouselFolderColours[hash % carouselFolderColours.length];
}
function carouselNextFolderColour() {
  const counts = new Map(carouselFolderColours.map((colour) => [colour, 0]));
  for (const folder of p.carousel.folders || []) {
    if (folder.colour === undefined) continue;
    const colour = folder.colour.toLowerCase();
    if (counts.has(colour)) counts.set(colour, counts.get(colour) + 1);
  }
  return [...counts].sort((a, b) => a[1] - b[1])[0][0];
}
function carouselFolder(o, c = p.carousel) {
  return c?.folders?.find((f) => f.id === o.folderId);
}
function carouselObjectVisible(o, c = p.carousel) {
  return o.visible !== false && carouselFolder(o, c)?.visible !== false;
}
function carouselObjectLocked(o) {
  return !!(o.locked || carouselFolder(o)?.locked);
}
function carouselValidateRefinements(o, c, q) {
  MKWPhotoTransform.validate(o);
  if (
    o.angle !== undefined &&
    (!Number.isFinite(o.angle) || Math.abs(o.angle) > 360)
  )
    throw Error("Ungültiger Drehwinkel.");
  if (o.uppercase !== undefined && typeof o.uppercase !== "boolean")
    throw Error("Ungültige Textdarstellung.");
  if (o.type === "text") {
    MKWFamily.validateTextOutline(o);
    MKWText.validate(
      o,
      new Set([
        "Arial",
        "Georgia",
        "Replica LL",
        "Harriet",
        "Harriet Regular",
        "Harriet Italic",
        ...q.fonts.map((f) => f.role),
      ]),
    );
  }
  carouselValidateEffects(o.effects);
  if (
    o.folderId &&
    (o.type === "logo" || !c.folders?.some((f) => f.id === o.folderId))
  )
    throw Error("Ungültiger Ebenenordner.");
  if (
    o.type === "logo" &&
    !["white", "black"].includes(o.source) &&
    !q.logos.some((l) => l.id === o.source)
  )
    throw Error("Logo fehlt.");
}
function carouselValidateEffects(effects) {
  if (effects == null) return;
  if (
    !effects ||
    typeof effects !== "object" ||
    Array.isArray(effects) ||
    ["blur", "noise"].some(
      (key) =>
        effects[key] !== undefined &&
        (!Number.isFinite(effects[key]) ||
          effects[key] < 0 ||
          effects[key] > 100),
    )
  )
    throw Error("Ungültiger Ebeneneffekt.");
  if (
    ["blurEnabled", "noiseEnabled"].some(
      (key) => effects[key] !== undefined && typeof effects[key] !== "boolean",
    )
  )
    throw Error("Ungültige Effektsichtbarkeit.");
}
function carouselValidateFolders(c) {
  if (!c.folders) return;
  const ids = new Set();
  if (!Array.isArray(c.folders) || c.folders.length > 500)
    throw Error("Ungültige Ebenenordner.");
  for (const f of c.folders) {
    if (
      !f ||
      (f.pageId !== undefined &&
        (!c.pageStructure || !c.artboards.some((a) => a.id === f.pageId))) ||
      typeof f.id !== "string" ||
      ids.has(f.id) ||
      typeof f.name !== "string" ||
      f.name.length > 160 ||
      (f.before !== undefined &&
        f.before !== null &&
        (typeof f.before !== "string" ||
          f.before.length > 4000 ||
          !/^(folder|layer):/.test(f.before))) ||
      (f.colour !== undefined &&
        (typeof f.colour !== "string" || !/^#[0-9a-f]{6}$/i.test(f.colour))) ||
      ["visible", "locked", "collapsed"].some(
        (k) => f[k] !== undefined && typeof f[k] !== "boolean",
      )
    )
      throw Error("Ungültiger Ebenenordner.");
    carouselValidateEffects(f.effects);
    ids.add(f.id);
  }
}
function carouselArrangeFolders(c = p.carousel) {
  if (!c?.folders?.length) return;
  const out = [],
    done = new Set();
  for (const o of c.objects) {
    if (o.type === "logo" || !o.folderId) {
      out.push(o);
      continue;
    }
    if (done.has(o.folderId)) continue;
    done.add(o.folderId);
    out.push(...c.objects.filter((v) => v.folderId === o.folderId));
  }
  c.objects = out;
}
function carouselCreateFolder() {
  if (!carouselCanEditRowFolders()) return;
  if ((p.carousel.folders?.length || 0) >= 500) {
    status("Ein Projekt kann höchstens 500 Ordner enthalten.");
    return;
  }
  checkpoint();
  p.carousel.folders ??= [];
  const folder = {
    id: uid(),
    name: `Ordner ${p.carousel.folders.length + 1}`,
    ...(carouselRow() ? { pageId: carouselRow().page.id } : {}),
    colour: carouselNextFolderColour(),
    visible: true,
    locked: false,
    collapsed: false,
  };
  p.carousel.folders.push(folder);
  carouselSelected()
    .filter((o) => o.type !== "logo" && !carouselObjectLocked(o))
    .forEach((o) => (o.folderId = folder.id));
  carouselArrangeFolders();
  carouselUI.folder = folder.id;
  changed();
}
function carouselAssignFolder(o, id) {
  if (
    o.type === "logo" ||
    carouselObjectLocked(o) ||
    !carouselCanEditRowFolders()
  )
    return;
  const view = carouselRowScope().view;
  if (
    !view.objects.some((v) => v.id === o.id) ||
    (id && !view.folders.some((f) => f.id === id))
  ) {
    status("Der Ordner gehört nicht zur aktiven Reihe.");
    return;
  }
  const folder = p.carousel.folders?.find((f) => f.id === id),
    wasEmpty = folder && !p.carousel.objects.some((v) => v.folderId === id);
  checkpoint();
  if (id) o.folderId = id;
  else delete o.folderId;
  carouselArrangeFolders();
  if (wasEmpty) carouselMoveFolder(id, folder.before || null, false, false);
  changed();
}
function carouselOpenRowMenu(button) {
  carouselCloseLayerMenu();
  const project = p,
    c = p.carousel,
    row = carouselRow();
  if (!row) return;
  const menu = document.createElement("div");
  menu.id = "carouselRowMenu";
  menu.className = "carousel-effect-menu carousel-layer-menu";
  menu.setAttribute("popover", "auto");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Aktive Reihe wählen");
  menu.innerHTML = c.pageStructure.artboardInfo
    .map(
      (a, i) =>
        `<button type="button" role="menuitem" title="${esc(a.name)}" data-row-target="${esc(a.id)}" ${row.info.id === a.id ? 'aria-current="true"' : ""}><span>Reihe ${i + 1} · ${esc(a.name)}</span>${row.info.id === a.id ? studioIcon("check") : ""}</button>`,
    )
    .join("");
  menu.querySelectorAll("[data-row-target]").forEach((item) => {
    item.onclick = () => {
      carouselCloseLayerMenu();
      if (p !== project) return;
      MKWSpreadUI.activateBoard(item.dataset.rowTarget);
      document
        .querySelector("#carouselRowPicker")
        ?.focus({ preventScroll: true });
    };
  });
  menu.addEventListener("toggle", (event) => {
    button.setAttribute("aria-expanded", String(event.newState === "open"));
    if (event.newState === "closed") menu.remove();
  });
  document.body.append(menu);
  MKWUIMenu.open(menu, button);
}
function carouselCaptureLayerFocus() {
  const focused = document.activeElement,
    row = focused?.closest(
      "#carouselLayers [data-folder], #carouselLayers [data-layer]",
    );
  if (!row) return null;
  const folder = !!row.dataset.folder,
    rowKey = folder ? "data-folder" : "data-layer",
    actionKey = folder ? "data-folder-action" : "data-action",
    action = focused.getAttribute(actionKey);
  if (action === null) return null;
  return `#carouselLayers [${rowKey}="${CSS.escape(row.getAttribute(rowKey))}"] [${actionKey}="${CSS.escape(action)}"]`;
}
function carouselRestoreLayerFocus(selector, preserveScroll = true) {
  if (!selector || document.activeElement !== document.body) return;
  const next = document.querySelector(selector);
  if (next?.getClientRects().length && !next.disabled)
    next.focus({ preventScroll: preserveScroll });
}
function carouselLayerPanel() {
  const focus = carouselCaptureLayerFocus();
  carouselArrangeFolders();
  carouselLegacyLayerPanel();
  for (const folder of p.carousel.folders || [])
    if (folder.colour === undefined) folder.colour = carouselNextFolderColour();
  const c = p.carousel,
    scope = carouselRowScope(),
    view = scope.view,
    root = $("#carouselLayers"),
    heading = $(".carousel-layers-panel .carousel-section-heading");
  if (!$("#carouselNewFolder")) {
    const b = document.createElement("button");
    b.id = "carouselNewFolder";
    b.innerHTML = studioIcon("folder") + "<span>Ordner</span>";
    b.title = "Ordner erstellen · gewählte Ebenen werden einsortiert";
    b.onclick = () => {
      const before = carouselUI.folder;
      carouselCreateFolder();
      const id = carouselUI.folder;
      if (id && id !== before)
        document
          .querySelector(
            `#carouselLayers [data-folder="${CSS.escape(id)}"] [data-folder-action=select]`,
          )
          ?.focus();
    };
    heading.append(b);
  }
  const row = scope.ids ? carouselRow() : null,
    title = heading.querySelector("h3");
  if (row) {
    let picker = title.querySelector("button");
    if (!picker) {
      picker = document.createElement("button");
      picker.id = "carouselRowPicker";
      picker.type = "button";
      picker.setAttribute("aria-haspopup", "menu");
      picker.setAttribute("aria-expanded", "false");
      title.replaceChildren(picker);
      MKWUIMenu.trigger(picker);
    }
    const number = c.pageStructure.groups.indexOf(row.ids) + 1;
    picker.innerHTML = `<span>Ebenen – ${number}</span>${studioIcon("down")}`;
    picker.setAttribute(
      "aria-label",
      `Ebenen – ${number}: ${row.info.name}. Aktive Reihe wechseln`,
    );
    picker.title = `Aktive Reihe wechseln · ${row.info.name}`;
    picker.onclick = () => carouselOpenRowMenu(picker);
  } else title.textContent = "Ebenen";
  let context = document.querySelector("#carouselRowContext");
  if (scope.shared.length) {
    if (!context) {
      context = document.createElement("section");
      context.id = "carouselRowContext";
      context.className = "carousel-property-section";
      root.before(context);
    }
    context.innerHTML =
      "<p>Diese Reihe verwendet noch geteilte Ordner.</p><button data-isolate-row>Ordner für diese Reihe unabhängig machen</button>";
    context.querySelector("[data-isolate-row]").onclick =
      carouselIsolateRowFolders;
  } else context?.remove();
  const rows = new Map(
      [...root.children].map((row) => [row.dataset.layer, row]),
    ),
    fragment = document.createDocumentFragment();
  const folderRow = (f) => {
    const row = document.createElement("div");
    row.className = "carousel-folder";
    row.classList.toggle("is-selected", carouselUI.folder === f.id);
    row.dataset.folder = f.id;
    row.draggable = carouselFolderCanMove(c, f);
    row.title = row.draggable
      ? "Ordner mit Inhalt verschieben"
      : "Gesperrter Ordner";
    row.ondragstart = (event) => {
      if (!carouselFolderCanMove(c, f)) return event.preventDefault();
      carouselUI.folderDrag = f.id;
      carouselUI.layerDrag = null;
      event.dataTransfer.setData("application/x-mkw-folder", f.id);
      event.dataTransfer.setData("text/plain", f.name);
      event.dataTransfer.effectAllowed = "move";
      row.classList.add("is-folder-dragging");
    };
    row.ondragend = carouselFolderDragEnd;
    row.style.setProperty("--folder-colour", carouselFolderColour(f));
    row.innerHTML = `<button data-folder-action="collapse" aria-label="${f.collapsed ? "Ordner öffnen" : "Ordner zuklappen"}" aria-expanded="${!f.collapsed}">${studioIcon(f.collapsed ? "angle" : "down")}</button><button class="carousel-folder-name" data-folder-action="select"  title="${esc(f.name)}">${studioIcon("folder")}<span>${esc(f.name)}</span><small>${view.objects.filter((o) => o.folderId === f.id).length}</small></button><button data-folder-action="visible" aria-label="Ordner ein-/ausblenden" aria-pressed="${f.visible !== false}">${studioIcon(f.visible === false ? "hidden" : "visible")}</button><button data-folder-action="locked" aria-label="Ordner sperren/entsperren" aria-pressed="${!!f.locked}">${studioIcon(f.locked ? "locked" : "unlocked")}</button>`;
    row.querySelectorAll("button").forEach(
      (b) =>
        (b.onclick = () => {
          const action = b.dataset.folderAction;
          if (action === "select") {
            if (carouselUI.folder === f.id) return;
            carouselSelect(
              view.objects.filter((o) => o.folderId === f.id).map((o) => o.id),
            );
            carouselUI.folder = f.id;
            carouselPanel();
            return;
          }
          if (!carouselCanEditRowFolders()) return;
          if (action !== "collapse") checkpoint();
          f[action === "collapse" ? "collapsed" : action] =
            action === "visible"
              ? f.visible === false
              : action === "locked"
                ? !f.locked
                : !f.collapsed;
          if (action === "collapse") carouselLayerPanel();
          else {
            changed(false);
            carouselPanel();
          }
        }),
    );
    row.ondragover = (e) => {
      if (carouselUI.folderDrag) return carouselFolderDragOver(e, row);
      e.preventDefault();
      row.classList.add("drop-target");
    };
    row.ondragleave = () =>
      row.classList.remove(
        "drop-target",
        "folder-drop-before",
        "folder-drop-after",
      );
    row.ondrop = (e) => {
      if (carouselUI.folderDrag)
        return carouselFolderDrop(e, row, "folder:" + f.id);
      e.preventDefault();
      e.stopPropagation();
      const o = c.objects.find((o) => o.id === carouselUI.layerDrag);
      if (o) carouselAssignFolder(o, f.id);
      carouselUI.layerDrag = null;
    };
    return row;
  };
  for (const block of carouselLayerBlocks(view)) {
    if (block.folder) {
      fragment.append(folderRow(block.folder));
      for (const child of [...block.objects].reverse()) {
        const row = rows.get(child.id);
        row.classList.add("in-folder");
        row.hidden = !!block.folder.collapsed;
        fragment.append(row);
      }
    } else fragment.append(rows.get(block.objects[0].id));
  }
  root.replaceChildren(fragment);
  carouselLayerEffects(root, heading);
  carouselLayerActions(root);
  carouselFolderActions(root);
  carouselBindFolderDropTargets(root);
  MKWCampaignLegacyTextUI.mount(root);
  carouselRestoreLayerFocus(focus);
}
function carouselRefinementsPanel(panel, items) {
  const o = items.at(-1),
    folder = p.carousel.folders?.find((f) => f.id === carouselUI.folder);
  if (
    folder &&
    (!items.length || items.every((o) => o.folderId === folder.id))
  ) {
    const section = document.createElement("section");
    section.className = "carousel-property-section folder-properties";
    section.innerHTML = `<h4>Ordner</h4><label>Name<input id="carouselFolderName" maxlength="160" value="${esc(folder.name)}"></label><button id="carouselRemoveFolder" ${folder.locked ? "disabled" : ""}>Ordner entfernen …</button>`;
    panel.prepend(section);
    $("#carouselFolderName").disabled = carouselRowScope().shared.length > 0;
    $("#carouselRemoveFolder").disabled ||=
      carouselRowScope().shared.length > 0;
    $("#carouselFolderName").onchange = (e) => {
      carouselSetItemName(folder, e.target.value);
      e.target.value = folder.name;
      carouselLayerPanel();
    };
    $("#carouselRemoveFolder").onclick = () =>
      carouselRequestDeleteFolder(folder);
  }
  if (!o) return;
  if (items.length === 1 && o.type !== "logo") {
    const section = document.createElement("section");
    section.className = "carousel-property-section";
    section.innerHTML = `<h4>Ablage</h4><label>Ebenenordner<select id="carouselFolderChoice"><option value="">Ohne Ordner</option>${carouselRowScope()
      .view.folders.map(
        (f) =>
          `<option value="${f.id}" ${o.folderId === f.id ? "selected" : ""}>${esc(f.name)}</option>`,
      )
      .join("")}</select></label>`;
    panel.append(section);
    $("#carouselFolderChoice").disabled = carouselObjectLocked(o);
    $("#carouselFolderChoice").onchange = (e) =>
      carouselAssignFolder(o, e.target.value);
  }
  if (items.length === 1) {
    const section = panel.querySelector('[data-prop="w"]')?.closest("section");
    if (section) {
      const label = document.createElement("label");
      label.className = "rotation-value";
      label.innerHTML = `Drehung <span class="type-unit"><input id="carouselRotation" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="-180" max="180" step="any" value="${Math.round((o.angle || 0) * 10) / 10}"><span>°</span></span>`;
      section.append(label);
      let begun = false;
      $("#carouselRotation").disabled = carouselObjectLocked(o);
      $("#carouselRotation").onfocus = () => (begun = false);
      $("#carouselRotation").oninput = (e) => {
        if (
          MKWFields.arithmeticDraft(e.target) ||
          !MKWFields.validate(e.target, true)
        )
          return;
        const n = MKWFields.number(e.target);
        if (!Number.isFinite(n) || Math.abs(n) > 180) return;
        if (!begun) {
          checkpoint();
          begun = true;
        }
        carouselSetRotation(o, n);
        changed(false);
      };
    }
  }
  const position = [
    ...panel.querySelectorAll(":scope > .carousel-property-section"),
  ].find(
    (section) =>
      section.querySelector("h4")?.textContent === "Position & Grösse",
  );
  if (position) panel.append(position);
}
async function carouselLogoImage(o, project = p) {
  return image(
    o.source === "black"
      ? "mkw-logo-bold-pos.svg"
      : o.source === "white"
        ? "mkw-logo-bold-neg.svg"
        : project.logos.find((l) => l.id === o.source)?.data ||
          "mkw-logo-bold-neg.svg",
  );
}
function carouselProjectLogoControls() {
  const logos = MKWProjectAssets.customLogos(p);
  if (!logos.length) return "";
  return `<details id="carouselProjectLogos"><summary>Eigene Projektlogos verwalten (${logos.length})</summary><ul>${logos
    .map(
      (logo) =>
        `<li><button type="button" data-remove-project-logo="${esc(logo.id)}" aria-label="Projektlogo entfernen: ${esc(logo.name)}">Entfernen: ${esc(logo.name)}</button></li>`,
    )
    .join("")}</ul></details>`;
}
async function carouselRemoveProjectLogo(trigger) {
  const id = trigger.dataset.removeProjectLogo;
  const project = p,
    start = revision,
    plan = MKWProjectAssets.logoRemoval(project, id, carouselObjectLocked);
  if (!plan) return;
  if (plan.blocked) {
    await MKWFeedback.ask({
      title: "Projektlogo kann nicht entfernt werden",
      message:
        "Das Logo wird in einer gesperrten Ebene oder in der Sponsorenleiste verwendet. Diese Verwendung bleibt unverändert.",
      trigger,
    });
    return;
  }
  const used = plan.objects.length || plan.boards.length;
  const yes = await MKWFeedback.ask({
    title: "Projektlogo entfernen?",
    message: `«${plan.asset.name}» wird aus diesem Projekt entfernt.${used ? " Alle Verwendungen dieses Logos werden ausgeblendet." : ""} Rückgängig stellt das Logo wieder her.`,
    confirm: "Entfernen",
    trigger,
  });
  if (!yes || p !== project || revision !== start) return;
  let builtin;
  try {
    builtin = await carouselLogoImage({ source: "black" }, project);
  } catch (error) {
    status(error, "error");
    return;
  }
  if (p !== project || revision !== start) return;
  const current = MKWProjectAssets.logoRemoval(
    project,
    id,
    carouselObjectLocked,
  );
  if (!current || current.blocked) return;
  checkpoint();
  MKWProjectAssets.removeCustomLogo(
    project,
    id,
    builtin.height / builtin.width,
    carouselObjectLocked,
  );
  if (project.campaign)
    MKWCampaignModel.retainLogoEdits(
      project,
      new Set(current.objects.map((item) => item.id)),
    );
  changed();
  const manager = $("#carouselProjectLogos");
  if (manager) {
    manager.open = true;
    manager.querySelector("summary")?.focus({ preventScroll: true });
  } else {
    $("#carouselLogoReplace")?.focus({ preventScroll: true });
  }
  status("Projektlogo entfernt.");
}
function carouselReplaceLogo(o) {
  const project = p,
    start = revision;
  let input = $("#carouselLogoFile");
  if (!input) {
    input = document.createElement("input");
    input.id = "carouselLogoFile";
    input.type = "file";
    input.accept = ".svg,.png,.jpg,.jpeg,.webp";
    input.hidden = true;
    document.body.append(input);
  }
  input.value = "";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file || carouselObjectLocked(o)) return;
    status("Logo wird geladen …");
    const finishLoading = MKWUIControls.loading("#status");
    try {
      if (file.size > 20 * 1024 * 1024) throw Error("Logo maximal 20 MB.");
      const data = await dataURL(file),
        bitmap = await image(data);
      if (
        project !== p ||
        revision !== start ||
        !p.carousel.objects.includes(o) ||
        carouselObjectLocked(o)
      )
        return;
      checkpoint();
      const logo = { id: uid(), name: file.name, data };
      if (project.campaign) logo.projectLogo = true;
      p.logos.push(logo);
      o.source = logo.id;
      o.h = (o.w * bitmap.height) / bitmap.width;
      changed();
      $("#carouselLogoReplace")?.focus({ preventScroll: true });
      status(
        project.campaign
          ? "Eigenes Logo zum Projekt hinzugefügt."
          : "Logo ersetzt.",
      );
    } catch (e) {
      status(e, "error");
    } finally {
      finishLoading();
    }
  };
  input.click();
}
