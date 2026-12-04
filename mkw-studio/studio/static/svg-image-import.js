"use strict";

// SVG artwork is decoded only as a detached image and only PNG pixels are stored.
const MKWSvgImageImport = (() => {
  const ns = "http://www.w3.org/2000/svg",
    xmlns = "http://www.w3.org/2000/xmlns/",
    limit = 2 * 1024 * 1024,
    maxEdge = 8192,
    maxPixels = 16000000,
    id = /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/,
    elements = new Set(
      "svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask".split(
        " ",
      ),
    ),
    presentation = new Set(
      "fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset opacity color clip-path clip-rule mask stop-color stop-opacity vector-effect display visibility".split(
        " ",
      ),
    ),
    attributes = new Set(
      "transform viewBox preserveAspectRatio width height x y x1 x2 y1 y2 cx cy fx fy r fr rx ry d points offset gradientTransform gradientUnits spreadMethod clipPathUnits maskUnits maskContentUnits".split(
        " ",
      ),
    ),
    refs = new Set(["fill", "stroke", "clip-path", "mask"]);
  const isSvg = (file) =>
    /\.svg$/i.test(file?.name || "") ||
    /^image\/svg\+xml(?:\s*;|$)/i.test(file?.type || "");
  const problem = (description) => Error("SVG: " + description);
  function pixels(value) {
    if (value === null || /^[+]?(?:\d+\.?\d*|\.\d+)%$/.test(value.trim()))
      return null;
    const m =
      /^([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|in|cm|mm|pt|pc|q)?$/i.exec(
        value.trim(),
      );
    if (!m || !Number.isFinite(+m[1]) || +m[1] <= 0)
      throw problem(
        "Die Breite und Höhe müssen gültig und grösser als null sein.",
      );
    const units = {
      px: 1,
      in: 96,
      cm: 96 / 2.54,
      mm: 96 / 25.4,
      pt: 96 / 72,
      pc: 16,
      q: 96 / 101.6,
    };
    return +m[1] * units[(m[2] || "px").toLowerCase()];
  }
  function dimensions(root) {
    let width = pixels(root.getAttribute("width")),
      height = pixels(root.getAttribute("height"));
    const box = root.getAttribute("viewBox");
    if (box !== null) {
      const b = box
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (
        b.length !== 4 ||
        b.some((n) => !Number.isFinite(n)) ||
        b[2] <= 0 ||
        b[3] <= 0
      )
        throw problem("Die viewBox enthält keine gültige Bildgrösse.");
      width ??= height === null ? b[2] : height * (b[2] / b[3]);
      height ??= width * (b[3] / b[2]);
    }
    if (!(width > 0 && height > 0))
      throw problem(
        "Speichere die Datei mit einer viewBox oder festen Bildmassen.",
      );
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    if (width > maxEdge || height > maxEdge || width * height > maxPixels)
      throw problem(
        "Das Bild ist zu gross. Erlaubt sind 8192 px pro Seite und 16 Megapixel.",
      );
    return { width, height };
  }
  function checkValue(name, raw, links) {
    const value = raw.trim();
    const link = /^url\(#([A-Za-z_][A-Za-z0-9_.:-]{0,127})\)$/.exec(value);
    if (link && refs.has(name)) {
      links.push([name, link[1]]);
      return value;
    }
    const functions = [...value.matchAll(/([\w-]+)\(/g)].map((m) => m[1]);
    const allowed = /Transform$|^transform$/.test(name)
      ? /^(matrix|translate|rotate|scale|skewX|skewY)$/
      : /^(rgb|rgba|hsl|hsla)$/;
    if (
      !/^[A-Za-z0-9\s.,#+%()\/-]*$/.test(value) ||
      value.includes("/*") ||
      functions.some((f) => !allowed.test(f))
    )
      throw problem(
        "Ein Stil oder Verweis kann nicht sicher als Bild übernommen werden.",
      );
    return value;
  }
  function prepare(source) {
    const input = source
      .replace(/^\uFEFF/, "")
      .replace(/^\s*<\?xml\s+[^?]*\?>/i, "");
    if (/<!DOCTYPE|<!ENTITY|<\?/i.test(input))
      throw problem(
        "Dokumenttypen, externe Inhalte und XML-Anweisungen werden nicht übernommen.",
      );
    const parsed = new DOMParser().parseFromString(input, "image/svg+xml"),
      original = parsed.documentElement;
    if (
      parsed.doctype ||
      original.localName !== "svg" ||
      original.namespaceURI !== ns ||
      parsed.querySelector("parsererror")
    )
      throw problem("Die Datei ist keine gültige SVG-Grafik.");
    const { width, height } = dimensions(original);
    const clean = document.implementation.createDocument(ns, "svg", null),
      ids = new Map(),
      links = [];
    let count = 0;
    function copy(node, target, depth, inDefinition = false) {
      inDefinition ||=
        /^(defs|clipPath|mask|linearGradient|radialGradient)$/.test(
          node.localName,
        );
      const countBeforeLinks = links.length;
      if (++count > 4000 || depth > 40)
        throw problem(
          "Die Grafik ist zu komplex. Vereinfache sie vor dem Import.",
        );
      if (
        node.namespaceURI !== ns ||
        !elements.has(node.localName) ||
        (node.localName === "svg" && depth)
      )
        throw problem(
          "Nur statische Formen, Verläufe und Masken werden unterstützt. Wandle Text in Pfade um und entferne externe Inhalte.",
        );
      for (const a of node.attributes) {
        if (
          a.namespaceURI === xmlns ||
          /^(class|version|role|aria-[\w-]+)$/.test(a.name)
        )
          continue;
        if (a.namespaceURI)
          throw problem(
            "Verknüpfungen und spezielle SVG-Erweiterungen werden nicht unterstützt.",
          );
        if (a.name === "id") {
          if (!id.test(a.value) || ids.has(a.value))
            throw problem(
              "Eine interne Kennung ist ungültig oder mehrfach vorhanden.",
            );
          ids.set(a.value, node);
          target.setAttribute("id", a.value);
        } else if (a.name === "style") {
          for (const declaration of a.value.split(";")) {
            if (!declaration.trim()) continue;
            const pair = declaration.split(":"),
              key = pair[0].trim();
            if (pair.length !== 2 || !presentation.has(key))
              throw problem("Ein eingebetteter Stil wird nicht unterstützt.");
            target.style.setProperty(key, checkValue(key, pair[1], links));
          }
        } else if (presentation.has(a.name) || attributes.has(a.name)) {
          target.setAttribute(a.name, checkValue(a.name, a.value, links));
        } else {
          throw problem(
            "Die Grafik enthält eine nicht unterstützte Eigenschaft.",
          );
        }
      }
      if (inDefinition && links.length !== countBeforeLinks)
        throw problem("Verschachtelte Effektverweise werden nicht übernommen.");
      for (const child of node.children) {
        if (
          child.namespaceURI === ns &&
          /^(title|desc|metadata)$/.test(child.localName)
        )
          continue;
        const safe = clean.createElementNS(ns, child.localName);
        copy(child, safe, depth + 1, inDefinition);
        target.append(safe);
      }
    }
    const svg = clean.documentElement;
    copy(original, svg, 0);
    for (const [property, link] of links) {
      const type = ids.get(link)?.localName;
      const expected =
        property === "clip-path"
          ? ["clipPath"]
          : property === "mask"
            ? ["mask"]
            : ["linearGradient", "radialGradient"];
      if (!expected.includes(type))
        throw problem(
          "Ein interner Verweis fehlt oder zeigt nicht auf den erwarteten SVG-Effekt.",
        );
    }
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    return {
      width,
      height,
      safeXml: new XMLSerializer().serializeToString(svg),
    };
  }
  async function rasterize(file) {
    if (file.size > limit)
      throw problem("Die SVG-Datei darf höchstens 2 MB gross sein.");
    const { width, height, safeXml } = prepare(await file.text()),
      url = URL.createObjectURL(new Blob([safeXml], { type: "image/svg+xml" })),
      bitmap = new Image();
    try {
      bitmap.src = url;
      await bitmap.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      try {
        canvas.getContext("2d", { colorSpace: "srgb" }).drawImage(bitmap, 0, 0);
        const blob = await new Promise((resolve, reject) =>
          canvas.toBlob(
            (value) =>
              value
                ? resolve(value)
                : reject(problem("Das Bild konnte nicht übernommen werden.")),
            "image/png",
          ),
        );
        return {
          data: await dataURL(blob),
          width,
          height,
          warning: "SVG als Pixelbild übernommen.",
          captureDate: "",
          captureDay: "",
        };
      } finally {
        canvas.width = canvas.height = 0;
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return Object.freeze({ isSvg, rasterize });
})();
