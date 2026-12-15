(function (root) {
  "use strict";

  const maxColours = 5;
  function inspect(rasters) {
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
    const strongest = groups[0]?.weight ?? 0;
    let subject,
      subjectScore = 0;
    for (const group of groups) {
      const rgb = average(group);
      if (
        colours.length < maxColours &&
        !colours.some((colour) => close(rgb, colour))
      )
        colours.push(rgb);
      // Ignore isolated pixels and favour a recurring colourful cluster over
      // muted neutrals. Never blend the hue with pixels from other clusters.
      if (group.weight < strongest * 0.04) {
        if (colours.length === maxColours) break;
        continue;
      }
      const spread = Math.max(...rgb) - Math.min(...rgb);
      const score = Math.sqrt(group.weight) * spread ** 1.5;
      if (spread >= 28 && score > subjectScore) {
        subject = rgb;
        subjectScore = score;
      }
    }
    const toHex = (rgb) =>
      "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("");
    return {
      colours: colours.map(toHex),
      subject: subject ? toHex(subject) : null,
    };
  }
  const analyse = (rasters) => inspect(rasters).colours;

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

  function recommended(subject) {
    return [
      { name: "Weiss", colour: "#ffffff" },
      { name: "Schwarz", colour: "#000000" },
      colourTools().valid(subject ?? "")
        ? { name: "Farbe aus dem Sujet", colour: subject }
        : { name: "Neutralgrau", colour: "#767676" },
    ];
  }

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

  function hue(hex) {
    const [r, g, b] = channels(hex);
    const max = Math.max(r, g, b);
    const span = max - Math.min(r, g, b);
    if (!span) return 0;
    const sector =
      max === r
        ? (g - b) / span
        : max === g
          ? 2 + (b - r) / span
          : 4 + (r - g) / span;
    return (360 + sector * 60) % 360;
  }

  function hslColour(degrees, saturation, lightness) {
    const amplitude = saturation * Math.min(lightness, 1 - lightness);
    return (
      "#" +
      [0, 8, 4]
        .map((offset) => {
          const step = (offset + degrees / 30) % 12;
          const channel =
            lightness -
            amplitude * Math.max(-1, Math.min(step - 3, 9 - step, 1));
          return Math.round(channel * 255)
            .toString(16)
            .padStart(2, "0");
        })
        .join("")
    );
  }

  function accents(samples, random = Math.random) {
    const { valid } = colourTools();
    const seed = samples.find((hex) => valid(hex) && chroma(hex) >= 24);
    const base = seed ? hue(seed) : 197;
    // Use separate sectors and bounded variation; colours never reshuffle
    // during editing, because this runs only on a new picker snapshot.
    const left = random() < 0.5;
    const rules = [
      ["Komplementärfarbe", 180],
      ["Geteilte Komplementärfarbe 1", 150],
      ["Geteilte Komplementärfarbe 2", 210],
      ["Dreieck", left ? 120 : 240],
      ["Quadrat", left ? 270 : 90],
    ];
    return rules.map(([name, rotation]) => {
      const degrees = (360 + base + rotation + (random() - 0.5) * 12) % 360;
      return {
        name,
        colour: hslColour(
          degrees,
          0.73 + random() * 0.2,
          0.43 + random() * 0.12,
        ),
      };
    });
  }

  const api = { analyse, inspect, recommended, suggest, accents, maxColours };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MKWRowPalette = api;
})(globalThis);
