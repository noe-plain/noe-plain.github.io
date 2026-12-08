"use strict";
let sponsorGroups = [],
  sponsorGroupsLoaded = false,
  sponsorLoading = null,
  sponsorSelection = null;
async function sponsorLoadGroups(refresh = false) {
  if (refresh) sponsorGroupsLoaded = false;
  if (sponsorGroupsLoaded) return sponsorGroups;
  if (!sponsorLoading)
    sponsorLoading = MKWSponsorLibrary.groups()
      .then((groups) => {
        sponsorGroups = groups;
        sponsorGroupsLoaded = true;
        return groups;
      })
      .finally(() => (sponsorLoading = null));
  return sponsorLoading;
}
function sponsorLogoCaption(logo, colour) {
  const name = {
    black: "Schwarz",
    white: "Weiss",
    gray: "Graustufen",
    multiply: "Multiplizieren",
    screen: "Negativ multiplizieren",
    original: "Original",
  }[MKWSponsors.mode(logo, colour)];
  return `${logo.mode === "auto" ? "Automatisch · " : ""}${name} · ${Math.round(logo.scale * 100)} %`;
}
function sponsorDefaults() {
  return {
    enabled: false,
    colour: studioPreferences.sponsorColour,
    height: 180,
    groups: [],
  };
}
function sponsorOptions(im) {
  const b = p.boards.find((b) => b.imageId === im.id),
    s = b?.sponsors || sponsorDefaults(),
    enabled = s.enabled;
  return `<div data-sponsor-options="${esc(im.id)}"><label class="post-option-row"><input type="checkbox" data-sponsor-enable="${esc(im.id)}" ${enabled ? "checked" : ""}><span>Sponsorenleiste</span></label></div>`;
}
function sponsorRefreshOptions() {
  for (const im of p.images) {
    const old = document.querySelector(`[data-sponsor-options="${im.id}"]`);
    if (old) old.outerHTML = sponsorOptions(im);
  }
  syncTextTypes();
}
function sponsorApply(imageId, config) {
  const first = imageId === p.images[0]?.id;
  p.sponsorOverrides ??= {};
  if (!first) p.sponsorOverrides[imageId] = true;
  for (const b of p.boards)
    if (b.imageId === imageId || (first && !p.sponsorOverrides[b.imageId])) {
      const before = MKWSponsors.layout(b)?.content || b;
      b.sponsors = clone(config);
      const after = MKWSponsors.layout(b)?.content || b;
      b.image.x += (after.w - before.w) / 2;
      b.image.y += (after.h - before.h) / 2;
    }
  changed(false);
  sponsorRefreshOptions();
  const current = p.boards.find((b) => b.id === selected)?.sponsors;
  if (current)
    for (const button of document.querySelectorAll("[data-sponsor-select]")) {
      const logo = current.groups
        .flatMap((g) => g.logos)
        .find((l) => l.id === button.dataset.sponsorSelect);
      if (logo)
        button.querySelector("small").textContent = sponsorLogoCaption(
          logo,
          current.colour,
        );
    }
}
async function sponsorToggleGroup(imageId, id, enabled) {
  const project = p;
  await sponsorLoadGroups();
  const source = p.boards.find((b) => b.imageId === imageId);
  if (!source || p !== project) return;
  const config = clone(source.sponsors || sponsorDefaults());
  let group = config.groups.find((g) => g.id === id);
  if (!group) {
    const template = sponsorGroups.find((g) => g.id === id);
    if (!template) return;
    const assets = await Promise.all(
      template.logos.map((l) => MKWSponsorLibrary.logo(l.id)),
    );
    if (p !== project) return;
    for (const asset of assets) {
      if (!asset) throw Error("Sponsorlogo fehlt in der Bibliothek.");
      if (!p.logos.some((l) => l.id === asset.id)) {
        const { thumb, ...portable } = asset;
        p.logos.push(portable);
      }
    }
    group = {
      ...clone(template),
      enabled,
      logos: template.logos.map(({ thumb, ...l }) => ({
        ...l,
        mode: "auto",
        scale: 1,
      })),
    };
    config.groups.push(group);
  }
  checkpoint();
  group.enabled = enabled;
  if (enabled) config.enabled = true;
  sponsorApply(imageId, config);
  sponsorOpenProperties(imageId);
}
function sponsorOpenProperties(imageId, hit = null) {
  const b =
    p.boards.find(
      (b) => b.imageId === imageId && b.id === (hit?.boardId || selected),
    ) || p.boards.find((b) => b.imageId === imageId);
  if (!b) return;
  if (editingText) editingText.el.blur();
  selected = b.id;
  step = "sponsors";
  sponsorSelection = hit?.logoId || null;
  updateDock();
  renderPanel();
  syncOverlays(true);
  requestAnimationFrame(() =>
    (sponsorSelection
      ? $("#sponsorLogoProperties")
      : $("#postSponsors")
    )?.scrollIntoView({ block: "start" }),
  );
}
function sponsorPanel(b, panel) {
  const s = b.sponsors || sponsorDefaults(),
    groups = [
      ...sponsorGroups,
      ...s.groups.filter((g) => !sponsorGroups.some((l) => l.id === g.id)),
    ],
    root = document.createElement("section");
  root.id = "postSponsors";
  root.className = "tool-section sponsor-inspector";
  root.dataset.inspectorSection = "content";
  root.innerHTML = `<h3>Leiste gestalten</h3><label><input type="checkbox" id="postSponsorEnabled" ${s.enabled ? "checked" : ""}> Auf diesem Bild anzeigen</label><div class="sponsor-group-choices"><h4>Gruppen auf diesem Bild</h4>${groups.map((g) => `<label><input type="checkbox" data-sponsor-group="${esc(g.id)}" data-sponsor-image="${esc(b.imageId)}" ${s.groups.some((a) => a.id === g.id && a.enabled) ? "checked" : ""}>${esc(g.name)}</label>`).join("") || "<p>Noch keine Sponsorgruppen. Lege sie in den Einstellungen an.</p>"}</div><label>Balkenfarbe<input id="sponsorColour" type="color" aria-label="Balkenfarbe" value="${s.colour}"></label><label>Mindesthöhe bei 1080 px<input id="sponsorHeight" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="120" max="600" step="10" value="${s.height}"></label>${s.groups.map((g) => `<div class="sponsor-project-group"><div class="sponsor-project-heading"><strong>${esc(g.name)}</strong><button data-sponsor-remove-group="${esc(g.id)}" class="icon-button" aria-label="Gruppe aus diesem Bild entfernen: ${esc(g.name)}">${studioIcon("trash")}</button></div>${g.logos.map((l) => `<button class="sponsor-logo-button" data-sponsor-select="${esc(l.id)}" aria-pressed="${sponsorSelection === l.id}">${esc(l.name)}<small>${sponsorLogoCaption(l, s.colour)}</small></button>`).join("")}</div>`).join("")}<button id="sponsorRefreshTemplates">Gruppen aus Bibliothek aktualisieren</button><div id="sponsorLogoProperties"></div><p class="carousel-warning">${esc(MKWSponsors.layout(b)?.warning || "")}</p><button type="button" data-sponsor-settings>Sponsorgruppen verwalten</button>`;
  panel.append(root);
  if (!sponsorGroupsLoaded)
    sponsorLoadGroups()
      .then(() => {
        if (step === "sponsors" && selected === b.id && root.isConnected)
          renderPanel();
      })
      .catch((error) => status(error.message));
  const apply = (fn) => {
    const config = clone(b.sponsors || sponsorDefaults());
    fn(config);
    sponsorApply(b.imageId, config);
  };
  root.querySelector("#postSponsorEnabled").onchange = (e) => {
    checkpoint();
    apply((s) => (s.enabled = e.target.checked));
  };
  root.querySelector("#sponsorColour").oninput = (e) => {
    if (!studioPicker?.editing) checkpoint();
    apply((s) => (s.colour = e.target.value));
  };
  root.querySelector("#sponsorHeight").oninput = ({ target }) => {
    if (MKWFields.arithmeticDraft(target) || !MKWFields.validate(target, true))
      return;
    checkpoint();
    apply((s) => (s.height = MKWFields.number(target)));
    renderPanel();
  };
  root.querySelectorAll("[data-sponsor-remove-group]").forEach(
    (btn) =>
      (btn.onclick = () => {
        checkpoint();
        apply(
          (s) =>
            (s.groups = s.groups.filter(
              (g) => g.id !== btn.dataset.sponsorRemoveGroup,
            )),
        );
        renderPanel();
      }),
  );
  root.querySelectorAll("[data-sponsor-select]").forEach(
    (btn) =>
      (btn.onclick = () => {
        sponsorSelection = btn.dataset.sponsorSelect;
        renderPanel();
        requestAnimationFrame(() =>
          $("#sponsorLogoProperties")?.scrollIntoView({ block: "nearest" }),
        );
      }),
  );
  root.querySelector("#sponsorRefreshTemplates").onclick = async () => {
    const project = p;
    try {
      await sponsorLoadGroups(true);
      const config = clone(b.sponsors || sponsorDefaults()),
        assets = [],
        previous = new Map(
          config.groups.flatMap((g) => g.logos).map((l) => [l.id, l]),
        );
      for (const group of config.groups) {
        const template = sponsorGroups.find((g) => g.id === group.id);
        if (!template) continue;
        group.name = template.name;
        group.logos = template.logos.map(({ thumb, ...l }) => ({
          ...l,
          mode: previous.get(l.id)?.mode || "auto",
          scale: previous.get(l.id)?.scale || 1,
        }));
        for (const logo of group.logos)
          if (!p.logos.some((l) => l.id === logo.id)) {
            const asset = await MKWSponsorLibrary.logo(logo.id);
            if (!asset) throw Error("Sponsorlogo fehlt in der Bibliothek.");
            const { thumb, ...portable } = asset;
            assets.push(portable);
          }
      }
      if (p !== project) return;
      checkpoint();
      for (const asset of assets)
        if (!p.logos.some((l) => l.id === asset.id)) p.logos.push(asset);
      sponsorApply(b.imageId, config);
      renderPanel();
    } catch (error) {
      status(error, "error");
    }
  };
  const logo = s.groups
    .flatMap((g) => g.logos)
    .find((l) => l.id === sponsorSelection);
  if (logo) {
    const properties = root.querySelector("#sponsorLogoProperties");
    properties.innerHTML = `<h4>${esc(logo.name)}</h4><label>Darstellung<select id="sponsorLogoMode">${options(
      [
        [
          "auto",
          "Automatisch · " +
            {
              black: "Schwarz",
              white: "Weiss",
              gray: "Graustufen",
              multiply: "Multiplizieren",
              screen: "Negativ multiplizieren (Screen)",
              original: "Original",
            }[MKWSponsors.mode({ ...logo, mode: "auto" }, s.colour)],
        ],
        ["gray", "Graustufen"],
        ["multiply", "Multiplizieren"],
        ["screen", "Negativ multiplizieren (Screen)"],
        ["original", "Originalfarben"],
      ],
      logo.mode === "black"
        ? "multiply"
        : logo.mode === "white"
          ? "screen"
          : logo.mode,
    )}</select></label><label>Grösse · %<input id="sponsorLogoSize" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="25" max="200" step="5" value="${Math.round(logo.scale * 100)}"></label><button id="sponsorLogoReset">Optische Grösse zurücksetzen</button><button id="sponsorLogoMatte">Hintergrund prüfen &amp; entfernen</button><p id="sponsorMatteStatus" role="status"></p>`;
    properties.querySelector("#sponsorLogoMatte").onclick = async (event) => {
      const button = event.currentTarget,
        project = p,
        currentRevision = revision,
        asset = p.logos.find((a) => a.id === logo.id);
      button.disabled = true;
      properties.querySelector("#sponsorMatteStatus").textContent =
        "Hintergrund wird untersucht …";
      try {
        const blob = await (await fetch(asset.data)).blob(),
          type = blob.type || "image/png",
          name =
            type === "image/jpeg"
              ? "Logo.jpg"
              : type === "image/webp"
                ? "Logo.webp"
                : "Logo.png",
          prepared = await sponsorImport(new File([blob], name, { type }));
        if (p !== project || revision !== currentRevision) return;
        if (!prepared.matte) {
          properties.querySelector("#sponsorMatteStatus").textContent =
            "Kein eindeutig einfarbiger Hintergrund erkannt. Das Logo bleibt unverändert.";
          return;
        }
        const config = clone(b.sponsors),
          { thumb, ...portable } = prepared,
          { data, purpose, background, ...metadata } = portable;
        checkpoint();
        portable.name = logo.name;
        p.logos.push(portable);
        for (const group of config.groups)
          group.logos = group.logos.map((l) =>
            l.id === logo.id
              ? { ...metadata, name: logo.name, mode: l.mode, scale: l.scale }
              : l,
          );
        sponsorSelection = prepared.id;
        sponsorApply(b.imageId, config);
        renderPanel();
      } catch (error) {
        if (properties.isConnected)
          properties.querySelector("#sponsorMatteStatus").textContent =
            error.message;
      } finally {
        button.disabled = false;
      }
    };
    properties.querySelector("#sponsorLogoMode").onchange = (e) => {
      checkpoint();
      apply(
        (s) =>
          (s.groups.flatMap((g) => g.logos).find((l) => l.id === logo.id).mode =
            e.target.value),
      );
      renderPanel();
    };
    properties.querySelector("#sponsorLogoSize").oninput = ({ target }) => {
      if (
        MKWFields.arithmeticDraft(target) ||
        !MKWFields.validate(target, true)
      )
        return;
      checkpoint();
      apply(
        (s) =>
          (s.groups
            .flatMap((g) => g.logos)
            .find((l) => l.id === logo.id).scale = Math.max(
            0.25,
            Math.min(2, MKWFields.number(target) / 100 || 1),
          )),
      );
      renderPanel();
    };
    properties.querySelector("#sponsorLogoReset").onclick = () => {
      checkpoint();
      apply(
        (s) =>
          (s.groups
            .flatMap((g) => g.logos)
            .find((l) => l.id === logo.id).scale = 1),
      );
      renderPanel();
    };
  }
}
async function sponsorRenderSettings() {
  const root = $("#settings-panel-sponsors");
  if (!root) return;
  root.innerHTML = '<p role="status">Sponsorgruppen werden geladen …</p>';
  const finishLoading = MKWUIControls.loading(root.firstElementChild);
  try {
    await sponsorLoadGroups(true);
    root.innerHTML = `<section class="sponsor-default-colour"><h3>Neue Sponsorenleisten</h3><label>Standard-Balkenfarbe<input id="defaultSponsorColour" type="color" aria-label="Standard-Balkenfarbe" value="${studioPreferences.sponsorColour}"></label></section><h3>Sponsorgruppen</h3><button id="newSponsorGroup">Gruppe hinzufügen</button><p class="sr-only" id="sponsorOrderHelp">Logos ziehen, um sie zu sortieren oder in eine andere Gruppe zu verschieben. Tastatur: Alt + Pfeiltasten.</p><div id="sponsorLibraryGroups">${sponsorGroups.map((g) => `<section class="sponsor-library-group" data-library-group="${esc(g.id)}"><div class="sponsor-project-heading"><label>Gruppenname<input data-sponsor-name="${esc(g.id)}" value="${esc(g.name)}" maxlength="80"></label><button class="icon-button" data-sponsor-move="${esc(g.id)}" data-direction="-1" aria-label="Gruppe nach vorne: ${esc(g.name)}">${studioIcon("up")}</button><button class="icon-button" data-sponsor-move="${esc(g.id)}" data-direction="1" aria-label="Gruppe nach hinten: ${esc(g.name)}">${studioIcon("down")}</button><button class="icon-button" data-sponsor-delete="${esc(g.id)}" aria-label="Gruppe löschen: ${esc(g.name)}">${studioIcon("trash")}</button></div><div class="sponsor-library-logos" data-sponsor-drop-group="${esc(g.id)}">${g.logos.map((l) => `<div class="sponsor-library-logo" draggable="true" tabindex="0" data-sponsor-drag="${esc(l.id)}" data-source-group="${esc(g.id)}" aria-label="${esc(l.name)} · Logo verschieben" aria-describedby="sponsorOrderHelp" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"><i class="sponsor-drag-handle" aria-hidden="true">${studioIcon("move")}</i><img src="${esc(l.thumb || "")}" alt="" draggable="false"><span>${esc(l.name)}</span><button class="icon-button" data-library-logo="${esc(l.id)}" data-library-group="${esc(g.id)}" aria-label="Logo aus Bibliothek entfernen: ${esc(l.name)}">${studioIcon("trash")}</button></div>`).join("")}</div><button data-sponsor-upload="${esc(g.id)}">Logos hinzufügen</button></section>`).join("")}</div><p id="sponsorLibraryStatus" role="status"></p>`;
    root.querySelector("#defaultSponsorColour").oninput = (event) => {
      studioPreferences.sponsorColour = event.target.value;
      studioApplyPreferences();
    };
    let committed = clone(sponsorGroups);
    const save = async (assets) => {
      try {
        const next = clone(sponsorGroups);
        await MKWSponsorLibrary.save(next, assets);
        committed = clone(next);
        sponsorRefreshOptions();
      } catch (error) {
        sponsorGroups = clone(committed);
        throw error;
      }
    };
    const reportFailure = (message) => {
      let field = root.querySelector("#sponsorLibraryStatus");
      if (!field) {
        field = document.createElement("p");
        field.id = "sponsorLibraryStatus";
        root.append(field);
      }
      MKWFields.notice(field, message, true);
    };
    const action = (fn) => async () => {
      if (root.getAttribute("aria-busy") === "true") return;
      const focused = document.activeElement;
      const controls = [...root.querySelectorAll("button,input")].map((el) => [
        el,
        el.disabled,
      ]);
      root.setAttribute("aria-busy", "true");
      controls.forEach(([el]) => (el.disabled = true));
      try {
        await fn();
      } catch (error) {
        await sponsorRenderSettings();
        reportFailure("Änderung nicht gespeichert: " + error.message);
      } finally {
        root.removeAttribute("aria-busy");
        controls.forEach(([el, disabled]) => {
          if (el.isConnected) el.disabled = disabled;
        });
        if (focused?.isConnected) focused.focus({ preventScroll: true });
        else
          root
            .querySelector("#newSponsorGroup")
            ?.focus({ preventScroll: true });
      }
    };
    sponsorBindOrdering(root, save);
    $("#newSponsorGroup").onclick = action(async () => {
      if (sponsorGroups.length >= 20)
        return status("Maximal 20 Sponsorgruppen.");
      sponsorGroups.push({ id: uid(), name: "Neue Gruppe", logos: [] });
      await save();
      await sponsorRenderSettings();
    });
    root.querySelectorAll("[data-sponsor-name]").forEach(
      (input) =>
        (input.onchange = action(async () => {
          sponsorGroups.find((g) => g.id === input.dataset.sponsorName).name =
            input.value.trim().slice(0, 80) || "Sponsorgruppe";
          await save();
        })),
    );
    root.querySelectorAll("[data-sponsor-move]").forEach(
      (btn) =>
        (btn.onclick = action(async () => {
          const index = sponsorGroups.findIndex(
              (g) => g.id === btn.dataset.sponsorMove,
            ),
            target = Math.max(
              0,
              Math.min(
                sponsorGroups.length - 1,
                index + Number(btn.dataset.direction),
              ),
            );
          if (index === target) return;
          const [group] = sponsorGroups.splice(index, 1);
          sponsorGroups.splice(target, 0, group);
          await save();
          await sponsorRenderSettings();
        })),
    );
    root.querySelectorAll("[data-sponsor-delete]").forEach(
      (btn) =>
        (btn.onclick = action(async () => {
          sponsorGroups = sponsorGroups.filter(
            (g) => g.id !== btn.dataset.sponsorDelete,
          );
          await save();
          await sponsorRenderSettings();
        })),
    );
    root.querySelectorAll("[data-library-logo]").forEach(
      (btn) =>
        (btn.onclick = action(async () => {
          const g = sponsorGroups.find(
            (g) => g.id === btn.dataset.libraryGroup,
          );
          g.logos = g.logos.filter((l) => l.id !== btn.dataset.libraryLogo);
          await save();
          await sponsorRenderSettings();
        })),
    );
    root.querySelectorAll("[data-sponsor-upload]").forEach(
      (btn) =>
        (btn.onclick = () => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".png,.svg,.jpg,.jpeg,.webp";
          input.multiple = true;
          input.id = "sponsorUploadInput";
          input.hidden = true;
          $("#sponsorUploadInput")?.remove();
          root.append(input);
          input.oncancel = () => input.remove();
          input.onchange = async () => {
            input.remove();
            const group = sponsorGroups.find(
              (g) => g.id === btn.dataset.sponsorUpload,
            );
            if (!group) return;
            const controls = [...root.querySelectorAll("button,input")];
            for (const control of controls) control.disabled = true;
            let count = 0;
            const finishUpload = MKWUIControls.loading("#sponsorLibraryStatus");
            try {
              for (const file of input.files) {
                if (group.logos.length >= 30)
                  throw Error("Maximal 30 Logos pro Gruppe.");
                $("#sponsorLibraryStatus").textContent =
                  `Logo ${++count} / ${input.files.length}: ${file.name} · Freistellen und optische Grösse berechnen …`;
                await new Promise((r) => requestAnimationFrame(r));
                const asset = await sponsorImport(file);
                group.logos.push(
                  (({ data, purpose, background, ...meta }) => meta)(asset),
                );
                await save([asset]);
              }
              await sponsorRenderSettings();
            } catch (e) {
              await sponsorRenderSettings();
              reportFailure("Import nicht vollständig: " + e.message);
            } finally {
              finishUpload();
            }
          };
          input.click();
        }),
    );
  } catch (e) {
    root.textContent =
      "Sponsorbibliothek konnte nicht geladen werden: " + e.message;
  } finally {
    finishLoading();
  }
}
document.addEventListener(
  "toggle",
  (event) => {
    if (event.target.matches?.(".text-type-picker") && event.target.open)
      sponsorLoadGroups()
        .then(sponsorRefreshOptions)
        .catch((e) => status(e.message));
  },
  true,
);
document.addEventListener("click", (event) => {
  const settings = event.target.closest?.("[data-sponsor-settings]"),
    edit = event.target.closest?.("[data-sponsor-edit]");
  if (settings) {
    $("#settings").click();
    $("#settings-tab-sponsors").click();
  }
  if (edit) sponsorOpenProperties(edit.dataset.sponsorEdit);
});
document.addEventListener("change", async (event) => {
  const el = event.target;
  try {
    if (el.matches("[data-sponsor-group]"))
      await sponsorToggleGroup(
        el.dataset.sponsorImage,
        el.dataset.sponsorGroup,
        el.checked,
      );
    if (el.matches("[data-sponsor-enable]")) {
      await sponsorLoadGroups();
      const b = p.boards.find((b) => b.imageId === el.dataset.sponsorEnable);
      if (!b) return;
      if (!b.sponsors?.groups.length && el.checked) {
        if (!sponsorGroups.some((g) => g.logos.length)) {
          el.checked = false;
          $("#settings").click();
          $("#settings-tab-sponsors").click();
          return;
        }
        checkpoint();
        const config = clone(b.sponsors || sponsorDefaults());
        config.enabled = true;
        sponsorApply(b.imageId, config);
        sponsorOpenProperties(b.imageId);
      } else {
        checkpoint();
        const config = clone(b.sponsors || sponsorDefaults());
        config.enabled = el.checked;
        sponsorApply(b.imageId, config);
        sponsorOpenProperties(b.imageId);
      }
    }
  } catch (e) {
    status(e, "error");
  }
});

