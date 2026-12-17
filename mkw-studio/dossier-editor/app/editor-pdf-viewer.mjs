// Render the PDF that is downloaded, not a second HTML/Typesetting preview.
const assets = new URL("./pdf-engine/runtime/viewer/", import.meta.url);
const moduleUrl = new URL("pdf.mjs", assets).href;
let library;
function pdfLibrary() {
  // A failed network load must not force a page reload to retry the preview.
  return (library ??= import(moduleUrl)
    .then((pdf) => {
      pdf.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.mjs", assets).href;
      return pdf;
    })
    .catch((error) => {
      library = undefined;
      throw error;
    }));
}

// Compare the authored text with the rendered PDF, ignoring line breaks,
// ligatures and visible/discretionary hyphens without changing typesetting.
export const comparableText = (text) => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function scanTextPage(stream, authored, offset, caret) {
  const remaining = authored.slice(offset);
  if (!remaining || !stream) return { count: 0 };
  let start = -1;
  for (const width of [...new Set([Math.min(24, remaining.length), 12, 6, 3])]) {
    if (width > remaining.length) continue;
    const needle = remaining.slice(0, width);
    start = stream.indexOf(needle);
    if (start >= 0) break;
  }
  if (start < 0) {
    // A word can break across the page boundary after only one or two letters.
    // Accept this short fragment only as a suffix, not as an arbitrary match.
    for (let n = Math.min(2, remaining.length, stream.length); n > 0; n--) {
      if (stream.endsWith(remaining.slice(0, n))) {
        start = stream.length - n;
        break;
      }
    }
  }
  if (start < 0) return { count: 0 };
  let count = 0;
  while (count < remaining.length && stream[start + count] === remaining[count]) count++;
  return { count, start, index: caret >= offset && caret < offset + count ? start + caret - offset : undefined };
}

