/* Convert compatible Studio text semantics, never visual line breaks, to IDML. */
(function (root) {
  "use strict";
  const fonts = new Map([
    ["Arial", ["Arial", "Regular"]],
    ["Georgia", ["Georgia", "Regular"]],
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
  function map(o, layout, sourceRuns) {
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
    if (
      source.length > 100 ||
      !Array.isArray(layout.lines) ||
      layout.lines.length < source.length ||
      layout.lines.length > 250
    )
      return null;
    const paragraphs = [];
    let lineIndex = 0;
    let offset = 0;
    for (const [i, text] of source.entries()) {
      const lines = [];
      while (layout.lines[lineIndex]?.paragraph === i)
        lines.push(layout.lines[lineIndex++]);
      const line = lines[0];
      const paragraph = o.textStyles?.[i];
      // Preserve authored paragraphs. InDesign can compose wraps using the
      // original characters and ranges instead of baked-in Canvas line breaks.
      if (
        invalidText.test(text) ||
        !line ||
        !Object.hasOwn(align, line.align) ||
        lines.some(
          (row, n) =>
            row.index !== n ||
            row.align !== line.align ||
            row.hyphen ||
            !finite(row.leading, 1, 4000) ||
            !finite(row.width, 0, o.w) ||
            !Array.isArray(row.runs) ||
            (text.length > 0 && !row.runs.length) ||
            row.runs.length > 100,
        ) ||
        lines.map((row) => row.raw).join("") !== text
      )
        return null;
      const spaceBefore = paragraph?.spaceBefore ?? 0;
      const spaceAfter = paragraph?.spaceAfter ?? 0;
      if (!finite(spaceBefore, 0, 4000) || !finite(spaceAfter, 0, 4000))
        return null;
      const meta = {
        justification: align[line.align],
        spaceBefore: pt(spaceBefore),
        spaceAfter: pt(spaceAfter),
      };
      if (text === "") {
        const face = fonts.get(o.font);
        const color = o.color;
        if (
          lines.length !== 1 ||
          !face ||
          !finite(line.size, 6, 400) ||
          !/^#[0-9a-f]{6}$/i.test(color ?? "")
        )
          return null;
        paragraphs.push({
          ...meta,
          blank: true,
          runs: [
            {
              text: "",
              fontFamily: face[0],
              fontStyle: face[1],
              size: pt(line.size),
              color: color.toLowerCase(),
              leading: pt(line.leading),
              tracking: 0,
              baselineShift: 0,
              underline: false,
              strike: false,
            },
          ],
        });
        offset++;
        continue;
      }
      const exactLine =
        lines.length === 1 && line.runs.map((r) => r.raw).join("") === text;
      const styles = exactLine
        ? line.runs
        : sourceRuns?.(text, offset, line.size);
      if (!styles?.length || styles.length > 100) return null;
      const runs = [];
      let cursor = offset;
      let visualLine = 0;
      let lineEnd = offset + line.raw.length;
      for (const run of styles) {
        const face = fonts.get(run.font);
        // Keep authored case in the story and apply InDesign's native All Caps.
        // Expanding glyphs (e.g. ß → SS) can differ between text engines.
        const nativeCaps = !!run.uppercase;
        const expected =
          nativeCaps && typeof run.raw === "string"
            ? run.raw.toLocaleUpperCase("de-CH")
            : run.raw;
        if (
          !face ||
          run.text !== expected ||
          !run.raw ||
          (nativeCaps && expected.length !== run.raw.length) ||
          run.family ||
          run.familyStrokeOnTop ||
          run.virtualHyphen ||
          run.start !== cursor ||
          run.end !== cursor + run.raw.length ||
          run.raw !== o.text.slice(run.start, run.end) ||
          (run.script &&
            !["normal", "superscript", "subscript"].includes(run.script)) ||
          !finite(run.size, 6, 400) ||
          !finite(run.tracking ?? 0, -1000, 1000) ||
          !finite(run.rise ?? 0, -400, 400) ||
          !/^#[0-9a-f]{6}$/i.test(run.color)
        )
          return null;
        let start = run.start;
        while (start < run.end) {
          while (start >= lineEnd) {
            visualLine++;
            if (!lines[visualLine]) return null;
            lineEnd += lines[visualLine].raw.length;
          }
          const end = Math.min(run.end, lineEnd);
          if (runs.length >= 100) return null;
          runs.push({
            text: o.text.slice(start, end),
            fontFamily: face[0],
            fontStyle: face[1],
            size: pt(run.size),
            color: run.color.toLowerCase(),
            leading: pt(lines[visualLine].leading),
            tracking: run.tracking ?? 0,
            baselineShift: pt(run.rise ?? 0),
            underline: !!run.underline,
            strike: !!run.strike,
            ...(nativeCaps ? { capitalization: "AllCaps" } : {}),
          });
          start = end;
        }
        cursor = run.end;
      }
      if (cursor !== offset + text.length) return null;
      paragraphs.push({ ...meta, runs });
      offset += text.length + 1;
    }
    return lineIndex === layout.lines.length ? paragraphs : null;
  }
  // InDesign adds paragraph spacing to the incoming baseline distance.
  // The mapped runs already follow the measured wraps, with spaces intact.
  function alignBaselines(paragraphs, layout, baselineForSize) {
    const baselines = layout.lines.map((line) =>
      pt(line.y + baselineForSize(line.size)),
    );
    const firstBaseline = baselines[0];
    if (!finite(firstBaseline, 0.5, pt(layout.height))) return null;
    let lineIndex = 0;
    const adjusted = [];
    for (const [index, paragraph] of paragraphs.entries()) {
      const runs = [];
      let consumed = 0;
      let line = layout.lines[lineIndex];
      if (line?.paragraph !== index || line.index !== 0) return null;
      for (const run of paragraph.runs) {
        if (consumed === line.raw.length && !paragraph.blank) {
          line = layout.lines[++lineIndex];
          consumed = 0;
          if (line?.paragraph !== index) return null;
        }
        consumed += run.text.length;
        if (consumed > line.raw.length) return null;
        const spacing =
          line.index === 0 && index > 0
            ? paragraphs[index - 1].spaceAfter + paragraph.spaceBefore
            : 0;
        const leading = lineIndex
          ? Number(
              (
                baselines[lineIndex] -
                baselines[lineIndex - 1] -
                spacing
              ).toFixed(3),
            )
          : run.leading;
        if (!finite(leading, 0.5, 3000)) return null;
        runs.push({ ...run, leading });
      }
      if (consumed !== line.raw.length) return null;
      adjusted.push({ ...paragraph, runs });
      lineIndex++;
    }
    return lineIndex === layout.lines.length
      ? { firstBaseline, paragraphs: adjusted }
      : null;
  }
  // InDesign allows a hanging first line only inside the left indent.
  // Extend the frame into the available margin, keeping its right edge fixed.
  function opticalMargins(paragraphs, layout, availableLeft, width) {
    if (
      !layout.lines.some((line) => line.opticalAlign && line.align === "left")
    )
      return null;
    const offsets = paragraphs.map(() => []);
    let shift = 0;
    for (const line of layout.lines) {
      const x = line.opticalAlign && line.align === "left" ? line.x : 0;
      if (!finite(x, -availableLeft, width - 1)) return null;
      shift = Math.min(shift, x);
      offsets[line.paragraph].push(x);
    }
    const adjusted = paragraphs.map((paragraph, index) => {
      const [first, rest = first] = offsets[index];
      const leftIndent = pt(rest - shift);
      const firstLineIndent = pt(first - shift) - leftIndent;
      return {
        ...paragraph,
        leftIndent,
        firstLineIndent: Number(firstLineIndent.toFixed(3)),
      };
    });
    return { shift, paragraphs: adjusted };
  }
  const api = Object.freeze({ map, alignBaselines, opticalMargins });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWIDMLTextModel = api;
})(globalThis);
