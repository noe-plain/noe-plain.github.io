import { assertProjectTextSize, readDossier } from "./dossier-model.mjs";
import { runText } from "./dossier-rich.mjs";

const maxHits = 10000;

function* editableFields(model, scope, labels) {
  const { names, fields } = labels;
  if (!scope) yield { id: "title", path: ["title"], value: model.title, label: "Dossiertitel" };
  for (const [i, block] of model.blocks.entries()) {
    if (scope && block.id !== scope) continue;
    const section = (i + 1) + ". " + (names[block.type] ?? block.type);
    function field(suffix, path, value, label, rich = false) {
      return { id: block.id + "-" + suffix, path: ["blocks", i, ...path], value, label: section + " – " + label, rich };
    }
    for (const [key, label] of Object.entries(fields))
      if (typeof block[key] === "string") yield field(key, [key], block[key], label);
    if (block.runs) yield field("runs", ["runs"], block.runs, "Text", true);
    for (const [j, runs] of (block.items ?? []).entries())
      yield field("list-" + j, ["items", j], runs, "Eintrag " + (j + 1), true);
    for (const [j, value] of (block.columns ?? []).entries())
      yield field("col-" + j, ["columns", j], value, "Spalte " + (j + 1));
    for (const [j, row] of (block.rows ?? []).entries())
      for (const [k, value] of row.entries())
        yield field("row-" + j + "-" + k, ["rows", j, k], value, "Zeile " + (j + 1) + ", Spalte " + (k + 1));
    for (const [key, label] of [["income", "Einnahmen"], ["expenses", "Ausgaben"]])
      for (const [j, row] of (block.finance?.[key] ?? []).entries())
        yield field(key + "-pos-" + j, ["finance", key, j, "label"], row.label, label + ", Position " + (j + 1));
    for (const [j, photo] of (block.photos ?? []).entries())
      yield field("photo-alt-" + j, ["photos", j, "alt"], photo.alt, "Alternativtext Bild " + (j + 1));
    for (const [j, logo] of (block.logos ?? []).entries())
      yield field("logo-alt-" + j, ["logos", j, "alt"], logo.alt, "Name des Partners " + (j + 1));
  }
}

export function findText(model, { query, exact = false, scope = "" }, labels) {
  const result = { hits: [], limited: false };
  if (!query || query.length > 160) return result;
  // Only literal input: even characters that are special in a regex match themselves.
  const matcher = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), exact ? "gu" : "giu");
  for (const field of editableFields(model, scope, labels)) {
    const value = field.rich ? runText(field.value) : field.value;
    let index = 0, offset = 0;
    for (const match of value.matchAll(matcher)) {
      if (result.hits.length === maxHits) {
        result.limited = true;
        return result;
      }
      const start = match.index, end = start + match[0].length;
      let run = null, replaceable = true;
      if (field.rich) {
        let current = field.value[index];
        while (current && offset + (current.break ? 1 : current.text.length) <= start) {
          offset += current.break ? 1 : current.text.length;
          current = field.value[++index];
        }
        replaceable = Boolean(current && !current.break && end <= offset + current.text.length);
        if (replaceable) run = index;
      }
      result.hits.push({
        field, start, end, old: match[0], run,
        relative: field.rich ? start - offset : start,
        replaceable,
        before: value.slice(Math.max(0, start - 24), start),
        after: value.slice(end, end + 32),
      });
    }
  }
  return result;
}

export function applyTextEdits(model, hits, replacement) {
  if (typeof replacement !== "string" || replacement.length > 1000 || /[\r\n]/.test(replacement))
    throw new Error("Der Ersatz muss in eine Zeile passen.");
  const groups = new Map();
  let count = 0;
  for (const hit of hits) {
    if (!hit.replaceable || hit.old === replacement) continue;
    const key = hit.field.id + ":" + hit.run;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(hit);
    count++;
  }
  if (!count) return { model, count };
  const next = structuredClone(model);
  for (const group of groups.values()) {
    const { field, run } = group[0];
    const key = field.path.at(-1);
    const parent = field.path.slice(0, -1).reduce((item, part) => item[part], next);
    const target = field.rich ? parent[key][run] : parent;
    const property = field.rich ? "text" : key;
    const original = target[property];
    const pieces = [];
    let cursor = 0;
    for (const { relative, old } of group) {
      if (relative < cursor || original.slice(relative, relative + old.length) !== old)
        throw new Error("Der Text hat sich geändert. Suche nochmals.");
      pieces.push(original.slice(cursor, relative), replacement);
      cursor = relative + old.length;
    }
    pieces.push(original.slice(cursor));
    target[property] = pieces.join("");
  }
  const checked = readDossier(next);
  assertProjectTextSize(checked);
  return { model: checked, count };
}
