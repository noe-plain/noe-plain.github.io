import { readFile, writeFile, rm } from "node:fs/promises";

// Optional, operator-approved local assets. Only accept the direct outline
// export shape used by the two supplied artwork variants. Do not pass through
// any XML, metadata, links, style, or markup from source files.
export function normaliseWordmark(source) {
  if (source.length > 64_000) throw Error("Unexpectedly large vector artwork.");
  const xml = /^(?:<\?xml version="1.0" encoding="UTF-8"\?>\s*)?<svg [^<>]*viewBox="0 0 ([0-9.]+) ([0-9.]+)"[^<>]*>\s*([\s\S]*?)\s*<\/svg>\s*$/.exec(source.trim());
  if (!xml || +xml[1] < 10 || +xml[1] > 1000 || +xml[2] < 10 || +xml[2] > 1000)
    throw Error("Unexpected vector view box.");
  const outlines = [];
  let colour;
  const leftover = xml[3].replaceAll(/<path fill-rule="nonzero" fill="rgb\(([0-9.]+)%, ([0-9.]+)%, ([0-9.]+)%\)" fill-opacity="1" d="([MLCZmlcz0-9.,\s-]+)"\s*\/>/g,
    (_, r, g, b, d) => {
      const rgb = [r,g,b].map(Number);
      if (!rgb.every((v) => Number.isFinite(v) && v >= 0 && v <= 100)) throw Error("Unexpected fill colour.");
      const fill = "#" + rgb.map((v) => Math.round(v * 2.55).toString(16).padStart(2,"0")).join("");
      if (colour && fill !== colour) throw Error("Wordmark must be monochrome.");
      colour = fill;
      outlines.push(d.trim());
      return "";
    });
  if (leftover.trim() || !outlines.length || outlines.length > 100)
    throw Error("Wordmark must consist only of simple outlined vector paths.");
  return { width:+xml[1], height:+xml[2], outlines, colour };
}

export async function prepareBrand(out) {
  const positive = process.env.DOSSIER_BRAND_POSITIVE_SVG;
  const negative = process.env.DOSSIER_BRAND_NEGATIVE_SVG;
  if (!positive && !negative) {
    for (const mode of ["positive", "negative"]) await rm(new URL("brand-" + mode + ".svg", out), {force:true});
    return false;
  }
  if (!positive || !negative) throw Error("Provide both approved artwork variants.");
  const [dark, light] = await Promise.all([positive, negative].map(async (path) => normaliseWordmark(await readFile(path, "utf8"))));
  if (Math.abs(dark.width / dark.height - 618.328 / 118.017) > 0.001 ||
      light.width !== dark.width || light.height !== dark.height ||
      JSON.stringify(light.outlines) !== JSON.stringify(dark.outlines) ||
      light.colour !== "#ffffff" || dark.colour !== "#231f20")
    throw Error("Expected the matching positive and negative master wordmarks.");
  for (const [mode, mark] of [["positive",dark],["negative",light]]) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + mark.width + ' ' + mark.height + '" width="' + mark.width + '" height="' + mark.height + '">' +
      mark.outlines.map((d) => '<path fill="' + mark.colour + '" d="' + d + '"/>').join("") + "</svg>";
    await writeFile(new URL("brand-" + mode + ".svg", out), svg);
  }
  return true;
}
