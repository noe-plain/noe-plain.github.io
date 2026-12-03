"use strict";
const MKWCampaignUI = (() => {
  const decorated = new WeakMap();
  const openOptions = new Set();
  const previewObservers = new Set();
  function releaseCards() {
    MKWCampaignCardUI.release();
    for (const observer of previewObservers) observer.disconnect();
    previewObservers.clear();
  }
  let optionsProject = null;
  const active = () => !!p.campaign;

  const {
    base,
    newState,
    rowFor,
    candidate,
    sync,
    room,
    place,
    resizeOutput: resizeOutputDraft,
    duplicateOutput,
    append,
    importPhotos,
  } = MKWCampaignDocument;
  function fit() {
    const c = p.carousel;
    if (!c?.n) return;
    const a = c.artboards[carouselUI.slide ?? 0] || c.artboards[0],
      row = rowFor(a.id),
      frames = row.pages.map((id) => c.artboards.find((a) => a.id === id)),
      v = $("#carouselViewport"),
      width = Math.max(...frames.map((a) => a.x + a.w));
    carouselSetZoom(
      Math.max(
        0.05,
        Math.min(
          0.6,
          (v.clientWidth - 80) / width,
          (v.clientHeight - 140) / Math.max(...frames.map((a) => a.h)),
        ),
      ),
    );
    carouselSlideCenter(c.artboards.findIndex((f) => f.id === a.id));
  }
  function change(fn, record = true, full = true) {
    const before = snapshot();
    try {
      fn();
      const next = {
        ...p,
        carousel: clone(p.carousel),
        campaign: clone(p.campaign),
      };
      MKWCampaignModel.reconcile(next, uid);
      validate(next);
      validateCarousel(next);
      if (record) {
        history.push(before);
        if (history.length > 30) history.shift();
        future = [];
      }
      changed(full);
      return true;
    } catch (error) {
      p = before;
      render();
      status("Änderung nicht übernommen: " + error.message);
      return false;
    }
  }
  function decorate(o, project = p, board) {
    if (!project.campaign || o.type !== "text") return o;
    const family = (
      board ?? project.boards.find((b) => b.campaignPage === o.pageId)
    )?.family;
    if (!family?.enabled) return o;
    const legacyFamily =
        o.campaignRole === "titles" ||
        /^legacy-(date|title|subtitle)$/.test(o.campaignRole)
          ? family
          : null,
      signature = JSON.stringify([o, legacyFamily?.offset]),
      cached = decorated.get(o);
    if (cached?.signature === signature) return cached.value;
    const next = { ...o, characterStyles: [] };
    if (o.campaignRole === "copyright") {
      next.color = MKWFamily.copyrightColor(o.color);
      next.familyStrokeOnTop = true;
      next.characterStyles = (o.characterStyles || []).map((s) => ({
        ...s,
        color: next.color,
      }));
      decorated.set(o, { signature, value: next });
      return next;
    }
    next.characterStyles = o.characterStyles || [];
    next.family = o.family ?? true;
    if (legacyFamily) {
      next.familyOffset = legacyFamily.offset || 0;
      next.familyStrokeOnTop = true;
    }
    decorated.set(o, { signature, value: next });
    return next;
  }
  function adoptOption(row, key) {
    const c = p.carousel;
    for (const id of row.pages) {
      const a = c.artboards.find((a) => a.id === id);
      const b = p.boards.find((b) => b.campaignPage === id);
      if (key === "family" || key === "background") {
        if (key === "background" && !b.family?.enabled) continue;
        if (!b.family) {
          b.family = MKWFamily.defaults();
          if (row.background) b.family.background = row.background;
        }
        if (key === "family") b.family.enabled = row.family;
        else b.family.background = row.background;
        a.bg = b.family.enabled ? b.family.background : b.bg;
        continue;
      }
      const old = c.objects.find(
        (o) => o.pageId === id && o.campaignRole === "angle",
      );
      if (key === "direction" && !old) continue;
      if (row.angle) {
        b.angle ??= MKWPostAngle.defaults(b);
        b.angle.direction = row.direction || "left";
        if (!old) {
          b.angle.enabled = true;
          const bg = c.objects.find(
            (o) => o.pageId === id && o.campaignRole === "background",
          );
          const g = MKWPostAngle.geometry(b).o;
          const o = base("angle", a, {
            ...g,
            x: a.x + g.x,
            y: a.y + g.y,
            campaignRole: "angle",
            campaignLocal: true,
            imageId: bg.imageId,
            imageSourceId: bg.id,
            scale: 1.12,
            panX: 24,
            panY: -24,
          });
          c.objects.push(o);
        } else old.direction = row.direction || "left";
      } else {
        delete b.angle;
        if (old) c.objects = c.objects.filter((o) => o !== old);
      }
    }
  }
  function cards(root) {
    if (optionsProject !== p.projectId) {
      openOptions.clear();
      optionsProject = p.projectId;
    }
    let host = root.querySelector(".campaign-cards");
    if (!host) {
      root.replaceChildren();
      host = document.createElement("div");
      host.className = "campaign-cards";
      root.append(host);
    }
    const c = p.carousel,
      signature = JSON.stringify([
        p.campaign.rows,
        p.boards.map((b) => !!b.family?.enabled),
        p.images.map((i) => [i.id, i.name]),
        c.artboards.map((a) => [a.id, a.x, a.y, a.w, a.h]),
        p.campaign.links.map((link) => link.source),
        carouselZoom,
        c.objects
          .filter(
            (o) =>
              o.type === "text" &&
              o.campaignRole === "titles" &&
              o.pageId === p.campaign.rows[0]?.pages[0],
          )
          .map((o) => [o.id, o.text, o.textStyles]),
      ]);
    if (host.dataset.signature === signature) return;
    host.dataset.signature = signature;
    const boardsByPage = new Map(p.boards.map((b) => [b.campaignPage, b]));
    releaseCards();
    host.innerHTML = p.campaign.rows
      .map((row, i) => {
        const im = p.images.find((im) => im.id === row.imageId),
          a = c.artboards.find((a) => a.id === row.pages[0]);
        const master = p.campaign.links.some((l) =>
          c.objects.some(
            (o) => o.id === l.source && row.pages.includes(o.pageId),
          ),
        );
        const sponsors = boardsByPage.get(a.id)?.sponsors;
        const familyPage = row.pages.find(
          (id) => boardsByPage.get(id)?.family?.enabled,
        );
        return MKWCampaignCardUI.markup({
          row: {
            ...row,
            family: !!familyPage,
            background: boardsByPage.get(familyPage)?.family.background,
          },
          index: i,
          im,
          frame: a,
          height: Math.max(
            ...row.pages.map(
              (id) => c.artboards.find((frame) => frame.id === id).h,
            ),
          ),
          master,
          sponsors,
          open: openOptions.has(im.id),
          count: p.campaign.rows.length,
          titles: MKWCampaignTitles.read(
            c.objects.find(
              (o) =>
                o.type === "text" &&
                o.campaignRole === "titles" &&
                o.pageId === a.id,
            ),
            boardsByPage.get(a.id),
          ),
          copyright: boardsByPage.get(a.id)?.elements.copyright.text || "",
        });
      })
      .join("");
    const cardProject = p;
    host.querySelectorAll("[data-campaign-row]").forEach((card) => {
      const row = p.campaign.rows.find(
        (r) => r.imageId === card.dataset.campaignRow,
      );
      MKWCampaignCardUI.bind(card, (open) =>
        open ? openOptions.add(row.imageId) : openOptions.delete(row.imageId),
      );
      const family = card.querySelector("[data-campaign-family]");
      const familyCount = row.pages.filter(
        (id) => boardsByPage.get(id)?.family?.enabled,
      ).length;
      family.indeterminate = familyCount > 0 && familyCount < row.pages.length;
      family.checked = familyCount === row.pages.length;
      card.querySelector("[data-campaign-sponsors]").onchange = (e) =>
        change(() => {
          for (const page of row.pages) {
            const b = p.boards.find((b) => b.campaignPage === page);
            b.sponsors ??= sponsorDefaults();
            b.sponsors.enabled = e.target.checked;
          }
        });
      const thumb = card.querySelector(".campaign-thumb"),
        im = p.images.find((i) => i.id === row.imageId);
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer.disconnect();
          previewObservers.delete(observer);
          previewImage(im.data)
            .then((bitmap) => {
              if (!thumb.isConnected) return;
              thumb.width = 460;
              thumb.height = 220;
              const context = thumb.getContext("2d"),
                scale = Math.max(460 / bitmap.width, 220 / bitmap.height);
              context.drawImage(
                bitmap,
                (460 - bitmap.width * scale) / 2,
                (220 - bitmap.height * scale) / 2,
                bitmap.width * scale,
                bitmap.height * scale,
              );
            })
            .catch(() => {});
        },
        { root: $("#carouselViewport"), rootMargin: "200px" },
      );
      previewObservers.add(observer);
      observer.observe(thumb);
      card._previewObserver = observer;
      for (const [selector, key] of [
        ["[data-campaign-angle]", "angle"],
        ["[data-campaign-family]", "family"],
        ["[data-campaign-direction]", "direction"],
        ["[data-campaign-background]", "background"],
      ]) {
        const input = card.querySelector(selector);
        let began = false;
        if (input)
          input.onchange = () => {
            change(
              () => {
                const live = p.campaign.rows.find(
                  (r) => r.imageId === row.imageId,
                );
                live[key] =
                  input.type === "checkbox" ? input.checked : input.value;
                adoptOption(live, key);
              },
              key !== "background" || !began,
              key !== "background",
            );
            began = true;
          };
      }
      for (const field of card.querySelectorAll("[data-campaign-title]"))
        field.onchange = () => {
          if (p !== cardProject || !field.isConnected || busy) return;
          if (!MKWFields.validate(field)) return;
          const page = row.pages[0];
          change(() => {
            const frame = p.carousel.artboards.find((a) => a.id === page),
              b = p.boards.find((b) => b.campaignPage === page);
            let object = p.carousel.objects.find(
              (o) =>
                o.type === "text" &&
                o.pageId === page &&
                o.campaignRole === "titles",
            );
            if (object && carouselObjectLocked(object))
              throw Error(
                "Die Textebene ist gesperrt. Entsperre sie zuerst in den Ebenen.",
              );
            if (!object) {
              if (!field.value) return;
              object = base("text", frame, {
                name: "Konzerttexte",
                campaignRole: "titles",
                x: frame.x + frame.left,
                y: frame.y + frame.top,
                w: frame.w - frame.left - frame.right,
                h: frame.h - frame.top - frame.bottom,
                textAnchor: "bottom",
                font: "Replica LL Regular",
                opticalAlign: true,
              });
              p.carousel.objects.push(object);
            }
            Object.assign(
              object,
              MKWCampaignTitles.update(
                object,
                field.dataset.campaignTitle,
                field.value,
                b,
              ),
            );
          });
        };
      card.querySelector("[data-campaign-copyright]").onchange = (e) =>
        change(() => {
          for (const page of row.pages) {
            const a = c.artboards.find((a) => a.id === page),
              b = p.boards.find((b) => b.campaignPage === page);
            b.elements.copyright.text = MKWLayout.copyrightText(e.target.value);
            b.elements.copyright.visible = true;
            let o = c.objects.find(
              (o) => o.pageId === page && o.campaignRole === "copyright",
            );
            if (!o) {
              const standard = textBlock(b).copyright;
              o = base("text", a, {
                name: "Copyright",
                campaignRole: "copyright",
                campaignLocal: true,
                x: a.x + standard.x,
                y: a.y + standard.y,
                w: Math.max(1, standard.w + 1),
                h: standard.h,
                angle: standard.angle,
                size: standard.size,
                font: standard.role,
                textAlign: "left",
                color: standard.color,
              });
              c.objects.push(o);
            }
            o.text = b.elements.copyright.text;
            o.w = Math.max(1, measureTextWidth(o.text, o.size, o.font) + 1);
          }
        });
      card.querySelectorAll("[data-campaign-action]").forEach(
        (button) =>
          (button.onclick = (e) => {
            e.stopPropagation();
            const action = button.dataset.campaignAction;
            if (action === "open") {
              carouselSlideSelect(
                c.artboards.findIndex((a) => a.id === row.pages[0]),
              );
              fit();
            } else if (action === "up" || action === "down")
              change(() => {
                const at = p.campaign.rows.findIndex(
                    (r) => r.imageId === row.imageId,
                  ),
                  to = at + (action === "up" ? -1 : 1);
                if (to < 0 || to >= p.campaign.rows.length) return;
                const [r] = p.campaign.rows.splice(at, 1);
                p.campaign.rows.splice(to, 0, r);
                place(p);
              });
            else if (action === "remove") removeRow(row);
            else if (action === "replace") replacePhoto(row);
            else if (action === "format") addFormat(row);
            else sponsors(row);
          }),
      );
    });
    const frames = new Map(c.artboards.map((a) => [a.id, a]));
    const peersById = new Map();
    for (const row of p.campaign.rows) {
      const formats = new Map();
      for (const id of row.pages) {
        const key = MKWCampaignModel.key(frames.get(id));
        if (!formats.has(key)) formats.set(key, []);
        formats.get(key).push(id);
      }
      for (const peers of formats.values())
        if (peers.length > 1)
          peers.forEach((id, index) =>
            peersById.set(id, [index + 1, peers.length]),
          );
    }
    for (const [i, a] of c.artboards.entries()) {
      const button = document.createElement("button");
      button.className = "carousel-slide-tab";
      button.textContent =
        MKW.ratio(a.w, a.h).replace("x", ":") + ` · ${a.w} × ${a.h} px`;
      button.classList.add("campaign-artboard-label");
      button.style.width = a.w * carouselZoom + "px";
      const peers = peersById.get(a.id);
      if (peers) button.textContent += ` · ${peers.join("/")}`;
      button.title = a.name + " · " + button.textContent;
      button.setAttribute("aria-label", button.title);
      button.style.left = a.x * carouselZoom + "px";
      button.style.top = a.y * carouselZoom - 48 + "px";
      button.onclick = () => carouselSlideSelect(i);
      host.append(button);
    }
  }
  function mount() {
    if (!active()) return;
    document.body.classList.add("campaign-preview");
    const label = $("#carouselEditor .studio-mode-label");
    if (label) label.textContent = "FD-Kampagnen";
    const rail = $(".carousel-toolrail");
    if (rail && !$("#campaignAdd")) {
      const button = document.createElement("button");
      button.id = "campaignAdd";
      button.innerHTML = studioIcon("plus") + "<span>Bilder hinzufügen</span>";
      button.onclick = () => $("#files").click();
      rail.prepend(button);
    }
  }
  function panel(host, items) {
    if (!active()) return false;
    const c = p.carousel;
    if (!items.length) {
      const a = c.artboards[carouselUI.slide ?? 0] || c.artboards[0];
      host.innerHTML = `<h3>FD-Kampagnen</h3><p>Gestalte das oberste Sujet je Auflösung. Sujets mit gleicher Breite und Höhe übernehmen sein Design. Bei den weiteren Bildern kannst du einzelne Eigenschaften anpassen.</p><button id="campaignImport">Bilder hinzufügen</button>${a ? `<p>${esc(a.name)} · ${a.w} × ${a.h} px</p>` : ""}`;
      host.querySelector("#campaignImport").onclick = () => $("#files").click();
      const row = a && rowFor(a.id);
      if (row) {
        const index = row.pages.indexOf(a.id);
        const section = document.createElement("section");
        section.className = "carousel-property-section";
        section.innerHTML = `<h4>Ausgabe verwalten</h4><button id="campaignOutputResize" type="button">Fläche und Schutzzonen ändern …</button><button id="campaignOutputDuplicate" type="button">Ausgabe duplizieren</button>${a.campaignIndependent ? "<p>Diese Ausgabe verwendet keine Formatvorlage.</p>" : ""}<div class="carousel-fields"><button id="campaignOutputLeft" type="button"${index === 0 ? " disabled" : ""}>Nach links</button><button id="campaignOutputRight" type="button"${index === row.pages.length - 1 ? " disabled" : ""}>Nach rechts</button></div><button id="campaignOutputRemove" type="button"${row.pages.length <= 1 ? " disabled" : ""}>Diese Ausgabe entfernen …</button>${row.pages.length <= 1 ? "<p>Mindestens eine Ausgabe pro Bildreihe bleibt erhalten.</p>" : ""}`;
        section.querySelector("#campaignOutputResize").onclick = (event) =>
          resizeOutput(a.id, event.currentTarget);
        section.querySelector("#campaignOutputDuplicate").onclick = () => {
          let copy;
          if (
            change(() => {
              copy = duplicateOutput(p, a.id);
            }) &&
            copy
          ) {
            focusOutput(copy, "#campaignOutputDuplicate");
            status(
              "Ausgabe dupliziert. Die Kopie verwendet keine Formatvorlage.",
            );
          }
        };
        section.querySelector("#campaignOutputLeft").onclick = () =>
          moveOutput(a.id, -1);
        section.querySelector("#campaignOutputRight").onclick = () =>
          moveOutput(a.id, 1);
        section.querySelector("#campaignOutputRemove").onclick = (event) =>
          removeOutput(a.id, event.currentTarget);
        host.append(section);
      }
      return true;
    }
    return false;
  }
  async function transferLogo(o, trigger) {
    if (!active() || !carouselSelected().includes(o)) return;
    const plan = MKWCampaignModel.logoTransferPlan(p, o.id);
    if (!plan) return;
    if (!plan.changes.length) {
      status("Keine übertragbaren Logoänderungen.");
      return;
    }
    const project = p,
      start = revision;
    const yes = await MKWFeedback.ask({
      title: "Logo auf alle Ausgaben übertragen?",
      message: [
        `Ändert ${plan.changes.length} ${plan.changes.length === 1 ? "vorhandenes Logo" : "vorhandene Logos"}: Logoauswahl, Sichtbarkeit, Position, Grösse und Drehung proportional zur Formatbreite. Effekte und andere Ebenen bleiben unverändert.`,
        plan.skipped
          ? plan.skipped === 1
            ? "1 gesperrtes Logo bleibt unverändert."
            : `${plan.skipped} gesperrte Logos bleiben unverändert.`
          : "",
        plan.missing
          ? plan.missing === 1
            ? "1 Ausgabe ohne Logo bleibt unverändert."
            : `${plan.missing} Ausgaben ohne Logo bleiben unverändert.`
          : "",
        "Rückgängig stellt die bisherigen Logos wieder her.",
      ]
        .filter(Boolean)
        .join(" "),
      confirm: "Übertragen",
      trigger,
    });
    if (
      !yes ||
      p !== project ||
      revision !== start ||
      !carouselSelected().includes(o)
    )
      return;
    if (change(() => MKWCampaignModel.applyLogoTransfer(p, plan))) {
      status(
        `Logo auf ${plan.changes.length} ${plan.changes.length === 1 ? "weitere Ausgabe" : "weitere Ausgaben"} übertragen.`,
      );
      $("#campaignTransferLogo")?.focus({ preventScroll: true });
    }
  }
  function scopePanel(host, items) {
    if (!active() || !items.length) return;
    const o = items[0],
      link = p.campaign.links.find(
        (l) => l.source === o.id || l.targets.some((t) => t.id === o.id),
      ),
      target = link?.targets.find((t) => t.id === o.id),
      section = document.createElement("section");
    section.className = "campaign-link-info";
    section.innerHTML = `<strong>${!link ? "Nur diese Ausgabe" : target ? (target.overrides.length ? "Einzeln angepasst" : "Mit Formatvorlage verbunden") : "Formatvorlage"}</strong><p>${!link ? "Diese Ebene bleibt unabhängig von den anderen Ausgaben." : target ? "Text, Position und Gestaltung können getrennt angepasst werden." : "Änderungen werden auf gleiche Formate übernommen."}</p>${target ? '<button id="campaignRelink">Alle Eigenschaften der Formatvorlage übernehmen</button>' : ""}`;
    if (items.length === 1) {
      const label = document.createElement("label");
      label.textContent = "Drehung (°)";
      const input = document.createElement("input");
      input.type = "number";
      input.min = "-360";
      input.max = "360";
      input.step = "any";
      input.value = o.angle || 0;
      input.setAttribute("data-campaign-rotation", "");
      label.append(input);
      section.append(label);
      input.onchange = () => {
        if (MKWFields.validate(input, true))
          change(() => {
            o.angle = +input.value;
          });
      };
    }
    host.prepend(section);
    if (target)
      section.querySelector("button").onclick = () =>
        change(() => MKWCampaignModel.reset(p, o.id));
  }
  async function textChoice(rect) {
    const c = p.carousel,
      a = MKWCarouselPolicy.sourcePage(c, rect),
      texts = c.objects.filter(
        (o) =>
          o.type === "text" &&
          o.pageId !== a?.id &&
          o.campaignRole !== "copyright" &&
          o.text.trim(),
      );
    const recent = [...texts]
      .reverse()
      .filter((o, i, list) => list.findIndex((v) => v.text === o.text) === i);
    if (!recent.length) return {};
    return MKWCampaignTextChoice.open(rect, recent, c);
  }

  async function replacePhoto(row) {
    const project = p;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file || p !== project) return;
      busy = true;
      try {
        const normalized = await (await api("/api/import", file)).json(),
          im = {
            ...normalized,
            id: row.imageId,
            name: file.name,
            original: normalized.data,
          };
        await image(im.data);
        if (p !== project) return;
        const previous = p.images.find((a) => a.id === im.id);
        if (previous?.reviewComment !== undefined)
          im.reviewComment = previous.reviewComment;
        checkpoint();
        p.images = p.images.map((a) => (a.id === im.id ? im : a));
        changed();
      } catch (e) {
        status(e, "error");
      } finally {
        busy = false;
      }
    };
    input.click();
  }
  function purgeOutputs(ids) {
    MKWCampaignModel.detachOutputs(p, ids);
    p.carousel.objects = p.carousel.objects.filter((o) => !ids.has(o.pageId));
    if (p.carousel.folders) {
      const folderPages = new Map(
        p.carousel.objects
          .filter((o) => o.folderId)
          .map((o) => [o.folderId, o.pageId]),
      );
      p.carousel.folders = p.carousel.folders.filter((f) => {
        if (!ids.has(f.pageId)) return true;
        if (!folderPages.has(f.id)) return false;
        f.pageId = folderPages.get(f.id);
        return true;
      });
    }
    p.carousel.artboards = p.carousel.artboards.filter((a) => !ids.has(a.id));
    p.boards = p.boards.filter((b) => !ids.has(b.campaignPage));
  }
  function focusOutput(page, preferred) {
    const index = p.carousel.artboards.findIndex((a) => a.id === page);
    if (index < 0) return;
    carouselSlideSelect(index);
    const button = $(preferred);
    (button && !button.disabled ? button : $("#campaignImport"))?.focus({
      preventScroll: true,
    });
  }
  function resizeOutput(id, trigger) {
    const project = p,
      start = revision,
      row = rowFor(id),
      frame = p.carousel.artboards.find((a) => a.id === id),
      board = p.boards.find((b) => b.campaignPage === id);
    if (!row || !frame || !board) return;
    const keys = MKWCarouselPolicy.formatKeys;
    const labels = {
      w: "Breite",
      h: "Höhe",
      top: "Oben",
      bottom: "Unten",
      left: "Links",
      right: "Rechts",
    };
    const dialog = document.createElement("dialog");
    dialog.className = "campaign-format-dialog";
    dialog.setAttribute("aria-labelledby", "campaignResizeTitle");
    const field = (key, dimension) =>
      `<label>${labels[key]} (px)<input type="number" data-size="${key}" min="${dimension ? 16 : 0}" max="10000" step="${dimension ? 1 : "any"}" value="${frame[key]}" required></label>`;
    dialog.innerHTML = `<form><h2 id="campaignResizeTitle">Fläche und Schutzzonen ändern</h2><div class="carousel-fields">${field("w", true)}${field("h", true)}</div><fieldset class="campaign-resize-mode"><legend>Verhalten beim Formatwechsel</legend><label><input type="radio" name="campaignResizeMode" aria-describedby="campaignResizeModeHelp" value="canvas" checked>Nur Fläche ändern</label><label><input type="radio" name="campaignResizeMode" aria-describedby="campaignResizeModeHelp" value="layout">Layout proportional skalieren</label><p id="campaignResizeModeHelp" data-mode-description></p></fieldset><fieldset><legend>Schutzzonen</legend><div class="carousel-fields">${keys
      .slice(2)
      .map((key) => field(key, false))
      .join(
        "",
      )}</div></fieldset><p>Nur diese Ausgabe ändert sich. Bei neuen Abmessungen wird sie von der Formatvorlage gelöst.</p><p data-error role="alert"></p><button type="button" data-cancel>Abbrechen</button> <button type="submit">Übernehmen</button></form>`;
    const error = dialog.querySelector("[data-error]"),
      control = (key) => dialog.querySelector(`[data-size="${key}"]`),
      scales = () =>
        dialog.querySelector('[name="campaignResizeMode"][value="layout"]')
          .checked,
      edited = new Set();
    const update = () => {
      const scale = scales(),
        w = control("w").valueAsNumber,
        h = control("h").valueAsNumber,
        valid = MKWCarouselPolicy.validLegacySize(w, h),
        transform = valid
          ? MKWCampaignModel.layoutTransform(frame, { w, h })
          : null;
      dialog.querySelector("[data-mode-description]").textContent = scale
        ? "Passt das Layout mittig ein. Texte, Bilder und Formen behalten ihre Proportionen. Bei einem anderen Seitenverhältnis können freie Ränder entstehen."
        : "Ebenen bleiben gleich gross und an ihrer Position. Inhalte können abgeschnitten werden oder freie Ränder bekommen.";
      for (const key of keys.slice(2)) {
        if (edited.has(key) || (scale && !transform)) continue;
        const pad = ["top", "bottom"].includes(key)
          ? transform?.dy
          : transform?.dx;
        control(key).value = scale
          ? +(frame[key] * transform.factor + pad).toFixed(8)
          : frame[key];
      }
      error.textContent = "";
    };
    dialog.addEventListener("input", (event) => {
      const key = event.target.dataset.size;
      if (key && !["w", "h"].includes(key)) edited.add(key);
      update();
    });
    update();
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    dialog.querySelector("form").onsubmit = (event) => {
      event.preventDefault();
      if (p !== project || revision !== start) {
        error.textContent =
          "Das Projekt hat sich geändert. Öffne den Dialog erneut.";
        return;
      }
      const format = Object.fromEntries(
        keys.map((key) => [key, control(key).valueAsNumber]),
      );
      if (!MKWCarouselPolicy.validFormat(format, true)) {
        error.textContent =
          "Gültig sind 16–10’000 px und höchstens 40 Mio. Pixel. Zwischen den Schutzzonen muss Fläche frei bleiben.";
        return;
      }
      if (keys.every((key) => frame[key] === format[key])) {
        dialog.close();
        return;
      }
      const resized = format.w !== frame.w || format.h !== frame.h;
      if (
        resized &&
        p.carousel.artboards.some(
          (a) =>
            a.id !== id &&
            row.pages.includes(a.id) &&
            a.w === format.w &&
            a.h === format.h,
        )
      ) {
        error.textContent = "Diese Grösse gibt es in der Bildreihe bereits.";
        return;
      }
      const q = candidate();
      try {
        resizeOutputDraft(q, id, format, scales());
      } catch (failure) {
        error.textContent = failure.message;
        return;
      }
      checkpoint();
      p.carousel = q.carousel;
      p.campaign = q.campaign;
      p.boards = q.boards;
      changed();
      dialog.addEventListener(
        "close",
        () => focusOutput(id, "#campaignOutputResize"),
        { once: true },
      );
      dialog.close();
      status(
        resized && scales()
          ? "Layout proportional skaliert."
          : "Fläche und Schutzzonen geändert.",
      );
    };
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  }
  function moveOutput(id, delta) {
    const row = rowFor(id),
      index = row?.pages.indexOf(id) ?? -1;
    const next = index + delta;
    if (!row || next < 0 || next >= row.pages.length) return;
    if (
      change(() => {
        [row.pages[index], row.pages[next]] = [
          row.pages[next],
          row.pages[index],
        ];
        place(p);
      })
    ) {
      focusOutput(
        id,
        delta < 0 ? "#campaignOutputLeft" : "#campaignOutputRight",
      );
      status("Ausgabereihenfolge geändert.");
    }
  }
  async function removeOutput(id, trigger) {
    const project = p,
      start = revision,
      row = rowFor(id),
      index = row?.pages.indexOf(id) ?? -1,
      a = p.carousel.artboards.find((frame) => frame.id === id);
    if (!a || !row || row.pages.length <= 1) return;
    const hasLocked = () =>
      p.carousel.objects.some(
        (item) => item.pageId === id && carouselObjectLocked(item),
      );
    if (hasLocked()) {
      await MKWFeedback.ask({
        title: "Ausgabe kann nicht entfernt werden",
        message:
          "Diese Ausgabe enthält gesperrte Ebenen. Entsperre sie zuerst, wenn du die Ausgabe entfernen möchtest.",
        trigger,
      });
      return;
    }
    const next = row.pages[index + 1] ?? row.pages[index - 1];
    const yes = await MKWFeedback.ask({
      title: "Diese Ausgabe entfernen?",
      message: `${a.w} × ${a.h} px und die zugehörigen Ebenen werden entfernt. Andere Ausgaben bleiben erhalten. Rückgängig stellt die Ausgabe wieder her.`,
      confirm: "Entfernen",
      trigger,
    });
    if (!yes || p !== project || revision !== start || hasLocked()) return;
    if (
      change(() => {
        row.pages = row.pages.filter((page) => page !== id);
        purgeOutputs(new Set([id]));
        place(p);
      })
    ) {
      focusOutput(next, "#campaignOutputRemove");
      status("Ausgabe entfernt.");
    }
  }
  async function removeRow(row) {
    const project = p,
      start = revision;
    const yes = await MKWFeedback.ask({
      title: "Bild mit allen Ausgaben entfernen?",
      message: "Die Bildreihe wird entfernt. Rückgängig stellt sie wieder her.",
      confirm: "Entfernen",
    });
    if (!yes || p !== project || revision !== start) return;
    change(() => {
      purgeOutputs(new Set(row.pages));
      p.campaign.rows = p.campaign.rows.filter(
        (r) => r.imageId !== row.imageId,
      );
      place(p);
    });
  }
  async function addFormat(row) {
    const project = p,
      start = revision;
    let pending = false;
    const dialog = document.createElement("dialog");
    dialog.className = "campaign-format-dialog";
    dialog.innerHTML =
      '<h2>Format hinzufügen</h2><label>Breite<input type="number" data-w min="240" max="4000" value="1080"></label><label>Höhe<input type="number" data-h min="240" max="4000" value="1350"></label><p role="status"></p><button data-cancel>Abbrechen</button><button data-add>Hinzufügen</button>';
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    dialog.querySelector("[data-add]").onclick = async () => {
      if (pending || p !== project || revision !== start) return;
      const w = dialog.querySelector("[data-w]").valueAsNumber,
        h = dialog.querySelector("[data-h]").valueAsNumber,
        im = p.images.find((i) => i.id === row.imageId);
      if (!im) return;
      if (
        ![w, h].every(
          (size) => Number.isInteger(size) && size >= 240 && size <= 4000,
        )
      ) {
        dialog.querySelector("p").textContent =
          "Breite und Höhe müssen ganze Zahlen von 240 bis 4000 px sein.";
        return;
      }
      if (
        p.carousel.artboards.some(
          (a) => row.pages.includes(a.id) && a.w === w && a.h === h,
        )
      ) {
        dialog.querySelector("p").textContent =
          "Dieses Format ist schon vorhanden.";
        return;
      }
      const q = candidate(),
        b = basicBoard(im, w, h);
      const previous = p.boards.find((b) => row.pages.includes(b.campaignPage));
      if (previous?.family) b.family = clone(previous.family);
      if (previous?.angle) b.angle = clone(previous.angle);
      if (previous?.sponsors) b.sponsors = clone(previous.sponsors);
      b.safe = {
        top: 100,
        bottom: Math.min(200, h - 101),
        left: 100,
        right: 100,
      };
      pending = true;
      try {
        const prior = q.campaign.rows.find((r) => r.imageId === row.imageId);
        await append(q, im, [b]);
        if (p !== project || revision !== start || !dialog.open) return;
        const pages = q.campaign.rows.pop().pages;
        prior.pages.push(...pages);
        place(q);
        MKWCampaignModel.reconcile(q, uid, new Set(pages));
        validate(q);
        validateCarousel(q);
        checkpoint();
        Object.assign(p, {
          boards: q.boards,
          carousel: q.carousel,
          campaign: q.campaign,
        });
        changed();
        dialog.close();
      } catch (e) {
        dialog.querySelector("p").textContent = e.message;
      } finally {
        pending = false;
      }
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  async function sponsors(row) {
    const project = p;
    const groups = await sponsorLoadGroups(),
      b = p.boards.find((b) => row.pages.includes(b.campaignPage)),
      config = clone(b.sponsors || sponsorDefaults()),
      dialog = document.createElement("dialog");
    if (p !== project) return;
    dialog.className = "campaign-sponsor-dialog";
    dialog.innerHTML = `<h2>Sponsorenleiste</h2><label><input type="checkbox" data-enabled ${config.enabled ? "checked" : ""}>Sponsorenleiste anzeigen</label><label>Balkenfarbe<input type="color" data-colour value="${esc(config.colour)}"></label><label>Höhe<input type="number" min="120" max="600" data-height value="${config.height}"></label><fieldset><legend>Sponsorgruppen</legend>${groups.map((g) => `<label><input type="checkbox" data-group="${esc(g.id)}" ${config.groups.some((v) => v.id === g.id) ? "checked" : ""}>${esc(g.name)}</label>`).join("") || "<p>Lege Gruppen zuerst in den Einstellungen an.</p>"}</fieldset><button data-cancel>Abbrechen</button><button data-apply>Übernehmen</button>`;
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    dialog.querySelector("[data-apply]").onclick = async () => {
      const height = +dialog.querySelector("[data-height]").value;
      if (!Number.isFinite(height) || height < 120 || height > 600) return;
      const selectedGroups = groups.filter(
        (g) =>
          dialog.querySelector(`[data-group="${CSS.escape(g.id)}"]`).checked,
      );
      const assets = await Promise.all(
        selectedGroups.flatMap((g) =>
          g.logos.map((l) => MKWSponsorLibrary.logo(l.id)),
        ),
      );
      if (p !== project || !dialog.open) return;
      if (assets.some((a) => !a)) {
        status("Sponsorlogo fehlt in der Bibliothek.");
        return;
      }
      change(() => {
        for (const asset of assets)
          if (!p.logos.some((a) => a.id === asset.id)) {
            const { thumb, ...portable } = asset;
            p.logos.push(portable);
          }
        const next = {
          ...config,
          enabled: dialog.querySelector("[data-enabled]").checked,
          colour: dialog.querySelector("[data-colour]").value,
          height,
          groups: groups
            .filter(
              (g) =>
                dialog.querySelector(`[data-group="${CSS.escape(g.id)}"]`)
                  .checked,
            )
            .map((g) => ({
              ...clone(g),
              enabled: true,
              logos: g.logos.map(({ thumb, ...l }) => ({
                ...l,
                mode: "auto",
                scale: 1,
              })),
            })),
        };
        for (const page of row.pages)
          p.boards.find((b) => b.campaignPage === page).sponsors = clone(next);
      });
      dialog.close();
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  async function paintDecorations(ctx, project, slide) {
    if (!project.campaign) return;
    const artboards = project.carousel.artboards;
    const boards = new Map(
      project.boards.map((board) => [board.campaignPage, board]),
    );
    const frames = slide === null ? artboards : [artboards[slide]];
    for (const a of frames) {
      const b = boards.get(a?.id);
      if (!b?.sponsors?.enabled) continue;
      ctx.save();
      ctx.translate(a.x, a.y);
      await paintSponsors(ctx, b, { project });
      ctx.restore();
    }
  }
  async function convert({ confirmed = false } = {}) {
    if (busy || p.carousel || p.campaign) return;
    const source = p,
      sourceRevision = revision,
      sourceId = p.projectId;
    const current = () =>
      p === source && revision === sourceRevision && p.projectId === sourceId;
    const ensureCurrent = () => {
      if (!current())
        throw Error(
          "Das Ausgangsprojekt wurde während der Vorbereitung geändert oder gewechselt. Bitte die Umwandlung erneut starten.",
        );
    };
    try {
      if (!source.boards.length)
        throw Error("Füge zuerst ein Bild mit mindestens einer Ausgabe hinzu.");
      MKWCampaignDocument.checkBoards(source.boards, true);
    } catch (error) {
      status("Umwandlung nicht möglich: " + error.message, "warning");
      return;
    }
    const accepted =
      confirmed ||
      (await MKWFeedback.ask({
        title: "FD-Kampagne umwandeln?",
        message:
          "Das ursprüngliche Projekt bleibt erhalten. Die Kopie übernimmt die Ausgabeformate in Originalgrösse sowie die bisherigen Schriftgrössen und den Verlauf. Bitte das Ergebnis vor dem Export vergleichen.",
        confirm: "Kopie umwandeln",
      }));
    if (!accepted) return;
    if (!current() || busy) {
      status(
        "Die Umwandlung wurde verworfen, weil das Projekt inzwischen gewechselt oder geändert wurde. Bitte erneut starten.",
      );
      return;
    }
    const original = snapshot(),
      q = {
        ...original,
        projectId: uid(),
        campaign: newState(),
        images: original.images.map((im) => ({ ...im })),
        logos: original.logos.map((logo) =>
          logo.purpose === "sponsor"
            ? { ...logo }
            : { ...logo, projectLogo: true },
        ),
        fonts: original.fonts.map((font) => ({ ...font })),
        boards: [],
        carousel: undefined,
      };
    q.meta.title = (q.meta.title || "Kampagne") + " · Kopie";
    busy = true;
    status("Kampagne wird umgewandelt …");
    const finishLoading = MKWUIControls.loading("#status");
    try {
      for (const im of original.images) {
        const boards = original.boards
          .filter((b) => b.imageId === im.id)
          .map((b) => clone(b));
        await append(q, im, boards, { legacy: true });
        for (const b of boards) {
          ensureCurrent();
          const a = q.carousel.artboards.find((a) => a.id === b.campaignPage);
          MKWCampaignMigration.add(q, b, a);
          if (b.angle?.enabled) {
            const row = rowFor(a.id, q);
            row.angle = true;
            row.direction = b.angle.direction;
          }
        }
      }
      MKWCampaignModel.reconcile(q, uid, undefined, {
        preserveMissingRoles: true,
      });
      validate(q);
      validateCarousel(q);
      ensureCurrent();
      await MKWProjects.autosave({ writeFile: false });
      ensureCurrent();
      carouselUI.slide = 0;
      await MKWProjects.startDocument(q, { beforeCommit: ensureCurrent });
      if ($("#saveDialog").open) $("#saveDialog").close();
      fit();
      status(
        "FD-Kampagne umgewandelt. Das ursprüngliche Projekt bleibt erhalten. Bitte das Ergebnis vor dem Export vergleichen.",
      );
    } catch (e) {
      status(
        "Umwandlung nicht abgeschlossen. Das ursprüngliche Projekt bleibt erhalten: " +
          e.message,
        "error",
      );
    } finally {
      if (p === source || p === q) busy = false;
      finishLoading();
    }
  }
  function install() {
    const convertButton = document.createElement("button");
    convertButton.id = "campaignConvert";
    convertButton.textContent = "In den neuen FD-Ablauf umwandeln";
    convertButton.onclick = convert;
    $("#saveDialog .save-alternatives").append(convertButton);
  }
  return {
    releaseCards,
    active,
    newState,
    sync,
    room,
    importPhotos,
    fit,
    cards,
    mount,
    panel,
    scopePanel,
    transferLogo,
    textChoice,
    decorate,
    paintDecorations,
    install,
    convert,
  };
})();
