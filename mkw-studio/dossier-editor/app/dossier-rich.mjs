import { safeLink } from "./dossier-model.mjs";

export const runText = (runs) =>
  runs.map((run) => (run.break ? "\n" : run.text)).join("");

const runLength = (run) => (run.break ? 1 : run.text.length);

export function sliceRuns(runs, from, to) {
  const result = [];
  let offset = 0;
  for (const run of runs) {
    const length = runLength(run);
    if (offset + length > from && offset < to) {
      if (run.break) result.push(run);
      else
        result.push({
          ...run,
          text: run.text.slice(
            Math.max(0, from - offset),
            Math.min(length, to - offset),
          ),
        });
    }
    offset += length;
    if (offset >= to) break;
  }
  return result;
}

function compact(runs) {
  const result = [];
  for (const run of runs) {
    if (run.break) {
      result.push({ break: run.break });
      continue;
    }
    if (!run.text) continue;
    const previous = result.at(-1);
    if (
      previous &&
      !previous.break &&
      previous.bold === run.bold &&
      previous.accent === run.accent &&
      previous.italic === run.italic &&
      previous.href === run.href &&
      previous.text.length + run.text.length <= 24000
    )
      previous.text += run.text;
    else {
      let start = 0;
      while (start < run.text.length) {
        let end = Math.min(run.text.length, start + 24000);
        // Do not cut a UTF-16 surrogate pair at the model's run length limit.
        if (end < run.text.length && /[\uDC00-\uDFFF]/.test(run.text[end]))
          end--;
        result.push({ ...run, text: run.text.slice(start, end) });
        start = end;
      }
    }
  }
  return result;
}

export function insertRuns(runs, start, end, inserted) {
  return compact([
    ...sliceRuns(runs, 0, start),
    ...inserted,
    ...sliceRuns(runs, end, runText(runs).length),
  ]);
}

export function replaceRuns(runs, start, end, input, breakType = "paragraph") {
  if (start === end && !input) return runs;
  const total = runText(runs).length;
  const before = sliceRuns(runs, 0, start);
  const after = sliceRuns(runs, end, total);
  const style =
    sliceRuns(runs, start, end).find((r) => !r.break) ??
    before.at(-1) ??
    after[0] ??
    {};
  const marks = {
    ...(style.accent && { accent: true }),
    ...(style.bold && { bold: true }),
    ...(style.italic && { italic: true }),
    ...(style.href && { href: style.href }),
  };
  const inserted = input
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line, i) => [
      ...(i ? [{ break: breakType }] : []),
      ...(line ? [{ ...marks, text: line }] : []),
    ]);
  return compact([...before, ...inserted, ...after]);
}

export function formatRuns(runs, start, end, key, value) {
  if (start >= end) return runs;
  const total = runText(runs).length;
  const chosen = sliceRuns(runs, start, end);
  if (!chosen.some((r) => !r.break)) return runs;
  if (key === "href") value = value ? safeLink(value) : null;
  else if (["bold", "italic", "accent"].includes(key))
    value = !chosen.every((r) => r.break || r[key]);
  else throw new TypeError("Diese Formatierung wird nicht unterstützt.");
  const marked = chosen.map((run) => {
    if (run.break) return run;
    const out = { ...run };
    if (value) out[key] = value;
    else delete out[key];
    return out;
  });
  return compact([
    ...sliceRuns(runs, 0, start),
    ...marked,
    ...sliceRuns(runs, end, total),
  ]);
}

// A selection captured before native text input disambiguates equal adjacent
// characters with different marks. Diffing is reserved for IME and native undo.
export function replaceChangedText(runs, nextText, selection) {
  const previous = runText(runs);
  if (previous === nextText) return runs;
  if (selection) {
    let { start, end, type } = selection;
    const lost = previous.length - nextText.length;
    if (start === end && lost > 0) {
      if (type?.endsWith("Backward")) start = Math.max(0, start - lost);
      else if (type?.endsWith("Forward"))
        end = Math.min(previous.length, end + lost);
    }
    const prefix = previous.slice(0, start),
      suffix = previous.slice(end);
    if (
      nextText.length >= prefix.length + suffix.length &&
      nextText.startsWith(prefix) &&
      nextText.endsWith(suffix)
    ) {
      return replaceRuns(
        runs,
        start,
        end,
        nextText.slice(start, nextText.length - suffix.length),
      );
    }
  }
  let start = 0,
    a = previous.length,
    b = nextText.length;
  while (start < a && start < b && previous[start] === nextText[start]) start++;
  while (a > start && b > start && previous[a - 1] === nextText[b - 1]) {
    a--;
    b--;
  }
  return replaceRuns(runs, start, a, nextText.slice(start, b));
}
