/* Convert compatible Studio text semantics, never visual line breaks, to IDML. */
(function (root) {
  "use strict";
  const fonts = new Map([
    ["Arial", ["Arial", "Regular"]],
    ["Replica LL", ["Replica LL", "Bold"]],
    ["Replica LL Regular", ["Replica LL", "Regular"]],
    ["Replica LL Light", ["Replica LL", "Light"]],
    ["Harriet Regular", ["Harriet v2 Text", "Regular"]],
    ["Harriet", ["Harriet Text", "Bold"]],
    ["Harriet Italic", ["Harriet Text", "Bold Italic"]],
  ]);
  const align = {
    left: "LeftAlign",
    center: "CenterAlign",
    right: "RightAlign",
  };
  const pt = (px) => Math.round(px * 750) / 1000;
  const finite = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
  const invalidText =
    /[\u0000-\u001f\u007f\u0085\u2028\u2029\ud800-\udfff\ufffe\uffff]/u;
  function map(o, layout) {
    if (
      typeof o?.text !== "string" ||
      !o.text.trim() ||
      o.text.length > 10000 ||
      (o.textAlpha ?? 1) !== 1 ||
      (o.textAnchor && o.textAnchor !== "top") ||
      !finite(o.w, 1, 4000) ||
      !finite(o.h, 1, 4000) ||
      !finite(layout?.height, 0, o.h)
    )
      return null;
    const source = o.text.split("\n");
    if (source.length > 100 || layout.lines?.length !== source.length)
      return null;
    const paragraphs = [];
    let offset = 0;
    for (const [i, text] of source.entries()) {
      const line = layout.lines[i];
      const paragraph = o.textStyles?.[i];
      // Let InDesign compose these paragraphs, but require headroom against
      // unintended wrap. Explicit blank paragraphs and Canvas-only shaping
      // must not silently disappear or change.
      if (
        !text ||
        text !== text.trim() ||
        invalidText.test(text) ||
        line.paragraph !== i ||
        line.index !== 0 ||
        line.raw !== text ||
        line.opticalAlign ||
        line.hyphen ||
        !Object.hasOwn(align, line.align) ||
        !finite(line.leading, 1, 4000) ||
        !finite(line.width, 0, o.w) ||
        !Array.isArray(line.runs) ||
        !line.runs.length ||
        line.runs.length > 100 ||
        line.runs.map((r) => r.raw).join("") !== text ||
        line.width + Math.max(...line.runs.map((r) => r.size)) * 0.4 > o.w
      )
        return null;
      const runs = [];
      let cursor = offset;
      for (const run of line.runs) {
        const face = fonts.get(run.font);
        if (
          !face ||
          run.text !== run.raw ||
          !run.raw ||
          run.family ||
          run.familyStrokeOnTop ||
          run.virtualHyphen ||
          run.start !== cursor ||
          run.end !== cursor + run.raw.length ||
          (run.script && run.script !== "normal") ||
          !finite(run.size, 6, 400) ||
          !finite(run.tracking ?? 0, -1000, 1000) ||
          !finite(run.rise ?? 0, -400, 400) ||
          !/^#[0-9a-f]{6}$/i.test(run.color)
        )
          return null;
        runs.push({
          text: run.raw,
          fontFamily: face[0],
          fontStyle: face[1],
          size: pt(run.size),
          color: run.color.toLowerCase(),
          leading: pt(line.leading),
          tracking: run.tracking ?? 0,
          baselineShift: pt(run.rise ?? 0),
          underline: !!run.underline,
          strike: !!run.strike,
        });
        cursor = run.end;
      }
      const spaceBefore = paragraph?.spaceBefore ?? 0;
      const spaceAfter = paragraph?.spaceAfter ?? 0;
      if (!finite(spaceBefore, 0, 4000) || !finite(spaceAfter, 0, 4000))
        return null;
      paragraphs.push({
        justification: align[line.align],
        spaceBefore: pt(spaceBefore),
        spaceAfter: pt(spaceAfter),
        runs,
      });
      offset += text.length + 1;
    }
    return paragraphs;
  }
  const api = Object.freeze({ map });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWIDMLTextModel = api;
})(globalThis);
