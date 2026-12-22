import { element, contents, heading, previewBlock } from "./editor-live-blocks.mjs";
import { printPalette, defaultAccent } from "./dossier-design.mjs";
import { sheetAngleMm } from "./dossier-cover.mjs";

// Four CSS pixels per mm. Each CSS column is the 138 × 248 mm type area.
// The 72 mm column gap leaves room for the two outside page margins.
const width = 840, height = 1188, top = 128;
export function bindLivePreview({root, changed, manual, edit}) {
  const find = selector => root.querySelector(selector);
  const paper = find(".live-paper"), stage = find(".live-stage"), page = find(".live-page");
  const flow = find(".live-columns"), numbers = find("#live-pages"), zoom = find("#live-zoom");
  const prev = find("#live-prev"), next = find("#live-next"), folio = find(".live-folio");
  const cue = find(".live-cue");
  find(".live-angle").style.clipPath = "polygon(" + sheetAngleMm.map(([x,y]) => x*4+"px "+y*4+"px").join(",") + ")";
  let nodes = new Map(), positions = new Map(), project, cover, current = 1, total = 1;
  let frame = 0, scale = 1, destination, media, title, faces = [];
  const urls = new Map();
  function image(item, alt = item.alt) {
    const img = new Image();
    const blob = media.get(item.asset);
    img.alt = alt || "";
    if (!blob) return img;
    if (!urls.has(blob)) urls.set(blob,URL.createObjectURL(blob));
    img.decoding = "async";
    img.onload = schedule;
    img.src = urls.get(blob);
    if (item.focus) img.style.objectPosition = item.focus.x*100+"% "+item.focus.y*100+"%";
    return img;
  }
  function display(n, reset = false) {
    const before = current;
    current = Math.max(1,Math.min(total,n));
    page.dataset.page = String(current);
    page.classList.toggle("is-cover",!!cover && current === 1);
    flow.style.transform = "translateX(" + (1 + Number(!!cover) - current) * width + "px)";
    numbers.value = String(current);
    prev.disabled = current === 1;
    next.disabled = current === total;
    folio.textContent = project.settings.print.pageNumbers ? current : "";
    if (reset || before !== current) { paper.scrollTop = paper.scrollLeft = 0; cue.hidden = true; }
  }
  function measure() {
    frame = 0;
    if (!project || !paper.clientWidth || root.hidden) return;
    scale = zoom.value === "fit" ? Math.max(.05,Math.min((paper.clientWidth-12)/width,(paper.clientHeight-12)/height))
      : Number(zoom.value) * 96/101.6;
    stage.style.width = width*scale+"px";
    stage.style.height = height*scale+"px";
    page.style.transform = "scale("+scale+")";
    const entries = [...nodes.values()];
    const last = entries.at(-1)?.node;
    const contact = last?.classList.contains("live-contact") && last.hasChildNodes() ? last : null;
    if (contact) contact.style.transform = "";
    const origin = flow.getBoundingClientRect();
    const first = 1 + Number(!!cover);
    const position = rect => ({
      page:first + Math.floor(((rect.left-origin.left)/scale + 144)/width),
      y:top + (rect.top-origin.top)/scale,
    });
    positions = new Map();
    if (cover) positions.set(cover.id,{page:1,y:0});
    total = cover ? 1 : 0;
    if (title) total = first;
    let moveContact = 0;
    for (const {node} of entries) {
      const rects = node.getClientRects();
      if (!rects.length) continue;
      const start = position(rects[0]);
      total = Math.max(total,position(rects[rects.length-1]).page);
      if (node === contact && rects.length === 1 && rects[0].height/scale < 496) {
        moveContact = Math.max(0, height - 104 - start.y - rects[0].height/scale);
        start.y += moveContact;
      }
      positions.set(node.dataset.liveId, start);
    }
    if (moveContact) contact.style.transform = "translateY("+moveContact+"px)";
    total = Math.max(1,total);
    for (const number of flow.querySelectorAll(".live-page-no")) {
      const value = String(positions.get(number.parentElement.dataset.link)?.page ?? "");
      if (number.textContent !== value) number.textContent = value;
    }
    if (numbers.options.length !== total) {
      const list = document.createDocumentFragment();
      for (let i=1;i<=total;i++) list.append(new Option("Seite "+i+" von "+total, String(i)));
      numbers.replaceChildren(list);
    }
    let target = positions.get(destination?.id);
    if (target && destination.value && Number.isInteger(destination.cursor)) {
      const spans = nodes.get(destination.id)?.node.querySelectorAll("[data-offset]") || [];
      for (const span of spans) {
        const text = span.firstChild;
        const at = destination.cursor - Number(span.dataset.offset);
        if (text?.nodeType !== Node.TEXT_NODE || at < 0 || at > text.length) continue;
        const range = document.createRange();
        range.setStart(text, Math.min(at,text.length-1));
        range.setEnd(text,Math.min(at+1,text.length));
        const rect = range.getClientRects()[0];
        if (rect) target = position(rect);
        break;
      }
    }
    display(target?.page || current);
    cue.hidden = !target || !destination.highlight || current < first;
    if (target && current >= first) {
      cue.style.top = target.y+"px";
      const y = target.y*scale;
      if (y < paper.scrollTop || y+24 > paper.scrollTop+paper.clientHeight)
        paper.scrollTop = y-paper.clientHeight/3;
    }
    changed();
  }
  function schedule() {
    if (!frame && project && !root.hidden) frame = requestAnimationFrame(measure);
  }
  function jump(target, highlight = false) {
    destination = target && {...target,highlight};
    schedule();
  }
  function go(n) {
    manual();
    destination = null;
    display(n,true);
    schedule();
  }
  prev.onclick = () => go(current-1);
  next.onclick = () => go(current+1);
  numbers.onchange = () => go(Number(numbers.value));
  zoom.onchange = () => go(current);
  page.onclick = event => {
    const link = event.target.closest("[data-link]");
    if (link) { manual(); jump({id:link.dataset.link}); return; }
    const id = page.classList.contains("is-cover") ? cover.id : event.target.closest("[data-live-id]")?.dataset.liveId;
    if (id) edit(id);
  };
  new ResizeObserver(schedule).observe(paper);
  document.fonts.addEventListener("loadingdone",schedule);
  function update(model, assets) {
    const opening = project?.id !== model?.id;
    if (opening) { current = 1; destination = null; positions.clear(); nodes.clear(); flow.replaceChildren(); title = null; }
    project = model;
    media = assets;
    const used = new Set();
    for (const b of model?.blocks ?? []) {
      if (b.image) used.add(media.get(b.image.asset));
      for (const item of b.photos ?? b.logos ?? []) used.add(media.get(item.asset));
    }
    for (const [blob,url] of urls) if (!used.has(blob)) {
      URL.revokeObjectURL(url);
      urls.delete(blob);
    }
    if (!model) return;
    const {blocks, settings:{print}} = model;
    cover = blocks[0]?.type === "cover" ? blocks[0] : null;
    const {palette} = printPalette(print.accent);
    for (const [key,colour] of Object.entries(palette)) page.style.setProperty("--doc-"+key,colour);
    page.classList.toggle("reference", palette.accent === defaultAccent);
    flow.style.hyphens = model.settings.hyphenation.enabled ? "auto" : "manual";
    const name = !cover && model.title.trim();
    if (title?.textContent !== name) {
      title?.remove();
      title = name ? heading(name,1) : null;
      if (title) flow.prepend(title);
    }
    const toc = blocks.some(b => b.type === "contents") ? contents(blocks) : [];
    const updated = new Map();
    let previous = title, portraits = 0;
    for (const b of blocks) {
      if (b === cover) continue;
      const right = b.type === "portrait" && !!b.image && ++portraits % 2 === 0;
      const key = JSON.stringify([b,right,print.showCredits,b.type === "contents" && toc]);
      let item = nodes.get(b.id);
      if (item?.key !== key) {
        const node = previewBlock(b, {toc,showCredits:print.showCredits,right,image});
        item?.node.replaceWith(node);
        item = {key,node};
      }
      const expected = previous ? previous.nextSibling : flow.firstChild;
      if (item.node !== expected) flow.insertBefore(item.node,expected);
      previous = item.node;
      updated.set(b.id,item);
    }
    for (const [id,item] of nodes) if (!updated.has(id)) item.node.remove();
    nodes = updated;
    schedule();
  }
  function setFonts(fonts) {
    for (const face of faces) document.fonts.delete(face);
    faces = [];
    for (const role of ["heading","body"]) {
      const name = "Dossier-"+role;
      const buffers = fonts?.[role]?.faces || [];
      for (const bytes of buffers) {
        const face = new FontFace(name, bytes);
        faces.push(face);
        document.fonts.add(face);
        face.load().then(schedule, schedule);
      }
      page.style.setProperty("--doc-"+role,buffers.length ? name : fonts ? (role === "heading" ? "sans-serif" : "serif") : '"Studio UI"');
    }
  }
  return {update, jump, schedule, setFonts, getPosition:id=>positions.get(id),
    clearHighlight() { destination = null; cue.hidden = true; },
    get page() { return current; }};
}
