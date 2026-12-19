import { coverLayout } from "./dossier-cover.mjs";

// A temporary title page only. PDF.js owns all pagination and final pixels.
// Use PDF points here, with the same text measures as layout.typ.
const pt = 72 / 25.4, W = 210 * pt, H = 297 * pt;
const ink = tone => tone === "white" ? "#fff" : "#231f20";

function drawCopy(ctx, front, title, inks, print) {
  const photo = Boolean(inks);
  const frame = coverLayout.title;
  const x = photo ? frame.x * W : 36 * pt;
  const width = photo ? frame.w * W : 138 * pt;
  const top = photo ? frame.y * H : 32 * pt;
  ctx.fillStyle = photo ? ink(inks.title) : "#1c2820";
  const text = photo ? title.toUpperCase() : title || "Ohne Titel";
  const font = (size, bold) => { ctx.font = (bold ? "700 " : "400 ") + size + 'px "Studio UI", sans-serif'; };
  function lines(str) {
    return str.split("\n").flatMap(paragraph => {
      const out = [];
      let line = "";
      for (const word of paragraph.split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (line && ctx.measureText(next).width > width) { out.push(line); line = word; }
        else line = next;
      }
      return [...out, line];
    });
  }
  const max = title.length <= 31 ? 64 : title.length <= 64 ? 53 : 46;
  const sizes = photo ? [max, 49, 44, 39, 34, 29, 24, 20, 16, 12, 9].filter(s => s <= max) : [35];
  for (const size of sizes) {
    font(size, true);
    const heading = text ? lines(text) : [];
    if (size > 9 && photo && heading.some(line => ctx.measureText(line).width > width)) continue;
    let y = top + (heading.length ? heading.length - .18 : 0) * size;
    const rule = y + 12;
    if (!photo) y = rule + 6;
    const other = [];
    for (const [value, base, gap] of [[front.subtitle,22,14],[front.recipient,14,5],[front.date,12,5]]) {
      if (!value?.trim()) continue;
      const s = Math.min(size * .6, base);
      font(s, false);
      y += photo ? gap : gap + 5;
      for (const line of lines(value.trim())) {
        other.push({line, size:s, y:y + s * .72});
        y += s * 1.12;
      }
    }
    if (photo && size > 9 && y - top > frame.h * H) continue;
    font(size, true);
    heading.forEach((line,i) => ctx.fillText(line, x, top + (i + .82) * size, width));
    if (!photo) {
      ctx.fillStyle = print.accent;
      ctx.fillRect(x, rule, 24 * pt, 1.4);
      ctx.fillStyle = "#1c2820";
    }
    for (const part of other) {
      font(part.size, false);
      if (!photo && part.size === 12) ctx.fillStyle = print.accent;
      ctx.fillText(part.line, x, part.y, width);
    }
    break;
  }
  if (photo) {
    const credit = [front.caption, print.showCredits ? front.credit : ""].filter(Boolean).join(" – ");
    const box = coverLayout.credit;
    font(12, true);
    ctx.fillStyle = ink(inks.credit);
    ctx.fillText(credit, box.x * W, box.y * H + 9, box.w * W);
  } else {
    font(8, false);
    ctx.fillStyle = "#4a5e50";
    ctx.textAlign = "right";
    ctx.fillText("Musikkollegium Winterthur", W - x, H - 8 * pt);
    ctx.textAlign = "left";
  }
}

export function bindFirstView(container, coverRaster, profile) {
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  let generation = 0, current, cached, frame;
  const logo = new Image();
  logo.onload = schedule;
  function clear() {
    generation++;
    current = cached = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    container.hidden = true;
    canvas.width = 1;
  }
  function schedule() {
    if (current && !frame) frame = requestAnimationFrame(paint);
  }
  function paint() {
    frame = 0;
    if (!current) return;
    const { project, front, photo } = current;
    const field = key => document.getElementById(front.id + "-" + key)?.value ?? front[key];
    const values = { ...front };
    for (const key of ["subtitle","recipient","date","caption","credit"]) values[key] = field(key);
    const title = field("title")?.trim() || document.getElementById("title").value.trim();
    if (canvas.width !== 1190) { canvas.width = 1190; canvas.height = Math.round(1190 * H / W); }
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,W,H);
    if (photo) {
      ctx.drawImage(photo.image,0,0,W,H);
      const box = coverLayout.logo;
      const url = new URL("./pdf-engine/runtime/brand-" + (photo.inks.logo === "white" ? "negative" : "positive") + ".svg", import.meta.url).href;
      if (logo.src !== url) logo.src = url;
      else if (logo.complete && logo.naturalWidth) ctx.drawImage(logo,box.x*W,box.y*H,box.w*W,box.h*H);
    }
    drawCopy(ctx,values,title,photo?.inks,project.settings.print);
    canvas.setAttribute("aria-label","Vorläufige Titelseite – " + (title || "Ohne Titel"));
    container.hidden = false;
  }
  async function show(project, media) {
    const front = project?.blocks[0];
    if (front?.type !== "cover") return clear();
    const rev = ++generation;
    const placement = front.image;
    if (!placement) {
      cached = undefined;
      current = {project, front};
      schedule();
      return;
    }
    try {
      const raster = await coverRaster(media.get(placement.asset), placement, profile.value);
      if (rev !== generation) return;
      if (cached?.raster !== raster) {
        const image = new Image();
        const url = URL.createObjectURL(new Blob([raster.bytes],{type:"image/jpeg"}));
        image.src = url;
        try { await image.decode(); } finally { URL.revokeObjectURL(url); }
        if (rev !== generation) return;
        cached = { raster, image, inks:raster.coverInks };
      }
      current = {project,front,photo:cached};
      schedule();
    } catch { if (rev === generation) clear(); }
  }
  document.getElementById("editor-content").addEventListener("input", event => {
    if (current && (event.target.id === "title" || event.target.closest("[data-block-type=cover]"))) schedule();
  });
  document.fonts.addEventListener("loadingdone", schedule);
  return { show, clear };
}
