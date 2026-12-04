"use strict";
// HTML alternative to hitting specific pixels on the canvas. No saved state.
const MKWDesignerNavigation = (() => {
  function type(object) {
    return (
      {
        text: "Text",
        image: "Bildrahmen",
        angle: "Bildwinkel",
        logo: "Logo",
        shape: "Form",
        path: "Pfad",
        gradient: "Verlauf",
      }[object.type] || "Element"
    );
  }

  function describe(object, index, count, c) {
    const folder = c.folders?.find((item) => item.id === object.folderId);
    return [
      object.name || "Unbenannte Ebene",
      type(object),
      `${index + 1} von ${count}`,
      folder && "Ordner " + folder.name,
      !carouselObjectVisible(object, c) && "ausgeblendet",
      carouselObjectLocked(object) && "gesperrt",
    ]
      .filter(Boolean)
      .join(", ");
  }

  function mount(host) {
    const trigger = host.querySelector("#designerNavigate"),
      properties = host.querySelector("#carouselProperties"),
      popover = document.createElement("section");
    popover.id = "designerNavigation";
    popover.className = "designer-navigation";
    popover.setAttribute("popover", "auto");
    popover.setAttribute("role", "region");
    popover.setAttribute("aria-labelledby", "designerNavigationTitle");
    popover.innerHTML = `<div class="designer-nav-heading"><h2 id="designerNavigationTitle">Seiten &amp; Ebenen</h2><button type="button" id="designerNavClose" class="icon-button" aria-label="Seitennavigation schliessen">${studioIcon("close")}</button></div>
      <p>Wähle eine Seite und ein Element, ohne auf die Zeichenfläche zu klicken.</p>
      <label>Seite<select id="designerNavPage"></select></label>
      <label>Element<select id="designerNavLayer"></select></label>
      <p id="designerNavStatus" role="status" aria-atomic="true"></p>
      <div class="designer-nav-actions">
        <button type="button" id="designerNavProperties">Eigenschaften</button>
        <button type="button" id="designerNavEdit" class="primary" hidden></button>
      </div>`;
    host.append(popover);
    const pages = popover.querySelector("#designerNavPage"),
      layers = popover.querySelector("#designerNavLayer"),
      status = popover.querySelector("#designerNavStatus"),
      edit = popover.querySelector("#designerNavEdit"),
      open = () => popover.matches(":popover-open");
    let pageIndex = 0,
      pageId = null,
      entries = [];

    function frameLayers(c, frame) {
      return c.objects
        .filter((object) => {
          const clip = MKWCarouselPolicy.contentFrame(c, object);
          return (
            (!clip || MKWCarouselPolicy.intersects(clip, frame)) &&
            MKWCarouselPolicy.intersects(
              carouselPaintBounds(object, !!p.campaign),
              frame,
            )
          );
        })
        .reverse();
    }

    function options(select, rows, value) {
      const sig = JSON.stringify(rows);
      if (select.dataset.options !== sig) {
        select.dataset.options = sig;
        select.replaceChildren(
          ...rows.map(([id, label]) => new Option(label, id)),
        );
      }
      select.value = value;
    }

    function sync(reset) {
      const c = p.carousel;
      if (!c) return;
      const frames = MKWCarouselPolicy.frames(c),
        selected = carouselSelected(),
        object = selected.length === 1 ? selected[0] : null;
      if (reset) {
        pageIndex = carouselUI.slide ?? -1;
        if (pageIndex < 0 && object)
          pageIndex = frames.findIndex((frame) => frame.id === object.pageId);
        if (pageIndex < 0)
          pageIndex = frames.findIndex(
            (frame) => frame.id === carouselRow()?.page.id,
          );
        if (pageIndex < 0 && object)
          pageIndex = frames.findIndex((frame) =>
            frameLayers(c, frame).includes(object),
          );
      } else if (pageId) {
        const next = frames.findIndex((frame) => frame.id === pageId);
        if (next >= 0) pageIndex = next;
      }
      pageIndex = Math.max(0, Math.min(pageIndex, frames.length - 1));
      pageId = frames[pageIndex]?.id || null;
      pages.disabled = !frames.length;
      options(
        pages,
        frames.map((frame, i) => {
          const info = MKWCarouselPolicy.slideInfo(c, i);
          return [
            String(i),
            `${i + 1} von ${frames.length}: ${info.label}${info.title !== `Slide ${info.local + 1}` ? " · " + info.title : ""}`,
          ];
        }),
        String(pageIndex),
      );
      const frame = frames[pageIndex];
      entries = frame ? frameLayers(c, frame) : [];
      const chosen = object && entries.includes(object) ? object : null;
      layers.disabled = !entries.length;
      options(
        layers,
        [
          [
            "",
            entries.length
              ? "Element wählen …"
              : "Keine Elemente auf dieser Seite",
          ],
          ...entries.map((o, i) => [o.id, describe(o, i, entries.length, c)]),
        ],
        chosen?.id || "",
      );
      const control =
        chosen?.type === "text"
          ? properties.querySelector("[data-prop=text]")
          : chosen
            ? properties.querySelector("#carouselReplace")
            : null;
      edit.hidden = !control || control.disabled;
      edit.textContent =
        chosen?.type === "text" ? "Text bearbeiten" : "Bild ersetzen";
      edit.dataset.target =
        chosen?.type === "text" ? "[data-prop=text]" : "#carouselReplace";
      const note = chosen
        ? `Ausgewählt: ${chosen.name || type(chosen)}, ${type(chosen)}${carouselObjectLocked(chosen) ? ", gesperrt" : ""}.`
        : `Seite ${pageIndex + 1}. ${entries.length} ${entries.length === 1 ? "Element" : "Elemente"}.`;
      if (status.textContent !== note)
        status.textContent = frames.length ? note : "Keine Seiten vorhanden.";
    }
    trigger.addEventListener("click", () => {
      if (open()) return popover.hidePopover();
      sync(true);
      popover.showPopover();
      (pages.disabled
        ? popover.querySelector("#designerNavClose")
        : pages
      ).focus();
    });
    popover.addEventListener("toggle", () =>
      trigger.setAttribute("aria-expanded", String(open())),
    );
    popover.querySelector("#designerNavClose").onclick = () => {
      popover.hidePopover();
      trigger.focus();
    };
    pages.onchange = () => {
      if (!open() || busy || !p.carousel) return;
      if (carouselPathDraft) {
        sync(false);
        status.textContent =
          "Schliesse zuerst den angefangenen Pfad ab oder brich ihn mit Escape ab.";
        return;
      }
      pageIndex = Number(pages.value);
      pageId = null;
      carouselUI.folder = null;
      carouselUI.tool = "select";
      carouselToolUI();
      carouselSlideSelect(pageIndex);
      carouselSlideCenter(pageIndex);
      sync(false);
    };
    layers.onchange = () => {
      if (!open() || busy || !p.carousel) return;
      if (carouselPathDraft) {
        sync(false);
        status.textContent =
          "Schliesse zuerst den angefangenen Pfad ab oder brich ihn mit Escape ab.";
        return;
      }
      const object = entries.find((o) => o.id === layers.value);
      carouselEndText();
      carouselUI.tool = "select";
      carouselToolUI();
      if (object && p.carousel.objects.includes(object))
        carouselSelect([object.id]);
      else carouselSlideSelect(pageIndex);
      sync(false);
    };
    function focusProperties(target) {
      popover.hidePopover();
      const node =
        target ||
        properties.querySelector(
          "input:enabled,textarea:enabled,select:enabled,button:enabled",
        ) ||
        properties;
      if (node === properties) properties.tabIndex = -1;
      node.focus();
    }
    edit.onclick = () => {
      const node = properties.querySelector(edit.dataset.target);
      if (!node || node.disabled) return;
      if (node instanceof HTMLTextAreaElement) {
        // The standard text command edits on-canvas. Reuse its existing
        // model-bound field visibly for this non-canvas editing route.
        node.hidden = false;
        node.removeAttribute("tabindex");
      }
      focusProperties(node);
      if (node.tagName === "BUTTON") node.click();
    };
    popover.querySelector("#designerNavProperties").onclick = () =>
      focusProperties();
  }

  return { mount };
})();
