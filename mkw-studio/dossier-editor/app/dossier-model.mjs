import { readPrintSettings } from "./dossier-design.mjs";
import { readFinance } from "./dossier-budget.mjs";
/** Portable dossier data. No DOM, persistence or layout dependencies. */
export const VERSION = 1;
export const DESIGN_VERSION = 1;
const maxBlocks = 500;
export const maxProjectJSONBytes = 4 * 1024 ** 2;

export function assertProjectTextSize(project) {
  if (new TextEncoder().encode(JSON.stringify(project)).byteLength > maxProjectJSONBytes)
    issue("Der Text würde die maximale Projektgrösse überschreiten.");
}
export const contactOffice = Object.freeze({
  lines: Object.freeze(["Musikkollegium Winterthur", "Rychenbergstrasse 94", "8400 Winterthur"]),
  site: "www.musikkollegium.ch",
  href: "https://www.musikkollegium.ch/",
});
const locale = "de-CH";
const issue = (message) => {
  throw new TypeError(message);
};
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (v, key) => Object.hasOwn(v, key);
const idRE = /^[A-Za-z0-9_-]{1,80}$/;
const digestRE = /^[a-f0-9]{64}$/;
const structures = Object.freeze({
  cover: { text: ["title", "subtitle", "date", "recipient", "caption", "credit", "alt"], media: true },
  paragraph: { rich: true },
  contents: { text: ["title"] },
  gallery: { text: ["caption", "credit"] },
  heading: { rich: true, level: true },
  bullets: { items: true },
  numbers: { items: true },
  quote: { rich: true, text: ["attribution"] },
  image: { text: ["caption", "credit", "alt"], media: true },
  imageText: { rich: true, text: ["caption", "credit", "alt"], media: true },
  table: { table: true, text: ["title"] },
  pageBreak: {},
  summary: { rich: true, text: ["title"] },
  project: { rich: true, text: ["title"] },
  portrait: {
    rich: true,
    text: ["name", "role", "credit", "alt"],
    media: true,
  },
  budget: { table: true, text: ["title"] },
  request: { rich: true, text: ["title"] },
  contact: { rich: true, text: ["title"] },
  partners: { partners: true, text: ["title"] },
});
export const canAdjustFlow = (type) =>
  !["pageBreak", "cover", "table", "budget", "contents", "gallery"].includes(type);
export const blockTypes = Object.freeze(Object.keys(structures));
// Presets use the same editable blocks as a manually built dossier.
const dossierSections = {
  context: "Ausgangslage",
  motivation: "Motivation und Dringlichkeit",
  audience: "Zielgruppe",
  goals: "Zielsetzung",
  offer: "Das Angebot",
  implementation: "Umsetzung",
  responsibility: "Projektverantwortung",
  sustainability: "Nachhaltigkeit und langfristige Verankerung",
};
export const dossierToolNames = Object.freeze({
  overview: "Management Summary",
  ...dossierSections,
});
export function createDossierBlock(tool) {
  if (tool === "contents") return { type: tool, title: "Inhaltsverzeichnis" };
  if (tool === "overview") return {
    type: "table", title: "Management Summary", showHeader: false,
    columns: ["Stichwort", "Inhalt"],
    rows: ["Projekt", "Zielgruppe", "Zeitraum", "Gesamtkosten", "Beantragter Beitrag", "Kontakt"]
      .map((label) => [label, ""]),
  };
  if (Object.hasOwn(dossierSections, tool))
    return { type: "project", title: dossierSections[tool] };
  return {
    type: tool,
    ...(tool === "budget" ? {
      title: "Budget und Finanzierungsplan", finance: { income: [], expenses: [], requested: null },
    } : tool === "request" ? { title: "Antrag" }
      : tool === "contact" ? { title: "Ihr Kontakt" }
      : tool === "summary" ? { title: "Projektkurzbeschrieb" } : {}),
  };
}
const recipes = {
  short: ["cover", "summary", "request", "contact"],
  full: [
    "cover", "overview", "context", "motivation", "audience", "goals", "offer",
    "implementation", "sustainability", "responsibility", "budget", "request", "contact",
  ],
};
const text = (v, max = 24000) =>
  typeof v === "string" && v.length <= max
    ? v
    : issue("Ungültiger oder zu langer Text.");
