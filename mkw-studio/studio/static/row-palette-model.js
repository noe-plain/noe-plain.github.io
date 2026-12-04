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

  const api = { analyse, maxColours };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MKWRowPalette = api;
})(globalThis);