// FD and Designer edit the same saved board configuration, not device defaults.
async function openSponsorStrip(boards, scope, trigger, slides = []) {
  if (busy || !boards.length || $("#sponsorStripDialog")) return;
  const project = p,
    startingRevision = revision,
    config = clone(boards[0].sponsors || sponsorDefaults()),
    showSlides = slides.length > 0;
  let templates = [],
    loadError = "";
  try {
    templates = await sponsorLoadGroups();
  } catch {
    loadError =
      "Die Bibliothek konnte nicht geladen werden. Ausblenden ist weiterhin möglich.";
  }
  if (
    p !== project ||
    revision !== startingRevision ||
    $("#sponsorStripDialog")
  )
    return;
  const groups = [
    ...config.groups,
    ...templates.filter(
      (group) => !config.groups.some((saved) => saved.id === group.id),
    ),
  ];
  const slideRows = new Map();
  slides.forEach((slide, index) => {
    if (!slideRows.has(slide.row))
      slideRows.set(slide.row, { name: slide.rowName, entries: [] });
    slideRows.get(slide.row).entries.push({ ...slide, index });
  });
  function slideTile({ board, label, number, ratio, index }) {
    const visible =
      board.sponsors?.enabled &&
      board.sponsors.groups?.some(
        (group) =>
          group.enabled !== false &&
          group.logos.some((logo) => logo.enabled !== false),
      );
    const width = Math.round(Math.min(106, Math.max(57, (ratio || 1) * 57)));
    return `<label class="sponsor-slide-tile" style="--sponsor-tile-width:${width}px" title="${esc(label)}${visible ? " · Leiste sichtbar" : ""}">
      <input type="checkbox" data-slide-target="${index}" aria-label="${esc(label)}${visible ? ", Leiste sichtbar" : ""}" ${boards.includes(board) ? "checked" : ""}>
      <span class="sponsor-slide-tile-number" aria-hidden="true">${number}</span>
      <span class="sponsor-slide-tile-check" aria-hidden="true">✓</span>
      ${visible ? '<small aria-hidden="true">Sichtbar</small>' : ""}
    </label>`;
  }
  const dialog = document.createElement("dialog");
  dialog.id = "sponsorStripDialog";
  dialog.className = "campaign-sponsor-dialog";
  dialog.setAttribute("aria-labelledby", "sponsorStripTitle");
  dialog.setAttribute("aria-describedby", "sponsorStripScope");
  dialog.innerHTML = `<form>
    <div class="sponsor-strip-heading">
      <span class="sponsor-strip-emblem" aria-hidden="true">${studioIcon("sponsors")}</span>
      <div><h2 id="sponsorStripTitle">Sponsorenleiste</h2><p id="sponsorStripScope" data-scope></p></div>
    </div>
    <div class="sponsor-strip-body">
      <label class="sponsor-strip-switch"><span>Sponsorenleiste anzeigen</span><input type="checkbox" role="switch" data-enabled ${config.enabled ? "checked" : ""} autofocus></label>
      ${
        showSlides
          ? `<fieldset class="sponsor-strip-groups sponsor-strip-slides">
        <legend>Auf Slides anwenden</legend>
        <p>Nur markierte Slides werden geändert. «Sichtbar» zeigt, wo die Leiste aktuell eingeblendet ist.</p>
        <label class="sponsor-slide-choice"><input type="checkbox" data-slides-all>Alle Slides auswählen</label>
        <div class="sponsor-slide-list">${[...slideRows.entries()]
          .map(
            ([row, { name, entries }]) =>
              `<div class="sponsor-slide-section" data-sponsor-slide-row="${row}">
            <p id="sponsorSlideRow${row}" class="sponsor-slide-row-name">${esc(name)}</p>
            <div class="sponsor-slide-row" role="group" aria-labelledby="sponsorSlideRow${row}">${entries.map(slideTile).join("")}</div>
          </div>`,
          )
          .join("")}</div>
      </fieldset>`
          : ""
      }
      <section aria-labelledby="sponsorStripAppearance" class="sponsor-strip-card">
        <h3 id="sponsorStripAppearance">Darstellung</h3>
        <div class="sponsor-strip-fields">
          <label>Kante<select data-edge>${options(
            [
              ["auto", "Automatisch"],
              ["top", "Oben"],
              ["right", "Rechts"],
              ["bottom", "Unten"],
              ["left", "Links"],
            ],
            config.edge || "auto",
          )}</select></label>
          <label>Logos und Gruppenüberschriften<select data-logo-mode>${options(
            [
              ["auto", "Wie bisher / automatisch"],
              ["black", "Schwarz"],
              ["white", "Weiss"],
            ],
            config.logoMode || "auto",
          )}</select></label>
        </div>
        <label>Mindestdicke bei 1080 px<input ${MKWFields.arithmeticAttributes} min="120" max="600" step="any" data-height value="${config.height}" required></label>
        <div class="sponsor-strip-background">
          <label class="sponsor-strip-switch"><span>Transparenter Balken</span><input type="checkbox" role="switch" data-transparent ${config.transparent ? "checked" : ""}></label>
          <label class="sponsor-strip-colour">Balkenfarbe<input type="color" data-colour value="${esc(config.colour)}"></label>
        </div>
      </section>
      <fieldset class="sponsor-strip-groups"><legend>Sponsorgruppen</legend>${groups.map((g) => `<label><input type="checkbox" data-group="${esc(g.id)}" ${config.groups.some((saved) => saved.id === g.id && saved.enabled) ? "checked" : ""}>${esc(g.name)}</label>`).join("") || "<p>Lege Gruppen zuerst in den Einstellungen an.</p>"}</fieldset>
      <p data-error role="status"></p>
    </div>
    <div class="studio-feedback-actions sponsor-strip-actions">
      <button type="button" data-cancel>Abbrechen</button>
      <button type="button" data-hide>Sponsorenleiste ausblenden</button>
      <button type="submit" class="primary" data-apply>Übernehmen</button>
    </div>
  </form>`;
  const field = (name) => dialog.querySelector(`[data-${name}]`);
  const slideInputs = [...dialog.querySelectorAll("[data-slide-target]")],
    allSlides = field("slides-all"),
    selected = () => slideInputs.filter((input) => input.checked),
    selectedBoards = () =>
      showSlides
        ? selected().map((input) => slides[+input.dataset.slideTarget].board)
        : boards,
    current = (targets) =>
      p === project &&
      revision === startingRevision &&
      targets.length > 0 &&
      targets.every((board) => p.boards.includes(board));
  let saving = false;
  function canApply(targets) {
    if (current(targets)) return true;
    field("error").textContent =
      "Das Projekt hat sich geändert. Öffne den Dialog erneut.";
    return false;
  }
  function hideStrips(targets) {
    if (saving || !canApply(targets)) return;
    const enabled = targets.filter((board) => board.sponsors?.enabled);
    if (enabled.length) {
      checkpoint();
      for (const board of enabled) board.sponsors.enabled = false;
      changed();
    }
    dialog.close();
  }
  function syncTargets() {
    field("apply").formNoValidate = !field("enabled").checked;
    if (!showSlides) {
      field("scope").textContent = scope;
      return;
    }
    const count = selected().length;
    allSlides.checked = count === slides.length;
    allSlides.indeterminate = count > 0 && count < slides.length;
    field("apply").disabled = !count;
    field("hide").textContent = !count
      ? "Aktive Seite ausblenden"
      : "Auswahl ausblenden";
    field("scope").textContent = count
      ? count === 1
        ? `Gilt nur für diese Seite: ${slides[+selected()[0].dataset.slideTarget].label}.`
        : count === slides.length
          ? `Gilt für alle ${count} Slides.`
          : `Gilt für ${count} ausgewählte Slides.`
      : "Wähle mindestens einen Slide aus.";
  }
  if (showSlides) {
    for (const input of slideInputs) {
      input.onchange = syncTargets;
      input.onfocus = () =>
        input
          .closest("label")
          .scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    allSlides.onchange = () => {
      for (const input of slideInputs) input.checked = allSlides.checked;
      syncTargets();
    };
  }
  syncTargets();
  field("error").textContent = loadError;
  field("enabled").onchange = syncTargets;
  field("hide").onclick = () => {
    const targets = selectedBoards();
    hideStrips(targets.length ? targets : boards);
  };
  field("cancel").onclick = () => dialog.close();
  field("transparent").onchange = () =>
    (field("colour").disabled = field("transparent").checked);
  field("transparent").onchange();
  const details = trigger?.closest("details"),
    rowId = trigger?.closest("[data-campaign-row]")?.dataset.campaignRow;
  if (details) {
    details.open = false;
    MKWCampaignCardUI.release();
  }
  dialog.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const apply = field("apply");
    if (apply.disabled) return;
    const targets = selectedBoards();
    if (!canApply(targets)) return;
    if (!field("enabled").checked) {
      hideStrips(targets);
      return;
    }
    const next = {
      ...config,
      enabled: field("enabled").checked,
      edge: field("edge").value,
      transparent: field("transparent").checked,
      colour: field("colour").value,
      logoMode: field("logo-mode").value,
      height: MKWFields.number(field("height")),
      groups: groups.flatMap((group) => {
        const selected = dialog.querySelector(
          `[data-group="${CSS.escape(group.id)}"]`,
        ).checked;
        if (!selected && !config.groups.some((saved) => saved.id === group.id))
          return [];
        return [
          {
            ...group,
            enabled: selected,
            logos: group.logos.map(({ thumb, ...logo }) => ({
              ...logo,
              mode: logo.mode ?? "auto",
              scale: logo.scale ?? 1,
            })),
          },
        ];
      }),
    };
    saving = true;
    apply.disabled = true;
    field("hide").disabled = true;
    for (const input of slideInputs) input.disabled = true;
    if (allSlides) allSlides.disabled = true;
    try {
      const assets = [
          ...new Set(
            next.groups.flatMap((g) => g.logos.map((logo) => logo.id)),
          ),
        ],
        missing = assets.filter(
          (id) => !p.logos.some((asset) => asset.id === id),
        ),
        loaded = await Promise.all(
          missing.map((id) => MKWSponsorLibrary.logo(id)),
        );
      if (!current(targets) || !dialog.open) return;
      if (loaded.some((asset) => !asset))
        throw Error("Sponsorlogo fehlt in der Bibliothek.");
      const logos = [...p.logos, ...loaded.map(({ thumb, ...asset }) => asset)];
      MKWSponsors.validate({ logos, boards: [{ sponsors: next }] });
      checkpoint();
      p.logos = logos;
      for (const board of targets) board.sponsors = clone(next);
      changed();
      dialog.close();
    } catch (error) {
      field("error").textContent = error.message;
    } finally {
      saving = false;
      apply.disabled = false;
      field("hide").disabled = false;
      for (const input of slideInputs) input.disabled = false;
      if (allSlides) allSlides.disabled = false;
      syncTargets();
    }
  };
  dialog.onclose = () => {
    dialog.remove();
    const target = details ? details.querySelector("summary") : trigger;
    const replacement = rowId
      ? document.querySelector(
          `[data-campaign-row="${CSS.escape(rowId)}"] summary`,
        )
      : $("#designerSponsors");
    (target?.isConnected ? target : replacement)?.focus({
      preventScroll: true,
    });
  };
  document.body.append(dialog);
  dialog.showModal();
}
