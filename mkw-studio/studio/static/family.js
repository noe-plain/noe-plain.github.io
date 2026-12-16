/* Shared family-concert colours and text runs for Canvas and Photoshop.
   OKLCH lightness 0.72; chroma is reduced only to stay inside sRGB.
   Colour space: https://www.w3.org/TR/css-color-4/#ok-lab */
(function (root) {
  "use strict";
  const lightness = 0.72,
    chroma = 0.14;
  function oklchRGB(l, c, h) {
    const a = c * Math.cos((h * Math.PI) / 180),
      b = c * Math.sin((h * Math.PI) / 180),
      L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
    ];
  }
  function swatch(name, h) {
    let c = chroma,
      rgb = oklchRGB(lightness, c, h);
    while (rgb.some((v) => v < 0 || v > 1) && c > 0.001) {
      c -= 0.001;
      rgb = oklchRGB(lightness, c, h);
    }
    const hex =
      "#" +
      rgb
        .map((v) =>
          Math.round(
            255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
          )
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    return { name, hex, lightness, chroma: c, hue: h };
  }
  const palette = [
    ["Koralle", 25],
    ["Himmelblau", 245],
    ["Gold", 85],
    ["Violett", 290],
    ["Mint", 165],
    ["Orange", 55],
    ["Türkis", 200],
    ["Rosa", 335],
  ].map(([n, h]) => swatch(n, h));
  const defaults = () => ({ enabled: false, background: "#f4efdf", offset: 0 });
  const segments = (text) =>
    typeof Intl.Segmenter === "function"
      ? [
          ...new Intl.Segmenter("de", { granularity: "grapheme" }).segment(
            String(text),
          ),
        ].map((x) => x.segment)
      : Array.from(String(text));
  function runs(text, offset = 0) {
    let n = offset;
    return segments(text).map((text) => {
      const visible = /\S/u.test(text),
        color = palette[((n % 8) + 8) % 8].hex;
      if (visible) n++;
      return { text, color, visible, length: text.length };
    });
  }
  const count = (text) => runs(text).filter((r) => r.visible).length;
  const copyrightColor = (color) =>
    String(color).toLowerCase() === "#ffffff" ? "#ffffff" : "#000000";
  const outline = "#29313d",
    outlineWidth = 2,
    maxOutlineWidth = 30;
  const validOutlineWidth = (value) =>
    Number.isFinite(value) && value >= 0 && value <= maxOutlineWidth;
  const validOutlineColour = (value) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  function textOutline(o) {
    return {
      colour: validOutlineColour(o?.familyOutlineColour)
        ? o.familyOutlineColour
        : outline,
      width: validOutlineWidth(o?.familyOutlineWidth)
        ? o.familyOutlineWidth
        : outlineWidth,
    };
  }
  function validateTextOutline(o) {
    if (
      (o.familyOutlineColour !== undefined &&
        !validOutlineColour(o.familyOutlineColour)) ||
      (o.familyOutlineWidth !== undefined &&
        !validOutlineWidth(o.familyOutlineWidth))
    )
      throw Error("Ungültige Kontur im Familien-Textmodus.");
  }
  const api = {
    palette,
    defaults,
    runs,
    count,
    copyrightColor,
    outline,
    outlineWidth,
    maxOutlineWidth,
    validOutlineWidth,
    validOutlineColour,
    textOutline,
    validateTextOutline,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWFamily = api;
})(globalThis);
