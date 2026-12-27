"use strict";
const MKWSpreadUI = (() => {
  const model = MKWSpreadLayoutModel,
    policy = MKWCarouselPolicy;
  let selected = new Set(),
    selectedArtboard = null,
    focusedPage = null,
    anchor = null,
    project = null,
    pendingMove = null,
    disposeList = () => {},
    repaintFrame = 0,
    advancedOpen = false;
  const active = () => model.active(p.carousel);
  function reset() {
    if (project !== p.projectId) {
      selected.clear();
      selectedArtboard = null;
      focusedPage = null;
      anchor = null;
      pendingMove = null;
      project = p.projectId;
    }
    const ids = new Set(p.carousel.artboards?.map((a) => a.id));
    selected = new Set([...selected].filter((id) => ids.has(id)));
    if (!selected.size && p.carousel.artboards?.[carouselUI.slide ?? 0])
      selected.add(p.carousel.artboards[carouselUI.slide ?? 0].id);
  }
  function announce(message) {
    let node = document.querySelector("#spreadStatus");
    if (!node) {
      node = document.createElement("p");
      node.id = "spreadStatus";
      node.className = "visually-hidden";
      node.setAttribute("role", "status");
      node.setAttribute("aria-live", "polite");
      document.body.append(node);
    }
    node.textContent = message;
  }
  function commit(
    action,
    message = "Seitenstruktur aktualisiert.",
    focus = true,
  ) {
    if (busy || p.campaign) return false;
    try {
      carouselEndText();
      const previous = p.carousel,
        next = model.plan(previous, action, carouselPaintBounds, uid);
      if (JSON.stringify(next) === JSON.stringify(previous)) return false;
      const oldBoards = new Map(
        previous.artboards?.map((a, i) => [a.id, p.boards[i]]) ||
          next.artboards
            .slice(0, previous.n)
            .map((a, i) => [a.id, p.boards[i]]),
      );
      let im = p.images[0];
      const added = next.artboards.filter((a) => !oldBoards.has(a.id));
      if (added.length && !im) {
        const canvas = makeCanvas(1, 1),
          data = canvas.toDataURL();
        canvas.width = canvas.height = 0;
        im = {
          id: uid(),
          name: "Designer",
          data,
          original: data,
          width: next.w,
          height: next.h,
        };
      }
      const boards = next.artboards.map((a, i) => ({
        ...(oldBoards.get(a.id) || basicBoard(im, a.w, a.h)),
        w: a.w,
        h: a.h,
        carouselSlide: i,
      }));
      const candidate = {
        ...p,
        carousel: next,
        boards,
        images: im && !p.images.includes(im) ? [...p.images, im] : p.images,
      };
      validate(candidate);
      validateCarousel(candidate);
      checkpoint();
      p.carousel = next;
      p.boards = boards;
      p.images = candidate.images;
      if (added.length) {
        selected = new Set(added.map((a) => a.id));
        focusedPage = added[0].id;
        selectedArtboard = null;
      } else
        selected = new Set(
          [...selected].filter((id) => next.artboards.some((a) => a.id === id)),
        );
      if (!selected.size && action.type === "row-slide") {
        const oldGroup = previous.pageStructure.groups.find((g) =>
            g.includes(action.ids[0]),
          ),
          groupIndex = previous.pageStructure.groups.indexOf(oldGroup),
          nextGroup = next.pageStructure.groups[groupIndex];
        if (nextGroup?.length)
          selected.add(
            nextGroup[
              Math.min(oldGroup.indexOf(action.ids[0]), nextGroup.length - 1)
            ],
          );
      }
      if (!selected.size && next.n)
        selected.add(
          next.artboards[Math.min(carouselUI.slide ?? 0, next.n - 1)].id,
        );
      carouselSelection = null;
      carouselUI.ids.clear();
      const focusId =
        typeof focus === "string" && next.artboards.some((a) => a.id === focus)
          ? focus
          : next.artboards.find((a) => selected.has(a.id))?.id;
      carouselUI.slide = next.artboards.findIndex((a) => a.id === focusId);
      if (carouselUI.slide < 0) carouselUI.slide = null;
      if (focus && focusId) {
        focusedPage = focusId;
        const group = next.pageStructure?.groups.findIndex((ids) =>
          ids.includes(focusId),
        );
        MKWPagesPanel.reveal(next.pageStructure?.artboardInfo[group]?.id);
      }
      pendingMove = null;
      changed();
      if (added.length && carouselUI.slide !== null)
        carouselSlideCenter(carouselUI.slide);
      announce(message);
      if (focus)
        requestAnimationFrame(() => {
          const list = document.querySelector("#spreadPages");
          list?.focus({ preventScroll: true });
          const target =
            list &&
            document.getElementById(list.getAttribute("aria-activedescendant"));
          (target || list)?.scrollIntoView({
            block: "nearest",
            inline: "nearest",
          });
        });
      return true;
    } catch (error) {
      const node = document.querySelector("#spreadError");
      if (node) node.textContent = error.message;
      status(error, "error");
      announce(error.message);
      return false;
    }
  }
  function choose(id, event = {}, open = true) {
    const ids = p.carousel.artboards.map((a) => a.id);
    if (event.shiftKey && anchor && ids.includes(anchor)) {
      const a = ids.indexOf(anchor),
        b = ids.indexOf(id);
      if (!event.metaKey && !event.ctrlKey) selected.clear();
      for (const v of ids.slice(Math.min(a, b), Math.max(a, b) + 1))
        selected.add(v);
    } else if (event.metaKey || event.ctrlKey) {
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      anchor = id;
    } else {
      selected.clear();
      selected.add(id);
      anchor = id;
    }
    selectedArtboard = null;
    focusedPage = id;
    if (open) {
      carouselUI.ids.clear();
      carouselSelection = null;
      carouselUI.slide = ids.indexOf(id);
    }
  }
  function panel(host) {
    disposeList();
    disposeList = () => {};
    if (!p.carousel) return;
    reset();
    const c = p.carousel,
      s = c.pageStructure,
      initialMode = s?.mode || (policy.isFree(c) ? "single" : "spreads"),
      section = document.createElement("section");
    section.className = "carousel-property-section spread-panel";
    section.dataset.inspectorSection = "content";
    section.innerHTML = `<div class="spread-heading"><h4 id="spreadTitle" data-inspector-anchor="content">Seiten organisieren</h4></div><div class="spread-modes" role="radiogroup" aria-label="Seitenanordnung"><label><input type="radio" name="spreadMode" value="single" ${initialMode === "single" ? "checked" : ""}>Einzelseiten</label><label title="Ermöglicht bis zu 20 verbundene Seiten. Die vorhandene Gestaltung bleibt unverändert; Seiten mit Zusammenfügen verbinden."><input type="radio" name="spreadMode" value="spreads" ${initialMode === "spreads" ? "checked" : ""}>Artboards (1–20 Slides)</label></div>${!s ? '<div class="pages-legacy-preview"></div><button id="spreadEnable">Vorhandene Reihe organisieren</button>' : `<label class="spread-shuffle"><input id="spreadShuffle" type="checkbox" ${s.shuffle ? "checked" : ""}>Automatisches Nachrücken</label><div id="spreadPages" class="spread-pages" role="listbox" aria-labelledby="spreadTitle" aria-multiselectable="true" tabindex="0" aria-describedby="spreadKeys"></div><p id="spreadKeys" class="visually-hidden">Mit Pfeiltasten navigieren, mit Eingabe auswählen. Mehrfachauswahl: Umschalt oder ⌘/Strg. Zum Verschieben Leertaste, Pfeile und Eingabe drücken. Aktionen: Umschalt + F10 oder Menütaste.</p><p id="spreadEmpty" ${c.n ? "hidden" : ""}>Noch keine Reihen.</p><div class="spread-selection" hidden><span id="spreadCount"></span><button type="button" id="spreadSelectionActions" aria-haspopup="menu">Auswahl bearbeiten</button></div><button type="button" id="spreadAdd">${studioIcon("plus")}<span>${c.n ? "Neue Reihe" : "Erste Reihe erstellen"}</span></button><div class="spread-actions"><button data-spread-action="join">Zusammenfügen</button><button data-spread-action="split">Trennen</button><button data-spread-action="more">Weitere Aktionen</button></div><div class="spread-fields"><label>Artboards der Auswahl formatieren<select id="spreadFormat"><option value="">Format wählen …</option><option value="1080x1920">9:16 · 1080 × 1920</option><option value="1080x1080">1:1 · 1080 × 1080</option><option value="1080x1350">4:5 · 1080 × 1350</option><option value="custom">Eigene Grösse …</option></select></label></div><details class="spread-advanced"><summary>Dokumenteinstellungen</summary><label>Bindung<select id="spreadBinding"><option value="left" ${s.binding === "left" ? "selected" : ""}>Links (Leserichtung →)</option><option value="right" ${s.binding === "right" ? "selected" : ""}>Rechts (Leserichtung ←)</option></select></label><label>Erste Seitennummer<input id="spreadNumber" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="1" max="999999" step="1" value="${s.startNumber}"></label><label>Abstand zwischen Bögen (px)<input id="spreadGap" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="32" max="1000" step="1" value="${s.gap}"></label><label>Anschnitt-Hilfe (px)<input id="spreadBleed" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="0" max="100" step="1" value="${s.bleed}"></label><p class="spread-note">Anschnitt ist eine Anzeigehilfe. Der Export bleibt im Seiten-Endformat; keine Schnittmarken oder CMYK-Ausgabe.</p></details>`}<p id="spreadError" role="status"></p>`;
    if (s && model.mixedGroups(c).length) {
      const warning = document.createElement("p");
      warning.className = "spread-note";
      warning.setAttribute("role", "status");
      warning.textContent =
        "Dieses ältere Projekt enthält unterschiedliche Slideformate innerhalb eines Artboards. Wähle dessen Überschrift und übernimm ein gemeinsames Format. Die vorhandenen Inhalte wurden nicht verändert.";
      section.querySelector("#spreadError").before(warning);
    }
    const advanced = document.createElement("details"),
      summary = document.createElement("summary");
    advanced.className = "spread-compat";
    summary.textContent = "Erweiterte Seitenverwaltung";
    summary.dataset.inspectorAnchor = "layout";
    advanced.append(summary);
    advanced.open = advancedOpen;
    advanced.ontoggle = () => {
      if (advanced.isConnected) advancedOpen = advanced.open;
    };
    for (const node of [
      ...section.querySelectorAll(
        ":scope > .spread-modes,:scope > .spread-shuffle,:scope > .spread-actions,:scope > .spread-fields,:scope > .spread-advanced",
      ),
    ])
      advanced.append(node);
    section.append(advanced);
    const heading = section.querySelector(".spread-heading");
    if (!s) {
      const add = document.createElement("button");
      add.type = "button";
      add.id = "spreadNewRow";
      add.innerHTML = studioIcon("plus") + "<span>Neue Reihe</span>";
      add.onclick = () => MKWSpreadUI.addSpread();
      heading.append(add);
      if (!c.n) add.querySelector("span").textContent = "Erste Reihe erstellen";
    } else {
      const add = section.querySelector("#spreadAdd");
      heading.append(add);
      if (!c.n) section.querySelector("#spreadPages").hidden = true;
    }
    host.append(section);
    for (const radio of section.querySelectorAll("[name=spreadMode]")) {
      const applyMode = () => {
        if (p.carousel === c)
          commit({ type: "mode", mode: radio.value }, "Seitenmodus geändert.");
      };
      radio.onchange = applyMode;
      radio.onclick = () => {
        if (!s && radio.checked) applyMode();
      };
    }
    if (!s) {
      disposeList = previewUnstructured(section, p, c);
      section.querySelector("#spreadEnable").onclick = () =>
        commit({ type: "enable" }, "Seitenverwaltung aktiviert.");
      return;
    }
    section.querySelector("#spreadShuffle").onchange = (e) =>
      commit(
        { type: "settings", shuffle: e.target.checked },
        "Bogen-Zuordnung aktualisiert.",
      );
    for (const [selector, key] of [
      ["#spreadBinding", "binding"],
      ["#spreadNumber", "startNumber"],
      ["#spreadGap", "gap"],
      ["#spreadBleed", "bleed"],
    ])
      section.querySelector(selector)[
        key === "binding" ? "onchange" : "oninput"
      ] = ({ target }) => {
        if (
          key !== "binding" &&
          (MKWFields.arithmeticDraft(target) ||
            !MKWFields.validate(target, true))
        )
          return;
        commit({
          type: "settings",
          [key]: key === "binding" ? target.value : MKWFields.number(target),
        });
      };
    section.querySelector("#spreadAdd").onclick = () =>
      commit(
        { type: "add", count: 1, spread: true, ids: [...selected] },
        "Neues Artboard hinzugefügt.",
      );
    for (const b of section.querySelectorAll("[data-spread-action]"))
      b.onclick = () => action(b.dataset.spreadAction);
    const selectionMenu = section.querySelector("#spreadSelectionActions");
    selectionMenu.onclick = () =>
      menu(null, [...selected][0], selectionMenu, true);
    MKWUIMenu.trigger(selectionMenu);
    section.querySelector("#spreadFormat").onchange = (e) =>
      format(e.target.value);
    list(section);
  }
  function actionsState(host) {
    const c = p.carousel,
      size = selected.size;
    host.querySelector("#spreadCount").textContent =
      `${size} Slides ausgewählt`;
    for (const b of host.querySelectorAll("[data-spread-action]"))
      b.disabled =
        b.dataset.spreadAction === "add-pair"
          ? c.n > model.maxPages - 2
          : b.dataset.spreadAction === "join"
            ? size < 2
            : b.dataset.spreadAction === "rename"
              ? size !== 1
              : !size;
    host.querySelector(".spread-selection").hidden =
      size < 2 || !!selectedArtboard;
    host.querySelector("#spreadAdd").disabled = c.n >= model.maxPages;
    host.querySelector("#spreadFormat").disabled = !size;
  }
  function list(host) {
    const project = p,
      c = project.carousel,
      rowId = carouselRow()?.info.id,
      boardView = !!selectedArtboard;
    disposeList = MKWPagesPanel.mount(host, {
      c,
      selected,
      rowId,
      focused: focusedPage || selectedArtboard,
      esc,
      icon: studioIcon,
      choose,
      commit,
      announce,
      actionsState: () => actionsState(host),
      openPage: (id) => {
        const index = c.artboards.findIndex((a) => a.id === id);
        if (index < 0) return;
        selectedArtboard = null;
        focusedPage = id;
        carouselUI.slide = index;
        carouselUI.ids.clear();
        carouselSelection = null;
        const nextRow = carouselRow()?.info.id;
        if (boardView || rowId !== nextRow || !MKWArtboardUI.selectPage(index))
          carouselPanel();
        const scroll = $("#carouselProperties").scrollTop;
        carouselPresentInspector();
        $("#carouselProperties").scrollTop = scroll;
        carouselDrawSelection();
        carouselSlideControls();
        carouselSlideCenter(index);
        requestAnimationFrame(() => {
          const list = document.querySelector("#spreadPages"),
            focus = document.activeElement;
          if (
            list &&
            !(list.contains(focus) && focus !== list) &&
            !focus?.closest('[role="menu"],dialog[open]')
          )
            list.focus({ preventScroll: true });
        });
      },
      highlightBoard: (id, ids) => {
        selectedArtboard = id;
        focusedPage = null;
        carouselUI.slide = c.artboards.findIndex((a) => a.id === ids[0]);
        carouselSelection = null;
        carouselUI.ids.clear();
        carouselPanel();
        const scroll = $("#carouselProperties").scrollTop;
        carouselPresentInspector();
        $("#carouselProperties").scrollTop = scroll;
        carouselDrawSelection();
        carouselSlideControls();
        carouselSlideCenter(carouselUI.slide);
        requestAnimationFrame(() => {
          const list = document.querySelector("#spreadPages"),
            focus = document.activeElement;
          if (
            list &&
            !(list.contains(focus) && focus !== list) &&
            !focus?.closest('[role="menu"],dialog[open]')
          )
            list.focus({ preventScroll: true });
        });
      },
      preview: (id, canvas, current) =>
        previewPage(
          project,
          c,
          id,
          canvas,
          () => current() && p === project && p.carousel === c,
        ),
      remove,
      renamePage: rename,
      pageMenu: menu,
      renameBoard,
      rowMenu,
      boardSelected: () => !!selectedArtboard,
      currentPage: () => c.artboards[carouselUI.slide]?.id,
      maxPages: model.maxPages,
      addPage,
    });
  }
  function previewUnstructured(section, project, c) {
    const strip = section.querySelector(".pages-legacy-preview");
    if (!c.n) return () => {};
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Vorschau der vorhandenen Slides");
    const scroll = strip.closest("#carouselProperties");
    let disposed = false;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (disposed || !isIntersecting || !target.isConnected) continue;
          observer.unobserve(target);
          previewPage(
            project,
            c,
            Number(target.dataset.legacyPreview),
            target.firstElementChild,
            () =>
              !disposed &&
              target.isConnected &&
              p === project &&
              p.carousel === c,
          );
        }
      },
      { root: scroll, rootMargin: "180px 0px" },
    );
    strip.innerHTML = policy
      .frames(c)
      .map((a, index) => {
        const slide = policy.slideInfo(c, index),
          ratio = Math.min(56 / a.w, 64 / a.h);
        return `<button type="button" class="pages-legacy-thumb" data-slide-preview="${index}" aria-label="${esc(slide.label)}${slide.title === slide.label ? "" : ": " + esc(slide.title)}" ${index === carouselUI.slide ? 'aria-current="page"' : ""}><span class="pages-paper" aria-hidden="true" data-legacy-preview="${index}" style="width:${Math.round(a.w * ratio)}px;height:${Math.round(a.h * ratio)}px;background:${a.bg}"><canvas width="1" height="1"></canvas></span><span>${index + 1}</span></button>`;
      })
      .join("");
    for (const btn of strip.children) {
      observer.observe(btn.firstElementChild);
      btn.onclick = () => {
        carouselSlideSelect(Number(btn.dataset.slidePreview));
        document
          .querySelector(`[data-slide-preview="${btn.dataset.slidePreview}"]`)
          ?.focus({ preventScroll: true });
      };
    }
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }
  async function previewPage(project, c, id, canvas, current) {
    if (!current()) return;
    const index =
      typeof id === "number" ? id : c.artboards.findIndex((a) => a.id === id);
    if (index < 0 || index >= c.n) return;
    const a = policy.frame(c, index);
    if (!a) return;
    const token = MKWPagePreviewCache.tokens(project),
      relevant = c.objects.filter(
        (o) =>
          carouselObjectVisible(o, c) &&
          (!MKWCarouselPolicy.contentFrame(c, o) ||
            policy.intersects(MKWCarouselPolicy.contentFrame(c, o), a)) &&
          (!o.pageFragment || o.pageId === a.id) &&
          MKWCarouselPolicy.intersects(carouselPaintBounds(o), a),
      );
    const assets = [
        ...new Set(
          relevant.flatMap((o) => [
            "image:" + o.imageId,
            "image:" + o.strokeImageId,
            "logo:" + o.source,
          ]),
        ),
      ].map((id) => [id, token(id)]),
      fonts = project.fonts.map((f) => [f.role, token("font:" + f.role)]);
    const objects = relevant.map((o) => ({
      ...o,
      x: o.x - a.x,
      y: o.y - a.y,
      id: undefined,
      pageId: undefined,
      name: undefined,
      locked: undefined,
      imageSourceId: undefined,
      effectSeed: o.effectSeed ?? (o.effects?.noise ? o.id : undefined),
    }));
    const sponsors = project.boards[index]?.sponsors;
    const sponsorIDs = new Set(
      sponsors?.groups.flatMap((group) => group.logos.map((logo) => logo.id)),
    );
    const fingerprint = JSON.stringify([
      a.w,
      a.h,
      a.bg,
      objects,
      c.folders
        ?.filter((f) => relevant.some((o) => o.folderId === f.id))
        .map((f) => ({
          id: f.id,
          visible: f.visible,
          blur: carouselEffectValue(f, "blur"),
          noise: carouselEffectValue(f, "noise"),
          // Folder grain is seeded by document coordinates.
          origin: carouselEffectValue(f, "noise") ? [a.x, a.y] : undefined,
        })),
      assets,
      sponsors,
      [...sponsorIDs].map((id) => token("logo:" + id)),
      fonts,
      fontStatus,
      MKWTextHyphen.version,
    ]);
    const view = {
      ...project,
      images: project.images.map((a) => ({ ...a })),
      logos: project.logos.map((a) => ({ ...a })),
      fonts: project.fonts.map((a) => ({ ...a })),
      carousel: {
        ...c,
        artboards: c.artboards?.map((a) => ({ ...a })),
        folders: clone(c.folders || []),
        objects: relevant.map(clone),
      },
    };
    let loading = null,
      finishLoading = () => {};
    const timer = setTimeout(() => {
      if (!current()) return;
      loading = document.createElement("span");
      loading.className = "pages-preview-loading";
      loading.setAttribute("aria-hidden", "true");
      canvas.parentElement.append(loading);
      finishLoading = MKWUIControls.loading(loading);
    }, 150);
    try {
      const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(fingerprint),
        ),
        key = [...new Uint8Array(digest)]
          .map((v) => v.toString(16).padStart(2, "0"))
          .join("");
      if (!current()) return;
      const preview = await MKWPagePreviewCache.get(
        project,
        key,
        async (isCurrent) => {
          const scale = Math.min(64 / a.w, 80 / a.h),
            out = makeCanvas(
              Math.max(1, Math.round(a.w * scale)),
              Math.max(1, Math.round(a.h * scale)),
            );
          await carouselPaint(
            out.getContext("2d"),
            index,
            scale,
            false,
            null,
            null,
            isCurrent,
            previewImage,
            view,
          );
          return out;
        },
        current,
      );
      if (preview && current()) {
        canvas.width = preview.width;
        canvas.height = preview.height;
        canvas.getContext("2d").drawImage(preview, 0, 0);
      }
    } catch (error) {
      if (current()) announce("Vorschau nicht verfügbar: " + error.message);
    } finally {
      clearTimeout(timer);
      finishLoading();
      loading?.remove();
    }
  }
  function rowMenu(group, trigger, returnFocus = trigger) {
    document.querySelector("#spreadRowMenu")?.remove();
    const { info, ids } = group,
      c = p.carousel,
      rows = c.pageStructure.artboardInfo,
      index = rows.findIndex((row) => row.id === info.id);
    if (index < 0) return;
    const popup = document.createElement("div");
    popup.id = "spreadRowMenu";
    popup.className = "carousel-effect-menu pages-action-menu";
    popup.setAttribute("role", "menu");
    popup.setAttribute("popover", "auto");
    popup.setAttribute("aria-label", `Reihenaktionen: ${info.name}`);
    const settings = [
      ["rename", "Reihe umbenennen", false, () => renameBoard(info)],
      ["format", "Format & Schutzzone …", false, () => rowFormat(group)],
      [
        "edit",
        "Reihe bearbeiten (1–20 Slides) …",
        false,
        () => editSpread(ids[0]),
      ],
      [
        "duplicate",
        "Reihe duplizieren",
        ids.length + c.n > model.maxPages,
        () =>
          commit(
            { type: "duplicate-artboard", id: info.id },
            "Reihe dupliziert.",
          ),
      ],
      [
        "earlier",
        "Reihe nach oben",
        index === 0,
        () =>
          commit(
            { type: "move-artboard", id: info.id, delta: -1 },
            "Reihe verschoben.",
          ),
      ],
      [
        "later",
        "Reihe nach unten",
        index === rows.length - 1,
        () =>
          commit(
            { type: "move-artboard", id: info.id, delta: 1 },
            "Reihe verschoben.",
          ),
      ],
      ["delete", "Reihe löschen …", false, () => remove(ids, info.name)],
    ];
    for (const [key, label, disabled, run] of settings) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.activeRowAction = key;
      button.setAttribute("role", "menuitem");
      button.textContent = label;
      button.disabled = disabled;
      if (key === "delete") button.classList.add("pages-delete-action");
      button.onclick = () => {
        popup.hidePopover();
        if (p.carousel === c) run();
      };
      popup.append(button);
    }
    document.body.append(popup);
    MKWUIMenu.open(popup, trigger, returnFocus);
  }
  function rowFormat({ info, ids }) {
    const dialog = document.createElement("dialog");
    dialog.id = "spreadRowFormatDialog";
    dialog.classList.add("studio-page-dialog");
    dialog.setAttribute("aria-labelledby", "spreadRowFormatTitle");
    const index = p.carousel.artboards.findIndex((a) => a.id === ids[0]);
    carouselArtboardFormatPanel(dialog, index, {
      scoped: true,
      applied: () => dialog.close(),
    });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Schliessen";
    close.onclick = () => dialog.close();
    const layout = dialog.querySelector("[data-row-slides]");
    layout.onclick = () => {
      dialog.close();
      editSpread(ids[0]);
    };
    const actions = document.createElement("div");
    actions.className = "studio-feedback-actions";
    actions.append(close, dialog.querySelector("[data-row-apply]"));
    dialog.append(actions);
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        const heading = document.querySelector(
          `[data-artboard="${CSS.escape(info.id)}"]`,
        );
        heading
          ?.querySelector(".pages-board-menu")
          ?.focus({ preventScroll: true });
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  }
  function renameBoard(info) {
    const identity = p,
      dialog = document.createElement("dialog");
    dialog.id = "artboardRenameDialog";
    dialog.classList.add("studio-page-dialog");
    dialog.setAttribute("aria-labelledby", "artboardRenameTitle");
    dialog.innerHTML = `<form novalidate><h2 id="artboardRenameTitle">Reihe umbenennen</h2><label>Name<input id="artboardNameInput" value="${esc(info.name)}" maxlength="80" required></label><div class="studio-feedback-actions"><button type="button" data-board-cancel>Abbrechen</button><button type="submit" data-board-apply class="primary">Umbenennen</button></div></form>`;
    const input = dialog.querySelector("input");
    input.oninput = () => MKWFields.clear(input);
    dialog.querySelector("[data-board-cancel]").onclick = () => dialog.close();
    dialog.querySelector("form").onsubmit = (event) => {
      event.preventDefault();
      if (p !== identity) return;
      const name = input.value.trim();
      if (!MKWFields.validate(input, true)) {
        input.focus();
        return;
      }
      if (name.length > 80) {
        MKWFields.error(input, "Verwende einen Namen mit 1–80 Zeichen.");
        input.focus();
        return;
      }
      if (
        name === info.name ||
        commit(
          { type: "rename-artboard", id: info.id, name },
          "Reihe umbenannt.",
          false,
        )
      )
        dialog.close();
    };
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        const trigger = document.querySelector(
          `[data-artboard="${CSS.escape(info.id)}"] .pages-board-menu`,
        );
        (trigger || document.querySelector("#spreadPages"))?.focus({
          preventScroll: true,
        });
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector("input").focus();
    dialog.querySelector("input").select();
  }
  function addPage(info) {
    const c = p.carousel,
      index = c.pageStructure.artboardInfo.findIndex((a) => a.id === info.id),
      group = c.pageStructure.groups[index];
    if (group)
      commit(
        { type: "append-page", ids: [group[0]] },
        `Slide zu «${info.name}» hinzugefügt.`,
      );
  }
  function rename(id = [...selected][0]) {
    const row = document.querySelector(`[data-page="${CSS.escape(id || "")}"]`),
      a = p.carousel.artboards.find((a) => a.id === id);
    if (!row || !a) return;
    const text = row.querySelector(".pages-thumb-title"),
      input = document.createElement("input");
    input.value = a.name;
    input.maxLength = 80;
    input.setAttribute("aria-label", "Seite umbenennen");
    // Inline editing already has a name and focuses synchronously. Wrapping
    // this transient input in a floating field blurs it and ends the edit.
    input.dataset.noFloatingLabel = "";
    row.draggable = false;
    text.replaceChildren(input);
    let done = false;
    const finish = (accept) => {
      if (done) return;
      done = true;
      input.onblur = null;
      if (accept && input.value.trim() && input.value.trim() !== a.name)
        commit(
          { type: "rename", ids: [id], name: input.value },
          "Seite umbenannt.",
        );
      else {
        carouselPanel();
        requestAnimationFrame(() => {
          const list = document.querySelector("#spreadPages"),
            focus = document.activeElement;
          if (
            list &&
            !(list.contains(focus) && focus !== list) &&
            !focus?.closest('[role="menu"],dialog[open]')
          )
            list.focus({ preventScroll: true });
        });
      }
    };
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (["Enter", "Escape"].includes(e.key)) {
        e.preventDefault();
        finish(e.key === "Enter");
      }
    };
    input.onblur = () => finish(true);
    input.focus();
    input.select();
  }
  async function remove(ids = [...selected], rowName = "") {
    const identity = p,
      source = p.carousel;
    if (!ids.length) return;
    const dialog = document.createElement("dialog");
    dialog.id = "spreadDeleteDialog";
    dialog.classList.add("studio-page-dialog");
    dialog.setAttribute("aria-labelledby", "spreadDeleteTitle");
    dialog.innerHTML = `<h2 id="spreadDeleteTitle">${rowName ? `Reihe «${esc(rowName)}» löschen?` : `${ids.length} ${ids.length === 1 ? "Seite" : "Seiten"} löschen?`}</h2><p>Inhalte behalten legt die Elemente auf der Montagefläche ab. Gemeinsam verwendete Bilddateien werden weiterverwendet. Rückgängig stellt die Seiten wieder her.</p><div class="studio-feedback-actions"><button data-choice="cancel" autofocus>Abbrechen</button><button data-choice="keep">Inhalte behalten</button><button data-choice="delete" class="studio-destructive">Mit Inhalten löschen</button></div>`;
    for (const b of dialog.querySelectorAll("button"))
      b.onclick = () => dialog.close(b.dataset.choice);
    document.body.append(dialog);
    dialog.showModal();
    dialog.addEventListener(
      "close",
      () => {
        const choice = dialog.returnValue;
        dialog.remove();
        if (
          p === identity &&
          p.carousel === source &&
          ["keep", "delete"].includes(choice)
        )
          commit(
            { type: "delete", ids, content: choice === "delete" },
            "Seiten gelöscht. Rückgängig ist möglich.",
          );
        else document.querySelector("#spreadPages")?.focus();
      },
      { once: true },
    );
  }
  function action(key) {
    const ids = [...selected],
      c = p.carousel,
      index = c.artboards.findIndex((a) => selected.has(a.id));
    if (key === "more")
      return menu(
        null,
        [...selected][0],
        document.querySelector("[data-spread-action=more]"),
        true,
      );
    if (key === "move-to") return moveToArtboard();
    if (key === "edit-spread") return editSpread();
    if (key === "rename") return rename();
    if (key === "delete") return remove();
    if (key === "add-pair")
      return commit(
        { type: "add", count: 2, spread: true },
        "Neuer Druckbogen mit zwei Seiten hinzugefügt.",
      );
    if (["previous", "next"].includes(key))
      return commit(
        {
          type: "move",
          ids,
          index:
            key === "previous"
              ? Math.max(0, index - 1)
              : Math.min(c.n, index + ids.length + 1),
        },
        "Seiten verschoben.",
      );
    return commit(
      { type: key, ids },
      key === "join"
        ? "Seiten zu einem Druckbogen zusammengefügt."
        : key === "split"
          ? "Bogen getrennt. Seiteninhalte bleiben erhalten."
          : "Seiten dupliziert.",
    );
  }
  function menu(
    event,
    id,
    anchor = document.querySelector("#spreadPages"),
    advanced = false,
    returnFocus,
  ) {
    document.querySelector("#spreadContextMenu")?.remove();
    const popup = document.createElement("div");
    popup.id = "spreadContextMenu";
    popup.className = "carousel-effect-menu pages-action-menu";
    popup.setAttribute("role", "menu");
    popup.setAttribute("popover", "auto");
    popup.setAttribute("aria-label", "Seitenaktionen");
    if (!advanced) {
      const c = p.carousel,
        group = c.pageStructure.groups.find((g) => g.includes(id)),
        index = group?.indexOf(id),
        single = selected.size === 1;
      for (const [key, label, disabled] of [
        [
          "before",
          "Davor hinzufügen",
          !single || group.length >= 20 || c.n >= 200,
        ],
        [
          "after",
          "Danach hinzufügen",
          !single || group.length >= 20 || c.n >= 200,
        ],
        [
          "duplicate",
          "Slide duplizieren",
          !single || group.length >= 20 || c.n >= 200,
        ],
        ["left", "Nach links", !single || index === 0],
        ["right", "Nach rechts", !single || index === group.length - 1],
        ["rename", "Umbenennen", !single],
        ["remove", "Slide entfernen …", !single || group.length <= 1],
        ["move-to", "Verschieben nach …", false],
        ["delete", "Löschen …", false],
        ["advanced", "Erweiterte Seitenaktionen …", false],
      ]) {
        const button = document.createElement("button");
        button.setAttribute("role", "menuitem");
        button.textContent = label;
        button.disabled = disabled;
        if (key === "delete") button.classList.add("pages-delete-action");
        button.onclick = () => {
          popup.hidePopover();
          if (key === "advanced") menu(event, id, anchor, true, returnFocus);
          else if (key === "rename") rename(id);
          else if (key === "move-to") moveToArtboard(id);
          else if (key === "delete") remove();
          else
            MKWSpreadUI.slideAction(
              ["before", "after"].includes(key)
                ? "insert"
                : ["left", "right"].includes(key)
                  ? "move"
                  : key,
              id,
              key === "before" ? 0 : key === "left" ? -1 : 1,
            );
        };
        popup.append(button);
      }
    } else
      for (const [key, label] of [
        ["add-pair", "Neuer Druckbogen"],
        ["move-to", "In Artboard verschieben …"],
        ["previous", "Nach vorne"],
        ["next", "Nach hinten"],
        ["join", "Zu Druckbogen zusammenfügen"],
        ["split", "Bogen trennen"],
        ["duplicate", "Als eigene Reihe duplizieren"],
        ["rename", "Umbenennen"],
        ["delete", "Löschen …"],
      ]) {
        const b = document.createElement("button");
        b.setAttribute("role", "menuitem");
        b.textContent = label;
        if (key === "join" && selected.size < 2) b.disabled = true;
        if (key === "rename" && selected.size !== 1) b.disabled = true;
        if (
          key === "split" &&
          !p.carousel.pageStructure.groups.some(
            (g) => g.length > 1 && g.some((id) => selected.has(id)),
          )
        )
          b.disabled = true;
        if (key === "delete") b.classList.add("pages-delete-action");
        b.onclick = () => {
          popup.hidePopover();
          action(key);
        };
        popup.append(b);
      }
    document.body.append(popup);
    MKWUIMenu.open(
      popup,
      anchor || document.querySelector(`[data-page="${CSS.escape(id || "")}"]`),
      returnFocus,
    );
  }
  function moveToArtboard(pageId) {
    const identity = p,
      c = p.carousel,
      ids = c.artboards.filter((a) => selected.has(a.id)).map((a) => a.id),
      dialog = document.createElement("dialog");
    if (!ids.length) return;
    dialog.id = "movePagesDialog";
    dialog.classList.add("studio-page-dialog");
    dialog.setAttribute("aria-labelledby", "movePagesTitle");
    const structure = c.pageStructure;
    const targets = structure.artboardInfo
      .map((row, i) => ({
        ...row,
        pages: structure.groups[i].filter((id) => !selected.has(id)),
        original: structure.groups[i],
      }))
      .filter((row) => row.pages.length + ids.length <= 20);
    dialog.innerHTML = `<h2 id="movePagesTitle">${ids.length === 1 ? "Slide verschieben" : `${ids.length} Slides verschieben`}</h2><p>Wähle Reihe und Position. Bilder bleiben ganz und folgen ihrer ersten Slide.</p><label>Zielreihe<select id="movePagesTarget">${targets.map((row) => `<option value="${esc(row.id)}">${esc(row.name)}</option>`).join("")}</select></label><label>Einfügeposition<select id="movePagesPosition"></select></label><p id="movePagesError" role="status"></p><div class="studio-feedback-actions"><button type="button" data-move-cancel>Abbrechen</button><button type="button" data-move-apply class="primary">Verschieben</button></div>`;
    const target = dialog.querySelector("#movePagesTarget"),
      position = dialog.querySelector("#movePagesPosition"),
      apply = dialog.querySelector("[data-move-apply]"),
      error = dialog.querySelector("#movePagesError");
    const row = () => targets.find((entry) => entry.id === target.value);
    function positions() {
      const selectedRow = row();
      position.replaceChildren();
      if (!selectedRow) {
        target.disabled = position.disabled = apply.disabled = true;
        error.textContent =
          "Keine Reihe hat genügend Platz. Erstelle zuerst eine neue Reihe oder wähle weniger Slides aus.";
        return;
      }
      const { pages, original } = selectedRow;
      for (const id of pages) {
        const index = c.artboards.findIndex((frame) => frame.id === id),
          slide = policy.slideInfo(c, index),
          name =
            slide.title === `Slide ${slide.local + 1}`
              ? ""
              : ` · ${slide.title}`;
        position.add(
          new Option(`Vor Slide ${structure.startNumber + index}${name}`, id),
        );
      }
      position.add(
        new Option(
          pages.length ? "Am Ende der Reihe" : "Am Anfang der Reihe",
          "",
        ),
      );
      position.value = "";
      for (const option of position.options) {
        const offset = option.value
            ? pages.indexOf(option.value)
            : pages.length,
          result = [...pages.slice(0, offset), ...ids, ...pages.slice(offset)];
        option.disabled =
          result.length === original.length &&
          result.every((id, i) => id === original[i]);
      }
      if (position.selectedOptions[0]?.disabled)
        position.selectedIndex = [...position.options].findIndex(
          (item) => !item.disabled,
        );
      position.disabled = apply.disabled = position.selectedIndex < 0;
      error.textContent = apply.disabled
        ? "Für diese Auswahl gibt es in dieser Reihe keine andere Position."
        : "";
    }
    const firstOther = targets.find(
      (entry) => !entry.original.some((id) => ids.includes(id)),
    );
    if (firstOther) target.value = firstOther.id;
    positions();
    target.onchange = positions;
    dialog.querySelector("[data-move-cancel]").onclick = () => dialog.close();
    let moved = false;
    apply.onclick = () => {
      if (p !== identity || p.carousel !== c || !row() || position.disabled)
        return;
      moved = commit(
        {
          type: "move-to-artboard",
          id: target.value,
          ids,
          beforeId: position.value || undefined,
        },
        `${ids.length === 1 ? "Slide" : "Slides"} nach «${row().name}» verschoben.`,
        pageId || ids[0],
      );
      if (moved) dialog.close();
      else
        error.textContent =
          "Die Slides konnten nicht verschoben werden. Prüfe das Ziel und versuche es erneut. Dein Layout bleibt erhalten.";
    };
    const trigger = document.activeElement;
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (moved) return;
        const fallback = document.querySelector("#spreadPages");
        (trigger?.getClientRects().length ? trigger : fallback)?.focus({
          preventScroll: true,
        });
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
    (target.disabled
      ? dialog.querySelector("[data-move-cancel]")
      : target
    ).focus();
  }
  function editSpread(pageId = [...selected][0]) {
    const c = p.carousel,
      identity = p,
      first = c.artboards.find((a) => a.id === pageId);
    if (!first) return;
    const group = c.pageStructure.groups.find((g) => g.includes(first.id)),
      pages = group.map((id) => c.artboards.find((a) => a.id === id)),
      base = pages[0],
      x = Math.min(...pages.map((a) => a.x)),
      y = Math.min(...pages.map((a) => a.y)),
      trigger = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.id = "spreadEditDialog";
    dialog.classList.add("studio-page-dialog");
    dialog.setAttribute("aria-labelledby", "spreadEditTitle");
    const field = (key, label, value, min, max) =>
      `<label>${label}<input data-bogen="${key}" ${MKWFields.arithmeticAttributes} step="1" min="${min}" max="${max}" value="${value}" required></label>`;
    dialog.innerHTML = `<h2 id="spreadEditTitle">${esc(c.pageStructure.artboardInfo[c.pageStructure.groups.indexOf(group)].name)} bearbeiten</h2><p>Die Änderungen gelten nur für diese Reihe. Weniger Slides entfernen die überzähligen Slides nach deiner Bestätigung.</p>${field("count", "Slides nebeneinander (1–20)", group.length, 1, 20)}<div class="carousel-fields">${field("x", "Position X (px)", x, 0, 100000)}${field("y", "Position Y (px)", y, 0, 100000)}</div><label class="spread-format-toggle"><input id="spreadUniform" type="checkbox">Für alle Seiten dieses Bogens dasselbe Format verwenden</label><div id="spreadUniformFields" class="carousel-fields" hidden>${policy.formatKeys.map((k) => field(k, { w: "Breite (px)", h: "Höhe (px)", top: "Schutzzone oben", bottom: "Schutzzone unten", left: "Schutzzone links", right: "Schutzzone rechts" }[k], base[k], k === "w" || k === "h" ? 240 : 0, 4000)).join("")}</div><p id="spreadEditError" role="status"></p><div class="studio-feedback-actions"><button data-bogen-cancel autofocus>Abbrechen</button><button data-bogen-apply class="primary">Artboard übernehmen</button></div>`;
    const uniform = dialog.querySelector("#spreadUniform"),
      button = dialog.querySelector("[data-bogen-apply]"),
      error = dialog.querySelector("#spreadEditError");
    const read = () =>
      Object.fromEntries(
        [...dialog.querySelectorAll("[data-bogen]")].map((f) => [
          f.dataset.bogen,
          MKWFields.numberIsValid(f) ? MKWFields.number(f) : NaN,
        ]),
      );
    const operations = () => {
      const v = read();
      return {
        type: "edit-row",
        ids: [base.id],
        count: v.count,
        x: v.x,
        y: v.y,
        ...(uniform.checked
          ? {
              format: Object.fromEntries(
                policy.formatKeys.map((k) => [k, v[k]]),
              ),
            }
          : {}),
      };
    };
    const fields = [...dialog.querySelectorAll("[data-bogen]")];
    const feedback = (message) => {
      error.textContent = message;
      const visible = fields.filter((field) => !field.closest("[hidden]"));
      const invalid = visible.filter(
        (field) => !MKWFields.numberIsValid(field),
      );
      for (const field of fields) {
        if (message && invalid.includes(field))
          MKWFields.error(field, message, error);
        else MKWFields.clear(field);
      }
    };
    dialog.oninput = () => {
      dialog.querySelector("#spreadUniformFields").hidden = !uniform.checked;
      try {
        model.plan(c, operations(), carouselObjectBounds, uid);
        feedback("");
        button.disabled = false;
      } catch (e) {
        feedback(e.message);
        button.disabled = true;
      }
    };
    dialog.querySelector("[data-bogen-cancel]").onclick = () => dialog.close();
    button.onclick = async () => {
      if (p !== identity || p.carousel !== c) return;
      try {
        const value = operations();
        const preview = model.plan(c, value, carouselObjectBounds, uid),
          deleted = c.objects.filter(
            (o) => !preview.objects.some((v) => v.id === o.id),
          );
        if (
          value.count < group.length &&
          !(await MKWFeedback.ask({
            title: "Reihe verkleinern?",
            message: `${group.length - value.count} Slides und ${deleted.length} vollständig enthaltene Ebenen werden entfernt${
              deleted.length
                ? ": " +
                  deleted
                    .slice(0, 3)
                    .map((o) => o.name || o.type)
                    .join(", ") +
                  (deleted.length > 3 ? " …" : "")
                : ""
            }. Übergreifende Inhalte bleiben erhalten. Rückgängig stellt die Änderung wieder her.`,
            confirm: "Slides entfernen",
            destructive: true,
          }))
        )
          return;
        if (p !== identity || p.carousel !== c) return;
        dialog.close();
        commit(value, "Reihe aktualisiert.");
      } catch (e) {
        error.textContent = e.message;
      }
    };
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  }
  async function format(value) {
    if (!value) return;
    const a = p.carousel.artboards.find((a) => selected.has(a.id));
    if (!a) return;
    if (value === "custom") {
      const identity = p,
        ids = [...selected],
        trigger = document.activeElement,
        dialog = document.createElement("dialog");
      dialog.id = "spreadFormatDialog";
      dialog.classList.add("studio-page-dialog");
      dialog.setAttribute("aria-labelledby", "spreadFormatTitle");
      dialog.innerHTML = `<h2 id="spreadFormatTitle">${ids.length} Seiten formatieren</h2><p>Inhalte behalten ihre Grösse. Die Schutzzonen gelten für alle gewählten Seiten.</p><div class="carousel-fields">${policy.formatKeys.map((k) => `<label>${{ w: "Breite", h: "Höhe", top: "Oben", bottom: "Unten", left: "Links", right: "Rechts" }[k]} (px)<input data-spread-format="${k}" ${MKWFields.arithmeticAttributes} step="1" min="${k === "w" || k === "h" ? 240 : 0}" max="4000" value="${a[k]}" required></label>`).join("")}</div><p id="spreadFormatError" role="status"></p><div class="studio-feedback-actions"><button data-format-cancel autofocus>Abbrechen</button><button data-format-apply class="primary">Übernehmen</button></div>`;
      const read = () =>
          Object.fromEntries(
            [...dialog.querySelectorAll("input")].map((f) => [
              f.dataset.spreadFormat,
              MKWFields.numberIsValid(f) ? MKWFields.number(f) : NaN,
            ]),
          ),
        button = dialog.querySelector("[data-format-apply]"),
        error = dialog.querySelector("#spreadFormatError");
      const fields = [...dialog.querySelectorAll("[data-spread-format]")];
      dialog.oninput = () => {
        const ok = policy.validFormat(read());
        button.disabled = !ok;
        const invalid = fields.filter(
          (field) => !MKWFields.numberIsValid(field),
        );
        const message = ok
          ? ""
          : "Breite und Höhe: 240–4000 px. Die Schutzzonen müssen ins Format passen.";
        MKWFields.group(invalid.length ? invalid : fields, message, error);
        for (const field of fields)
          if (invalid.length && !invalid.includes(field))
            MKWFields.clear(field);
      };
      dialog.querySelector("[data-format-cancel]").onclick = () =>
        dialog.close();
      button.onclick = () => {
        if (!policy.validFormat(read()) || p !== identity) return;
        const values = read();
        dialog.close();
        commit(
          { type: "format", ids, format: values },
          "Format der ausgewählten Seiten übernommen.",
        );
      };
      dialog.addEventListener(
        "close",
        () => {
          dialog.remove();
          if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        },
        { once: true },
      );
      document.body.append(dialog);
      dialog.showModal();
      return;
    }
    const [w, h] = value.split("x").map(Number),
      factor = Math.min(w / a.w, h / a.h),
      fmt = {
        w,
        h,
        ...Object.fromEntries(
          ["top", "bottom", "left", "right"].map((k) => [
            k,
            Math.floor(a[k] * factor),
          ]),
        ),
      };
    commit(
      { type: "format", ids: [...selected], format: fmt },
      "Format für die ausgewählten Seiten übernommen. Elemente wurden nicht skaliert.",
    );
  }
  function canvas(root) {
    const c = p.carousel,
      s = carouselZoom;
    const view = visible(),
      groups = c.pageStructure.groups,
      byId = new Map(c.artboards.map((a, i) => [a.id, { ...a, index: i }]));
    const visibleIds = groups
      .filter((g) => g.some((id) => policy.intersects(byId.get(id), view)))
      .flat();
    const key = JSON.stringify([
      c.artboards,
      visibleIds,
      s,
      carouselUI.slide,
      c.pageStructure,
    ]);
    if (root.dataset.spreadLayout === key) return;
    root.dataset.spreadLayout = key;
    root.innerHTML = "";
    for (const group of groups) {
      const pages = group.map((id) => byId.get(id)).sort((a, b) => a.x - b.x),
        left = pages[0],
        rect = {
          x: left.x,
          y: left.y,
          w: pages.reduce((sum, a) => sum + a.w, 0),
          h: Math.max(...pages.map((a) => a.h)),
        };
      if (!policy.intersects(rect, view)) continue;
      const surface = document.createElement("div");
      surface.className = "spread-canvas-surface";
      Object.assign(surface.style, {
        left: rect.x * s + "px",
        top: rect.y * s + "px",
        width: rect.w * s + "px",
        height: rect.h * s + "px",
      });
      root.append(surface);
      const info = c.pageStructure.artboardInfo[groups.indexOf(group)],
        add = document.createElement("button");
      add.className = "spread-add-page";
      if (!root.querySelector("#carouselAddSlide")) add.id = "carouselAddSlide";
      add.dataset.addToArtboard = info.id;
      add.innerHTML = studioIcon("plus");
      add.setAttribute("aria-label", `Seite zu „${info.name}“ hinzufügen`);
      add.title = "Seite in diesem Artboard hinzufügen";
      add.disabled =
        group.length >= model.maxSpreadPages || c.n >= model.maxPages;
      Object.assign(add.style, {
        left: (rect.x + rect.w) * s + 12 + "px",
        top: rect.y * s + "px",
      });
      add.onclick = (e) => {
        e.stopPropagation();
        addPage(info);
      };
      root.append(add);
      for (const a of pages) {
        if (!policy.intersects(a, view)) continue;
        const button = document.createElement("button");
        button.className = "carousel-slide-tab";
        button.dataset.slide = a.index;
        button.textContent = policy.slideInfo(c, a.index).title;
        button.setAttribute(
          "aria-label",
          `${a.name} auswählen oder Bogen verschieben`,
        );
        button.setAttribute("aria-pressed", carouselUI.slide === a.index);
        const sideLabel = pages.length === 1 && c.pageStructure.gap * s < 72;
        button.classList.toggle("spread-side-label", sideLabel);
        button.hidden = a.w * s < 48 || a.h * s < 56;
        Object.assign(button.style, {
          left: a.x * s - (sideLabel ? 12 : 0) + "px",
          top: a.y * s - (sideLabel ? 0 : 44) + "px",
          maxWidth: sideLabel ? "160px" : Math.max(44, a.w * s - 8) + "px",
        });
        button.onclick = (e) => {
          e.stopPropagation();
          if (+button.dataset.suppressClickUntil > performance.now()) return;
          choose(a.id);
          carouselSlideSelect(a.index);
        };
        button.onpointerdown = (e) => dragPage(e, a);
        root.append(button);
        if (a !== left) {
          const fold = document.createElement("div");
          fold.className = "spread-fold";
          Object.assign(fold.style, {
            left: a.x * s + "px",
            top: a.y * s + "px",
            height: rect.h * s + "px",
          });
          root.append(fold);
        }
        if (c.pageStructure.bleed) {
          const bleed = document.createElement("div");
          bleed.className = "spread-bleed";
          const n = c.pageStructure.bleed;
          Object.assign(bleed.style, {
            left: (a.x - n) * s + "px",
            top: (a.y - n) * s + "px",
            width: (a.w + n * 2) * s + "px",
            height: (a.h + n * 2) * s + "px",
          });
          root.append(bleed);
        }
      }
    }
    if (c.n) return;
    const add = document.createElement("button");
    add.id = "carouselAddSlide";
    add.innerHTML = studioIcon("plus");
    add.setAttribute("aria-label", "Neue Seite hinzufügen");
    add.disabled = c.n >= model.maxPages;
    const a = c.artboards.at(-1) || { x: 0, y: 0, w: 100, h: 0 };
    Object.assign(add.style, {
      left: (a.x + a.w) * s + 24 + "px",
      top: a.y * s + "px",
    });
    add.onclick = (e) => {
      e.stopPropagation();
      commit({ type: "add" }, "Neue Seite hinzugefügt.");
    };
    root.append(add);
  }
  function visible() {
    const canvas = document.querySelector("#carouselCanvas"),
      viewport = document.querySelector("#carouselViewport");
    if (!canvas || !viewport) return { x: 0, y: 0, w: 100000, h: 100000 };
    const r = carouselOrigin(),
      v = viewport.getBoundingClientRect(),
      pad = 200 / carouselZoom;
    return {
      x: (v.left - r.left) / carouselZoom - pad,
      y: (v.top - r.top) / carouselZoom - pad,
      w: (v.width + 400) / carouselZoom,
      h: (v.height + 400) / carouselZoom,
    };
  }
  function dragPage(event, a) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const initial = p.carousel,
      identity = p,
      button = event.currentTarget,
      start = { x: event.clientX, y: event.clientY },
      detach = (event.metaKey || event.ctrlKey) && event.shiftKey;
    let proposal = null,
      moved = false;
    const ghost = document.createElement("div");
    ghost.className = "spread-drag-ghost";
    ghost.textContent = a.name;
    document.body.append(ghost);
    const move = (e) => {
      if (e.pointerId !== event.pointerId) return;
      if (p !== identity) return;
      moved ||= Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5;
      Object.assign(ghost.style, {
        left: e.clientX + 12 + "px",
        top: e.clientY + 12 + "px",
      });
      const point = carouselPoint(e),
        target = initial.artboards.find(
          (v) =>
            v.id !== a.id &&
            point.x >= v.x - 30 &&
            point.x <= v.x + v.w + 30 &&
            point.y >= v.y &&
            point.y <= v.y + v.h,
        );
      ghost.classList.toggle("docking", !!target);
      proposal = target
        ? {
            type: "join",
            ids: [
              ...new Set([
                a.id,
                ...initial.pageStructure.groups.find((g) =>
                  g.includes(target.id),
                ),
              ]),
            ],
          }
        : {
            type: "position",
            ids: [a.id],
            x: Math.max(
              0,
              Math.round(a.x + (e.clientX - start.x) / carouselZoom),
            ),
            y: Math.max(
              0,
              Math.round(a.y + (e.clientY - start.y) / carouselZoom),
            ),
          };
      if (detach)
        proposal = {
          type: "batch",
          actions: [
            { type: "detach", ids: [a.id] },
            {
              type: "position",
              ids: [a.id],
              x: Math.max(
                0,
                Math.round(a.x + (e.clientX - start.x) / carouselZoom),
              ),
              y: Math.max(
                0,
                Math.round(a.y + (e.clientY - start.y) / carouselZoom),
              ),
            },
          ],
        };
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
      ghost.remove();
    };
    const cancel = () => {
      button.dataset.suppressClickUntil = performance.now() + 300;
      cleanup();
      announce("Verschieben abgebrochen.");
    };
    const escape = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
      }
    };
    const up = (e) => {
      if (e.pointerId !== event.pointerId) return;
      move(e);
      if (moved) button.dataset.suppressClickUntil = performance.now() + 300;
      cleanup();
      if (moved && proposal && p === identity && p.carousel === initial)
        commit(
          proposal,
          detach
            ? "Seite aus dem Bogen gelöst."
            : "Bogenstruktur aktualisiert.",
        );
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
  }
  function scroll() {
    if (
      !document.querySelector("#carouselCanvas")?._requestedView?.region ||
      repaintFrame
    )
      return;
    repaintFrame = requestAnimationFrame(() => {
      repaintFrame = 0;
      const canvas = document.querySelector("#carouselCanvas"),
        region = canvas?._requestedView?.region,
        viewport = document.querySelector("#carouselViewport");
      if (!canvas || !viewport) return;
      if (region) {
        const origin = carouselOrigin(),
          box = viewport.getBoundingClientRect(),
          extent = MKWCarouselPolicy.extent(p.carousel),
          margin = 48 / carouselZoom,
          left = Math.max(0, (box.left - origin.left) / carouselZoom - margin),
          top = Math.max(0, (box.top - origin.top) / carouselZoom - margin),
          right = Math.min(
            extent.w,
            (box.right - origin.left) / carouselZoom + margin,
          ),
          bottom = Math.min(
            extent.h,
            (box.bottom - origin.top) / carouselZoom + margin,
          );
        if (
          region.x <= left &&
          region.y <= top &&
          region.x + region.w >= right &&
          region.y + region.h >= bottom
        )
          return;
      }
      carouselRefresh();
    });
  }
  return {
    slideAction: async (operation, pageId, delta = 0) => {
      const identity = p,
        c = p.carousel,
        page = c.artboards.find((a) => a.id === pageId);
      if (!page) return false;
      const group = c.pageStructure.groups.find((g) => g.includes(pageId));
      const action = {
        type: "row-slide",
        ids: [pageId],
        operation,
        ...(operation === "insert"
          ? { index: group.indexOf(pageId) + delta }
          : {}),
        ...(operation === "move" ? { delta } : {}),
      };
      let deleted = [];
      try {
        const preview = model.plan(c, action, carouselObjectBounds, uid);
        deleted = c.objects.filter(
          (o) => !preview.objects.some((v) => v.id === o.id),
        );
      } catch (e) {
        status(e, "error");
        return false;
      }
      if (
        operation === "remove" &&
        !(await MKWFeedback.ask({
          title: "Slide entfernen?",
          message: `${deleted.length} vollständig enthaltene Ebenen werden entfernt${
            deleted.length
              ? ": " +
                deleted
                  .slice(0, 3)
                  .map((o) => o.name || o.type)
                  .join(", ") +
                (deleted.length > 3 ? " …" : "")
              : ""
          }. Übergreifende Inhalte bleiben erhalten. Rückgängig stellt die Änderung wieder her.`,
          confirm: "Slide entfernen",
          destructive: true,
        }))
      )
        return false;
      if (p !== identity || p.carousel !== c) return false;
      return commit(action, "Slideaktion für diese Reihe übernommen.");
    },
    activateBoard: (id) => {
      const c = p.carousel,
        i = c.pageStructure.artboardInfo.findIndex((a) => a.id === id);
      if (i < 0) return;
      selectedArtboard = id;
      focusedPage = null;
      selected = new Set(c.pageStructure.groups[i]);
      carouselUI.folder = null;
      carouselSlideSelect(
        c.artboards.findIndex((a) => a.id === c.pageStructure.groups[i][0]),
      );
      carouselSlideCenter(carouselUI.slide);
    },
    selectedBoard: () =>
      p.carousel?.pageStructure?.artboardInfo?.find(
        (a) => a.id === selectedArtboard,
      ),
    panel,
    editArtboard: (id) => {
      editSpread(id);
    },
    commit,
    active,
    canvas,
    visible,
    scroll,
    action,
    dispose: () => {
      disposeList();
      disposeList = () => {};
    },
    addSpread: () =>
      commit(
        {
          type: "batch",
          actions: [
            ...(active() ? [] : [{ type: "enable" }]),
            { type: "add", count: 1, spread: true },
          ],
        },
        "Neue Reihe hinzugefügt.",
      ),
  };
})();