const enumValue = (v, values) =>
  values.includes(v) ? v : issue("Unbekannter Wert im Projekt.");
const limitArray = (v, max, fn) =>
  Array.isArray(v) && v.length <= max
    ? v.map(fn)
    : issue("Ungültige oder zu lange Liste.");
const optional = (v, fallback) => (v === undefined ? fallback : v);
const checkedID = (v) =>
  typeof v === "string" && idRE.test(v) ? v : issue("Ungültige Projekt-ID.");
const digest = (v) =>
  typeof v === "string" && digestRE.test(v)
    ? v
    : issue("Ungültige Medienreferenz.");
const unit = (v) =>
  Number.isFinite(v) && v >= 0 && v <= 1
    ? v
    : issue("Der Fokuspunkt liegt ausserhalb des Bildes.");
const integer = (v, min, max) =>
  Number.isInteger(v) && min <= v && v <= max
    ? v
    : issue("Ungültige Zahl im Projekt.");

export function safeLink(value) {
  const raw = text(value, 2048);
  if (/[%](?:0a|0d)|[\u0000-\u0020\u007f]/i.test(raw))
    issue("Ungültiger Link.");
  try {
    const url = new URL(raw);
    if (
      url.username ||
      url.password ||
      !["https:", "http:", "mailto:"].includes(url.protocol)
    )
      issue("Nicht unterstützter Link.");
    return url.href;
  } catch {
    return issue("Nur Web- und E-Mail-Links sind erlaubt.");
  }
}

