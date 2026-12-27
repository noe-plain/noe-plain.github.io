export const types = {
  PERSON:"Person", FIRMA:"Firma", EMAIL:"E-Mail", TELEFON:"Telefon",
  ADRESSE:"Adresse", ORT:"Ort", DATUM:"Datum", BETRAG:"Betrag", IBAN:"IBAN",
  NUMMER:"Nummer", DATEN:"Sonstige Angabe",
};
const token = /\[[A-Z][A-Z0-9]{1,20}_\d+(?:_[A-F0-9]{32})?\]/gi;
const entryToken = /^\[([A-Z]+)_\d{3,6}(?:_([A-F0-9]{32}))?\]$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const namespace = id => id.replaceAll("-", "").toUpperCase();
const limit = 25000;
const word = /[\p{L}\p{M}\p{N}]/u;

// Count separators in the first logical record, not inside quoted headers.
export function detectCsvDelimiter(text) {
  let commas = 0, semicolons = 0, quoted = false, start = true;
  for (let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i+1] === '"') i++;
        else quoted = false;
      }
    } else if (c === '"' && start) {
      quoted = true; start = false;
    } else if (c === "\r" || c === "\n") break;
    else if (c === "," || c === ";") {
      if (c === ",") commas++;
      else semicolons++;
      start = true;
    } else start = false;
  }
  return semicolons > commas ? ";" : ",";
}

