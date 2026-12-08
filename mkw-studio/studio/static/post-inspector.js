(function (root) {
  "use strict";
  function create({ read, actions, views }) {
    const {
      mutate,
      fit,
      setFamilyDesign,
      checkpoint,
      setSharedText,
      setSharedTextSize,
      setImageTextType,
      syncOverlays,
      clone,
    } = actions;
    const {
      query: $,
      esc,
      options,
      icon: studioIcon,
      fontOptions: studioFontOptions,
      familyTools,
      sponsorPanel,
      bindFamilyTools,
      justificationHint: carouselJustificationHint,
      textTypes,
      fields,
    } = views;
    const on = (panel, id, event, fn) =>
      panel.querySelector("#" + id)?.addEventListener(event, (ev) => {
        if (ev.target.type === "number" && !fields.validate(ev.target, true))
          return;
        fn(ev);
      });
    function renderCrop({ b, panel }) {
      panel.innerHTML = `<div class="panel-row"><section class="tool-section" data-inspector-section="content"><h3>Bildausschnitt</h3><div class="tool-button-grid"><button data-fit="fill" title="Bild so vergrössern, dass es die ganze Fläche bedeckt">Fläche füllen</button><button data-fit="fit" title="Das gesamte Bild innerhalb der Zeichenfläche zeigen">Ganzes Bild</button></div><label>Bildgrösse (%) <input id="scale" aria-label="Bildskalierung in Prozent" ${fields.arithmeticAttributes} data-arithmetic-live min="0.1" max="10000" step="0.1" value="${(b.image.scale * 100).toFixed(1)}"></label><div class="tool-button-grid"><button data-fit="center">Zentrieren</button><button data-fit="original">Originalgrösse</button></div></section><section class="tool-section" data-inspector-section="layout"><h3>Gestaltung</h3><label>Drehung (°) <input id="angle" ${fields.arithmeticAttributes} data-arithmetic-live step="any" value="${b.image.angle}"></label><div class="tool-button-grid"><button id="flipX" title="Links und rechts tauschen">${studioIcon("flip")}Horizontal</button><button id="flipY" title="Oben und unten tauschen">${studioIcon("flip", "flip-vertical")}Vertikal</button></div><button data-fit="reset" class="tool-secondary">Bildausschnitt zurücksetzen</button></section><section class="tool-section" data-inspector-section="style"><h3>Hintergrund</h3><label>Zeichenflächenfarbe <input id="bg" aria-label="Zeichenflächenfarbe" type="color" value="${b.family?.enabled ? b.family.background : b.bg}"></label></section></div>`;
      panel.querySelectorAll("[data-fit]").forEach(
        (el) =>
          (el.onclick = () => {
            mutate(() => fit(b, el.dataset.fit), false);
            render();
          }),
      );
      on(panel, "scale", "input", (ev) => {
        if (
          fields.arithmeticDraft(ev.target) ||
          !fields.validate(ev.target, true)
        )
          return;
        mutate(
          () =>
            (b.image.scale = Math.max(
              0.001,
              Math.min(100, fields.number(ev.target) / 100 || 0.001),
            )),
          false,
        );
      });
      on(panel, "angle", "input", (ev) => {
        if (
          fields.arithmeticDraft(ev.target) ||
          !fields.validate(ev.target, true)
        )
          return;
        mutate(() => (b.image.angle = fields.number(ev.target)), false);
      });
      for (const key of ["flipX", "flipY"])
        on(panel, key, "click", () =>
          mutate(() => (b.image[key] *= -1), false),
        );
      on(panel, "bg", "change", (ev) =>
        mutate(() => {
          if (b.family?.enabled)
            setFamilyDesign(b.imageId, { background: ev.target.value });
          else b.bg = ev.target.value;
        }, false),
      );
    }
    function renderLogo({ p, b, panel }) {
      const e = b.elements.logo;
      panel.innerHTML = `<div class="panel-row logo-panel" data-inspector-section="content"><button class="logo-choice ${e.source === "black" && e.visible ? "active" : ""}" data-logo="black" title="Musikkollegium Schwarz"><img src="mkw-logo-bold-pos.svg" alt="Musikkollegium Schwarz"></button><button class="logo-choice dark ${e.source === "white" && e.visible ? "active" : ""}" data-logo="white" title="Musikkollegium Weiss"><img src="mkw-logo-bold-neg.svg" alt="Musikkollegium Weiss"></button>${p.logos
        .filter((l) => l.purpose !== "sponsor")
        .map(
          (l) =>
            `<div class="custom-logo-item"><button class="logo-choice ${e.source === l.id && e.visible ? "active" : ""}" data-logo="${esc(l.id)}" title="${esc(l.name)}"><img src="${esc(l.data)}" alt="${esc(l.name)}"></button><button class="remove-custom-logo" data-remove-logo="${esc(l.id)}" aria-label="Eigenes Logo entfernen: ${esc(l.name)}" title="Eigenes Logo entfernen">×</button></div>`,
        )
        .join(
          "",
        )}<div class="tool-button-grid"><button id="customLogo">Logo hinzufügen</button><button id="noLogo">Logo ausblenden</button></div><section class="tool-section" data-inspector-section="content"><h3>Auf weitere Bilder anwenden</h3><button id="allLogos">Logo auf alle Bilder übertragen</button></section></div>`;
      panel.querySelectorAll("[data-remove-logo]").forEach(
        (el) =>
          (el.onclick = () =>
            mutate(() => {
              const id = el.dataset.removeLogo;
              if (
                id === "black" ||
                id === "white" ||
                !p.logos.some((l) => l.id === id)
              )
                return;
              p.logos = p.logos.filter((l) => l.id !== id);
              for (const target of p.boards)
                if (target.elements.logo.source === id) {
                  target.elements.logo.source = "black";
                  target.elements.logo.visible = false;
                }
            })),
      );
      panel.querySelectorAll("[data-logo]").forEach(
        (el) =>
          (el.onclick = () =>
            mutate(() => {
              for (const x of p.boards.filter((x) => x.imageId === b.imageId)) {
                x.elements.logo.source = el.dataset.logo;
                x.elements.logo.visible = true;
              }
            })),
      );
      on(panel, "customLogo", "click", () => $("#logoFile").click());
      on(panel, "noLogo", "click", () =>
        mutate(() => {
          for (const x of p.boards.filter((x) => x.imageId === b.imageId))
            x.elements.logo.visible = false;
        }),
      );
      on(panel, "allLogos", "click", () =>
        mutate(() => {
          for (const x of p.boards) {
            const scale = x.w / b.w;
            x.elements.logo = {
              ...clone(e),
              x: e.x * scale,
              y: e.y * scale,
              size: e.size * scale,
            };
          }
        }),
      );
    }
    function present(context) {
      if (!views.inspector) return;
      const { project: p, board: b, step, layer } = context,
        panel = $("#stepPanel"),
        format = !!panel.querySelector(":scope > .post-format-section"),
        image = b && p.images.find((im) => im.id === b.imageId),
        first = b && p.images[0]?.id === b.imageId,
        scope =
          step === "text" && b
            ? first
              ? "Textvorlage · Schriftgrössen folgen nur demselben Format."
              : p.textOverrides?.[b.imageId]?.[layer]
                ? "Eigene Textanpassung für dieses Bild."
                : "Text mit dem ersten Bild verknüpft."
            : "";
      views.inspector?.({
        root: $("#toolsSidebar"),
        panel,
        title: $("#toolTitle").textContent,
        subtitle: b
          ? `${image?.name || "Bild"} · ${b.w} × ${b.h} px`
          : "FD-Kampagnen",
        scope,
        icon: studioIcon(
          step === "crop"
            ? "crop"
            : step === "sponsors"
              ? "sponsors"
              : step === "logo"
                ? "logo"
                : "text",
        ),
        key: [
          p.projectId,
          b?.id,
          format ? "format" : step,
          format ? "" : layer,
        ].join(":"),
      });
    }
    function render() {
      const {
        project: p,
        board: b,
        step,
        elementNames,
        layer: currentLayer,
      } = read();
      let layer = currentLayer;
      const selectLayer = (value) => {
        layer = value;
        actions.selectLayer(value);
      };
      const panel = $("#stepPanel");
      panel.hidden = !b || step === "export";
      $("#toolTitle").textContent = !b
        ? "Dein Bild gestalten"
        : {
            text: "Text gestalten",
            logo: "Logo auswählen",
            sponsors: "Sponsorenleiste",
            crop: "Bildausschnitt",
            export: "Vorschau & Export",
          }[step] || "Dein Bild gestalten";
      $("#toolEmpty").hidden = !!b && step !== "export";
      $("#toolEmpty").textContent =
        step === "export"
          ? "Wähle im Exportfenster deine Formate und Dateinamen."
          : "Wähle ein Bild und ein Werkzeug in der Leiste.";
      if (!b) {
        present({ project: p, board: b, step, layer });
        return;
      }
      if (layer === "postAngle" && !b.angle?.enabled) selectLayer("image");
      if (step === "crop" && layer === "postAngle") {
        views.angle(b, panel);
        present({ project: p, board: b, step, layer });
        return;
      }
      if (step === "text" && !views.textKeys().includes(layer))
        selectLayer("title");
      if (step === "crop") {
        renderCrop({ b, panel });
      } else if (step === "text") {
        views.typography(b, layer, panel);
      } else if (step === "sponsors") {
        panel.innerHTML = "";
        sponsorPanel(b, panel);
      } else if (step === "logo") {
        renderLogo({ p, b, panel });
      }
      if (step === "text") {
        views.stack(b, panel);
      }
      bindFamilyTools(panel);
      present({ project: p, board: b, step, layer });
    }
    const refreshNavigation = () => present(read());
    if (views.inspector)
      $("#stepPanel").addEventListener("input", refreshNavigation);
    return { render, refreshNavigation };
  }
  const api = { create };
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWPostInspector = api;
})(globalThis);
