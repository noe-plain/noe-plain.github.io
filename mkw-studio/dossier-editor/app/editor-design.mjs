import { defaultAccent, printPalette, readPrintSettings } from "./dossier-design.mjs";

export function bindPrintSettings() {
  const $ = (id) => document.getElementById(id);
  const accent = $("design-accent"), picker = $("design-picker"), presets = $("design-preset"),
    sample = $("design-sample"), note = $("design-contrast"), problem = $("design-error"),
    pageNumbers = $("design-pages"), showCredits = $("design-credits");
  const number = new Intl.NumberFormat("de-CH", { maximumFractionDigits: 2 });
  function inspect() {
    let result;
    try { result = printPalette(accent.value); }
    catch (error) {
      problem.textContent = error.message;
      note.textContent = "";
      sample.hidden = true;
      accent.setAttribute("aria-invalid", "true");
      return false;
    }
    const { palette, ratio, allowed } = result;
    // A candidate with low contrast is not even used to colour UI sample text.
    sample.hidden = !allowed;
    if (allowed) {
      sample.style.color = palette.accent;
      sample.style.backgroundColor = palette.angle;
    }
    picker.value = palette.accent;
    presets.value = Array.from(presets.options).some(({ value }) => value === palette.accent)
      ? palette.accent
      : "";
    accent.setAttribute("aria-invalid", String(!allowed));
    note.textContent = "Schwächster Kontrast im PDF: " + number.format(Math.floor(ratio * 100) / 100) + " : 1";
    problem.textContent = allowed ? "" : "Diese Farbe ist zu hell. Wähle eine dunklere Farbe (mindestens 4.5 : 1).";
    return allowed;
  }
  function setColor(value) {
    accent.value = value.toUpperCase();
    inspect();
  }
  function read() {
    if (!inspect()) {
      accent.focus();
      return null;
    }
    return readPrintSettings({
      accent: accent.value,
      pageNumbers: pageNumbers.checked,
      showCredits: showCredits.checked,
    });
  }
  function fill(settings) {
    setColor(settings.accent);
    pageNumbers.checked = settings.pageNumbers;
    showCredits.checked = settings.showCredits;
  }
  accent.addEventListener("input", inspect);
  picker.addEventListener("input", () => setColor(picker.value));
  presets.addEventListener("change", () => {
    if (presets.value) setColor(presets.value);
    else accent.focus();
  });
  $("design-reset").addEventListener("click", () => setColor(defaultAccent));
  return { fill, read };
}
