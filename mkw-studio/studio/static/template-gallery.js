"use strict";
const MKWTemplateGallery = (() => {
  let dialog,
    observer,
    generation = 0,
    selectedTemplate = null,
    imageSlots = [],
    textFormats = [],
    requiredImages = [],
    values = Object.create(null),
    pending = 0,
    creating = false,
    campaignCheck = null,
    stage = "choose";
  const galleryDescription =
    "Wähle ein fertiges Design und ersetze seine Inhalte. Danach bearbeitest du dein Projekt im Designer oder in FD-Kampagnen.";
  const drafts = new Map();
  let livePreview, campaignGallery, draftSession;
  let draftQueue = Promise.resolve();
  const draftFields = {
    name: "#templateCampaignName",
    code: "#templateCampaignCode",
    date: "#templateCampaignDate",
    title: "#templateCampaignTitle",
    subtitle: "#templateCampaignSubtitle",
  };
  function draftNotice(session, text) {
    if (draftSession === session && dialog.open && stage === "campaign")
      $("#templateCampaignDraftStatus").textContent = text;
  }
  function draftSnapshot() {
    const fields = Object.fromEntries(
      Object.entries(draftFields).map(([key, id]) => [key, $(id).value]),
    );
    const photos = campaignGallery.values({ includePreview: true });
    return photos.length || Object.values(fields).some((value) => value.trim())
      ? { fields, photos, active: campaignGallery.active() }
      : null;
  }
  function saveCampaignDraft(forceClear = false) {
    const session = draftSession;
    if (!session || (!session.timer && !forceClear)) return draftQueue;
    clearTimeout(session.timer);
    session.timer = null;
    if (!session.writable) return draftQueue;
    const snapshot = forceClear ? null : draftSnapshot();
    const operation = draftQueue.then(async () => {
      if (!session.writable || (!snapshot && !session.revision)) return;
      try {
        session.revision = await MKWTemplateCampaignDraft.save(
          session.revision,
          snapshot,
        );
        if (!session.timer)
          draftNotice(
            session,
            session.revision
              ? "Entwurf in diesem Browser gespeichert."
              : "Entwurf wird nur in diesem Browser gespeichert.",
          );
      } catch (err) {
        // Never overwrite another tab or a draft we couldn't read.
        if (/anderen Tab/.test(err.message)) session.writable = false;
        draftNotice(
          session,
          "Entwurf nicht gespeichert. " +
            (session.writable
              ? "Prüfe den Browserspeicher und lass die Vorlage geöffnet."
              : err.message),
        );
      }
    });
    draftQueue = operation;
    return operation;
  }
  function scheduleCampaignDraft() {
    const session = draftSession;
    if (!session || !session.writable || stage !== "campaign" || creating)
      return;
    clearTimeout(session.timer);
    $("#templateCampaignDraftDiscard").hidden =
      !campaignGallery.count() &&
      !Object.values(draftFields).some((id) => $(id).value.trim());
    draftNotice(session, "Entwurf wird gesichert …");
    session.timer = setTimeout(saveCampaignDraft, 300);
  }
  async function openCampaignDraft(current) {
    await draftQueue;
    let saved,
      failed = false;
    try {
      saved = await MKWTemplateCampaignDraft.load();
    } catch {
      failed = true;
    }
    if (current !== generation || !dialog.open) return;
    draftSession = {
      revision: saved?.revision ?? null,
      timer: null,
      writable: !failed,
    };
    $("#templateCampaign").reset();
    for (const [key, id] of Object.entries(draftFields))
      $(id).value = saved?.fields?.[key] || "";
    campaignGallery.setTexts({
      date: $(draftFields.date).value,
      title: $(draftFields.title).value,
      subtitle: $(draftFields.subtitle).value,
    });
    campaignGallery.restore(saved?.photos ?? [], saved?.active);
    setCampaignCheck(null);
    showStage("campaign");
    $("#templateCampaignFiles").textContent = saved?.photos.length
      ? `${saved.photos.length} ${saved.photos.length === 1 ? "Bild" : "Bilder"} ausgewählt – ${saved.photos.length * 2} Ausgaben`
      : "Bilder lassen sich auch in mehreren Runden hinzufügen.";
    $("#templateCampaignDraftDiscard").hidden = !saved;
    $("#templateCampaignDraftStatus").textContent = failed
      ? "Der lokale Entwurf konnte nicht geöffnet werden. Eingaben werden nicht gesichert."
      : saved
        ? "Gespeicherten Entwurf geöffnet."
        : "Entwurf wird nur in diesem Browser gespeichert.";
    $(draftFields.name).focus({ preventScroll: true });
  }
  const kindNames = {
    text: "Text",
    image: "Bild",
    angle: "Winkel",
    gradient: "Verlauf",
    path: "Pfad",
    shape: "Form",
    logo: "Logo",
  };
  function message(text, error = false) {
    const el = $("#templateStatus");
    el.textContent = text;
    el.classList.toggle("is-error", error);
    el.setAttribute("role", error ? "alert" : "status");
  }
  function setCampaignCheck(check) {
    campaignCheck = check;
    $("#templateCampaignPick").setAttribute("aria-disabled", String(!!check));
    $("#templateCampaign button[type=submit]").disabled = !!check;
  }
  function closeCampaignFeedback() {
    setCampaignCheck(null);
    if (dialog.contains($("#studioSnackbar"))) MKWFeedback.hideSnackbar();
  }
  function showStage(next, focus = false) {
    if (stage === "campaign" && next !== stage) {
      void saveCampaignDraft();
      closeCampaignFeedback();
    }
    stage = next;
    dialog.classList.toggle("fd-template-dialog", next === "campaign");
    $("#templateChoose").hidden = next !== "choose";
    $("#templateFill").hidden = next !== "fill";
    $("#templateCampaign").hidden = next !== "campaign";
    $("#templateCreate").hidden = next !== "fill";
    $("#templateGalleryDescription").textContent =
      next === "campaign"
        ? "Bilder auswählen und Konzerttexte einmal für die ganze Kampagne einsetzen."
        : galleryDescription;
    $("#templateGalleryTitle").textContent =
      next === "campaign"
        ? "FD-Kampagne vorbereiten"
        : next === "fill"
          ? "Vorlage mit Inhalten füllen"
          : "Mit einer Vorlage starten";
    updateReady();
    if (focus)
      (next === "fill"
        ? $("#templateProjectName")
        : $("#templateSearch")
      ).focus({ preventScroll: true });
  }
  function filterCards() {
    const search = $("#templateSearch").value.trim().toLocaleLowerCase("de"),
      origin = $("#templateOrigin").value;
    let count = 0;
    for (const card of dialog.querySelectorAll("[data-template-id]")) {
      card.hidden = !(
        card.dataset.search.includes(search) &&
        (origin === "all" || card.dataset.origin === origin)
      );
      if (!card.hidden) count++;
    }
    $("#templateEmpty").hidden = !!count;
    $("#templateResultCount").textContent =
      `${count} ${count === 1 ? "Vorlage" : "Vorlagen"}`;
    $("#templateCards").scrollLeft = 0;
    $("#templateCards").dispatchEvent(new Event("scroll"));
  }
  function filterLayers() {
    const value = $("#templateAreaFilter").value;
    for (const field of dialog.querySelectorAll("[data-template-layer]"))
      field.hidden =
        (field.dataset.templateGate &&
          values[field.dataset.templateGate]?.visible !== true) ||
        (value !== "all" &&
          !field.dataset.templateAreas.split(" ").includes(value));
    for (const group of dialog.querySelectorAll(".template-content-group"))
      group.hidden = ![...group.querySelectorAll("[data-template-layer]")].some(
        (el) => !el.hidden,
      );
    if (value !== "all") livePreview.jump(+value);
  }
  function missingImages() {
    return requiredImages.filter((slot) => !values[slot.id]?.[slot.channel]);
  }
  function updateReady() {
    $("#templateCreate").disabled =
      !!pending || !selectedTemplate || stage !== "fill";
    const progress = $("#templateFillProgress");
    if (!progress || !selectedTemplate) return;
    const missing = missingImages(),
      total = requiredImages.length;
    progress.textContent = missing.length
      ? `${total - missing.length} von ${total} Bildern eingesetzt`
      : "Bilder vollständig · Texte prüfen und im Designer öffnen";
    for (const card of dialog.querySelectorAll(
      ".template-layer.needs-content",
    )) {
      if (missing.some((slot) => slot.id === card.dataset.templateLayer))
        continue;
      card.classList.remove("needs-content");
      const note = card.querySelector("[data-template-error]");
      note.hidden = true;
      note.textContent = "";
      for (const input of card.querySelectorAll("input[type=file]"))
        MKWFields.clear(input);
    }
  }
  function renderFields(t) {
    const groups = [
      {
        key: "images",
        title: "Bilder einsetzen",
        hint: "Wähle für jedes Bildfeld ein Foto. Winkel verwenden das zugeordnete Foto automatisch.",
        items: [],
      },
      {
        key: "texts",
        title: "Texte prüfen",
        hint: "Passe die vorgeschlagenen Texte an. Die Gestaltung bleibt erhalten.",
        items: [],
      },
      {
        key: "design",
        title: "Logos & weitere Designelemente",
        hint: "Diese Elemente sind bereits eingerichtet. Du kannst sie hier prüfen und später im Designer bearbeiten.",
        items: [],
      },
    ];
    for (const o of t.carousel.objects) {
      const group =
        MKWTemplateModel.imageLayer(o) || o.strokeMode === "image"
          ? groups[0]
          : o.type === "text"
            ? groups[1]
            : groups[2];
      group.items.push(layerField(o, t));
    }
    $("#templateLayers").innerHTML = groups
      .filter((g) => g.items.length)
      .map((g) => {
        const body = `<p class="template-group-hint">${g.hint}</p><div class="template-group-fields">${g.items.join("")}</div>`;
        return g.key === "design"
          ? `<details class="template-content-group"><summary>${g.title}<span>${g.items.length}</span></summary>${body}</details>`
          : `<section class="template-content-group" aria-labelledby="template-group-${g.key}"><h3 id="template-group-${g.key}">${g.title}</h3>${body}</section>`;
      })
      .join("");
    if (t.id === "mkw-e-mail-signatur") {
      const layerFields = $("#templateLayers");
      const addToggle = (id, title, members, initial, onChange) => {
        const label = document.createElement("label");
        label.className = "check";
        const toggle = document.createElement("input");
        toggle.id = id;
        toggle.type = "checkbox";
        toggle.checked = values[members[0]]?.visible ?? initial;
        toggle.onchange = () => {
          for (const member of members)
            (values[member] ??= {}).visible = toggle.checked;
          onChange?.(toggle.checked);
          livePreview.changed();
        };
        label.append(toggle, " " + title);
        return label;
      };
      const logo = addToggle(
        "templateBannerLogo",
        "MKW-Logo anzeigen",
        ["banner-logo", "banner-logo-gradient"],
        true,
      );
      const badgeFields = [
        ...layerFields.querySelectorAll(
          '[data-template-layer="banner-badge-text"], [data-template-layer="banner-badge-shape"]',
        ),
      ];
      for (const field of badgeFields)
        field.dataset.templateGate = "banner-badge";
      const badge = addToggle(
        "templateBannerBadge",
        "Störer anzeigen",
        ["banner-badge"],
        false,
        filterLayers,
      );
      filterLayers();
      layerFields.prepend(logo, badge);
    }
  }
  async function upload(input, id, channel) {
    const file = input.files[0];
    if (!file) return;
    const current = generation,
      template = selectedTemplate;
    pending++;
    updateReady();
    input.disabled = true;
    const finishLoading = MKWUIControls.loading(
      input.closest(".template-file-field"),
    );
    message(
      "„" + file.name + "“ wird geladen und für den Designer vorbereitet …",
    );
    try {
      if (file.size > 100 * 1024 * 1024)
        throw Error("Maximal 100 MB pro Bild.");
      const normalized = await (await api("/api/import", file)).json();
      if (
        current !== generation ||
        template !== selectedTemplate ||
        !dialog.open
      )
        return;
      const asset = {
        ...normalized,
        id: uid(),
        name: file.name,
        original: normalized.data,
      };
      values[id] ??= {};
      values[id][channel] = asset;
      livePreview.changed();
      input
        .closest(".template-file-field")
        .querySelector("[data-file-name]").textContent = file.name;
      MKWFields.clear(input);
      const card = input.closest(".template-layer");
      if (!card.querySelector("[data-field-error]")) {
        card.querySelector("[data-template-error]").hidden = true;
        card.querySelector("[data-template-error]").textContent = "";
      }
      updateReady();
      message(
        "Bild eingefügt. Die Winkel übernehmen ihren zugeordneten Hintergrund automatisch.",
      );
    } catch (error) {
      if (current === generation) {
        message(error.message, true);
        const note = input
          .closest(".template-layer")
          .querySelector("[data-template-error]");
        note.hidden = false;
        MKWFields.error(input, error.message, note);
      }
    } finally {
      finishLoading();
      if (current === generation) {
        pending--;
        updateReady();
        input.disabled = false;
        input.value = "";
      }
    }
  }
  function fileField(o, channel, label) {
    const slot = imageSlots.find(
      (s) => s.objectId === o.id && s.channel === channel,
    );
    const required = requiredImages.some(
      (slot) => slot.id === o.id && slot.channel === channel,
    );
    return `<label class="template-file-field"><span>${slot ? `<span class="template-slot-swatch" style="--slot-colour:${slot.colour}" aria-hidden="true"></span>Bildplatz ${slot.number} · ` : ""}${label}${required ? ' <small class="template-required">Benötigt</small>' : ""}</span><span class="template-file-button">${studioIcon("image")}<span data-file-name>${esc(values[o.id]?.[channel]?.name || "Bild auswählen")}</span><input type="file" accept="image/*" data-template-upload="${esc(o.id)}" data-channel="${channel}" ${required ? "data-template-required" : ""} aria-label="${esc((slot ? `Bildplatz ${slot.number} · ` : "") + label + ": " + o.name)}"></span></label>`;
  }
  function layerField(o, t) {
    const slot = t.slots.find((s) => s.objectId === o.id),
      folder = t.carousel.folders?.find((f) => f.id === o.folderId),
      visible = MKWTemplateModel.visible(o, t.carousel);
    let body = "";
    if (o.type === "text")
      body = MKWTemplateTextFields.markup(o, values[o.id], textFormats);
    else if (o.type === "angle")
      body = `<p class="template-linked">${studioIcon("image")}Verwendet das Foto aus <strong>${esc(t.carousel.objects.find((s) => s.id === slot.sourceId)?.name)}</strong></p>`;
    else if (o.type === "logo")
      body = `<label>Logo<select data-template-logo="${esc(o.id)}" aria-label="Logo: ${esc(o.name)}"><option value="white" ${o.source === "white" ? "selected" : ""}>MKW · Weiss</option><option value="black" ${o.source === "black" ? "selected" : ""}>MKW · Schwarz</option></select></label>${fileField(o, "logo", "Eigenes Logo (wahlweise)")}`;
    else {
      if (MKWTemplateModel.imageLayer(o)) body += fileField(o, "image", "Bild");
      if (o.strokeMode === "image")
        body += fileField(o, "stroke", "Bild für die Kontur");
      if (!body)
        body =
          '<p class="template-design-kept">Form, Farben und Effekte aus der Vorlage bleiben erhalten. Im Designer anpassbar.</p>';
    }
    const bounds = carouselObjectBounds(o),
      areas = MKWCarouselPolicy.frames(t.carousel).flatMap((a, i) =>
        MKWCarouselPolicy.intersects(a, bounds) ? [i] : [],
      ),
      owner = MKWCarouselPolicy.owner(t.carousel, bounds),
      area =
        areas.length > 1
          ? `${areas.length} Zeichenflächen`
          : owner >= 0
            ? MKWCarouselPolicy.frame(t.carousel, owner).name
            : "Ausserhalb der Zeichenflächen";
    return `<section class="template-layer" data-template-areas="${areas.length ? areas.join(" ") : "-1"}" data-template-area="${owner}" data-template-layer="${esc(o.id)}"><div class="template-layer-heading">${studioIcon(o.type === "logo" ? "logo" : o.type)}<div><h4>${esc(o.name)}</h4><small>${esc([area, folder?.name, kindNames[o.type], visible ? null : "Ausgeblendet"].filter(Boolean).join(" · "))}</small></div></div>${body}<p data-template-error role="status" hidden></p></section>`;
  }
  async function select(id) {
    const finishLoading = MKWUIControls.loading("#templateStatus");
    try {
      if (selectedTemplate) drafts.set(selectedTemplate.id, values);
      const current = ++generation;
      pending = 0;
      selectedTemplate = null;
      requiredImages = [];
      $("#templateFill").hidden = true;
      livePreview.close();
      updateReady();
      message("Vorlage wird geladen …");
      try {
        const t = await MKWTemplates.get(id);
        if (current !== generation || !dialog.open) return;
        if (t.campaign) {
          message("");
          await openCampaignDraft(current);
          return;
        }
        selectedTemplate = t;
        imageSlots = MKWTemplateModel.imageSlots(t);
        textFormats = MKWTemplateTextModel.formats(t);
        const card = dialog.querySelector(
          `[data-template-id="${CSS.escape(id)}"]`,
        );
        if (card) loadPreview(card, current);
        const objects = new Map(t.carousel.objects.map((o) => [o.id, o]));
        requiredImages = MKWTemplateModel.requirements(t).flatMap((slot) => {
          const o = objects.get(slot.objectId);
          return [
            MKWTemplateModel.imageLayer(o)
              ? { id: o.id, channel: "image" }
              : null,
            o.strokeMode === "image" ? { id: o.id, channel: "stroke" } : null,
          ].filter(Boolean);
        });
        values = drafts.get(id) || Object.create(null);
        dialog
          .querySelectorAll("[data-template-id]")
          .forEach((b) =>
            b.setAttribute("aria-pressed", String(b.dataset.templateId === id)),
          );
        showStage("fill");
        $("#templateAreaFilter").innerHTML =
          '<option value="all">Alle Zeichenflächen</option>' +
          MKWCarouselPolicy.frames(t.carousel)
            .map((a, i) => `<option value="${i}">${esc(a.name)}</option>`)
            .join("") +
          '<option value="-1">Ausserhalb der Zeichenflächen</option>';
        $("#templateFillTitle").textContent = t.name;
        $("#templateFillDescription").textContent = t.description;
        $("#templateFillDescription").hidden = !t.description;
        renderFields(t);
        for (const input of dialog.querySelectorAll("[data-template-upload]"))
          input.onchange = () =>
            upload(input, input.dataset.templateUpload, input.dataset.channel);
        for (const input of dialog.querySelectorAll("[data-template-text]")) {
          const id = input.dataset.templateText;
          MKWTemplateTextFields.attach(
            input.closest(".template-text-field"),
            objects.get(id),
            textFormats,
            () => values[id] || {},
            (next) => {
              values[id] = next;
              livePreview.changed();
            },
          );
        }
        for (const input of dialog.querySelectorAll("[data-template-logo]")) {
          input.value =
            values[input.dataset.templateLogo]?.source || input.value;
          input.onchange = () => {
            const v = (values[input.dataset.templateLogo] ??= {});
            v.source = input.value;
            delete v.logo;
            livePreview.changed();
            input
              .closest(".template-layer")
              .querySelector("[data-file-name]").textContent = "Bild auswählen";
          };
        }
        livePreview.show(t, () => values);
        for (const field of dialog.querySelectorAll("[data-template-layer]"))
          field.addEventListener("focusin", () =>
            livePreview.reveal(
              t.carousel.objects.find(
                (o) => o.id === field.dataset.templateLayer,
              ),
            ),
          );
        message(
          `${t.carousel.n} ${t.carousel.n === 1 ? "Slide" : "Slides"} · Bilder einsetzen und Texte prüfen. Deine Vorlage bleibt unverändert.`,
        );
        updateReady();
        $("#templateProjectName").focus({ preventScroll: true });
      } catch (error) {
        if (current === generation) {
          showStage("choose", true);
          message(error.message, true);
        }
      }
    } finally {
      finishLoading();
    }
  }
  async function create() {
    if (pending || !selectedTemplate || stage !== "fill") return;
    const name = $("#templateProjectName");
    if (!MKWFields.validate(name, true)) {
      message("Gib deinem Projekt bitte einen Namen.", true);
      name.focus();
      return;
    }
    const missing = missingImages();
    dialog
      .querySelectorAll(".needs-content")
      .forEach((el) => el.classList.remove("needs-content"));
    if (missing.length) {
      $("#templateAreaFilter").value = "all";
      filterLayers();
      for (const slot of missing) {
        const card = dialog.querySelector(
            `[data-template-layer="${CSS.escape(slot.id)}"]`,
          ),
          note = card.querySelector("[data-template-error]"),
          input = card.querySelector(`[data-channel="${slot.channel}"]`);
        card.classList.add("needs-content");
        card.closest("details")?.setAttribute("open", "");
        note.hidden = false;
        MKWFields.error(input, "Bitte ein Bild auswählen.", note);
      }
      message("Bitte noch Bilder für die markierten Ebenen auswählen.", true);
      dialog.querySelector(".needs-content input")?.focus();
      return;
    }
    creating = true;
    pending++;
    updateReady();
    const controls = [
      ...dialog.querySelectorAll("button,input,textarea,select"),
    ].map((el) => [el, el.disabled]);
    controls.forEach(([el]) => (el.disabled = true));
    dialog.setAttribute("aria-busy", "true");
    message("Dein Projekt wird erstellt …");
    const finishLoading = MKWUIControls.loading("#templateStatus");
    try {
      const templateId = selectedTemplate.id;
      await MKWTemplates.create(selectedTemplate, {
        name: name.value.trim(),
        code: $("#templateProjectCode").value.trim(),
        values,
      });
      MKWSignatureBanner.created(templateId);
    } catch (error) {
      message("Projekt nicht erstellt: " + error.message, true);
    } finally {
      finishLoading();
      pending = Math.max(0, pending - 1);
      creating = false;
      controls.forEach(([el, disabled]) => {
        if (el.isConnected) el.disabled = disabled;
      });
      dialog.removeAttribute("aria-busy");
      updateReady();
    }
  }
  function mount() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.id = "templateGallery";
    dialog.setAttribute("aria-labelledby", "templateGalleryTitle");
    dialog.innerHTML = `<div class="dialog-heading"><div><h2 id="templateGalleryTitle">Mit einer Vorlage starten</h2><p id="templateGalleryDescription">${galleryDescription}</p></div><button class="icon-button" id="closeTemplateGallery" aria-label="Vorlagen schliessen">${studioIcon("close")}</button></div><section id="templateChoose"><div class="template-gallery-heading"><h3>1 · Design auswählen</h3><span id="templateResultCount" role="status"></span><div class="template-slider-controls"><button id="templatePrevious" aria-label="Vorherige Vorlagen">${studioIcon("back")}</button><button id="templateNext" aria-label="Weitere Vorlagen">${studioIcon("front")}</button></div></div><div class="template-search-fields"><label>Vorlagen suchen<input type="search" id="templateSearch" placeholder="Name oder Beschreibung"></label><label>Sammlung<select id="templateOrigin"><option value="all">Alle Vorlagen</option><option value="builtin">Mitgeliefert</option><option value="own">Eigene Vorlagen</option></select></label></div><div id="templateCards" class="template-slider" role="group" aria-label="Vorlagen"></div><p id="templateEmpty" role="status" hidden>Keine passende Vorlage. Ändere die Suche oder die Sammlung.</p></section><form id="templateFill" hidden novalidate><div class="template-fill-heading"><button type="button" id="templateChangeChoice">${studioIcon("back")}Andere Vorlage wählen</button><span class="template-step-label">2 · Inhalte einsetzen</span><h3 id="templateFillTitle"></h3><p id="templateFillDescription"></p></div><div class="template-content-fields"><h3>Projekt benennen</h3><div class="setup-project-fields"><label>Projektname<input id="templateProjectName" maxlength="80" required placeholder="Zum Beispiel: Saisonauftakt"></label><label>Kürzel<input id="templateProjectCode" maxlength="24" placeholder="E2"></label></div><p id="templateFillProgress" role="status"></p><label class="template-area-filter">Inhalte anzeigen<select id="templateAreaFilter"><option value="all">Alle Zeichenflächen</option></select></label><div id="templateLayers"></div></div><aside id="templateLivePreview"></aside></form><form id="templateCampaign" class="template-content-fields fd-template-form" hidden><button type="button" id="templateCampaignBack">${studioIcon("back")}Andere Vorlage wählen</button><div><h3>Pro Bild zwei Formate</h3><p>Story (9:16) und Quadrat (1:1), direkt nacheinander pro Bild. Beide lassen sich nach dem Öffnen einzeln anpassen.</p></div><div class="setup-project-fields"><label>Projektname<input id="templateCampaignName" maxlength="80" required></label><label>Kürzel<input id="templateCampaignCode" maxlength="24"></label></div><label>Übertitel (optional)<input id="templateCampaignDate" placeholder="Zum Beispiel: ABO-KONZERT" maxlength="160"></label><label>Titel<input id="templateCampaignTitle" placeholder="Konzerttitel" maxlength="160" required></label><label>Untertitel (optional)<input id="templateCampaignSubtitle" placeholder="Zum Beispiel: SA 19. DEZ – 19.00 UHR" maxlength="160"></label><div id="templateCampaignDrop" class="fd-drop-area"><button id="templateCampaignPick" type="button" aria-describedby="templateCampaignFiles">${studioIcon("image")}<span><strong>Bilder hinzufügen</strong><small>Hier ablegen oder Dateien auswählen.</small></span></button><input id="templateCampaignPhoto" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden></div><p id="templateCampaignFiles" role="status">Bilder lassen sich auch in mehreren Runden hinzufügen.</p><p id="templateCampaignFileError" role="alert" hidden></p><section id="templateCampaignGallery" class="fd-crop-gallery" aria-labelledby="templateCampaignGalleryTitle" hidden><h3 id="templateCampaignGalleryTitle">Bildausschnitte &amp; Nachweise</h3><div class="fd-crop-current"><p id="templateCampaignPicture" aria-live="polite"></p><button type="button" id="templateCampaignRemove">${studioIcon("trash")}Bild entfernen</button></div><div class="fd-crop-stage" aria-hidden="true"><img class="fd-crop-peek" data-fd-peek-prev alt="" hidden><div class="fd-crop-window"><img class="fd-crop-image" alt="" draggable="false"><div class="fd-crop-design"><span class="fd-crop-shade"></span><span class="fd-crop-safe"></span><img class="fd-crop-logo" src="mkw-logo-bold-neg.svg" alt="" draggable="false"><div class="fd-crop-design-texts"></div><span class="fd-crop-design-credit"></span></div></div><img class="fd-crop-peek" data-fd-peek-next alt="" hidden></div><p class="fd-crop-hint">Ziehe das Bild im Rahmen oder nutze die Regler. Logo, Texte und Schutzzonen dienen als Orientierung.</p><div class="fd-crop-pagination" role="group" aria-label="Karussell-Navigation"><button type="button" class="icon-button" data-fd-photo-prev aria-label="Vorherige Ausgabe">‹</button><span id="templateCampaignPosition"></span><button type="button" class="icon-button" data-fd-photo-next aria-label="Nächste Ausgabe">›</button></div><div class="fd-crop-strip" role="group" aria-roledescription="Karussell" aria-label="Ausgaben"></div><details class="fd-crop-all"><summary>Alle Ausgaben anzeigen</summary><ul></ul></details><div class="fd-crop-controls"><label>Zoom <output id="templateCampaignZoomValue">100 %</output><input type="range" data-fd-crop="zoom" aria-label="Zoom" min="100" max="300" value="100"></label><label>Horizontal<input type="range" data-fd-crop="x" min="0" max="100" value="50"></label><label>Vertikal<input type="range" data-fd-crop="y" min="0" max="100" value="50"></label><button type="button" data-fd-crop-reset>Ausschnitt zurücksetzen</button></div><label>Bildnachweis (für beide Formate)<input id="templateCampaignCredit" maxlength="160" placeholder="Zum Beispiel: © Name"></label></section><div class="fd-draft-tools"><p id="templateCampaignDraftStatus" role="status"></p><button type="button" id="templateCampaignDraftDiscard" hidden>Entwurf verwerfen</button></div><button type="submit" class="primary">In FD-Kampagnen öffnen</button></form><div class="template-footer"><p id="templateStatus" role="status" aria-live="polite"></p><button id="templateCreate" class="primary" disabled>Im Designer öffnen</button></div>`;
    const fillFields = dialog.querySelector(
      "#templateFill > .template-content-fields",
    );
    fillFields.prepend(dialog.querySelector(".template-fill-heading"));

    document.body.append(dialog);
    campaignGallery = MKWTemplateCampaignGallery.attach(
      $("#templateCampaignGallery"),
      scheduleCampaignDraft,
    );
    livePreview = MKWTemplateFillPreview.attach(
      $("#templateLivePreview"),
      ({ objectId, channel }) => {
        if (creating || pending || !selectedTemplate || !dialog.open) return;
        const field = dialog.querySelector(
            `[data-template-layer="${CSS.escape(objectId)}"]`,
          ),
          input = field?.querySelector(
            `[data-template-upload][data-channel="${channel}"]`,
          );
        if (!input || input.disabled) return;
        if (field.hidden) {
          $("#templateAreaFilter").value = "all";
          filterLayers();
        }
        input.click();
      },
    );
    $("#closeTemplateGallery").onclick = () => {
      if (!creating) dialog.close();
    };
    dialog.addEventListener("cancel", (event) => {
      if (creating) event.preventDefault();
    });
    dialog.addEventListener("close", () => {
      if (!creating) void saveCampaignDraft();
      closeCampaignFeedback();
      MKWProjectSetup.resumeTemplate(
        $("#templateProjectName").value,
        $("#templateProjectCode").value,
      );
      generation++;
      livePreview.close();
      campaignGallery.clear();
      observer?.disconnect();
      drafts.clear();
      values = Object.create(null);
      selectedTemplate = null;
      requiredImages = [];
      pending = 0;
      $("#templateLayers").replaceChildren();
      $("#templateFillProgress").textContent = "";
    });
    $("#templatePrevious").onclick = () =>
      $("#templateCards").scrollBy({
        left: -470,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    $("#templateNext").onclick = () =>
      $("#templateCards").scrollBy({
        left: 470,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    // Native focus scrolling can leave controls underneath the sticky chrome.
    const revealFillFocus = () => {
      const target = document.activeElement;
      if (!dialog.open || !fillFields.contains(target)) return;
      const bounds = target.getBoundingClientRect();
      if (matchMedia("(min-width: 761px)").matches) {
        const area = fillFields.getBoundingClientRect();
        if (bounds.top < area.top + 8)
          fillFields.scrollTop += bounds.top - area.top - 8;
        else if (bounds.bottom > area.bottom - 8)
          fillFields.scrollTop += bounds.bottom - area.bottom + 8;
        return;
      }
      const top =
        dialog.querySelector(".dialog-heading").getBoundingClientRect().bottom +
        6;
      const bottom =
        dialog.querySelector(".template-footer").getBoundingClientRect().top -
        6;
      const offset =
        bounds.top < top
          ? bounds.top - top
          : Math.min(bounds.bottom - bottom, bounds.top - top);
      if (bounds.top < top || offset > 0) dialog.scrollTop += offset;
    };
    $("#templateFill").addEventListener("focusin", () =>
      requestAnimationFrame(revealFillFocus),
    );
    new ResizeObserver(revealFillFocus).observe(fillFields);
    $("#templateFill").onsubmit = (e) => {
      e.preventDefault();
      create();
    };
    $("#templateCreate").onclick = create;
    const updateCampaignPreviewText = () =>
      campaignGallery.setTexts({
        date: $("#templateCampaignDate").value,
        title: $("#templateCampaignTitle").value,
        subtitle: $("#templateCampaignSubtitle").value,
      });
    for (const id of [
      "#templateCampaignDate",
      "#templateCampaignTitle",
      "#templateCampaignSubtitle",
    ])
      $(id).addEventListener("input", updateCampaignPreviewText);
    for (const selector of Object.values(draftFields)) {
      $(selector).addEventListener("input", scheduleCampaignDraft);
      $(selector).addEventListener("change", () => void saveCampaignDraft());
    }
    window.addEventListener("pagehide", () => void saveCampaignDraft());
    $("#templateCampaignDraftDiscard").onclick = async (event) => {
      if (creating || campaignCheck || !draftSession) return;
      const session = draftSession;
      if (
        !(await MKWFeedback.ask({
          title: "FD-Entwurf verwerfen?",
          message:
            "Texte, Bilder, Ausschnitte und Bildnachweise dieses Entwurfs werden aus diesem Browser entfernt.",
          confirm: "Entwurf verwerfen",
          destructive: true,
          trigger: event.currentTarget,
        })) ||
        draftSession !== session ||
        !dialog.open ||
        stage !== "campaign"
      )
        return;
      await saveCampaignDraft(true);
      if (
        !session.writable ||
        session.revision ||
        draftSession !== session ||
        !dialog.open
      )
        return;
      $("#templateCampaign").reset();
      campaignGallery.clear();
      updateCampaignPhotoCount();
      campaignFileError("");
      $("#templateCampaignDraftDiscard").hidden = true;
      $(draftFields.name).focus();
    };
    const fileInput = $("#templateCampaignPhoto"),
      drop = $("#templateCampaignDrop"),
      note = $("#templateCampaignFiles"),
      fileError = $("#templateCampaignFileError");
    const accepts = (file) =>
      /\.(jpe?g|png|webp|avif)$/i.test(file.name) &&
      (file.type === "" ||
        file.type === "application/octet-stream" ||
        /^image\/(jpeg|png|webp|avif)$/i.test(file.type));
    function updateCampaignPhotoCount() {
      const count = campaignGallery.count();
      note.textContent = count
        ? `${count} ${count === 1 ? "Bild" : "Bilder"} ausgewählt – ${count * 2} Ausgaben`
        : "Bilder lassen sich auch in mehreren Runden hinzufügen.";
    }
    $("#templateCampaignRemove").onclick = () => {
      if (creating || !campaignGallery.removeActive()) return;
      updateCampaignPhotoCount();
      fileError.hidden = true;
      if (!campaignGallery.count()) $("#templateCampaignPick").focus();
    };
    function campaignFileError(text) {
      fileError.textContent = text;
      fileError.hidden = !text;
      if (text)
        MKWFeedback.snackbar(text, {
          container: dialog.querySelector(".template-footer"),
          announce: false, // The persistent file alert already announces it.
        });
      else if (dialog.contains($("#studioSnackbar")))
        MKWFeedback.hideSnackbar();
    }
    async function appendCampaignFiles(input) {
      if (creating || campaignCheck || stage !== "campaign") return;
      const selected = Array.from(input);
      if (!selected.length) return;
      const check = Symbol(),
        unreadable = [],
        remainingPreviews = [];
      let ignored = 0,
        excess = 0,
        processed = 0,
        shownNewPreview = false;
      const current = () => campaignCheck === check && dialog.open;
      setCampaignCheck(check);
      campaignFileError("");
      // Keep the real decoder and limits. Show a small first preview early,
      // then build display-only previews in the same bounded decode batches.
      // Append the remainder together to avoid rebuilding the gallery per image.
      const parallel = (navigator.deviceMemory ?? 4) < 4 ? 1 : 2;
      let cursor = 0;
      while (cursor < selected.length && current()) {
        note.textContent = `Bilder werden geprüft: ${processed} von ${selected.length}.`;
        const remaining =
          MKWTemplates.campaignImageLimit -
          campaignGallery.count() -
          remainingPreviews.length;
        const width = Math.min(remaining, shownNewPreview ? parallel : 1);
        const batch = [];
        while (cursor < selected.length) {
          const file = selected[cursor];
          if (!accepts(file) || !file.size || file.size > 100 * 1024 * 1024) {
            ignored++;
            processed++;
          } else if (width === 0) {
            excess++;
            processed++;
          } else {
            if (batch.length === width) break;
            // Do not decode a large compressed original alongside another one.
            if (batch.length && file.size > 12 * 1024 * 1024) break;
            batch.push(file);
            cursor++;
            if (file.size > 12 * 1024 * 1024) break;
            continue;
          }
          cursor++;
        }
        const results = await Promise.allSettled(
          batch.map((file) => MKWBrowser.rasterPreview(file, !shownNewPreview)),
        );
        if (!current()) return;
        const ready = [];
        results.forEach((result, index) => {
          const file = batch[index];
          if (result.status === "fulfilled")
            ready.push({ file, preview: result.value });
          else unreadable.push(file.name);
        });
        processed += batch.length;
        if (ready.length) {
          if (shownNewPreview) remainingPreviews.push(...ready);
          else {
            campaignGallery.addFiles(ready);
            shownNewPreview = true;
          }
        }
      }
      if (!current()) return;
      if (remainingPreviews.length) campaignGallery.addFiles(remainingPreviews);
      setCampaignCheck(null);
      updateCampaignPhotoCount();
      const names = unreadable
        .slice(0, 2)
        .map(
          (name) =>
            "«" + (name.length > 56 ? name.slice(0, 53) + "…" : name) + "»",
        );
      if (unreadable.length > names.length)
        names.push("weitere " + (unreadable.length - names.length));
      campaignFileError(
        [
          names.length
            ? names.join(", ") + ": nicht lesbar oder zu gross."
            : "",
          ignored
            ? `${ignored} nicht hinzugefügt. Unterstützt: JPG, PNG, WebP und AVIF bis 100 MB pro Datei.`
            : "",
          excess
            ? `Maximal ${MKWTemplates.campaignImageLimit} Bilder. ${excess} nicht hinzugefügt.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
    $("#templateCampaignPick").onclick = () => {
      if (!campaignCheck) fileInput.click();
    };
    fileInput.onchange = () => {
      void appendCampaignFiles(fileInput.files);
      fileInput.value = "";
    };
    const isFileDrag = (event) =>
      Array.from(event.dataTransfer?.types || []).includes("Files");
    for (const type of ["dragenter", "dragover"])
      drop.addEventListener(type, (event) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const allowed = !creating && !campaignCheck;
        event.dataTransfer.dropEffect = allowed ? "copy" : "none";
        drop.classList.toggle("is-dragover", allowed);
      });
    drop.addEventListener("dragleave", (event) => {
      if (
        !(event.relatedTarget instanceof Node) ||
        !drop.contains(event.relatedTarget)
      )
        drop.classList.remove("is-dragover");
    });
    drop.addEventListener("drop", (event) => {
      drop.classList.remove("is-dragover");
      if (!isFileDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      void appendCampaignFiles(event.dataTransfer.files);
    });
    $("#templateCampaignBack").onclick = () => showStage("choose", true);
    $("#templateCampaign").onsubmit = async (event) => {
      event.preventDefault();
      if (creating || campaignCheck) return;
      const value = (id) => $(id).value.trim(),
        name = value("#templateCampaignName"),
        photos = campaignGallery.values(),
        title = value("#templateCampaignTitle");
      if (!name || !photos.length || !title)
        return message("Bitte Projektname, Bild und Titel angeben.", true);
      creating = true;
      const form = event.currentTarget,
        controls = [...form.elements],
        finish = MKWUIControls.loading("#templateStatus");
      controls.forEach((el) => (el.disabled = true));
      dialog.setAttribute("aria-busy", "true");
      message("FD-Kampagne wird erstellt …");
      try {
        await saveCampaignDraft();
        await MKWTemplates.createCampaign({
          name,
          photos,
          onProgress: (index, total) =>
            message(`Bild ${index} von ${total} wird vorbereitet …`),
          code: value("#templateCampaignCode"),
          texts: {
            date: value("#templateCampaignDate"),
            title,
            subtitle: value("#templateCampaignSubtitle"),
          },
        });
        await saveCampaignDraft(true);
      } catch (error) {
        message("Kampagne nicht erstellt: " + error.message, true);
      } finally {
        creating = false;
        controls.forEach((el) => (el.disabled = false));
        dialog.removeAttribute("aria-busy");
        finish();
      }
    };
    $("#templateSearch").oninput = filterCards;
    $("#templateOrigin").onchange = filterCards;
    $("#templateAreaFilter").onchange = filterLayers;
    $("#templateChangeChoice").onclick = () => {
      if (pending || creating)
        return message("Bitte warte, bis das Bild fertig geladen ist.");
      if (selectedTemplate) drafts.set(selectedTemplate.id, values);
      livePreview.close();
      showStage("choose", true);
      message(
        "Wähle ein Design. Deine bisherigen Eingaben bleiben beim Zurückwechseln erhalten.",
      );
    };
  }
  async function open(templateId) {
    mount();
    const finishLoading = MKWUIControls.loading("#templateStatus");
    try {
      observer?.disconnect();
      generation++;
      selectedTemplate = null;
      requiredImages = [];
      livePreview.close();
      values = Object.create(null);
      pending = 0;
      drafts.clear();
      updateReady();
      showStage("choose");
      $("#templateSearch").value = "";
      $("#templateOrigin").value = "all";
      MKWFields.reset(dialog);
      draftSession = null;
      $("#templateCampaign").reset();
      campaignGallery.clear();
      $("#templateCampaignFiles").textContent =
        "Bilder lassen sich auch in mehreren Runden hinzufügen.";
      $("#templateCampaignFileError").hidden = true;
      $("#templateCampaignFileError").textContent = "";
      $("#templateCampaignDrop").classList.remove("is-dragover");
      $("#templateProjectName").value = $("#setupName").value || "";
      $("#templateProjectCode").value = $("#setupCode").value || "";
      $("#templateCards").replaceChildren();
      message("Vorlagen werden geladen …");
      if (!dialog.open) dialog.showModal();
      const current = generation;
      try {
        const records = await MKWTemplates.list();
        if (current !== generation || !dialog.open) return;
        $("#templateCards").innerHTML = records
          .map(
            (t) =>
              `<button type="button" class="template-card" data-template-id="${esc(t.id)}" data-origin="${t.builtIn ? "builtin" : "own"}" data-search="${esc((t.name + " " + (t.description || "")).toLocaleLowerCase("de"))}" aria-pressed="false"><span class="template-card-preview"><img alt="Vorschau: ${esc(t.name)}" hidden><span data-preview-status>Vorschau wird geladen …</span><span class="template-slide-badge">${t.n} ${t.campaign ? "Formate" : t.layout === "free" ? "Flächen" : t.n === 1 ? "Slide" : "Slides"}</span></span><strong>${esc(t.name)}</strong><small>${t.mixed ? "Verschiedene Formate" : `${t.w} × ${t.h} px`}${t.builtIn ? " · Mitgeliefert" : ""}</small></button>`,
          )
          .join("");
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries)
              if (entry.isIntersecting) {
                observer.unobserve(entry.target);
                loadPreview(entry.target, current);
              }
          },
          { root: $("#templateCards"), rootMargin: "120px" },
        );
        for (const card of dialog.querySelectorAll("[data-template-id]")) {
          card.onclick = () => select(card.dataset.templateId);
          observer.observe(card);
        }
        const slider = $("#templateCards"),
          updateArrows = () => {
            $("#templatePrevious").disabled = slider.scrollLeft <= 1;
            $("#templateNext").disabled =
              slider.scrollLeft + slider.clientWidth >= slider.scrollWidth - 1;
          };
        slider.onscroll = updateArrows;
        updateArrows();
        filterCards();
        message(
          "Wähle ein Design. Im nächsten Schritt setzt du Bilder und Texte ein.",
        );
        if (templateId && records.some(({ id }) => id === templateId))
          await select(templateId);
      } catch (error) {
        message(error.message, true);
      }
    } finally {
      finishLoading();
    }
  }
  async function loadPreview(card, current) {
    const finishLoading = MKWUIControls.loading(
      card.querySelector("[data-preview-status]"),
    );
    try {
      const t = await MKWTemplates.get(card.dataset.templateId),
        src = t.campaign
          ? "static/templates/mkw-fd-kampagne.png"
          : await MKWTemplatePreview.render(t);
      if (
        !dialog.open ||
        !card.isConnected ||
        !$("#templateCards").contains(card)
      )
        return;
      const img = card.querySelector("img");
      img.src = src;
      img.hidden = false;
      card.querySelector("[data-preview-status]").hidden = true;
    } catch {
      card.querySelector("[data-preview-status]").textContent =
        "Vorschau nicht verfügbar · zum Öffnen anklicken";
    } finally {
      finishLoading();
    }
  }
  return { open };
})();
