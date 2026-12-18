"use strict";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const uid = () => crypto.randomUUID();
const fresh = () => ({
  version: 1,
  projectId: uid(),
  copyrightSizeVersion: 1,
  copyrightFontVersion: 1,
  formats: [
    { w: 1080, h: 1920, top: 200, bottom: 500 },
    { w: 1080, h: 1080, top: 100, bottom: 200 },
  ],
  meta: {
    date: "",
    code: "",
    title: "",
    start: 1,
    concert: "",
    headline: "",
    subtitle: "",
    uppercase: true,
  },
  images: [],
  boards: [],
  fonts: [],
  logos: [],
});
let p = fresh(),
  selected = null,
  layer = "title",
  token = "",
  history = [],
  future = [],
  cache = new Map(),
  fontStatus = {},
  view = 1,
  saveTimer,
  drag = null,
  replaceId = null,
  busy = false,
  revision = 0,
  savedRevision = 0;
const board = () => p.boards.find((b) => b.id === selected),
  asset = (b) => p.images.find((i) => i.id === b.imageId);
const clone = (x) => JSON.parse(JSON.stringify(x));
const status = (value, level = "info") => {
  const message =
    typeof value?.message === "string" ? value.message : String(value ?? "");
  $("#status").textContent = message;
  window.MKWFooterFeedback?.report(message, level, "operation");
};
function snapshot() {
  return {
    ...p,
    carousel: p.carousel ? clone(p.carousel) : undefined,
    campaign: p.campaign ? clone(p.campaign) : undefined,
    meta: clone(p.meta),
    textOverrides: clone(p.textOverrides || {}),
    textTypeOverrides: clone(p.textTypeOverrides || {}),
    familyOverrides: clone(p.familyOverrides || {}),
    sponsorOverrides: clone(p.sponsorOverrides || {}),
    angleOverrides: clone(p.angleOverrides || {}),
    boards: clone(p.boards),
    images: [...p.images],
    fonts: [...p.fonts],
    logos: [...p.logos],
  };
}
function checkpoint() {
  history.push(snapshot());
  if (history.length > 30) history.shift();
  future = [];
}
function changed(full = true) {
  MKWFeedback.fileSaved("");
  Object.assign(p, MKWReviewCommentsModel.adopt(p));
  if (typeof MKWCampaignUI !== "undefined") MKWCampaignUI.sync();
  $("#undo").disabled = !history.length;
  $("#redo").disabled = !future.length;
  MKWTemplateModel.syncLinks(p.carousel);
  MKWProjectAssets.prune(p);
  pruneImageCache();
  pruneCarouselEffects();
  revision++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => autosave().catch(() => {}), 1200);
  if (full) render();
  else draw();
}
function autosave(options) {
  return MKWProjects.autosave(options);
}
async function api(path, body) {
  return MKWBrowser.request(path, body);
}
function dataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
const imageCacheSizes = new Map();
let imageCacheBytes = 0;
async function image(src) {
  if (cache.has(src)) {
    const promise = cache.get(src);
    cache.delete(src);
    cache.set(src, promise);
    return promise;
  }
  const promise = new Promise((resolve, reject) => {
    const bitmap = new Image();
    const fail = () => {
      if (cache.get(src) === promise) cache.delete(src);
      reject(Error("Bild oder Logo kann nicht vollständig dekodiert werden."));
    };
    bitmap.decoding = "sync";
    bitmap.onload = () => {
      try {
        if (!bitmap.naturalWidth || !bitmap.naturalHeight) return fail();
        if (cache.get(src) === promise) {
          const bytes = bitmap.naturalWidth * bitmap.naturalHeight * 4;
          imageCacheSizes.set(src, bytes);
          imageCacheBytes += bytes;
          while (
            (imageCacheBytes > 128 * 1024 * 1024 || cache.size > 32) &&
            cache.size > 1
          ) {
            const key = cache.keys().next().value;
            cache.delete(key);
            imageCacheBytes -= imageCacheSizes.get(key) || 0;
            imageCacheSizes.delete(key);
          }
        }
        resolve(bitmap);
      } catch {
        fail();
      }
    };
    bitmap.onerror = fail;
    if (MKWProjectAssets.deferred(src))
      MKWProjectFile.mediaUrl(src).then(
        (url) => (bitmap.src = url),
        (error) => {
          if (cache.get(src) === promise) cache.delete(src);
          reject(error);
        },
      );
    else bitmap.src = src;
  });
  cache.set(src, promise);
  return promise;
}
function pruneImageCache() {
  pruneSponsorRasters();
  const used = new Set([...p.images, ...p.logos].map((item) => item.data));
  pruneImagePreviews(used);
  for (const key of cache.keys())
    if (
      (typeof key !== "string" || key.startsWith("data:")) &&
      !used.has(key)
    ) {
      cache.delete(key);
      imageCacheBytes -= imageCacheSizes.get(key) || 0;
      imageCacheSizes.delete(key);
    }
}
function item(text, x, y, size, role = "Replica LL Regular") {
  return {
    text,
    x,
    y,
    size,
    role,
    color: "#ffffff",
    visible: false,
    align: "left",
    angle: 0,
  };
}
function basicBoard(im, w = 1080, h = 1080, metadata = p.meta) {
  return {
    id: uid(),
    imageId: im.id,
    w,
    h,
    checked: true,
    bg: "#ffffff",
    image: {
      x: w / 2,
      y: h / 2,
      scale: Math.max(w / im.width, h / im.height),
      angle: 0,
      flipX: 1,
      flipY: 1,
    },
    elements: {
      date: {
        ...item(
          metadata.concert,
          64,
          h - 300,
          studioPreferences.textSizes.date,
        ),
        uppercase: metadata.headingUppercase !== false,
        enabled: true,
        visible: true,
      },
      title: {
        uppercase: !!metadata.uppercase,
        ...item(
          metadata.headline,
          64,
          h - 240,
          studioPreferences.textSizes.title,
          "Replica LL",
        ),
        enabled: true,
        visible: true,
      },
      subtitle: {
        ...item(
          metadata.subtitle,
          64,
          h - 120,
          studioPreferences.textSizes.subtitle,
        ),
        enabled: false,
      },
      copyright: {
        ...item(
          "",
          w - 35,
          h - 35,
          studioPreferences.textSizes.copyright,
          "Harriet Regular",
        ),
        align: "right",
      },
      logo: {
        x: 64,
        y: 64,
        size: 600,
        visible: false,
        source: "black",
        angle: 0,
        align: "left",
      },
    },
  };
}
const importPhases = {
  campaign: [
    [
      "Bild laden",
      "Dein Bild wird geladen und für die Bearbeitung vorbereitet.",
    ],
    [
      "Personen erkennen",
      "Gesichter werden direkt im Browser erkannt. Bei langsamer Verbindung oder zu langer Ladezeit wird die Erkennung übersprungen.",
    ],
    [
      "Formate & Logo erstellen",
      "Die gewählten Formate werden zugeschnitten und mit dem weissen MKW-Logo versehen.",
    ],
  ],
  designer: [
    ["Bild laden", "Dein Bild wird für die Bearbeitung vorbereitet."],
    ["Bild platzieren", "Dein Bild wird in den Designer-Rahmen eingesetzt."],
  ],
};
function showImportStage(index, total, file, stage, mode = "campaign") {
  const phases = importPhases[mode];
  $("#importFile").textContent = file;
  $("#importCount").textContent = `Bild ${index + 1} von ${total}`;
  MKWUIControls.progress(
    "#importProgress",
    index * phases.length + stage,
    total * phases.length,
  );
  $("#importExplanation").textContent = phases[stage][1];
  document.querySelectorAll("[data-import-stage]").forEach((el) => {
    const step = Number(el.dataset.importStage);
    el.hidden = step >= phases.length;
    if (!el.hidden && el.textContent !== phases[step][0])
      el.textContent = phases[step][0];
    el.classList.toggle("active", step === stage);
    el.classList.toggle("done", step < stage);
    if (step === stage) el.setAttribute("aria-current", "step");
    else el.removeAttribute("aria-current");
  });
}
function markImportFileProcessed(index, total, mode = "campaign") {
  const count = importPhases[mode].length;
  MKWUIControls.progress("#importProgress", (index + 1) * count, total * count);
}
$("#importDialog").addEventListener("cancel", (ev) => ev.preventDefault());
async function importFiles(files) {
  if (p.campaign) return MKWCampaignUI.importPhotos(files);
  if (p.carousel) return carouselImport(files);
  if (busy || !files.length) return;
  busy = true;
  let ok = 0,
    errors = [],
    recognitionFailed = 0,
    recognitionSkipped = 0;
  MKWSubject.beginBatch();
  $("#importDialog").showModal();
  try {
    for (const [index, f] of [...files].entries()) {
      showImportStage(index, files.length, f.name, 0);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      status(`Importiere ${f.name} …`);
      try {
        if (f.size > 100 * 1024 * 1024)
          throw Error("Maximal 100 MB pro Originaldatei.");
        const normalized = await (await api("/api/import", f)).json(),
          fallback = MKW.filenameDate(f.name),
          im = {
            id: replaceId || uid(),
            name: f.name,
            original: normalized.data,
            ...normalized,
            captureDate: normalized.captureDate || fallback,
            captureDay: normalized.captureDay || MKW.weekday(fallback),
          };
        await image(im.data);
        status(`Suche Personen in ${f.name} …`);
        showImportStage(index, files.length, f.name, 1);
        try {
          im.people = await MKWSubject.detect(im);
          im.subjectStatus = im.people.length
            ? im.people.some((r) => r.eyes)
              ? "Gesicht mittig · Augen im oberen Drittel"
              : "Personenausschnitt vorbereitet"
            : "Keine Person erkannt · mittiger Ausschnitt";
        } catch (error) {
          im.people = [];
          const skipped = ["connection", "timeout"].includes(error.code);
          im.subjectStatus = skipped
            ? "Erkennung übersprungen · mittiger Ausschnitt"
            : "Personenerkennung nicht verfügbar · mittiger Ausschnitt";
          if (skipped) recognitionSkipped++;
          else recognitionFailed++;
        }
        showImportStage(index, files.length, f.name, 2);
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (!ok) checkpoint();
        if (replaceId) {
          const previous = p.images.find((i) => i.id === replaceId);
          if (previous?.reviewComment !== undefined)
            im.reviewComment = previous.reviewComment;
          p.images = p.images.map((i) => (i.id === replaceId ? im : i));
          p.boards
            .filter((b) => b.imageId === replaceId)
            .forEach((b) => {
              if (b.family) {
                delete b.family.photoImage;
                delete b.family.illustrationImage;
              }
              fit(b, b.family?.enabled ? "fit" : "fill");
              MKWSubject.crop(b, im);
            });
          replaceId = null;
        } else {
          p.images.push(im);
          const boards = (p.formats || MKWFormats.legacy()).map((f) => {
            const b = createBoard(im, f.w, f.h);
            b.safe = MKWFormats.safe(f);
            if (!b.family?.enabled) MKWSubject.crop(b, im);
            return b;
          });
          p.boards.push(...boards);
          selected = boards[0].id;
        }
        ok++;
      } catch (e) {
        errors.push(`${f.name}: ${e.message}`);
      }
      markImportFileProcessed(index, files.length);
    }
    if (ok) {
      step = "text";
      layer = "title";
    }
    if (ok) changed();
    status(
      `${ok} Bilder importiert${recognitionSkipped ? " · Erkennung übersprungen; Ausschnitte bitte prüfen." : ""}${recognitionFailed ? " · Personenerkennung nicht verfügbar; Ausschnitte bitte prüfen." : ""}${errors.length ? " · " + errors.join(" · ") : ""}`,
    );
  } finally {
    $("#importDialog").close();
    busy = false;
    replaceId = null;
    $("#files").value = "";
    syncOverlays(true);
    renderPanel();
  }
  if (errors.length)
    await MKWFeedback.ask({
      title: "Nicht alle Bilder konnten importiert werden",
      message: errors.join("\n"),
      trigger: p.images.length ? $("#addMoreImages") : $("#emptyAdd"),
    });
}
function fit(b, mode) {
  const im = asset(b),
    t = b.image,
    rad = (t.angle * Math.PI) / 180,
    c = Math.abs(Math.cos(rad)),
    s = Math.abs(Math.sin(rad)),
    design = MKWSponsors.layout(b)?.content || b;
  if (mode === "reset") {
    t.angle = 0;
    t.flipX = t.flipY = 1;
    mode = "fill";
  }
  if (mode === "fill")
    t.scale = Math.max(
      (c * design.w + s * design.h) / im.width,
      (s * design.w + c * design.h) / im.height,
    );
  if (mode === "fit")
    t.scale = Math.min(
      design.w / (c * im.width + s * im.height),
      design.h / (s * im.width + c * im.height),
    );
  if (mode === "original") t.scale = 1;
  t.x = design.w / 2;
  t.y = design.h / 2;
}
function reorder(arr, id, delta) {
  const n = arr.findIndex((x) => x.id === id),
    m = n + delta;
  if (m < 0 || m >= arr.length) return;
  [arr[n], arr[m]] = [arr[m], arr[n]];
}
function field(label, id, value, type = "text", extra = "") {
  return `<label class="field">${label}<input id="${id}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}
function check(label, id, value) {
  return `<label class="check"><input type="checkbox" id="${id}" ${value ? "checked" : ""}>${label}</label>`;
}
function options(values, current) {
  return values
    .map(
      ([v, l]) =>
        `<option value="${esc(v)}" ${v === current ? "selected" : ""}>${esc(l)}</option>`,
    )
    .join("");
}

function resize(w, h, mode) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 16 ||
    h < 16 ||
    w > 10000 ||
    h > 10000 ||
    w * h > 40000000
  ) {
    const fields = [$("#width"), $("#height")].filter(Boolean);
    for (const field of fields)
      MKWFields.error(
        field,
        "Breite und Höhe: ganze Zahlen von 16–10000 px; zusammen höchstens 40 Millionen Pixel.",
      );
    fields[0]?.focus({ preventScroll: true });
    return;
  }
  for (const field of [$("#width"), $("#height")])
    if (field) MKWFields.clear(field);
  mutate(() => {
    const b = board(),
      ow = b.w,
      oh = b.h,
      s = Math.min(w / ow, h / oh);
    if (mode === "layout") {
      const dx = (w - ow * s) / 2,
        dy = (h - oh * s) / 2;
      b.image.x = b.image.x * s + dx;
      b.image.y = b.image.y * s + dy;
      b.image.scale *= s;
      Object.values(b.elements).forEach((e) => {
        e.x = e.x * s + dx;
        e.y = e.y * s + dy;
        e.size *= s;
        for (const style of [
          ...(e.characterStyles || []),
          ...(e.textStyles || []),
          e,
        ]) {
          if (!style) continue;
          for (const attr of ["baselineShift", "spaceBefore", "spaceAfter"])
            if (style[attr] !== undefined) style[attr] *= s;
          if (style !== e && style.size !== undefined) style.size *= s;
          if (style.leading)
            style.leading = style.leading.map((v) =>
              v === null ? null : v * s,
            );
        }
      });
    } else {
      b.image.x += (w - ow) / 2;
      b.image.y += (h - oh) / 2;
    }
    if (b.textBox && mode === "layout") {
      b.textBox.offset *= s;
      for (const key of Object.keys(b.textBox.gaps || {}))
        b.textBox.gaps[key] = Math.min(
          MKWLayout.maxStackGap,
          b.textBox.gaps[key] * s,
        );
    }
    if (b.safe) {
      const f = h / oh;
      b.safe.top *= f;
      b.safe.bottom *= f;
      for (const key of ["left", "right"])
        if (b.safe[key] !== undefined) b.safe[key] *= w / ow;
    }
    if (b.angle) {
      const t = b.angle.image;
      if (mode === "layout") {
        t.x = t.x * s + (w - ow * s) / 2;
        t.y = t.y * s + (h - oh * s) / 2;
        t.scale = Math.min(100, t.scale * s);
        b.angle.thickness = Math.max(1, Math.min(1000, b.angle.thickness * s));
        b.angle.glow = Math.min(300, b.angle.glow * s);
      } else {
        t.x += (w - ow) / 2;
        t.y += (h - oh) / 2;
      }
    }
    b.w = w;
    b.h = h;
  });
}
function fontFamily(role) {
  return fontStatus[role] || ["Arial", "Georgia"].includes(role)
    ? `"${role}"`
    : role.startsWith("Harriet")
      ? "Georgia"
      : "Arial";
}
async function logoImage(e) {
  return image(
    e.source === "black"
      ? "mkw-logo-bold-pos.svg"
      : e.source === "white"
        ? "mkw-logo-bold-neg.svg"
        : p.logos.find((l) => l.id === e.source)?.data ||
          "mkw-logo-bold-pos.svg",
  );
}

const validate = MKWProjectValidation.create({
  family: (q) => validateFamilyProject(q),
  textBox: (box) => MKWLayout.validateTextBox(box),
  angle: (b) => MKWPostAngle.validate(b),
  text: (e, fonts) => MKWText.validate(e, fonts),
  customFont: (font) => studioIsCustomFont(font),
  sponsors: (q) => MKWSponsors.validate(q),
});
// Fresh campaign imports already decode the normalized pixels before committing
// a project. Remember that validation independently of the bounded render cache.
const verifiedDraftImages = new WeakMap();
async function verifyDraftImage(asset) {
  const data = asset.data;
  await image(data);
  verifiedDraftImages.set(asset, data);
}
async function prepareProject(q) {
  MKWProjectAssets.hydrate(q);
  q.projectId ??= uid();
  validate(q);
  validateCarousel(q);
  for (const b of q.boards) {
    b.elements.date.uppercase ??= true;
    b.elements.title.uppercase ??= !!q.meta.uppercase;
    b.elements.copyright.text = MKWLayout.copyrightText(
      b.elements.copyright.text,
    );
    if (!q.copyrightFontVersion) b.elements.copyright.role = "Harriet Regular";
  }
  q.copyrightFontVersion = 1;
  if (!q.fonts.some((f) => f.role === "Harriet Regular")) {
    const response = await fetch("static/fonts/Harrietv2Text-Regular.otf");
    if (!response.ok)
      throw Error("Harriet Regular fehlt. Bitte die Seite neu laden.");
    q.fonts.push({
      role: "Harriet Regular",
      name: "Harrietv2Text-Regular.otf",
      data: await dataURL(await response.blob()),
    });
  }
  if (!q.copyrightSizeVersion) {
    for (const b of q.boards)
      if (b.elements.copyright.size <= 24) b.elements.copyright.size = 32;
    q.copyrightSizeVersion = 1;
  }
  if (!q.textOverrides) {
    q.textOverrides = {};
    const first = q.boards.find((b) => b.imageId === q.images[0]?.id);
    if (first)
      for (const im of q.images.slice(1)) {
        for (const key of ["date", "title", "subtitle", "copyright"])
          if (
            q.boards.some(
              (b) =>
                b.imageId === im.id &&
                b.elements[key].text !== first.elements[key].text,
            )
          ) {
            q.textOverrides[im.id] ??= {};
            q.textOverrides[im.id][key] = true;
          }
      }
  }
  for (const im of q.images) {
    im.captureDate = im.captureDate || MKW.filenameDate(im.name);
    im.captureDay = im.captureDay || MKW.weekday(im.captureDate);
    if (
      !MKWProjectAssets.deferred(im.data) &&
      verifiedDraftImages.get(im) !== im.data
    )
      await image(im.data);
  }
  for (const l of q.logos) await image(l.data);
  return q;
}
async function restore(q, { beforeCommit } = {}) {
  const previous = p;
  await prepareProject(q);
  let fontsPrepared = false;
  try {
    beforeCommit?.();
    fontsPrepared = true;
    await loadFonts(q);
    beforeCommit?.();
  } catch (error) {
    if (fontsPrepared) await loadFonts(previous).catch(() => {});
    throw error;
  }
  clearExportCache();
  MKWFeedback.fileSaved("");
  p = q;
  pruneImageCache();
  pruneCarouselEffects();
  selected = p.boards[0]?.id;
  history = [];
  future = [];
  render();
}

const loadedFaces = [];
async function loadFonts(project = p) {
  await studioMergeUserFonts(project);
  const missing = [
    ["Replica LL", "ReplicaLL-Bold.otf"],
    ["Replica LL Regular", "ReplicaLL-Regular.otf"],
    ["Replica LL Light", "ReplicaLL-Light.otf"],
    ["Harriet Regular", "Harrietv2Text-Regular.otf"],
    ["Harriet", "HarrietText-Bold.otf"],
    ["Harriet Italic", "HarrietText-BoldItalic.otf"],
  ].filter(([role]) => !project.fonts.some((font) => font.role === role));
  // Independent font downloads need not wait for one another. Promise.all
  // preserves the existing library order, and saved custom resources win.
  const bundled = await Promise.all(
    missing.map(async ([role, name]) => {
      const response = await fetch("static/fonts/" + name);
      if (!response.ok) throw Error("Schrift fehlt: " + name);
      return { role, name, data: await dataURL(await response.blob()) };
    }),
  );
  for (const font of bundled)
    if (!project.fonts.some((present) => present.role === font.role))
      project.fonts.push(font);
  const wanted = new Set(project.fonts.map((f) => f.role));
  for (let i = loadedFaces.length - 1; i >= 0; i--)
    if (!wanted.has(loadedFaces[i].family)) {
      document.fonts.delete(loadedFaces[i]);
      loadedFaces.splice(i, 1);
    }
  fontStatus = {};
  for (const f of project.fonts) {
    try {
      let face = loadedFaces.find(
        (face) => face.family === f.role && face.mkwData === f.data,
      );
      if (!face) {
        for (const old of loadedFaces.filter(
          (face) => face.family === f.role,
        )) {
          document.fonts.delete(old);
          loadedFaces.splice(loadedFaces.indexOf(old), 1);
        }
        face = new FontFace(f.role, `url(${f.data})`);
        await face.load();
        face.mkwData = f.data;
        document.fonts.add(face);
        loadedFaces.push(face);
      }
      fontStatus[f.role] = true;
    } catch (e) {
      status(`Schrift ${f.displayName || f.role} kann nicht geladen werden.`);
    }
  }
  await document.fonts.ready;
}

function undo() {
  if (!history.length) return;
  const pointEditing = carouselCapturePointEditing();
  future.push(snapshot());
  p = history.pop();
  selected = p.boards.some((b) => b.id === selected)
    ? selected
    : p.boards[0]?.id;
  return loadFonts().then(() => {
    changed();
    carouselRestorePointEditing(pointEditing);
  });
}
function redo() {
  if (!future.length) return;
  const pointEditing = carouselCapturePointEditing();
  history.push(snapshot());
  p = future.pop();
  selected = p.boards.some((b) => b.id === selected)
    ? selected
    : p.boards[0]?.id;
  return loadFonts().then(() => {
    changed();
    carouselRestorePointEditing(pointEditing);
  });
}

function createBoard(im, w = 1080, h = 1080) {
  const b = basicBoard(im, w, h),
    template =
      p.boards.find((b) => b.imageId === im.id && b.w === w && b.h === h) ||
      p.boards.find((b) => b.imageId === im.id) ||
      p.boards.find(
        (b) => b.imageId === p.images[0]?.id && b.w === w && b.h === h,
      ) ||
      p.boards.find((b) => b.imageId === p.images[0]?.id);
  const format = p.formats?.find((f) => f.w === w && f.h === h);
  if (format) b.safe = MKWFormats.safe(format);
  b.elements.logo.visible = true;
  b.elements.logo.source = "white";
  if (template)
    for (const key of ["date", "title", "subtitle", "copyright"]) {
      b.elements[key].text = template.elements[key].text;
      b.elements[key].visible = template.elements[key].visible;
      b.elements[key].enabled = template.elements[key].enabled;
      const defaultSize = b.elements[key].size;
      b.elements[key].size = template.elements[key].size;
      for (const attr of [
        ...MKWText.keys.filter((k) => !["font", "size"].includes(k)),
        "role",
        "align",
        "characterStyles",
        "textStyles",
        "lineHeight",
        "typographyVersion",
        "hyphenate",
      ])
        if (template.elements[key][attr] !== undefined)
          b.elements[key][attr] = clone(template.elements[key][attr]);
      if (template.w !== w || template.h !== h) {
        const matching = p.boards.find(
          (t) => t.imageId === p.images[0]?.id && t.w === w && t.h === h,
        )?.elements[key];
        MKWText.keepSizes(
          b.elements[key],
          matching?.text === b.elements[key].text
            ? matching
            : { text: b.elements[key].text, size: defaultSize },
        );
      }
    }
  if (!template)
    for (const key of ["date", "title", "subtitle"]) {
      b.elements[key].enabled = key !== "subtitle";
      b.elements[key].visible = key !== "subtitle";
    }
  if (template) {
    b.elements.date.uppercase = template.elements.date.uppercase !== false;
    if (template.sponsors) b.sponsors = clone(template.sponsors);
  }
  applyFamilyBoard(
    b,
    template?.family || p.meta.familyDesign || MKWFamily.defaults(),
  );
  if (MKWSponsors.layout(b)) fit(b, "fill");
  if (template?.textBox?.gaps)
    b.textBox = { offset: 0, gaps: clone(template.textBox.gaps) };
  if (template?.imageId === im.id && template.angle)
    MKWPostAngleEditor.create(b, template.angle);
  return b;
}

function familyConfig(source) {
  return {
    enabled: !!source?.enabled,
    background: source?.background || MKWFamily.defaults().background,
    offset: source?.offset || 0,
  };
}
function applyFamilyBoard(b, source) {
  const previous = b.family || MKWFamily.defaults(),
    next = familyConfig(source);
  if (next.enabled !== previous.enabled) {
    if (next.enabled) {
      previous.photoImage = clone(b.image);
      if (previous.illustrationImage)
        b.image = clone(previous.illustrationImage);
      else {
        fit(b, "fit");
        b.image.scale *= 0.8;
      }
    } else {
      previous.illustrationImage = clone(b.image);
      if (previous.photoImage) b.image = clone(previous.photoImage);
    }
  }
  b.family = { ...previous, ...next };
}
function validateFamilyProject(q) {
  if (
    q.formats &&
    (!Array.isArray(q.formats) ||
      !q.formats.length ||
      q.formats.some((f) => !MKWFormats.validate(f)))
  )
    throw Error("Ungültige Projektformate.");
  for (const b of q.boards)
    if (
      b.safe &&
      (!["top", "bottom"].every(
        (k) => Number.isFinite(b.safe[k]) && b.safe[k] >= 0,
      ) ||
        b.safe.top + b.safe.bottom >= b.h ||
        ["left", "right"].some(
          (key) =>
            b.safe[key] !== undefined &&
            (!Number.isFinite(b.safe[key]) || b.safe[key] < 0),
        ) ||
        (b.safe.left ?? (100 * b.w) / 1080) +
          (b.safe.right ?? (100 * b.w) / 1080) >=
          b.w)
    )
      throw Error("Ungültige Schutzzone.");
  const valid = (config) => {
    if (!config) return;
    if (
      typeof config.enabled !== "boolean" ||
      !/^#[0-9a-f]{6}$/i.test(config.background) ||
      !Number.isInteger(config.offset) ||
      config.offset < 0 ||
      config.offset > 7
    )
      throw Error("Ungültiges Familienkonzert-Design.");
    for (const name of ["photoImage", "illustrationImage"])
      if (config[name]) {
        const t = config[name];
        if (
          !["x", "y", "scale", "angle", "flipX", "flipY"].every((k) =>
            Number.isFinite(t[k]),
          ) ||
          t.scale <= 0 ||
          t.scale > 100 ||
          ![1, -1].includes(t.flipX) ||
          ![1, -1].includes(t.flipY)
        )
          throw Error("Ungültige Bildposition im Familienkonzert-Design.");
      }
  };
  valid(q.meta.familyDesign);
  for (const b of q.boards) valid(b.family);
}
