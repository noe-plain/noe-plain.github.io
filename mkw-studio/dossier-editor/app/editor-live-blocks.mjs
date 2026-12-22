import { contactOffice } from "./dossier-model.mjs";
import { printableBudget } from "./dossier-budget.mjs";
import { runText } from "./dossier-rich.mjs";
import { ratios } from "./dossier-media.mjs";

// Plain text nodes throughout, including imported Office content.
export function element(name = "", text) {
  const node = document.createElement("div");
  node.className = name;
  if (text != null) node.textContent = text;
  return node;
}
const defaults = { summary:"Kurzbeschrieb", project:"Projekt", request:"Anliegen",
  partners:"Partner", budget:"Budget", contact:"Ihr Kontakt" };
function label(b) {
  if (b.type === "heading") return runText(b.runs).trim();
  if (!b.title?.trim() && !b.runs?.length && !b.logos?.length && !b.rows?.length && !b.finance) return "";
  return b.title?.trim() || defaults[b.type] || "";
}
function rich(runs) {
  const body = element("live-copy");
  let offset = 0;
  for (const r of runs) {
    const part = document.createElement("span");
    part.dataset.offset = offset;
    if (r.break) {
      part.append(document.createElement("br"));
      if (r.break === "paragraph") part.className = "live-break";
      offset++;
    } else {
      part.textContent = r.text;
      offset += r.text.length;
      if (r.italic) part.classList.add("live-italic");
      if (r.bold) part.style.fontWeight = "700";
      if (r.accent) part.style.color = "var(--doc-accent)";
      if (r.href) part.style.textDecoration = "underline";
    }
    body.append(part);
  }
  return body;
}
export function heading(text, level = 2) {
  const h = element("live-h level-" + level);
  const band = document.createElement("span");
  band.append(text);
  h.append(band);
  return h;
}
function table(columns, rows, header = true, money = false) {
  const keys = !header && columns.length === 2;
  const root = element("live-table" + (keys ? " keys" : ""));
  for (const cells of header ? [columns,...rows] : rows) {
    const row = element("live-row" + (cells === columns ? " live-labels" : ""));
    row.style.gridTemplateColumns = keys ? "1fr 1.7fr" : money && columns.length === 2
      ? "1fr 132px" : "repeat(" + columns.length + ", minmax(0,1fr))";
    for (const text of cells) row.append(element("live-cell", text));
    root.append(row);
  }
  return root;
}
export function contents(blocks) {
  return blocks.flatMap(b => {
    if (!(b.type in defaults || ["heading","table"].includes(b.type))) return [];
    const title = label(b);
    return title ? [{title, id:b.id, level:b.level || 2}] : [];
  });
}
export function previewBlock(b, {toc, showCredits, right, image}) {
  const node = element("live-block live-" + b.type);
  node.dataset.liveId = b.id;
  if (b.flow?.keepTogether) node.style.breakInside = "avoid";
  if (b.flow?.keepWithNext ?? b.type === "heading") node.style.breakAfter = "avoid";
  const title = label(b);
  function caption() {
    if (b.caption) node.append(element("live-caption", b.caption));
    if (showCredits && b.credit) node.append(element("live-credit", b.credit));
  }
  if (b.type === "pageBreak") {
    if (b.mode === "hard") node.classList.add("hard");
  } else if (b.type === "heading") {
    if (title) node.append(heading(rich(b.runs), b.level));
  } else if (b.type === "contents") {
    node.append(element("live-contents-title", title || "Inhaltsverzeichnis"));
    for (const item of toc) {
      if (item.level > b.depth) continue;
      const row = element("live-entry", item.title);
      row.dataset.link = item.id;
      row.style.paddingLeft = (item.level - 1) * 16 + "px";
      if (b.numbers) row.append(element("live-page-no"));
      node.append(row);
    }
  } else if (b.type === "gallery" || b.type === "partners") {
    const gallery = b.type === "gallery";
    if (!gallery && title) node.append(heading(title));
    if (b.runs?.length) node.append(rich(b.runs));
    const group = gallery ? b.photos : b.logos;
    if (group?.length) {
      const grid = element(gallery ? "live-photos" : "live-logos");
      grid.style.gridTemplateColumns = "repeat(" + (gallery ? b.galleryColumns : 3) + ",1fr)";
      for (const item of group) grid.append(image(item));
      node.append(grid);
      if (gallery) caption();
    }
  } else if (b.type === "portrait") {
    const copy = element();
    const name = [b.name,b.role].filter(Boolean).join(" – ");
    if (name) copy.append(element("live-name", name));
    if (b.runs.length) copy.append(rich(b.runs));
    if (b.image) {
      const picture = element("live-face");
      picture.append(image(b.image, b.alt));
      if (showCredits && b.credit) picture.append(element("live-credit", b.credit));
      node.append(picture);
      if (copy.childNodes.length) node.classList.add(right ? "face-right" : "face-left");
    } else if (showCredits && b.credit) copy.append(element("live-credit", b.credit));
    if (copy.childNodes.length) node.append(copy);
  } else if (b.type === "contact" && title) {
    node.append(heading(title));
    const contact = element("live-address");
    const office = element("", contactOffice.lines.join("\n"));
    office.append(element("live-site", contactOffice.site));
    contact.append(office,rich(b.runs));
    node.append(contact);
  } else if (b.items) {
    let n = 0;
    for (const item of b.items) {
      if (!runText(item).trim()) continue;
      const entry = element("live-list");
      entry.append(element("",b.type === "numbers" ? ++n + "." : "•"),rich(item));
      node.append(entry);
    }
  } else if (b.finance) {
    let budget;
    try { budget = printableBudget(b.finance); }
    catch (error) {
      node.append(heading(title),element("live-caption",error.message));
      return node;
    }
    if (budget) {
      node.append(heading(title));
      for (const [name, key] of [["Einnahmen","income"],["Ausgaben","expenses"]]) {
        node.append(heading(name,3));
        if (budget[key].length) node.append(table(budget.headers,budget[key],true,true));
        node.append(element("live-total", "Total " + name + ": " + budget[key+"Total"]));
      }
      node.append(element("live-name","Finanzierungsbedarf: " + budget.financialNeed));
      if (budget.requested) node.append(element("", "Beantragter Förderbetrag: " + budget.requested));
    }
  } else if (b.rows) {
    if (b.rows.length) {
      if (title) node.append(heading(title));
      node.append(table(b.columns,b.rows,b.showHeader,b.type === "budget"));
    }
  } else {
    if (title) node.append(heading(title));
    if (b.runs?.length) node.append(rich(b.runs));
    if (b.attribution && b.runs?.length) node.append(element("live-caption",b.attribution));
    if (b.image) {
      const img = image(b.image,b.alt);
      const ratio = ratios[b.image.format];
      if (ratio) {
        img.style.aspectRatio = String(ratio);
        img.style.width = Math.min(512,352*ratio)+"px";
      }
      node.append(img);
    }
    caption();
  }
  return node;
}