export function readRichRuns(value) {
  return limitArray(value, 1500, (run) => {
    if (!object(run)) issue("Ungültiger Textabschnitt.");
    if (run.break === "soft") return { break: "soft" };
    if (run.break === "paragraph") return { break: "paragraph" };
    if (has(run, "break")) issue("Unbekannter Textumbruch.");
    const out = { text: text(run.text) };
    if (out.text.includes("\n") || out.text.includes("\r"))
      issue("Textumbrüche brauchen einen eigenen Eintrag.");
    if (run.accent === true) out.accent = true;
    if (run.bold === true) out.bold = true;
    if (run.italic === true) out.italic = true;
    if (has(run, "href")) out.href = safeLink(run.href);
    return out;
  });
}
function tabular(row) {
  return limitArray(row, 12, (cell) => text(cell, 6000));
}
function media(value) {
  if (value === null) return null;
  if (!object(value)) issue("Ungültiges Bild.");
  return {
    asset: digest(value.asset),
    focus: { x: unit(value.focus?.x ?? 0.5), y: unit(value.focus?.y ?? 0.5) },
    format: enumValue(value.format ?? "auto", [
      "auto",
      "wide",
      "square",
      "portrait",
    ]),
  };
}
function bool(value, fallback = false) {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") issue("Ungültige Ja-/Nein-Option.");
  return value;
}
export function readBlock(input) {
  if (!object(input) || !has(structures, input.type))
    issue("Unbekannter Inhaltsblock.");
  const type = input.type,
    schema = structures[type],
    out = { id: checkedID(input.id), type };
  for (const key of schema.text ?? [])
    out[key] = text(optional(input[key], ""), 1000);
  if (schema.rich) out.runs = readRichRuns(optional(input.runs, []));
  if (type === "table") out.showHeader = bool(input.showHeader, true);
  if (schema.level) out.level = integer(optional(input.level, 2), 1, 3);
  if (schema.media) out.image = media(optional(input.image, null));
  if (type === "contents") {
    out.depth = integer(input.depth ?? 3, 1, 3);
    out.numbers = bool(input.numbers, true);
  }
  if (type === "gallery") {
    out.galleryColumns = integer(input.galleryColumns ?? 2, 2, 3);
    out.photos = limitArray(optional(input.photos, []), 20, (entry) => {
      if (!object(entry)) issue("Ungültiges Galeriebild.");
      return { asset: digest(entry.asset), alt: text(entry.alt ?? "", 500) };
    });
  }
  if (schema.items)
    out.items = limitArray(optional(input.items, []), 500, readRichRuns);
  if (type === "budget" && input.finance !== undefined) {
    if (input.rows?.length)
      issue(
        "Ein Budget kann nicht gleichzeitig alte und berechnete Zeilen enthalten.",
      );
    out.finance = readFinance(input.finance);
  } else if (schema.table) {
    const heading = tabular(
      optional(
        input.columns,
        type === "budget" ? ["Position", "CHF"] : ["Spalte 1", "Spalte 2"],
      ),
    );
    if (!heading.length) issue("Mindestens eine Tabellenspalte ist nötig.");
    out.columns = heading;
    out.rows = limitArray(optional(input.rows, []), 2000, (row) => {
      const cells = tabular(row);
      if (cells.length !== heading.length)
        issue("Zeile und Tabelle haben unterschiedlich viele Spalten.");
      return cells;
    });
  }
  if (schema.partners)
    out.logos = limitArray(optional(input.logos, []), 32, (v) => {
      if (!object(v)) issue("Ungültiges Partnerlogo.");
      return { asset: digest(v.asset), alt: text(optional(v.alt, ""), 500) };
    });
  if (type === "pageBreak") out.mode = enumValue(optional(input.mode, "soft"), ["soft", "hard"]);
  else out.flow = {
      keepTogether: bool(input.flow?.keepTogether),
      keepWithNext: bool(input.flow?.keepWithNext, type === "heading"),
    };
  return out;
}
function exception(v) {
  if (!object(v)) issue("Ungültige Trennausnahme.");
  const word = text(v.word, 160).normalize("NFC");
  if (!/^\p{L}[\p{L}\p{M}]*$/u.test(word))
    issue("Trennausnahmen gelten nur für einzelne Wörter.");
  const length = Array.from(word).length;
  if (length < 2) issue("Zu kurze Trennausnahme.");
  const boundaries = limitArray(v.boundaries, 80, (n) =>
    integer(n, 1, length - 1),
  );
  if (new Set(boundaries).size !== boundaries.length)
    issue("Doppelte Trennstelle.");
  return { word, boundaries: boundaries.sort((a, b) => a - b) };
}
export function readDossier(input) {
  if (
    !object(input) ||
    input.version !== VERSION ||
    input.designVersion !== DESIGN_VERSION
  )
    issue("Dieses Dossierformat wird nicht unterstützt.");
  const blockList = limitArray(input.blocks, maxBlocks + Number(input.blocks?.[0]?.type === "cover"), readBlock);
  if (new Set(blockList.map((b) => b.id)).size !== blockList.length)
    issue("Inhaltsblöcke dürfen keine doppelten IDs haben.");
  const settings = input.settings ?? {};
  if (!object(settings)) issue("Ungültige Dokumenteinstellungen.");
  const hyphen = settings.hyphenation ?? {};
  if (!object(hyphen)) issue("Ungültige Trennregeln.");
  const exceptions = limitArray(
    optional(hyphen.exceptions, []),
    500,
    exception,
  );
  if (
    new Set(exceptions.map((x) => x.word.toLocaleLowerCase(locale))).size !==
    exceptions.length
  )
    issue("Doppelte Trennausnahme.");
  const mediaList = limitArray(optional(input.assets, []), 250, (v) => {
    if (!object(v)) issue("Ungültige Mediendaten.");
    return {
      hash: digest(v.hash),
      name: text(v.name, 250),
      mime: enumValue(v.mime, [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/svg+xml",
      ]),
      bytes: integer(v.bytes, 1, 50 * 1024 * 1024),
      width: integer(v.width, 1, 30000),
      height: integer(v.height, 1, 30000),
    };
  });
  const assets = new Set(mediaList.map(({ hash }) => hash));
  if (assets.size !== mediaList.length) issue("Doppelte Mediendatei.");
  for (const b of blockList)
    for (const ref of [
      b.image?.asset,
      ...(b.photos ?? []).map(({ asset }) => asset),
      ...(b.logos ?? []).map(({ asset }) => asset),
    ].filter(Boolean))
      if (!assets.has(ref)) issue("Im Dossier fehlt ein verwendetes Bild.");
  return {
    version: VERSION,
    designVersion: DESIGN_VERSION,
    id: checkedID(input.id),
    title: text(input.title, 250),
    language: enumValue(input.language ?? locale, [locale]),
    recipe: enumValue(input.recipe ?? "blank", ["blank", "short", "full"]),
    settings: {
      print: readPrintSettings(settings.print),
      hyphenation: {
        enabled: bool(hyphen.enabled, true),
        minWord: integer(hyphen.minWord ?? 7, 4, 30),
        left: integer(hyphen.left ?? 3, 2, 10),
        right: integer(hyphen.right ?? 3, 2, 10),
        consecutive: integer(hyphen.consecutive ?? 2, 0, 10),
        headings: bool(hyphen.headings),
        exceptions,
      },
    },
    blocks: blockList,
    assets: mediaList,
  };
}
export function newDossier(
  recipe = "blank",
  makeID = () => crypto.randomUUID(),
) {
  enumValue(recipe, ["blank", "short", "full"]);
  return readDossier({
    version: VERSION,
    designVersion: DESIGN_VERSION,
    id: makeID(),
    title: "",
    recipe,
    blocks: (recipes[recipe] ?? []).map((type) => ({
      id: makeID(),
      // The short recipe starts with empty body placeholders. They print
      // only when filled; a cover-only draft must stay a one-page PDF.
      ...(recipe === "short" ? { type } : createDossierBlock(type)),
    })),
  });
}
// Apply on entry to the editor, never when merely decoding an old archive.
export function ensureFirstCover(project, makeID = () => crypto.randomUUID()) {
  if (project.blocks[0]?.type === "cover") return project;
  const index = project.blocks.findIndex(({ type }) => type === "cover");
  const body = [...project.blocks];
  const cover = index < 0 ? { id: makeID(), type: "cover" } : body.splice(index, 1)[0];
  return readDossier({ ...project, blocks: [cover, ...body] });
}

