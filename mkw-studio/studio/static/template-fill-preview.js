"use strict";
const MKWTemplateFillPreview = (() => {
  function attach(host, chooseImage = () => {}) {
    host.innerHTML = `<div class="template-live-heading"><h3>Vorschau</h3><span id="templatePreviewCount" aria-live="polite"></span></div><div class="template-instagram"><div class="template-instagram-header"><img src="mkw-logo-bold-pos.svg" alt="Musikkollegium Winterthur"><span>Dein Beitrag</span></div><div class="template-artwork-track" role="group" tabindex="0" aria-label="Slide-Vorschau · nach links oder rechts wischen"></div><div class="template-preview-navigation"><button type="button" data-preview-step="-1" aria-label="Vorherige Slide in der Vorschau">${studioIcon("back")}</button><div class="template-preview-dots" role="group" aria-label="Slide auswählen"></div><button type="button" data-preview-step="1" aria-label="Nächste Slide in der Vorschau">${studioIcon("front")}</button></div></div><p class="template-preview-status" role="status"></p><small>Klicke auf ein Bild, um es einzusetzen oder zu ersetzen. Die farbigen Plätze gehören zu den gleichnamigen Bildfeldern. Diese kannst du auch mit der Tastatur bedienen.</small>`;
    const track = host.querySelector(".template-artwork-track"),
      dots = host.querySelector(".template-preview-dots"),
      status = host.querySelector(".template-preview-status");
    let template = null,
      readValues,
      slide = 0,
      revision = 0,
      rendered = new Map(),
      timer = null,
      painting = false,
      active = false,
      highlighted = null,
      pointerStart = null;
    track.addEventListener("pointerdown", (event) => {
      pointerStart =
        event.button === 0
          ? { x: event.clientX, y: event.clientY, scroll: track.scrollLeft }
          : null;
    });
    track.addEventListener("pointercancel", () => {
      pointerStart = null;
    });
    track.onclick = (event) => {
      const start = pointerStart;
      pointerStart = null;
      if (
        !start ||
        !active ||
        !template ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 ||
        Math.abs(track.scrollLeft - start.scroll) > 8
      )
        return;
      const img = track.children[slide]?.querySelector("img");
      if (event.target !== img || img.hidden || !img.naturalWidth) return;
      const r = img.getBoundingClientRect(),
        scale = Math.min(
          r.width / img.naturalWidth,
          r.height / img.naturalHeight,
        ),
        width = img.naturalWidth * scale,
        height = img.naturalHeight * scale,
        x = event.clientX - r.left - (r.width - width) / 2,
        y = event.clientY - r.top - (r.height - height) / 2;
      if (x < 0 || y < 0 || x > width || y > height) return;
      const frame = MKWCarouselPolicy.frame(template.carousel, slide),
        slot = MKWTemplatePreview.imageAt(template, {
          x: frame.x + (x / width) * frame.w,
          y: frame.y + (y / height) * frame.h,
        });
      if (slot) chooseImage(slot);
    };
    function highlight() {
      for (const mark of track.querySelectorAll(".template-location"))
        mark.remove();
      if (!highlighted || !template) return;
      const a = MKWCarouselPolicy.frame(template.carousel, slide),
        b = carouselObjectBounds(highlighted);
      if (!MKWCarouselPolicy.intersects(a, b)) return;
      const mark = document.createElement("div");
      mark.className = "template-location";
      mark.setAttribute("aria-hidden", "true");
      const x = Math.max(a.x, b.x),
        y = Math.max(a.y, b.y),
        right = Math.min(a.x + a.w, b.x + b.w),
        bottom = Math.min(a.y + a.h, b.y + b.h);
      Object.assign(mark.style, {
        left: (100 * (x - a.x)) / a.w + "%",
        top: (100 * (y - a.y)) / a.h + "%",
        width: (100 * (right - x)) / a.w + "%",
        height: (100 * (bottom - y)) / a.h + "%",
      });
      track.children[slide]?.append(mark);
    }
    function controls() {
      const frame = MKWCarouselPolicy.frame(template.carousel, slide);
      host.style.setProperty(
        "--template-preview-ratio",
        `${frame.w}/${frame.h}`,
      );
      highlight();
      host.querySelector("#templatePreviewCount").textContent =
        `${slide + 1} / ${template.carousel.n}`;
      host.querySelector('[data-preview-step="-1"]').disabled = slide === 0;
      host.querySelector('[data-preview-step="1"]').disabled =
        slide === template.carousel.n - 1;
      for (const b of dots.children)
        b.setAttribute(
          "aria-pressed",
          String(+b.dataset.previewSlide === slide),
        );
      const dot = dots.children[slide];
      if (dot && dots.clientWidth) {
        const left = dot.offsetLeft,
          right = left + dot.offsetWidth;
        if (left < dots.scrollLeft) dots.scrollLeft = left;
        else if (right > dots.scrollLeft + dots.clientWidth)
          dots.scrollLeft = right - dots.clientWidth;
      }
    }
    async function draw() {
      timer = null;
      if (painting || !active || !template || rendered.get(slide) === revision)
        return;
      painting = true;
      const item = template,
        index = slide,
        version = revision,
        current = () =>
          active &&
          template === item &&
          revision === version &&
          slide === index;
      status.textContent = "Vorschau wird aktualisiert …";
      const finishLoading = MKWUIControls.loading(status);
      try {
        const src = await MKWTemplatePreview.paint(
          item,
          readValues(),
          index,
          current,
        );
        if (src && current()) {
          const frame = track.children[index],
            img = frame.querySelector("img");
          img.src = src;
          img.hidden = false;
          frame.querySelector("span").hidden = true;
          rendered.set(index, version);
          status.textContent = "";
        }
      } catch (error) {
        if (current())
          status.textContent = "Vorschau nicht verfügbar: " + error.message;
      } finally {
        finishLoading();
        painting = false;
        if (
          active &&
          rendered.get(slide) !== revision &&
          !(template === item && slide === index && revision === version)
        )
          schedule();
      }
    }
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(draw, 140);
    }
    function jump(index) {
      if (!template) return;
      slide = Math.max(0, Math.min(template.carousel.n - 1, index));
      track.scrollTo({ left: slide * track.clientWidth, behavior: "auto" });
      controls();
      schedule();
    }
    track.onscroll = () => {
      if (!template || !track.clientWidth) return;
      const next = Math.max(
        0,
        Math.min(
          template.carousel.n - 1,
          Math.round(track.scrollLeft / track.clientWidth),
        ),
      );
      if (next !== slide) {
        slide = next;
        controls();
        schedule();
      }
    };
    track.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        jump(slide + (e.key === "ArrowRight" ? 1 : -1));
      }
    };
    for (const b of host.querySelectorAll("[data-preview-step]"))
      b.onclick = () => jump(slide + Number(b.dataset.previewStep));
    const size = new ResizeObserver(() => {
      if (active) track.scrollLeft = slide * track.clientWidth;
    });
    size.observe(track);
    function show(t, values) {
      template = t;
      highlighted = null;
      host.style.setProperty(
        "--template-preview-ratio",
        `${t.carousel.w}/${t.carousel.h}`,
      );
      readValues = values;
      active = true;
      slide = 0;
      revision++;
      rendered = new Map();
      track.innerHTML = Array.from(
        { length: t.carousel.n },
        (_, i) =>
          `<div class="template-artwork-slide" style="aspect-ratio:${MKWCarouselPolicy.frame(t.carousel, i).w}/${MKWCarouselPolicy.frame(t.carousel, i).h}" role="group" aria-label="${esc(MKWCarouselPolicy.frame(t.carousel, i).name || `Slide ${i + 1}`)}"><img alt="Dein Design · Slide ${i + 1}" title="Bild anklicken zum Einsetzen oder Ersetzen" hidden><span>Slide ${i + 1}</span></div>`,
      ).join("");
      dots.innerHTML = Array.from(
        { length: t.carousel.n },
        (_, i) =>
          `<button type="button" data-preview-slide="${i}" aria-label="Slide ${i + 1} in der Vorschau" aria-pressed="${i === 0}"></button>`,
      ).join("");
      for (const b of dots.children)
        b.onclick = () => jump(+b.dataset.previewSlide);
      track.scrollLeft = 0;
      controls();
      schedule();
    }
    function changed() {
      revision++;
      schedule();
    }
    function reveal(o) {
      if (!template) return;
      const c = template.carousel,
        b = carouselObjectBounds(o);
      highlighted = o;
      highlight();
      if (MKWCarouselPolicy.isFree(c)) {
        const owner = MKWCarouselPolicy.owner(c, b);
        if (owner >= 0) jump(owner);
        return;
      }
      if (b.w > c.w && b.x <= slide * c.w && b.x + b.w >= (slide + 1) * c.w)
        return;
      jump(Math.floor((b.x + b.w / 2) / c.w));
    }
    function close() {
      active = false;
      revision++;
      clearTimeout(timer);
      template = null;
      readValues = null;
      pointerStart = null;
      track.replaceChildren();
      dots.replaceChildren();
      pruneImageCache();
    }
    return { show, changed, reveal, close, jump };
  }
  return { attach };
})();