export function parseTable(text, delimiter = "\t") {
  let value = "", quoted = false, started = false, closed = false, row = [], count = 0;
  const rows = [];
  const add = () => {
    if (++count > 200000) throw Error("Zu viele Zellen. Bitte einen kleineren Bereich verwenden.");
    row.push(value);
    value = "";
    started = closed = false;
  };
  for (let i=text.charCodeAt(0) === 0xFEFF ? 1 : 0; i<text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i+1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else value += c;
    } else if (c === delimiter) add();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i+1] === "\n") i++;
      add(); rows.push(row); row = [];
    } else if (closed) {
      throw Error("Ungültige Zeichen nach einem abgeschlossenen Tabellenfeld.");
    } else if (c === '"' && !started) {
      quoted = started = true;
    } else { started = true; value += c; }
  }
  if (quoted) throw Error("Nicht abgeschlossene Anführungszeichen in der Tabelle.");
  if (row.length || started || !rows.length) { add(); rows.push(row); }
  return rows;
}
export function asText(rows, table) {
  if (!table) return rows[0][0];
  const quote = s => /[\t"\r\n]|^\uFEFF/.test(s) ? '"'+s.replaceAll('"','""')+'"' : s;
  return rows.map(row=>row.length === 1 && row[0] === "" ? '""' : row.map(quote).join("\t")).join("\n");
}
export function columnType(title) {
  for (const [pattern,key] of [
    [/firma|organisation|unternehmen|arbeitgeber/i,"FIRMA"],
    [/e.?mail/i,"EMAIL"],[/telefon|handy|mobile|phone/i,"TELEFON"],
    [/adresse|strasse|straße|anschrift/i,"ADRESSE"],[/wohnort|ort$|stadt|plz/i,"ORT"],
    [/iban/i,"IBAN"],[/datum|geburt/i,"DATUM"],[/betrag|gehalt|lohn|spende/i,"BETRAG"],
    [/nummer|^id$|kundennr/i,"NUMMER"],[/name|^person$|ansprechpartner/i,"PERSON"],
  ]) if (pattern.test(title)) return key;
  return "";
}
export function suggestions(text) {
  const found = new Map();
  const patterns = [
    ["EMAIL",/(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}/gu],
    ["IBAN",/\b(?:CH|LI)\d{2}(?:[ ]?[0-9A-Z]){17}\b/g],
    ["TELEFON",/(?<!\w)(?:\+41|0041|0)(?:[ .()/-]*\d){9}(?!\d)/g],
    ["PERSON",/(?<=\b(?:Frau|Herr|Herrn|Dr\.) )\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?/gu],
    ["DATUM",/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g],
  ];
  for (const [type,re] of patterns) for (const match of text.matchAll(re)) {
    found.set(match[0],type);
    if (found.size>limit) throw Error("Zu viele Treffer. Verwende einen Ausschnitt.");
  }
  return found;
}

export function separate(rows, columns, header, selected, id = crypto.randomUUID()) {
  if (!uuid.test(id)) throw Error("Ungültige Listenkennung.");
  const scope = namespace(id);
  const entries = [], counters = new Map(), used = new Map();
  const code = (value,kind) => {
    if (!Object.hasOwn(types,kind)) throw Error("Unbekannte Kategorie.");
    const key = kind + "\0" + value;
    if (!used.has(key)) {
      if (entries.length >= limit) throw Error("Bitte weniger als 25 000 unterschiedliche Angaben auswählen.");
      const n = (counters.get(kind)||0)+1;
      counters.set(kind,n);
      const short = "["+kind+"_"+String(n).padStart(3,"0")+"_"+scope+"]";
      entries.push([short,value]);
      used.set(key,short);
    }
    return used.get(key);
  };
  // Match the longest selected phrase without replacing inside newly generated codes.
  const choices = new Map(selected);
  for (const [i,row] of rows.entries()) for (const [j,value] of row.entries()) {
    if (value.match(token)) throw Error("Der Inhalt enthält bereits Platzhalter. Nutze «Wieder einsetzen» oder entferne die Kürzel zuerst.");
    if ((!header || i) && columns[j] && value.trim()) choices.set(value,columns[j]);
  }
  const byStart = new Map();
  let nodes = 0, length = 0;
  for (const [phrase,type] of choices) {
    if (!phrase.trim()) continue;
    let node = byStart;
    for (const char of phrase.split("")) {
      if (!node.has(char)) {
        if (++nodes>400000) throw Error("Zu viele lange Angaben. Teile die Tabelle in kleinere Abschnitte.");
        node.set(char,new Map());
      }
      node = node.get(char);
    }
    node.match = {phrase,type};
  }
  function mask(value) {
    if (choices.has(value)) return code(value,choices.get(value));
    let result = "";
    for (let i=0; i<value.length;) {
      let node = byStart, hit;
      for (let j=i; j<value.length && (node=node.get(value[j])); j++) {
        if (!node.match) continue;
        if (selected.has(node.match.phrase)) { hit=node.match; continue; }
        if (i && word.test(value[i]) && word.test(value[i-1])) continue;
        if (j+1<value.length && word.test(value[j]) && word.test(value[j+1])) continue;
        hit = node.match;
      }
      if (hit) { result+=code(hit.phrase,hit.type); i+=hit.phrase.length; }
      else result+=value[i++];
    }
    return result;
  }
  const output = rows.map((row,i)=>row.map((value,j)=>{
    const result = (!header || i) && columns[j] && value.trim() ? code(value,columns[j]) : mask(value);
    length+=result.length;
    if (length>8_000_000) throw Error("Zu viele Ersetzungen. Verarbeite kleinere Abschnitte.");
    return result;
  }));
  if (!entries.length) throw Error("Wähle mindestens eine Angabe aus, die im Inhalt vorkommt.");
  return {output,entries,id};
}
export function validate(input) {
  const legacy = input?.format === "MKW-Privat-1";
  if ((!legacy && input?.format !== "MKW-Privat-2") || typeof input?.id !== "string" ||
      !(legacy ? /^[a-f0-9-]{36}$/ : uuid).test(input.id) ||
      !Number.isSafeInteger(input.created) || !Number.isFinite(new Date(input.created).valueOf()) || !Array.isArray(input.entries) ||
      !input.entries.length || input.entries.length>limit) throw Error("Ungültige Zuordnungsdatei.");
  const used = new Set();
  for (const pair of input.entries) {
    const match = Array.isArray(pair) && typeof pair[0] === "string" && pair[0].match(entryToken);
    if (!match || pair.length!==2 || !Object.hasOwn(types,match[1]) ||
        (legacy ? !!match[2] : match[2] !== namespace(input.id)) ||
        used.has(pair[0]) || typeof pair[1]!=="string" || !pair[1].trim() || pair[1].match(token))
      throw Error("Die Zuordnung ist unvollständig oder enthält doppelte Kürzel.");
    used.add(pair[0]);
  }
  return {format:input.format,id:input.id,created:input.created,entries:input.entries};
}
export function restore(rows, list, {allowLegacy = false} = {}) {
  const validated = validate(list);
  const legacy = validated.format === "MKW-Privat-1";
  if (legacy && !allowLegacy) throw Error("Alte Zugehörigkeit muss bestätigt werden.");
  const scope = namespace(validated.id);
  // Preflight all cells before replacing anything. A response from a different
  // list must never produce a partial result containing originals.
  for (const row of rows) for (const value of row)
    for (const match of value.matchAll(token)) {
      const found = match[0].match(/_([A-F0-9]{32})\]$/i)?.[1];
      if (legacy ? !!found : found?.toUpperCase() !== scope)
        throw Error("Die Kürzel gehören nicht eindeutig zu dieser Liste. Wähle die passende Zuordnung.");
    }
  const lookup = new Map(validated.entries);
  let hits = 0, length = 0;
  const unknown = new Set(), unused = new Set(lookup.keys());
  const output = rows.map(row=>row.map(v=>v.replace(token,key=>{
    if (!lookup.has(key)) { unknown.add(key); return key; }
    unused.delete(key);
    hits++;
    const original = lookup.get(key);
    length+=original.length;
    if (length>8_000_000) throw Error("Das Ergebnis ist zu gross. Verarbeite die Antwort in kleineren Abschnitten.");
    return original;
  })));
  return {output,hits,unknown:[...unknown],unused:[...unused]};
}
