import { safeLink } from "./dossier-model.mjs";
import { runText } from "./dossier-rich.mjs";

const maxText = 24000, maxMarkup = 480000, maxNodes = 6000, maxDepth = 48;
const skip = new Set([
  "script", "style", "meta", "link", "iframe", "frame", "object", "embed", "svg", "math", "template",
  "img", "picture", "video", "audio", "source", "canvas", "noscript", "input", "select", "button",
  "textarea", "head", "title", "xml", "o:p", "base",
]);
const groups = new Set(["div", "section", "article", "main", "header", "footer", "center", "figure", "figcaption"]);
const phrase = new Set(["p", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6"]);
const invalid = () => new Error("Der kopierte Ausschnitt ist zu gross oder zu verschachtelt. Füge kleinere Abschnitte ein.");

export function plainClipboardBlocks(value) {
  const plain = value.replace(/\r\n?/g, "\n");
  if (plain.length > maxText) throw invalid();
  if (!plain) return [];
  const runs = plain.split("\n").flatMap((line, i) => [
    ...(i ? [{ break: "paragraph" }] : []),
    ...(line ? [{ text: line }] : []),
  ]);
  return [{ type: "paragraph", runs }];
}

function withoutEdgeSpaces(runs) {
  const copy = runs.slice();
  for (const side of [0, -1]) {
    while (copy.length) {
      const run = copy.at(side);
      if (run.break) break;
      const text = side === 0 ? run.text.replace(/^ +/, "") : run.text.replace(/ +$/, "");
      if (text) {
        copy[side === 0 ? 0 : copy.length - 1] = { ...run, text };
        break;
      }
      copy.splice(side, 1);
    }
  }
  return copy;
}

function contentKind(node) {
  if (node.nodeType === 3) return "#text";
  if (node.nodeType !== 1 || node.namespaceURI !== "http://www.w3.org/1999/xhtml") return "";
  const kind = node.localName;
  if (skip.has(kind) || kind.includes(":") || node.hasAttribute("hidden") ||
    node.getAttribute("aria-hidden") === "true" || node.style?.display === "none" ||
    node.style?.visibility === "hidden" || /mso-hide\s*:\s*all\b/i.test(node.getAttribute("style") ?? "")) return "";
  return kind;
}

function formatting(node, kind, parent) {
  if (kind === "#text") return parent;
  const style = node.style, out = { ...parent };
  if (kind === "b" || kind === "strong" || style?.fontWeight === "bold" ||
      Number.parseInt(style?.fontWeight, 10) >= 600) out.bold = true;
  if (kind === "i" || kind === "em" || /^(?:italic|oblique)\b/.test(style?.fontStyle ?? "")) out.italic = true;
  if (kind === "a") {
    delete out.href;
    try { out.href = safeLink(node.getAttribute("href")); }
    catch { /* Unsupported links remain plain text. */ }
  }
  return out;
}

export function readClipboard(transfer, doc = document) {
  const plain = transfer.getData("text/plain");
  const html = transfer.getData("text/html");
  if (!html || html.length > maxMarkup) {
    if (html.length > maxMarkup && !plain) throw invalid();
    return plainClipboardBlocks(plain);
  }
  try {
    const template = doc.createElement("template");
    // Detached template content belongs to an inert document. This fragment is
    // traversed strictly as data; none of its nodes ever enter the editor DOM.
    template.innerHTML = html;
    const blocks = [];
    let visited = 0, length = 0;
    function check(depth) {
      if (++visited > maxNodes || depth > maxDepth) throw invalid();
    }
    function append(runs, value, marks = {}) {
      if (value.break) {
        length++;
        runs.push(value);
      } else {
        let text = value.text.replace(/[\t\r\n\f ]+/g, " ");
        const last = runs.at(-1);
        if ((!last || last.break || last.text.endsWith(" ")) && text.startsWith(" "))
          text = text.slice(1);
        if (text) {
          length += text.length;
          if (last && !last.break && last.bold === marks.bold && last.italic === marks.italic && last.href === marks.href)
            last.text += text;
          else runs.push({ ...marks, text });
        }
      }
      if (length > maxText || runs.length > 1400) throw invalid();
    }
    function inline(node, depth, runs, inherited) {
      check(depth);
      const kind = contentKind(node);
      if (!kind) return;
      if (kind === "#text") return append(runs, { text: node.data }, inherited);
      if (kind === "br") return append(runs, { break: "soft" });
      const marks = formatting(node, kind, inherited);
      for (const child of node.childNodes) {
        const childKind = contentKind(child);
        if (runs.length && !runs.at(-1).break && (phrase.has(childKind) || childKind === "li"))
          append(runs, { break: "soft" });
        for (const separator of ["td", "th"]) {
          if (kind === "tr" && (childKind === separator) && runs.length && !runs.at(-1).break)
            append(runs, { text: " | " });
        }
        inline(child, depth + 1, runs, marks);
      }
    }
    function add(type, runs, extra = {}) {
      const trimmed = withoutEdgeSpaces(runs);
      if (trimmed.length) blocks.push({ type, runs: trimmed, ...extra });
      if (blocks.length > 150) throw invalid();
    }
    function visit(nodes, depth, inherited = {}) {
      let buffer = [];
      const flush = () => { add("paragraph", buffer); buffer = []; };
      for (const node of nodes) {
        check(depth);
        const kind = contentKind(node);
        if (!kind) continue;
        if (kind === "ul" || kind === "ol") {
          flush();
          const items = [];
          for (const item of node.children) {
            check(depth + 1);
            if (contentKind(item) !== "li") continue;
            const runs = [];
            inline(item, depth + 1, runs, inherited);
            const text = withoutEdgeSpaces(runs);
            if (text.length) items.push(text);
          }
          if (items.length) blocks.push({ type: kind === "ol" ? "numbers" : "bullets", items });
        } else if (groups.has(kind)) {
          flush();
          visit(node.childNodes, depth + 1, formatting(node, kind, inherited));
        } else if (phrase.has(kind) || kind === "table") {
          flush();
          if (kind === "table" && plain) throw new Error("Table paste requires text fallback");
          const runs = [];
          inline(node, depth, runs, inherited);
          const type = kind === "blockquote" ? "quote" : /^h[1-6]$/.test(kind) ? "heading" : "paragraph";
          add(type, runs, type === "heading" ? { level: Math.min(3, Number(kind[1])) } : {});
        } else inline(node, depth, buffer, inherited);
        if (blocks.length > 150) throw invalid();
      }
      flush();
    }
    visit(template.content.childNodes, 0);
    return blocks.length ? blocks : plainClipboardBlocks(plain);
  } catch (error) {
    if (plain) return plainClipboardBlocks(plain);
    throw error instanceof RangeError ? invalid() : error;
  }
}

export function clipboardRuns(blocks) {
  return blocks.flatMap((block, i) => [
    ...(i ? [{ break: "paragraph" }] : []),
    ...(block.items
      ? block.items.flatMap((item, j) => [
        ...(j ? [{ break: "soft" }] : []),
        { text: block.type === "numbers" ? j + 1 + ". " : "• " },
        ...item,
      ])
      : block.runs),
  ]);
}

export const clipboardText = (blocks) => runText(clipboardRuns(blocks));
