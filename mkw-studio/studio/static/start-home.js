"use strict";
(() => {
  const dialog = $("#startDialog"),
    brand = dialog.querySelector(".start-brand"),
    settings = $("#startSettings"),
    title = $("#startTitle"),
    intro = dialog.querySelector(".start-intro"),
    post = $("#startCampaignPreview"),
    templates = $("#startTemplates"),
    open = $("#startOpen"),
    status = $("#startStatus"),
    help = $("#startHelp"),
    notice = $("#startBackgroundNotice"),
    header = document.createElement("div"),
    body = document.createElement("div"),
    image = document.createElement("div"),
    modes = document.createElement("section"),
    returning = document.createElement("section"),
    footer = document.createElement("div"),
    eyebrow = document.createElement("p"),
    titleAccent = document.createElement("span"),
    designer = document.createElement("button");
  header.className = "start-home-header";
  header.append(brand, settings);
  body.className = "start-home-content";
  eyebrow.className = "start-home-eyebrow";
  eyebrow.textContent = "Dein kreativer Arbeitsplatz";
  titleAccent.textContent = "gestalten?";
  title.replaceChildren("Was möchtest du ", titleAccent);
  title.tabIndex = -1;
  title.setAttribute("autofocus", "");
  intro.textContent = "Wähle den Arbeitsbereich, der zu deiner Aufgabe passt.";
  modes.className = "start-mode-grid";
  modes.setAttribute("aria-label", "Neues Projekt starten");
  function mode(button, icon, name, description, example) {
    button.className = "start-mode-card";
    button.innerHTML = `${studioIcon(icon)}<strong>${name}</strong><span>${description}</span><small>${example}</small><span class="start-mode-action">Neues Projekt ${studioIcon("plus")}</span>`;
  }
  mode(
    post,
    "image",
    "FD-Kampagnen",
    "Viele Fotos. Ein einheitliches Layout.",
    "Gleiche Formate übernehmen dein Design.",
  );
  designer.id = "startDesigner";
  designer.type = "button";
  designer.disabled = true;
  mode(
    designer,
    "builder",
    "Designer",
    "Dein Design. Eine oder mehrere Seiten.",
    "Bilder, Texte und Formen frei zusammensetzen.",
  );
  modes.append(post, designer);
  returning.className = "start-returning";
  returning.setAttribute("aria-label", "Vorlagen und bestehende Projekte");
  templates.innerHTML = `${studioIcon("layers")}<span><strong>Mit Vorlage starten</strong><small>Design wählen und mit deinen Inhalten füllen.</small></span>`;
  open.innerHTML = `${studioIcon("folder")}<span><strong>Projekt öffnen</strong><small>MKW hier ablegen oder gespeichertes Projekt wählen.</small></span>`;
  returning.append(templates, open);
  footer.className = "start-home-footer";
  const local = document.createElement("span");
  local.textContent = "Deine Dateien bleiben auf deinem Gerät.";
  footer.append(local);
  footer.append(MKWStartScreen.shortcut);
  if (help) footer.append(help);
  body.append(eyebrow, title, intro, modes, returning, status);
  if (notice) body.append(notice);
  body.append(footer);
  image.className = "start-home-image";
  image.setAttribute("aria-hidden", "true");
  dialog.replaceChildren(header, image, body);
})();
