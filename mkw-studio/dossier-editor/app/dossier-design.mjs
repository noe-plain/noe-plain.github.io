// Only validated sRGB tokens enter the PDF engine. Original palette stays
// pixel-identical for files that predate the PDF appearance options.
export const defaultAccent = "#28523a";
export const minimumContrast = 4.5;
const defaultPalette = Object.freeze({
  accent: defaultAccent,
  angle: "#edf2ed",
  panel: "#f0f5f0",
  border: "#d3ddd3",
});

export function normalizeHex(value) {
  if (typeof value !== "string" || !/^#?[\da-f]{6}$/i.test(value.trim()))
    throw new TypeError("Gib eine Farbe als sechs Hex-Zeichen an, zum Beispiel #28523A.");
  return "#" + value.trim().replace(/^#/, "").toLowerCase();
}

const channels = (hex) => hex.slice(1).match(/../g).map((v) => parseInt(v, 16));
const encodedHex = (rgb) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
const tint = (hex, white) =>
  encodedHex(channels(hex).map((channel) => Math.round(channel * (1 - white) + 255 * white)));

function luminance(hex) {
  return channels(hex).map((value) => {
    const x = value / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
}

export function contrastRatio(first, second) {
  const a = luminance(normalizeHex(first));
  const b = luminance(normalizeHex(second));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function printPalette(value) {
  const accent = normalizeHex(value);
  const palette = accent === defaultAccent ? defaultPalette : {
    accent, angle: tint(accent, 0.93), panel: tint(accent, 0.955), border: tint(accent, 0.82),
  };
  const ratio = Math.min(...["#ffffff", palette.angle, palette.panel].map(
    (background) => contrastRatio(accent, background),
  ));
  return { palette, ratio, allowed: ratio >= minimumContrast };
}

export function readPrintSettings(input) {
  const value = input === undefined ? {} : input;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Ungültige Einstellungen für das PDF.");
  const { palette, allowed } = printPalette(value.accent === undefined ? defaultAccent : value.accent);
  if (!allowed)
    throw new TypeError("Die Farbe ist zu hell. Wähle eine dunklere Farbe für mindestens 4.5 : 1 Kontrast.");
  function flag(key) {
    if (value[key] === undefined) return true;
    if (typeof value[key] !== "boolean")
      throw new TypeError("Ungültige Ja-/Nein-Option für das PDF.");
    return value[key];
  }
  return { accent: palette.accent, pageNumbers: flag("pageNumbers"), showCredits: flag("showCredits") };
}
