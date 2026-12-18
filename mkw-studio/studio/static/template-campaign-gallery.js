"use strict";
const MKWTemplateCampaignGallery = (() => {
  const centered = () => ({ x: 0.5, y: 0.5, zoom: 1 });
  function attach(host, changedDraft) {
    const find = (selector) => host.querySelector(selector),
      picture = find(".fd-crop-image"),
      windowBox = find(".fd-crop-window"),
      strip = find(".fd-crop-strip"),
      live = find("#templateCampaignPicture"),
      previous = find("[data-fd-photo-prev]"),
      next = find("[data-fd-photo-next]"),
      credit = find("#templateCampaignCredit"),
      list = find(".fd-crop-all ul"),
      pageNumber = find("#templateCampaignPosition"),
      controls = [...host.querySelectorAll("[data-fd-crop]")],
      presets = MKWTemplates.campaignFormats();
    let photos = [],
      active = 0,
      drag = null;
    let texts = {};
    const slotCount = () => photos.length * presets.length,
      photoIndex = (index) => Math.floor(index / presets.length),
      presetIndex = (index) => index % presets.length,
      formatName = (index) => {
        const { w, h } = presets[presetIndex(index)];
        return w === h ? "1:1" : w > h ? "16:9" : "9:16";
      },
      photo = () => photos[photoIndex(active)],
      crop = () => photo()?.crops[presetIndex(active)],
      title = (index) =>
        `Bild ${photoIndex(index) + 1} von ${photos.length} – ${formatName(index)} – ${photos[photoIndex(index)].file.name}`;
    function paint() {
      if (!crop()) return;
      const { x, y, zoom } = crop();
      const position = `${x * 100}% ${y * 100}%`;
      picture.style.objectPosition = position;
      picture.style.transformOrigin = position;
      picture.style.transform = `scale(${zoom})`;
      controls.forEach((input) => {
        input.value = String(crop()[input.dataset.fdCrop] * 100);
      });
      find("#templateCampaignZoomValue").value = `${Math.round(zoom * 100)} %`;
    }
    function design() {
      if (!photo()) return;
      const f = presets[presetIndex(active)],
        overlay = find(".fd-crop-design"),
        stack = find(".fd-crop-design-texts"),
        percent = (value, size) => `${(100 * value) / size}%`;
      for (const key of ["top", "bottom", "left", "right"])
        overlay.style.setProperty(
          "--fd-" + key,
          percent(f[key], key === "left" || key === "right" ? f.w : f.h),
        );
      overlay.style.setProperty(
        "--fd-logo-width",
        percent(Math.min(600, f.w - f.left - f.right), f.w),
      );
      const real = MKWCampaignTitles.fields.some(({ key }) =>
        texts[key]?.trim(),
      );
      stack.replaceChildren();
      for (const { key, size, label } of MKWCampaignTitles.fields) {
        const value = texts[key]?.trim();
        if (!value && real) continue;
        const line = document.createElement("span");
        line.dataset.fdPreviewText = key;
        line.textContent = value || label;
        line.style.fontSize = `${(size * 100) / f.w}cqw`;
        stack.append(line);
      }
      stack.dataset.placeholder = String(!real);
      const sample = real
        ? texts
        : Object.fromEntries(
            MKWCampaignTitles.fields.map(({ key, label }) => [key, label]),
          );
      const contrast = MKWTemplates.campaignContrastStops(
        f,
        MKWTemplates.campaignText(f, sample),
      );
      const shade = find(".fd-crop-shade");
      shade.hidden = !contrast;
      if (contrast) {
        shade.style.setProperty("--fd-shade-start", percent(contrast.start, 1));
        shade.style.setProperty("--fd-shade-end", percent(contrast.end, 1));
        shade.style.setProperty("--fd-shade-opacity", contrast.opacity);
      }

      const creditText = find(".fd-crop-design-credit");
      creditText.textContent = MKWLayout.copyrightText(photo().credit);
    }
    function peek(img, index) {
      img.hidden = index < 0 || index >= slotCount();
      if (img.hidden) return;
      const other = photos[photoIndex(index)],
        value = other.crops[presetIndex(index)];
      if (img.getAttribute("src") !== other.url) img.src = other.url;
      img.style.objectPosition = `${value.x * 100}% ${value.y * 100}%`;
    }
    function markSlot(index, selected) {
      const button = strip.children[index],
        allButton = list.children[index]?.firstElementChild;
      if (!button || !allButton) return;
      button.tabIndex = selected ? 0 : -1;
      button.setAttribute("aria-pressed", String(selected));
      allButton.setAttribute("aria-current", String(selected));
    }
    function refreshSlots() {
      for (let i = 0; i < slotCount(); i++) {
        strip.children[i].setAttribute(
          "aria-label",
          `Ausgabe ${i + 1} von ${slotCount()} – ${title(i)}`,
        );
        list.children[i].firstElementChild.textContent = title(i);
        markSlot(i, i === active);
      }
    }
    function show() {
      const current = photo();
      host.hidden = !current;
      if (!current) return;
      if (picture.getAttribute("src") !== current.url)
        picture.src = current.url;
      live.textContent = title(active);
      pageNumber.textContent = `${active + 1} von ${slotCount()}`;
      credit.value = current.credit;
      windowBox.dataset.format = formatName(active);
      previous.disabled = active === 0;
      next.disabled = active === slotCount() - 1;
      peek(find("[data-fd-peek-prev]"), active - 1);
      peek(find("[data-fd-peek-next]"), active + 1);
      paint();
      design();
    }
    function select(index, focus = false) {
      if (index < 0 || index >= slotCount()) return;
      const changed = index !== active,
        nav = document.activeElement;
      if (changed) {
        markSlot(active, false);
        markSlot(index, true);
      }
      active = index;
      drag = null;
      show();
      if (changed) changedDraft();
      if (changed && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        picture.getAnimations().forEach((animation) => animation.cancel());
        picture.animate([{ opacity: 0.74 }, { opacity: 1 }], {
          duration: 160,
          easing: "ease-out",
        });
      }
      const button = strip.children[index];
      if (
        focus ||
        (nav === previous && previous.disabled) ||
        (nav === next && next.disabled)
      )
        button.focus({ preventScroll: true });
      const max = strip.scrollWidth - strip.clientWidth;
      if (max > 0) {
        const parent = strip.getBoundingClientRect(),
          child = button.getBoundingClientRect();
        strip.scrollTo({
          left: Math.max(
            0,
            Math.min(
              max,
              strip.scrollLeft +
                child.left -
                parent.left -
                (strip.clientWidth - child.width) / 2,
            ),
          ),
        });
      }
    }
    function clearImages() {
      [picture, ...host.querySelectorAll(".fd-crop-peek")].forEach((img) =>
        img.removeAttribute("src"),
      );
    }
    function clear() {
      clearImages();
      strip.replaceChildren();
      list.replaceChildren();
      photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      photos = [];
      active = 0;
      drag = null;
      show();
    }
    function addFiles(files) {
      const start = slotCount();
      photos.push(
        ...files.map(({ file, preview }) => ({
          id: crypto.randomUUID(),
          file,
          preview: file === preview ? undefined : preview,
          url: URL.createObjectURL(preview),
          credit: "",
          crops: presets.map(centered),
        })),
      );
      renderSlots(start);
      show();
      if (files.length) changedDraft();
    }
    function restore(entries, index) {
      clear();
      photos = entries.map((entry) => ({
        ...entry,
        url: URL.createObjectURL(entry.preview || entry.file),
      }));
      active = Math.max(0, Math.min(index || 0, slotCount() - 1));
      renderSlots();
      show();
    }
    function renderSlots(start = 0) {
      if (!start) {
        strip.replaceChildren();
        list.replaceChildren();
      }
      for (let index = start; index < slotCount(); index++) {
        const { url } = photos[photoIndex(index)],
          button = document.createElement("button"),
          label = document.createElement("span"),
          thumb = document.createElement("img"),
          allItem = document.createElement("li"),
          allButton = document.createElement("button");
        button.type = allButton.type = "button";
        thumb.alt = "";
        thumb.loading = "lazy";
        thumb.src = url;
        label.textContent = formatName(index);
        button.append(thumb, label);
        button.onclick = () => select(index);
        strip.append(button);
        allButton.onclick = () => {
          allItem.closest("details").open = false;
          select(index, true);
        };
        allItem.append(allButton);
        list.append(allItem);
      }
      refreshSlots();
    }
    function removeActive() {
      if (!photo()) return false;
      const index = photoIndex(active);
      const [removed] = photos.splice(index, 1);
      clearImages();
      URL.revokeObjectURL(removed.url);
      drag = null;
      active = slotCount()
        ? Math.min(index, photos.length - 1) * presets.length
        : 0;
      renderSlots();
      show();
      if (photo()) strip.children[active]?.focus();
      changedDraft();
      return true;
    }
    strip.onkeydown = (event) => {
      const targets = {
        ArrowLeft: active - 1,
        ArrowRight: active + 1,
        Home: 0,
        End: slotCount() - 1,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      select(targets[event.key], true);
    };
    previous.onclick = () => select(active - 1);
    next.onclick = () => select(active + 1);
    controls.forEach(
      (input) =>
        (input.oninput = () => {
          if (!crop()) return;
          crop()[input.dataset.fdCrop] = +input.value / 100;
          paint();
          changedDraft();
        }),
    );
    credit.oninput = () => {
      if (photo()) {
        photo().credit = credit.value;
        design();
        changedDraft();
      }
    };
    find("[data-fd-crop-reset]").onclick = () => {
      if (!photo()) return;
      photo().crops[presetIndex(active)] = centered();
      paint();
      changedDraft();
    };
    windowBox.onpointerdown = (event) => {
      if (!crop() || event.button !== 0 || !picture.naturalWidth) return;
      const bounds = windowBox.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const iw = picture.naturalWidth,
        ih = picture.naturalHeight,
        scale = MKWTemplates.campaignCrop(
          bounds.width,
          bounds.height,
          iw,
          ih,
          crop(),
        ).scale;
      drag = {
        id: event.pointerId,
        px: event.clientX,
        py: event.clientY,
        x: crop().x,
        y: crop().y,
        dx: Math.max(0, iw * scale - bounds.width),
        dy: Math.max(0, ih * scale - bounds.height),
      };
      windowBox.setPointerCapture(event.pointerId);
    };
    windowBox.onpointermove = (event) => {
      if (drag?.id !== event.pointerId || !crop()) return;
      const clamp = (value) => Math.max(0, Math.min(1, value));
      if (drag.dx > 1)
        crop().x = clamp(drag.x - (event.clientX - drag.px) / drag.dx);
      if (drag.dy > 1)
        crop().y = clamp(drag.y - (event.clientY - drag.py) / drag.dy);
      paint();
    };
    windowBox.onlostpointercapture = () => {
      if (!drag) return;
      drag = null;
      changedDraft();
    };
    return {
      clear,
      addFiles,
      restore,
      active: () => active,
      count: () => photos.length,
      removeActive,
      setTexts: (values) => {
        texts = { ...values };
        design();
      },
      values: ({ includePreview = false } = {}) =>
        photos.map(({ id, file, credit, crops, preview }) => ({
          id,
          file,
          credit,
          ...(includePreview && preview ? { preview } : {}),
          crops: crops.map((value) => ({ ...value })),
        })),
    };
  }
  return { attach };
})();
