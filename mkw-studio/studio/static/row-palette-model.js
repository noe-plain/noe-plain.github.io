(function (root) {
  "use strict";

  const maxColours = 5;
  function analyse(rasters) {
    const buckets = new Map();
    for (const rgba of rasters) {
      for (let i = 0; i + 3 < rgba.length; i += 4) {
        const alpha = rgba[i + 3];
        if (alpha < 128) continue;
        const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const bin = buckets.get(key) || { key, weight: 0, r: 0, g: 0, b: 0 };
        bin.weight += alpha;
        bin.r += r * alpha;
        bin.g += g * alpha;
        bin.b += b * alpha;
        buckets.set(key, bin);
      }
    }
    const average = (bin) =>
      [bin.r, bin.g, bin.b].map((n) => Math.round(n / bin.weight));
    const close = (a, b) =>
      a.reduce((sum, channel, i) => sum + (channel - b[i]) ** 2, 0) < 38 ** 2;
    const ordered = [...buckets.values()].sort(
      (a, b) => b.weight - a.weight || a.key - b.key,
    );
    const groups = [];
    for (const bin of ordered) {
      const colour = average(bin);
      const similar = groups.find((group) => close(group.seed, colour));
      if (!similar) {
        groups.push({ ...bin, seed: colour });
        continue;
      }
      similar.weight += bin.weight;
      similar.r += bin.r;
      similar.g += bin.g;
      similar.b += bin.b;
    }
    groups.sort((a, b) => b.weight - a.weight || a.key - b.key);
    const colours = [];
    for (const group of groups) {
      const rgb = average(group);
      if (!colours.some((colour) => close(rgb, colour))) colours.push(rgb);
      if (colours.length === maxColours) break;
    }
    return colours.map(
      (rgb) => "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join(""),
    );
  }

  const colourTools = () =>
    typeof module === "object" && module.exports
      ? require("./ui-colour-model.js")
      : root.MKWUIColor;
  const channels = (hex) =>
    [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  const mix = (a, b, portion) => {
    const other = channels(b);
    return (
      "#" +
      channels(a)
        .map((value, i) =>
          Math.round(value * (1 - portion) + other[i] * portion)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const chroma = (hex) => {
    const rgb = channels(hex);
    return Math.max(...rgb) - Math.min(...rgb);
  };
  const distance = (a, b) => {
    const other = channels(b);
    return Math.hypot(...channels(a).map((value, i) => value - other[i]));
  };

  function readable(background, colour, minimum) {
    const { contrast } = colourTools();
    if (contrast(background, colour) >= minimum) return colour;
    const end =
      contrast(background, "#ffffff") > contrast(background, "#000000")
        ? "#ffffff"
        : "#000000";
    for (let step = 1; step < 10; step++) {
      const candidate = mix(colour, end, step / 10);
      if (contrast(background, candidate) >= minimum) return candidate;
    }
    return end;
  }
  function suggest(samples) {
    const { valid } = colourTools();
    const colours = samples.filter(valid).slice(0, maxColours);
    const dominant = colours[0] || "#8f897a";
    // Prefer the first reasonably colourful recurring hue, not a white or grey background.
    const lead = colours.find((hex) => chroma(hex) >= 24) || dominant;
    const second = colours.find(
      (hex) => chroma(hex) >= 32 && distance(hex, lead) >= 109,
    );
    const highlight = second || (chroma(lead) >= 24 ? lead : "#496860");
    const paper = mix("#fcfaf6", dominant, 0.13);
    const ink = mix("#15212a", lead, 0.38);
    const night = mix("#121923", lead, 0.24);
    const style = (name, background, text, accent) => ({
      name,
      background,
      text: readable(background, text, 4.5),
      accent: readable(background, accent, 3),
    });
    const sets = [
      style("Empfohlen", paper, ink, mix(highlight, "#101920", 0.22)),
      style("Dunkel", night, "#f9f6ef", mix(highlight, "#fff3cf", 0.36)),
    ];
    if (second)
      sets.push(
        style(
          "Ausdrucksstark",
          mix("#fff3de", second, 0.37),
          mix("#0c1822", second, 0.25),
          mix(lead, "#0d1822", 0.25),
        ),
      );
    return sets;
  }

  const api = { analyse, suggest, maxColours };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MKWRowPalette = api;
})(globalThis);