// Map a clicked printed line back to an authored UTF-16 caret position.
export function authoredOffset(value, index) {
  let count = 0, offset = 0;
  for (const character of value) {
    const length = comparableText(character).length;
    if (length && count + length > index) return offset;
    count += length;
    offset += character.length;
  }
  return offset;
}
export function printedLines(chunks, start, count, base) {
  const result = [];
  const end = start + count;
  let offset = 0;
  for (const part of chunks) {
    const next = offset + part.text.length;
    if (next > start && offset < end && part.text.length) {
      const from = Math.max(start - offset, 0);
      const to = Math.min(end - offset, part.text.length);
      const rawStart = from ? authoredOffset(part.raw, from) : 0;
      const rawEnd = to === part.text.length ? part.raw.length : authoredOffset(part.raw, to);
      const previous = result.at(-1);
      const raw = part.raw.slice(rawStart, rawEnd).replaceAll("\u00ad", "");
      if (previous && Math.abs(previous.y - part.y) <= 2) previous.text += raw;
      else result.push({ text: raw, offset: base + offset + from - start, y: part.y });
    } else if (!part.text.length && start <= offset && offset <= end) {
      const previous = result.at(-1);
      if (previous && Math.abs(previous.y - part.y) <= 2)
        previous.text += part.raw.replaceAll("\u00ad", "");
    }
    offset = next;
  }
  return result;
}
export function bindPdfViewer({
  root, surface, canvas, previous, next, pages, zoom, status,
  onManualNavigation = () => {},
}) {
  let loading, pending, documentPdf, painting, page = 1;
  let generation = 0, drawing = 0, resizeFrame = 0;
  let textPages = new Map(), paintedScale, mark;
  const highlight = document.createElement("span");
  highlight.className = "pdf-highlight";
  highlight.setAttribute("aria-hidden", "true");
  Object.assign(highlight.style, {
    position: "absolute", pointerEvents: "none", borderRadius: "2px",
    background: "rgba(46, 113, 157, .14)", borderBlockEnd: "1px solid rgba(35, 88, 134, .42)",
  });
  highlight.hidden = true;
  surface.style.position = "relative";
  surface.append(highlight);
  function paintHighlight() {
    const line = mark?.line;
    highlight.hidden = !line || !paintedScale || String(mark?.page) !== canvas.dataset.page;
    if (highlight.hidden) return;
    const { x, y, width, height } = line;
    Object.assign(highlight.style, {
      left: canvas.offsetLeft + x * paintedScale + "px",
      top: canvas.offsetTop + (y - height) * paintedScale + "px",
      width: width * paintedScale + "px",
      height: (height + 2) * paintedScale + "px",
    });
  }
  function clearHighlight() {
    mark = null;
    highlight.hidden = true;
  }
  const cancelDrawing = () => {
    drawing++;
    painting?.cancel();
    painting = undefined;
  };
  function destroy(task) {
    if (task) void task.destroy().catch(() => {});
  }
  function clear() {
    generation++;
    clearHighlight();
    textPages = new Map();
    paintedScale = undefined;
    cancelDrawing();
    destroy(pending);
    destroy(loading);
    pending = loading = documentPdf = undefined;
    root.hidden = true;
    status.textContent = "";
    pages.replaceChildren();
    canvas.width = canvas.height = 1;
    delete canvas.dataset.page;
    page = 1;
    zoom.value = "fit";
  }
  function nav() {
    previous.disabled = page <= 1;
    next.disabled = page >= documentPdf.numPages;
    pages.value = String(page);
  }
  async function draw(targetY) {
    if (!documentPdf || root.hidden) return;
    cancelDrawing();
    const rev = drawing, doc = documentPdf, number = page;
    try {
      const rendered = await doc.getPage(number);
      if (rev !== drawing) return;
      const natural = rendered.getViewport({ scale: 1 });
      const scale =
        zoom.value === "fit"
          ? Math.max(0.1, Math.min(
              (surface.clientWidth - 12) / natural.width,
              (surface.clientHeight - 12) / natural.height,
              1.25,
            ))
          : Number(zoom.value) * (96 / 72);
      const viewport = rendered.getViewport({ scale });
      const pixelRatio = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(6000000 / (viewport.width * viewport.height)),
      );
      // Swap only completed pixels. No flashing blank page during fast edits.
      const staging = document.createElement("canvas");
      staging.width = Math.max(1, Math.ceil(viewport.width * pixelRatio));
      staging.height = Math.max(1, Math.ceil(viewport.height * pixelRatio));
      painting = rendered.render({
        canvas: staging,
        viewport,
        transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
        background: "#fff",
      });
      await painting.promise;
      if (rev !== drawing) return;
      painting = undefined;
      canvas.width = staging.width;
      canvas.height = staging.height;
      canvas.style.width = viewport.width + "px";
      canvas.style.height = viewport.height + "px";
      canvas.getContext("2d").drawImage(staging, 0, 0);
      canvas.dataset.page = String(number);
      paintedScale = scale;
      paintHighlight();
      if (Number.isFinite(targetY))
        surface.scrollTo(0, Math.max(0, targetY * scale - 12));
      canvas.setAttribute("aria-label", `Seite ${number} von ${doc.numPages}`);
      status.textContent = "";
    } catch {
      if (rev === drawing) {
        status.textContent = "Diese Seite konnte nicht angezeigt werden. Öffne das PDF im PDF-Reader.";
      }
    }
  }
  async function show(blob) {
    const rev = ++generation;
    destroy(pending);
    pending = undefined;
    status.textContent = "PDF-Vorschau wird geladen …";
    let candidate;
    try {
      const [pdfjs, data] = await Promise.all([pdfLibrary(), blob.arrayBuffer()]);
      if (rev !== generation) return;
      // Only our generated PDF; no actions, documents or external fonts execute.
      // A4 dossiers currently embed all fonts used and use PNG/JPEG pictures.
      candidate = pending = pdfjs.getDocument({
        data: new Uint8Array(data),
        useWasm: false,
        useSystemFonts: false,
        stopAtErrors: true,
      });
      const doc = await candidate.promise;
      if (rev !== generation) return;
      cancelDrawing();
      destroy(loading);
      loading = candidate;
      pending = undefined;
      documentPdf = doc;
      textPages = new Map();
      paintedScale = undefined;
      page = Math.min(page, doc.numPages);
      const list = document.createDocumentFragment();
      for (let number = 1; number <= doc.numPages; number++)
        list.append(new Option(`Seite ${number} von ${doc.numPages}`, String(number)));
      pages.replaceChildren(list);
      nav();
      root.hidden = false;
      await draw();
    } catch {
      destroy(candidate);
      if (rev === generation) {
        pending = undefined;
        root.hidden = true;
        status.textContent = "Die Vorschau ist nicht verfügbar. Das PDF kann trotzdem geöffnet oder heruntergeladen werden.";
      }
    }
  }
  function go(number) {
    if (!documentPdf || number < 1 || number > documentPdf.numPages || page === number)
      return;
    onManualNavigation();
    page = number;
    nav();
    surface.scrollTo(0, 0);
    void draw();
  }
  previous.addEventListener("click", () => go(page - 1));
  next.addEventListener("click", () => go(page + 1));
  pages.addEventListener("change", () => go(Number(pages.value)));
  zoom.addEventListener("change", () => {
    onManualNavigation();
    surface.scrollTo(0, 0);
    void draw();
  });
  new ResizeObserver(() => {
    if (root.hidden || zoom.value !== "fit") return;
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => void draw());
  }).observe(surface);
  function jump(position, { focus = true, highlight: markLine = false } = {}) {
    if (!documentPdf || root.hidden) return false;
    const number = position?.page;
    if (!Number.isInteger(number) || number < 1 || number > documentPdf.numPages)
      return false;
    mark = markLine && position.line ? position : null;
    const same = page === number && canvas.dataset.page === String(number) && paintedScale;
    page = number;
    nav();
    if (focus) surface.focus();
    paintHighlight();
    if (same && Number.isFinite(position.y))
      surface.scrollTo(0, Math.max(0, position.y * paintedScale - 12));
    else void draw(position.y);
    return true;
  }
  async function findTextPosition({ from, until, value, cursor, active, onLines }) {
    const doc = documentPdf;
    if (!doc || !active() || !from) return null;
    const source = comparableText(value);
    if (!source) return from;
    const caret = Math.min(source.length - 1, comparableText(value.slice(0, cursor)).length);
    const cache = textPages;
    const last = Math.min(doc.numPages, until?.page ?? doc.numPages);
    let offset = 0, closest;
    for (let number = from.page; number <= last; number++) {
      if (!active() || documentPdf !== doc) return null;
      if (!cache.has(number)) {
        const task = doc.getPage(number).then(async (page) => {
          const height = page.getViewport({ scale: 1 }).height;
          const result = await page.getTextContent();
          return { height, items: result.items.filter((item) => typeof item.str === "string").map((item) => ({
            raw: item.str,
            text: comparableText(item.str),
            y: height - item.transform[5],
            x: item.transform[4],
            width: item.width,
            height: item.height,
          })) };
        });
        cache.set(number, task);
        if (cache.size > 28) cache.delete(cache.keys().next().value);
      }
      let data;
      try { data = await cache.get(number); }
      catch { return closest ?? from; }
      if (!active() || documentPdf !== doc) return null;
      const top = number === from.page ? from.y - 6 : 70;
      const bottom = number === until?.page ? until.y + 3 : data.height - 31;
      const lines = data.items.filter(({ y }) => y >= top && y <= bottom);
      const stream = lines.map(({ text }) => text).join("");
      const match = scanTextPage(stream, source, offset, caret);
      if (!match.count) {
        if (number !== from.page) return closest ?? from;
        continue;
      }
      const index = match.index ?? match.start + match.count - 1;
      let i = 0;
      for (const line of lines) {
        i += line.text.length;
        if (i > index) {
          const sameLine = lines.filter((part) => Math.abs(part.y - line.y) <= 2 && part.width > 0);
          const x = Math.min(...sameLine.map((part) => part.x));
          const right = Math.max(...sameLine.map((part) => part.x + part.width));
          const height = Math.max(...sameLine.map((part) => part.height));
          closest = { page: number, y: line.y };
          if (match.index !== undefined && Number.isFinite(x) && right > x && height > 0)
            closest.line = { x, y: line.y, width: right - x, height };
          break;
        }
      }
      if (match.index !== undefined) {
        if (onLines) onLines(number, printedLines(lines, match.start, match.count, offset), caret);
        return closest;
      }
      if (onLines && number === last) onLines(number, printedLines(lines, match.start, match.count, offset), caret);
      offset += match.count;
    }
    return closest ?? from;
  }
  return { show, clear, jump, findTextPosition, clearHighlight };
}
