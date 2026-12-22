(() => {
  "use strict";
  const iconPath = "studio/static/icons/material-symbols.svg#",
    icons = new Set(["shapes", "image", "note_add", "text_fields", "lock"]);
  const symbol = (name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      use = document.createElementNS(svg.namespaceURI, "use");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", iconPath + name);
    svg.append(use);
    return svg;
  };
  const tools = (
      Array.isArray(window.MKW_TOOLS) ? window.MKW_TOOLS : []
    ).filter(
      (tool) =>
        tool &&
        typeof tool.name === "string" &&
        (tool.status === "planned" ||
          (typeof tool.path === "string" && /^\.\//.test(tool.path))),
    ),
    available = tools.filter((tool) => tool.status !== "planned").length,
    planned = tools.length - available;
  document.getElementById("toolAvailability").textContent = planned
    ? `${available} verfügbar · ${planned} geplant`
    : `${available} verfügbar`;
  const card = (tool) => {
    const article = document.createElement("article"),
      visual = document.createElement("div"),
      heading = document.createElement("h3"),
      description = document.createElement("p"),
      badge = document.createElement("span");
    article.className =
      "tool-card" +
      (tool.id === "studio" ? " tool-featured" : "") +
      (tool.status === "planned" ? " tool-planned" : "");
    article.dataset.tool = tool.id;
    visual.className = "tool-card-symbol";
    visual.append(symbol(icons.has(tool.icon) ? tool.icon : "note_add"));
    badge.className = "tool-status";
    badge.textContent = tool.note || "Verfügbar";
    heading.textContent = tool.name;
    description.textContent = tool.description;
    article.append(visual, badge, heading, description);
    if (tool.features?.length) {
      const features = document.createElement("ul");
      features.className = "tool-features";
      for (const label of tool.features) {
        const feature = document.createElement("li");
        feature.textContent = label;
        features.append(feature);
      }
      article.append(features);
    }
    if (tool.status !== "planned") {
      const link = document.createElement("a");
      link.href = tool.path;
      link.className = "tool-open";
      link.textContent =
        tool.id === "studio"
          ? "Studio öffnen"
          : tool.id === "signaturgenerator"
            ? "Signatur erstellen"
            : tool.id === "dossier-editor"
              ? "Dossier öffnen"
              : tool.id === "daten-trennen"
                ? "Daten trennen"
                : "Konverter öffnen";
      if (tool.id !== "signaturgenerator")
        link.setAttribute("aria-label", tool.name + " öffnen");
      link.append(symbol("chevron_right"));
      article.append(link);
    } else {
      const note = document.createElement("p");
      note.className = "tool-planning-note";
      note.textContent = "Noch nicht verfügbar";
      article.append(note);
    }
    return article;
  };
  document.getElementById("toolsGrid").replaceChildren(...tools.map(card));
})();