export function appendBlocks(project, blocks, makeID = () => crypto.randomUUID()) {
  if (!Array.isArray(blocks) || blocks.length < 1 || blocks.length > 150)
    issue("Füge höchstens 150 Inhaltsblöcke auf einmal ein.");
  const next = readDossier({
    ...project,
    blocks: [...project.blocks, ...blocks.map((block) => ({ ...block, id: makeID() }))],
  });
  assertProjectTextSize(next);
  return next;
}
// The first cover is the only block rendered as a full-bleed title page.
export const bodyStart = (items) => Number(items[0]?.type === "cover");
export function blockInsertionSlot(items, type, slot) {
  const start = bodyStart(items);
  return type === "cover" && !start ? 0 : Math.max(start, slot);
}
export function changeBlock(
  project,
  operation,
  makeID = () => crypto.randomUUID(),
) {
  const doc = readDossier(project);
  const index = doc.blocks.findIndex((b) => b.id === operation.id);
  const items = doc.blocks;
  if (operation.kind !== "add" && index < 0)
    issue("Inhaltsblock nicht gefunden.");
  switch (operation.kind) {
    case "add": {
      if (operation.id !== undefined && index < 0)
        issue("Einfügeposition nicht gefunden.");
      items.splice(
        blockInsertionSlot(items, operation.block.type,
          operation.atStart === true ? 0 : operation.id === undefined ? items.length : index + 1),
        0,
        readBlock({ ...operation.block, id: makeID() }),
      );
      break;
    }
    case "update":
      items[index] = readBlock({
        ...items[index],
        ...operation.patch,
        id: operation.id,
        type: items[index].type,
      });
      break;
    case "duplicate":
      if (index === 0 && bodyStart(items)) return doc;
      items.splice(index + 1, 0, { ...items[index], id: makeID() });
      break;
    case "delete":
      if (index === 0 && bodyStart(items)) return doc;
      items.splice(index, 1);
      break;
    case "move": {
      const start = bodyStart(items);
      const target = Math.max(start, integer(operation.index, 0, items.length - 1));
      if (index >= start && target !== index)
        items.splice(target, 0, items.splice(index, 1)[0]);
      break;
    }
    default:
      issue("Diese Bearbeitung wird nicht unterstützt.");
  }
  return readDossier(doc);
}
