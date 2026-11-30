(() => {
  "use strict";
  const root = document.documentElement,
    button = document.getElementById("themeToggle"),
    base = new URL("./", document.currentScript.src),
    status = document.getElementById("hubStatus");
  let theme = "light",
    appearanceFrame = 0;
  function appearance(readStoredTheme = true) {
    root.classList.add("studio-theme-changing");
    cancelAnimationFrame(appearanceFrame);
    let preferences = {};
    try {
      preferences =
        JSON.parse(localStorage.getItem("mkw-studio-preferences") || "{}") ||
        {};
      if (readStoredTheme)
        theme =
          localStorage.getItem("mkw-studio-theme") === "dark"
            ? "dark"
            : "light";
    } catch {}
    const palette = MKWUIColor.palette(
      preferences.primaryColour,
      theme,
      preferences.colourMode,
    );
    for (const [key, value] of Object.entries(palette))
      root.style.setProperty("--md-sys-color-" + key, value);
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    document.getElementById("hubLogo").src = new URL(
      `studio/mkw-logo-bold-${theme === "dark" ? "neg" : "pos"}.svg`,
      base,
    ).href;
    document.querySelector('meta[name="theme-color"]').content =
      palette.surface;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      use = document.createElementNS(svg.namespaceURI, "use");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute(
      "href",
      new URL(
        "studio/static/icons/material-symbols.svg#" +
          (theme === "dark" ? "light_mode" : "dark_mode"),
        base,
      ).href,
    );
    svg.append(use);
    button.replaceChildren(svg);
    button.setAttribute(
      "aria-label",
      theme === "dark"
        ? "Helle Darstellung verwenden"
        : "Dunkle Darstellung verwenden",
    );
    appearanceFrame = requestAnimationFrame(() => {
      appearanceFrame = requestAnimationFrame(() =>
        root.classList.remove("studio-theme-changing"),
      );
    });
  }
  button.onclick = () => {
    theme = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("mkw-studio-theme", theme);
      if (status) status.textContent = "";
    } catch {
      if (status)
        status.textContent =
          "Die Darstellung gilt nur für dieses Fenster; der Browser konnte sie nicht speichern.";
    }
    appearance(false);
  };
  window.addEventListener("storage", (event) => {
    if (["mkw-studio-theme", "mkw-studio-preferences"].includes(event.key))
      appearance();
  });
  appearance();
})();
