"use strict";
const MKWTemplates = (() => {
  const builtIns = [
    {
      id: "mkw-winkel-slidepost",
      url: "static/templates/mkw-winkel-slidepost.json?v=a573f0f4726d",
      name: "MKW – Winkel Slidepost",
      description:
        "Vier Slides mit gemeinsamem Hintergrund, Bildrahmen und drei Winkeln.",
      w: 1080,
      h: 1350,
      n: 4,
      builtIn: true,
    },
    {
      id: "mkw-nahe-am-orchester",
      url: "static/templates/mkw-nahe-am-orchester.json?v=6e9b103bab5c",
      name: "MKW – Nahe am Orchester",
      description:
        "Logo, grösseres Porträt und Titel; rechtsbündiges Bild; Übertitel mit Fliesstext.",
      w: 1080,
      h: 1350,
      n: 3,
      builtIn: true,
    },
    {
      id: "mkw-konzertauftakt",
      url: "static/templates/mkw-konzertauftakt.json?v=09515d997712",
      name: "MKW – Konzertauftakt",
      description:
        "Vollflächiges Konzertfoto mit kompaktem Übertitel, Titel und Termin.",
      w: 1080,
      h: 1350,
      n: 1,
      builtIn: true,
    },
    {
      id: "mkw-bilder-slider",
      url: "static/templates/mkw-bilder-slider.json?v=ce84cb91e2a8",
      name: "MKW – Bilder-Slider",
      description:
        "Titelbild, linker Winkel hinter drei Bildern und eine offene Schlussfolie mit Bildanschnitt.",
      w: 1080,
      h: 1350,
      n: 3,
      builtIn: true,
    },
  ];
  builtIns.push({
    id: "mkw-e-mail-signatur",
    url: "static/templates/mkw-e-mail-signatur.json?v=bc9412c0891c",
    name: "MKW – E-Mail-Signatur",
    description: "Konzertbanner mit Foto, Titel und Termin.",
    w: 840,
    h: 360,
    n: 1,
    builtIn: true,
  });
  const campaignFormats = [
    { w: 1080, h: 1920, top: 200, bottom: 500, left: 100, right: 100 },
    { w: 1080, h: 1080, top: 100, bottom: 100, left: 100, right: 100 },
  ];
  const campaignImageLimit = Math.floor(
    Math.min(200 / campaignFormats.length, 500 / (4 * campaignFormats.length)),
  );
  const campaign = {
    id: "mkw-fd-kampagne",
    name: "MKW – FD-Kampagne",
    description:
      "Ein Konzertmotiv mit MKW-Logo und gemeinsamen Texten für Future Demand.",
    builtIn: true,
    campaign: true,
    mixed: true,
    n: campaignFormats.length,
  };
  const requests = new Map();
  function validateDesign(item, fonts = p.fonts) {
    const t = MKWTemplateModel.validate(item),
      c = t.carousel;
    validateCarousel({
      carousel: c,
      fonts: [...fonts, ...(t.fonts || [])],
      images: [],
      logos: [],
      boards: Array.from({ length: c.n }, (_, i) => ({
        carouselSlide: i,
        w: MKWCarouselPolicy.frame(c, i).w,
        h: MKWCarouselPolicy.frame(c, i).h,
      })),
    });
    return t;
  }
  async function list() {
    return [campaign, ...builtIns, ...(await MKWTemplateStore.list())];
  }
  async function get(id) {
    if (id === campaign.id) return { ...campaign };
    const builtIn = builtIns.find((t) => t.id === id);
    if (builtIn) {
      if (!requests.has(id))
        requests.set(
          id,
          fetch(builtIn.url)
            .then(async (response) => {
              if (!response.ok)
                throw Error(
                  "Die Vorlage konnte nicht geladen werden. Bitte erneut versuchen.",
                );
              const item = validateDesign(await response.json());
              if (item.id !== id)
                throw Error("Die geladene Vorlage passt nicht zur Auswahl.");
              return item;
            })
            .catch((error) => {
              requests.delete(id);
              throw error;
            }),
        );
      return clone(await requests.get(id));
    }
    const item = await MKWTemplateStore.get(id);
    if (!item) throw Error("Diese Vorlage wurde inzwischen entfernt.");
    return validateDesign(item);
  }
  function documentFor(result, fonts = p.fonts) {
    const q = fresh(),
      c = result.carousel,
      data = makeCanvas(1, 1).toDataURL();
    const placeholder = {
      id: uid(),
      name: "Designer",
      data,
      original: data,
      width: c.w,
      height: c.h,
    };
    q.meta.title = result.name;
    q.meta.code = result.code || "";
    q.carousel = c;
    q.images = [placeholder, ...result.images];
    q.logos = result.logos;
    q.fonts = [...fonts];
    q.formats = [
      {
        w: c.w,
        h: c.h,
        top: c.top,
        bottom: c.bottom,
        left: c.left,
        right: c.right,
      },
    ];
    q.boards = Array.from({ length: c.n }, (_, i) => ({
      ...basicBoard(
        placeholder,
        MKWCarouselPolicy.frame(c, i).w,
        MKWCarouselPolicy.frame(c, i).h,
        q.meta,
      ),
      carouselSlide: i,
    }));
    return q;
  }
  async function create(template, fields) {
    validateDesign(template);
    const result = MKWTemplateModel.instantiate(template, fields),
      q = documentFor(result);
    const used = MKWProjectAssets.references(q).fonts;
    for (const font of template.fonts || [])
      if (used.has(font.role) && !q.fonts.some((f) => f.role === font.role))
        throw Error(
          "Die Schrift „" +
            font.displayName +
            "“ fehlt. Bitte das zugehörige MKW-Setup oder die Schrift importieren.",
        );
    validate(q);
    validateCarousel(q);
    carouselEndText();
    carouselSelection = null;
    carouselUI.ids.clear();
    carouselUI.slide = null;
    carouselUI.tool = "select";
    carouselUI.content = false;
    await MKWProjects.startDocument(q);
    MKWProjectSetup.complete();
    for (const id of [
      "startDialog",
      "projectSetup",
      "settingsDialog",
      "templateGallery",
    ])
      $("#" + id)?.close();
    carouselFit();
    status("Vorlage befüllt · im Designer weiterbearbeiten.");
    return q;
  }
  function campaignCrop(w, h, iw, ih, crop) {
    const clamp = (n, min, max, fallback) =>
      Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    const scale = Math.max(w / iw, h / ih) * clamp(crop?.zoom, 1, 3, 1);
    const drawnW = iw * scale,
      drawnH = ih * scale;
    return {
      scale,
      x: drawnW / 2 - Math.max(0, drawnW - w) * clamp(crop?.x, 0, 1, 0.5),
      y: drawnH / 2 - Math.max(0, drawnH - h) * clamp(crop?.y, 0, 1, 0.5),
    };
  }
  const campaignContrastOpacity = 0.37;
  function campaignText(frame, values) {
    const x = frame.x || 0,
      y = frame.y || 0;
    const o = MKWCampaignDocument.base(
      "text",
      { ...frame, x, y },
      {
        name: "Konzerttexte",
        campaignRole: "titles",
        x: x + frame.left,
        y: y + frame.top,
        w: frame.w - frame.left - frame.right,
        h: frame.h - frame.top - frame.bottom,
        textAnchor: "bottom",
        font: "Replica LL",
        opticalAlign: true,
      },
    );
    for (const { key } of MKWCampaignTitles.fields)
      if (values[key]?.trim())
        Object.assign(o, MKWCampaignTitles.update(o, key, values[key].trim()));
    return o;
  }
  let campaignContrastContext;
  function campaignContrastStops(frame, object) {
    const layout = carouselTextLayout(object),
      line =
        layout.lines.find(
          (line) => object.textStyles?.[line.paragraph]?.fdRole === "title",
        ) || layout.lines[0];
    if (!object.text || !line) return null;
    // Match the established FD contrast rule, using the template's actual
    // wrapped lines rather than assuming a fixed-height text block.
    const ctx = (campaignContrastContext ??= makeCanvas(1, 1).getContext("2d")),
      origin = object.y - (frame.y || 0) + carouselTextOffset(object, layout);
    ctx.textBaseline = "top";
    const tops = layout.lines.flatMap((item) =>
      item.runs.map((run) => {
        ctx.font = `${run.size}px ${fontFamily(run.font || object.font)}`;
        return (
          origin +
          item.y +
          run.dy -
          ctx.measureText(run.text || "Mg").actualBoundingBoxAscent
        );
      }),
    );
    const firstRun = line.runs[0];
    const start = Math.max(
        0,
        Math.min(frame.h - 1, Math.min(origin, ...tops) - 50),
      ),
      baseline =
        origin +
        line.y +
        (firstRun?.dy || 0) +
        carouselTypeBaseline(
          ctx,
          firstRun?.font || object.font,
          firstRun?.size || line.size,
        );
    return {
      start: start / frame.h,
      end: Math.max(start + 1, Math.min(frame.h, baseline)) / frame.h,
      opacity: campaignContrastOpacity,
    };
  }
  async function createCampaign({ name, code, photos, texts, onProgress }) {
    const formats = campaignFormats.map((format) => ({ ...format }));
    const layers =
      photos.reduce((n, photo) => n + (photo.credit?.trim() ? 5 : 4), 0) *
      formats.length;
    const files = photos.map((photo) => photo.file);
    if (layers > 500 || !files.length || files.length > campaignImageLimit)
      throw Error(
        `Die Vorlage erlaubt bis zu ${campaignImageLimit} Bilder, je nach Anzahl Bildnachweise.`,
      );
    const tooLarge = files.find((file) => file.size > 100 * 1024 * 1024);
    if (tooLarge) throw Error(tooLarge.name + ": maximal 100 MB pro Bild.");
    const q = fresh();
    q.meta.title = name;
    q.meta.code = code;
    q.fonts = [...p.fonts];
    q.campaign = MKWCampaignDocument.newState();
    q.formats = formats;
    // All rows belong to a new candidate. No partial campaign is committed
    // if a file cannot be decoded or a generated board fails validation.
    for (const [i, file] of files.entries()) {
      onProgress?.(i + 1, files.length);
      try {
        const normalized = await (await api("/api/import", file)).json();
        const im = {
          ...normalized,
          id: uid(),
          name: file.name,
          original: normalized.data,
        };
        await verifyDraftImage(im);
        q.images.push(im);
        const boards = formats.map((f, formatIndex) => {
          const b = basicBoard(im, f.w, f.h, q.meta);
          b.safe = MKWFormats.safe(f);
          Object.assign(
            b.image,
            campaignCrop(
              f.w,
              f.h,
              im.width,
              im.height,
              photos[i].crops[formatIndex],
            ),
          );
          return b;
        });
        await MKWCampaignDocument.append(q, im, boards, {
          deferPlacement: true,
        });
        if (photos[i].credit.trim())
          MKWCampaignDocument.setCredit(
            q,
            q.campaign.rows.at(-1),
            photos[i].credit,
          );
      } catch (error) {
        throw Error(file.name + ": " + error.message);
      }
    }
    // Place once, after all private candidate rows and their credits exist.
    MKWCampaignDocument.place(q);
    const contrasts = new Map(),
      titles = [];
    for (const frame of q.carousel.artboards) {
      const o = campaignText(frame, texts),
        stops = campaignContrastStops(frame, o);
      if (!stops) continue;
      titles.push(o);
      contrasts.set(
        frame.id,
        MKWCampaignDocument.base("gradient", frame, {
          name: "Textkontrast",
          campaignRole: "template-contrast",
          color: "#000000",
          endColor: "#000000",
          startAlpha: 0,
          endAlpha: 1,
          opacity: stops.opacity,
          blend: "multiply",
          rotation: 90,
          gradientStart: { x: 0.5, y: stops.start },
          gradientEnd: { x: 0.5, y: stops.end },
        }),
      );
    }
    q.carousel.objects = q.carousel.objects
      .flatMap((o) => {
        const contrast =
          o.campaignRole === "background" && contrasts.get(o.pageId);
        return contrast ? [o, contrast] : [o];
      })
      .concat(titles);
    MKWCampaignModel.reconcile(
      q,
      uid,
      new Set(q.campaign.rows.flatMap((row) => row.pages)),
    );
    validate(q);
    validateCarousel(q);
    carouselEndText();
    carouselSelection = null;
    carouselUI.ids.clear();
    carouselUI.slide = null;
    carouselUI.tool = "select";
    carouselUI.content = false;
    await MKWProjects.startDocument(q);
    for (const id of ["startDialog", "templateGallery"]) $("#" + id)?.close();
    MKWCampaignUI.fit();
    status("Vorlage befüllt – in FD-Kampagnen weiterbearbeiten.");
    return q;
  }
  async function save(project, options, updateNames = false) {
    const template = validateDesign(
      MKWTemplateModel.capture(project, options),
      project.fonts,
    );
    const used = MKWProjectAssets.references(project).fonts,
      existingFonts = new Map(
        (await studioStoredFonts()).map((f) => [f.role, f.data]),
      );
    for (const font of project.fonts.filter(
      (f) => f.custom && used.has(f.role),
    )) {
      await studioValidateCustomFont(font, existingFonts.get(font.role));
      await studioStoreFont(font);
    }
    await MKWTemplateStore.save(template);
    await loadFonts();
    if (updateNames && project === p) {
      checkpoint();
      const names = new Map(
          template.carousel.objects.map((o) => [o.id, o.name]),
        ),
        folders = new Map(template.carousel.folders.map((f) => [f.id, f.name]));
      for (const o of p.carousel.objects) o.name = names.get(o.id);
      p.carousel.folders = (p.carousel.folders || []).filter((f) =>
        folders.has(f.id),
      );
      for (const f of p.carousel.folders || [])
        if (folders.has(f.id)) f.name = folders.get(f.id);
      changed();
    }
    document.dispatchEvent(new Event("mkw-templates-changed"));
    return template;
  }
  async function importProject(file) {
    const q = MKWProjectAssets.hydrate(await MKWProjectFile.decode(file));
    validate(q);
    validateCarousel(q);
    if (!q.carousel)
      throw Error("Bitte eine Designer-MKW-Datei als Vorlage wählen.");
    return q;
  }
  async function remove(id) {
    if (id === campaign.id || builtIns.some((t) => t.id === id))
      throw Error("Die mitgelieferte Vorlage bleibt verfügbar.");
    await MKWTemplateStore.remove(id);
    document.dispatchEvent(new Event("mkw-templates-changed"));
  }
  return {
    list,
    get,
    create,
    createCampaign,
    campaignImageLimit,
    campaignCrop,
    campaignText,
    campaignContrastStops,
    campaignFormats: () => campaignFormats.map((format) => ({ ...format })),
    save,
    remove,
    importProject,
    validateDesign,
    documentFor,
  };
})();
