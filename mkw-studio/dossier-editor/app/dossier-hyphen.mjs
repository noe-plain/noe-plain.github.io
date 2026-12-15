const soft = "\u00ad";
const fold = (word) => word.normalize("NFC").toLocaleLowerCase("de-CH");
const letters = /^\p{L}[\p{L}\p{M}]*$/u;
const words = /\p{L}[\p{L}\p{M}]*/gu;
const connected = /[\p{N}@/:_\p{Dash_Punctuation}\u00ad]/u;

export function parseExceptions(value) {
  const output = [];
  const seen = new Set();
  for (const [i, line] of value.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const parts = line.trim().normalize("NFC").split("-");
    const word = parts.join("");
    const length = [...word].length;
    if (
      length < 2 || word.length > 160 || parts.length > 81 ||
      parts.some((part) => !letters.test(part))
    )
      throw new Error(`Zeile ${i + 1}: Gib ein Wort mit Bindestrichen an, etwa Musik-vermittlung.`);
    const key = fold(word);
    if (seen.has(key)) throw new Error(`Zeile ${i + 1}: Dieses Wort steht bereits in der Liste.`);
    if (output.length >= 500) throw new Error("Erlaubt sind bis zu 500 Wörter.");
    seen.add(key);
    let offset = 0;
    const boundaries = parts.slice(0, -1).map((part) => (offset += [...part].length));
    output.push({ word, boundaries });
  }
  return output;
}

function insert(word, boundaries, separator) {
  const cuts = new Set(boundaries);
  return [...word].map((letter, i) => (cuts.has(i) ? separator : "") + letter).join("");
}

export function formatExceptions(exceptions) {
  return exceptions.map(({ word, boundaries }) => insert(word, boundaries, "-")).join("\n");
}

export function applyPdfExceptions(blocks, settings, automatic) {
  if (!settings.enabled || (!settings.exceptions.length && !automatic)) return;
  const cache = new Map();
  const exceptions = new Map(settings.exceptions.map((item) => [fold(item.word), item]));
  function apply(text, place) {
    for (const match of text.matchAll(words)) {
      const [word] = match;
      if (word.length > 160) continue;
      const key = fold(word);
      const item = exceptions.get(key);
      if (item ? !item.boundaries.length : (!automatic || word.length < settings.minWord)) continue;
      const from = match.index, to = from + word.length;
      if (connected.test(text[from - 1] ?? "") || connected.test(text[to] ?? "")) continue;
      // Reject URLs and dotted names, but allow normal sentence punctuation.
      if (/[\p{L}\p{N}]\.$/u.test(text.slice(Math.max(0, from - 3), from)) ||
          /^\.[\p{L}\p{N}]/u.test(text.slice(to, to + 3))) continue;
      // Do not normalise the text itself. Leave decomposed spelling untouched.
      if (word !== word.normalize("NFC")) continue;
      if (item && [...word].length !== [...item.word].length) continue;
      let cuts = item?.boundaries;
      if (!cuts) {
        cuts = cache.get(key);
        if (!cuts) {
          cuts = automatic(word, settings);
          if (cache.size < 4096) cache.set(key, cuts);
        }
      }
      if (cuts.length) place(from, to, insert(word, cuts, soft));
    }
  }
  function plain(text) {
    let result = "", at = 0;
    apply(text, (from, to, marked) => {
      result += text.slice(at, from) + marked;
      at = to;
    });
    return result + text.slice(at);
  }
  function rich(runs) {
    let offset = 0;
    const chunks = runs.map((run) => {
      const text = run.break ? "\n" : run.text;
      const chunk = { from: offset, text, at: 0, marked: "", run };
      offset += text.length;
      return chunk;
    });
    let i = 0;
    apply(chunks.map((c) => c.text).join(""), (from, to, marked) => {
      while (i < chunks.length && chunks[i].from + chunks[i].text.length <= from) i++;
      const c = chunks[i];
      if (!c || c.run.href || to > c.from + c.text.length) return;
      c.marked += c.text.slice(c.at, from - c.from) + marked;
      c.at = to - c.from;
    });
    for (const c of chunks)
      if (c.at) c.run.text = c.marked + c.text.slice(c.at);
  }
  for (const b of blocks) {
    if (b.runs && (b.type !== "heading" || settings.headings)) rich(b.runs);
    for (const item of b.items ?? []) rich(item);
    for (const key of ["caption", "credit", "role", "attribution", "subtitle"])
      if (b[key]) b[key] = plain(b[key]);
    if (settings.headings)
      for (const key of ["title", "name"]) if (b[key]) b[key] = plain(b[key]);
    if (b.rows) b.rows = b.rows.map((row) => row.map(plain));
    for (const rows of [b.pdfBudget?.income, b.pdfBudget?.expenses])
      for (const row of rows ?? []) row[0] = plain(row[0]);
  }
}
