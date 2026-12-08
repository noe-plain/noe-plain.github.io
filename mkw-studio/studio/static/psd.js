"use strict";
const rgb = (hex) => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
});
function psdArrangement() {
  const result = [];
  let top = 0,
    width = 0;
  for (const im of p.images) {
    let left = 0,
      rowHeight = 0;
    for (const b of p.boards.filter((b) => b.imageId === im.id)) {
      result.push({ b: clone(b), left, top });
      rowHeight = Math.max(rowHeight, b.h);
      left += b.w + 100;
    }
    if (left) width = Math.max(width, left - 100);
    top += rowHeight + 100;
  }
  return { boards: result, width, height: Math.max(1, top - 100) };
}
async function layerBitmap(b, key) {
  const block = textBlock(b);
  await prepareLogo(b);
  let left = 0,
    top = 0,
    w = b.w,
    h = b.h;
  if (
    !["image", "postAngle", "background", "textShadow", "sponsors"].includes(
      key,
    )
  ) {
    let r;
    if (key === "textShadow") r = MKWLayout.recordsRect(block.records);
    else if (key === "logoShadow" || key === "logo")
      r = MKWLayout.logoRect(b.elements.logo, logoAspects.get(b.id));
    else {
      const e = block.records.find((e) => e.key === key);
      r = MKWLayout.recordRect(e);
    }
    const fade =
      key === "logoShadow"
        ? LOGO_SHADOW_PADDING
        : key.endsWith("Shadow")
          ? 380
          : 2;
    left = Math.max(0, Math.floor(r.x - fade));
    top = Math.max(0, Math.floor(r.y - fade));
    w = Math.max(1, Math.min(b.w, Math.ceil(r.x + r.w + fade)) - left);
    h = Math.max(1, Math.min(b.h, Math.ceil(r.y + r.h + fade)) - top);
  }
  const canvas = makeCanvas(w, h),
    ctx = exportContext(canvas);
  ctx.translate(-left, -top);
  await paint(ctx, b, 1, { only: key });
  return { canvas, left, top };
}
function textLayerData(e, left, top, family, layout) {
  const ctx = makeCanvas(1, 1).getContext("2d");
  ctx.font = `${e.size}px ${fontFamily(e.role)}`;
  ctx.textBaseline = "alphabetic";
  const a = ctx.measureText("Mg").actualBoundingBoxAscent;
  ctx.textBaseline = "top";
  const baseline = a - ctx.measureText("Mg").actualBoundingBoxAscent;
  const angle = ((e.angle || 0) * Math.PI) / 180;
  const f = p.fonts.find((f) => f.role === e.role),
    name = fontStatus[e.role]
      ? f?.postscriptName ||
        f?.name.replace(/\.(otf|ttf|woff2?)$/i, "") ||
        e.role
      : e.role.startsWith("Harriet")
        ? "Georgia"
        : "ArialMT";
  const result = {
    text: (e.lines || e.text.split("\n")).join("\n"),
    transform: [
      Math.cos(angle),
      Math.sin(angle),
      -Math.sin(angle),
      Math.cos(angle),
      left + e.x - Math.sin(angle) * baseline,
      top + e.y + Math.cos(angle) * baseline,
    ],
    shapeType: "point",
    antiAlias: "smooth",
    style: {
      font: { name },
      fontSize: e.size,
      tracking: e.tracking || 0,
      horizontalScale: e.glyphScale || 1,
      underline: !!e.underline,
      strikethrough: !!e.strike,
      fillColor: rgb(e.color),
      autoLeading: false,
      leading: e.size * MKWLayout.lineHeight(e),
    },
    paragraphStyle: {
      justification: e.align === "justify" ? "justify-left" : e.align,
    },
    orientation: "horizontal",
  };
  if (family?.enabled && e.key === "copyright")
    result.style.fillColor = rgb(MKWFamily.copyrightColor(e.color));
  if (family?.enabled && e.key !== "copyright") {
    Object.assign(result.style, {
      autoKerning: false,
      kerning: 0,
      ligatures: false,
      strokeFlag: true,
      fillFlag: true,
      fillFirst: true,
      outlineWidth: MKWFamily.outlineWidth,
      strokeColor: rgb(MKWFamily.outline),
    });
    result.styleRuns = MKWFamily.runs(
      result.text,
      familyTextOffset(layout, e.key, family.offset),
    ).map((run) => ({
      length: run.length,
      style: { fillColor: rgb(run.color) },
    }));
  }
  return result;
}
async function withPSDProfile(buffer) {
  // Add Photoshop image resource 1039 (ICC), using the same sRGB profile as JPG.
  const profile = await exportSRGBProfile(),
    data = new Uint8Array(buffer),
    view = new DataView(buffer),
    offset = 30 + view.getUint32(26),
    length = view.getUint32(offset),
    resource = new Uint8Array(12 + profile.length + (profile.length % 2)),
    rv = new DataView(resource.buffer);
  resource.set([56, 66, 73, 77]);
  rv.setUint16(4, 1039);
  rv.setUint32(8, profile.length);
  resource.set(profile, 12);
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, length + resource.length);
  return new Blob(
    [
      data.subarray(0, offset),
      size,
      data.subarray(offset + 4, offset + 4 + length),
      resource,
      data.subarray(offset + 4 + length),
    ],
    { type: "image/vnd.adobe.photoshop" },
  );
}
let studioPSDLibrary;
function loadPSDLibrary() {
  if (typeof window.agPsd?.writePsd === "function")
    return Promise.resolve(window.agPsd);
  return (studioPSDLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = $("#psd-library").dataset.src;
    const failed = () => {
      script.remove();
      studioPSDLibrary = null;
      reject(
        Error(
          "Die PSD-Bibliothek konnte nicht geladen werden. Bitte die Verbindung prüfen und erneut exportieren.",
        ),
      );
    };
    script.onload = () => {
      if (typeof window.agPsd?.writePsd === "function") resolve(window.agPsd);
      else failed();
    };
    script.onerror = failed;
    document.head.append(script);
  }));
}
async function buildPSD(progress = () => {}) {
  if (p.carousel) return buildCarouselPSD(progress);
  const layout = psdArrangement();
  if (!layout.boards.length) throw Error("Bitte zuerst Bilder importieren.");
  if (
    layout.width > 30000 ||
    layout.height > 30000 ||
    layout.width * layout.height > 80000000
  )
    throw Error(
      "Dieses Projekt ist für eine einzelne PSD zu gross (max. 30 000 px je Seite / 80 Mio. Gesamtpixel). Bitte in kleinere MKW-Projekte aufteilen.",
    );
  const [codec] = await Promise.all([loadPSDLibrary(), document.fonts.ready]);
  const composite = makeCanvas(layout.width, layout.height),
    ctx = exportContext(composite);
  const psd = {
    width: layout.width,
    height: layout.height,
    canvas: composite,
    children: [],
    linkedFiles: [],
    artboards: {
      count: layout.boards.length,
      autoExpandEnabled: false,
      autoNestEnabled: false,
      autoPositionEnabled: false,
    },
    imageResources: {
      versionInfo: {
        hasRealMergedData: true,
        writerName: "MKW Sujet Studio",
        readerName: "Adobe Photoshop",
        fileVersion: 1,
      },
      resolutionInfo: {
        horizontalResolution: 72,
        verticalResolution: 72,
        horizontalResolutionUnit: "PPI",
        verticalResolutionUnit: "PPI",
        widthUnit: "Inches",
        heightUnit: "Inches",
      },
    },
  };
  const registry = MKWPSD.sources();
  psd.linkedFiles = registry.files;
  const boardCanvas = makeCanvas(1, 1),
    sponsorTones = new Map();
  for (const [index, { b, left, top }] of layout.boards.entries()) {
    progress(
      `Zeichenfläche ${index + 1} / ${layout.boards.length} vorbereiten …`,
    );
    await new Promise((r) => setTimeout(r, 0));
    const im = asset(b),
      children = [],
      textChildren = [],
      block = textBlock(b);
    if (boardCanvas.width !== b.w) boardCanvas.width = b.w;
    if (boardCanvas.height !== b.h) boardCanvas.height = b.h;
    const boardContext = exportContext(boardCanvas);
    boardContext.clearRect(0, 0, b.w, b.h);
    await paint(boardContext, b, 1, { sponsorTones });
    ctx.drawImage(boardCanvas, left, top);
    for (const key of [
      "sponsors",
      "logo",
      "logoShadow",
      "copyright",
      "subtitle",
      "title",
      "date",
      "textShadow",
      "postAngle",
      "image",
      "background",
    ]) {
      if (key === "sponsors") {
        const group = await MKWPSDPost.sponsors(
          b,
          left,
          top,
          registry,
          p,
          sponsorTones.get(b.id),
        );
        if (group) children.push(group);
        continue;
      }
      if (key === "postAngle") {
        if (b.angle?.enabled)
          children.push(await MKWPSDPost.angle(b, left, top, registry));
        continue;
      }
      if (b.family?.enabled && key === "logoShadow") continue;
      if (b.family?.enabled && key === "textShadow") {
        if (textChildren.length)
          children.push({
            name: "Text · Familienkonzert",
            opened: true,
            children: textChildren.reverse(),
          });
        continue;
      }
      const shadow = key.endsWith("Shadow"),
        e =
          key === "logo"
            ? b.elements.logo
            : block.records.find((e) => e.key === key);
      if (key === "logo" || key === "logoShadow") {
        if (!b.elements.logo.visible) continue;
      } else if (
        (shadow || MKWLayout.keys.includes(key)) &&
        (!block.records.length || (!shadow && !e))
      )
        continue;
      const bitmap = await layerBitmap(b, key),
        l = {
          name:
            key === "postAngle"
              ? "Winkel · Bildausschnitt (gerastert)"
              : key === "sponsors"
                ? "Sponsorleiste · gerastert"
                : key === "image"
                  ? im.name
                  : key === "background"
                    ? "Hintergrund"
                    : shadow
                      ? "Schatten · Kontur · 28 %"
                      : elementNames[key],
          left: left + bitmap.left,
          top: top + bitmap.top,
          canvas: bitmap.canvas,
          hidden: e ? !e.visible : false,
        };
      if (key === "background")
        MKWPSD.fill(
          l,
          b.family?.enabled ? b.family.background : b.bg,
          MKWPSD.rectangle(left, top, b.w, b.h),
        );
      if (shadow) {
        l.blendMode = "multiply";
        l.opacity = key === "textShadow" ? 0.42 : 0.28;
        if (key === "textShadow") l.name = "Textkontrast · Verlauf · 42 %";
      } else if (e && key !== "logo") {
        if (e.styled) {
          l.name += " · Typografie (gerastert)";
          const editable = {
            name: elementNames[key] + " · Text bearbeiten",
            hidden: true,
            text: MKWPSDPost.typography(e, b.elements[key], left, top),
          };
          const appearance = {
            ...l,
            name: "Darstellung · gerastert",
            hidden: false,
          };
          for (const field of Object.keys(l)) delete l[field];
          Object.assign(l, {
            name: elementNames[key],
            opened: false,
            hidden: !e.visible,
            children: [editable, appearance],
          });
        } else l.text = textLayerData(e, left, top, b.family, block);
      }
      if (key === "logo") {
        const bitmap = await logoImage(b.elements.logo),
          source = await MKWPSD.bitmapSource(
            bitmap,
            "logo:" + b.elements.logo.source,
            "Logo",
            Math.max(
              b.elements.logo.size,
              ...p.boards
                .filter(
                  (board) =>
                    board.elements.logo.source === b.elements.logo.source,
                )
                .map((board) => board.elements.logo.size),
            ),
          ),
          e = b.elements.logo,
          w = e.size,
          h = (w * source.height) / source.width;
        await MKWPSD.placed(l, registry, source, [
          left + e.x,
          top + e.y,
          left + e.x + w,
          top + e.y,
          left + e.x + w,
          top + e.y + h,
          left + e.x,
          top + e.y + h,
        ]);
      }
      if (key === "image") {
        const content = MKWSponsors.layout(b)?.content;
        if (content)
          l.vectorMask = {
            paths: [
              {
                open: false,
                operation: "combine",
                fillRule: "non-zero",
                knots: [
                  [left, top],
                  [left + content.w, top],
                  [left + content.w, top + content.h],
                  [left, top + content.h],
                ].map(([x, y]) => ({
                  linked: false,
                  points: [x, y, x, y, x, y],
                })),
              },
            ],
          };
        await MKWPSD.placed(
          l,
          registry,
          im,
          MKWPSD.photoTransform(im, b.image, left, top),
          l.vectorMask,
        );
      }
      if (MKWLayout.keys.includes(key) || key === "textShadow") {
        textChildren.push(l);
        if (key === "textShadow")
          children.push({
            name: "Text · Titelblock + Copyright",
            opened: true,
            children: textChildren.reverse(),
          });
      } else children.push(l);
    }
    const shadowIndex = children.findIndex((l) => l.blendMode === "multiply");
    if (shadowIndex >= 0) {
      const shadow = children.splice(shadowIndex, 1)[0];
      children.splice(
        children.findIndex((l) => l.placedLayer || l.name === "Winkel"),
        0,
        shadow,
      );
    }
    psd.children.push({
      name: `${String(index + 1).padStart(2, "0")} · ${im.name.replace(/\.[^.]+$/, "")} · ${MKW.ratio(b.w, b.h)}`,
      artboard: {
        rect: { left, top, right: left + b.w, bottom: top + b.h },
        color: rgb(b.family?.enabled ? b.family.background : b.bg),
        backgroundType: 4,
      },
      opened: true,
      children: children.reverse(),
    });
  }
  progress("PSD mit Zeichenflächen und Ebenen schreiben …");
  await new Promise((r) => setTimeout(r, 50));
  psd.children.reverse();
  const buffer = codec.writePsd(psd, {
    generateThumbnail: true,
    trimImageData: true,
  });
  return withPSDProfile(buffer);
}
$("#savePSD").onclick = async () => {
  if (busy) return;
  setSaveBusy(true);
  $("#psdStatus").classList.remove("save-error");
  MKWFields.notice($("#psdStatus"), "PSD wird vorbereitet …");
  try {
    // Open the native picker while the click still has user activation, before generating the PSD.
    const rowOnly =
        p.carousel?.pageStructure &&
        document.querySelector("#psdRowScope")?.value === "row",
      row = rowOnly ? carouselRow() : null,
      source = row
        ? {
            ...p,
            boards: p.boards.filter((_, i) =>
              row.ids.includes(p.carousel.artboards[i]?.id),
            ),
            carousel: MKWRowScope.extract(
              p.carousel,
              row.page.id,
              carouselPaintBounds,
            ),
          }
        : p;
    const name = row
        ? saveFileName("psd").replace(
            /\.psd$/i,
            `_R${String(p.carousel.pageStructure.artboardInfo.findIndex((a) => a.id === row.info.id) + 1).padStart(2, "0")}.psd`,
          )
        : saveFileName("psd"),
      handle = await chooseSaveTarget(name, "psd");
    const progress = (text) => ($("#psdStatus").textContent = text);
    const file = row
      ? await buildCarouselPSD(progress, source)
      : await buildPSD(progress);
    await writeSaveFile(handle, file, name);
    $("#psdStatus").textContent =
      (handle ? "PSD gespeichert." : "PSD-Download gestartet.") +
      (p.carousel
        ? " Zusammenhängendes Artwork, Ebenen, bearbeitbare Texte und Slide-Slices."
        : " Zeichenflächen, bearbeitbare Texte und eingebettete Bild-Smartobjekte.") +
      " Zum Weiterarbeiten hier zusätzlich MKW speichern.";
    status(
      handle
        ? "Photoshop-Datei unter gewähltem Namen gespeichert."
        : "Photoshop-Datei: Download gestartet.",
    );
  } catch (e) {
    MKWFields.notice(
      $("#psdStatus"),
      e.name === "AbortError"
        ? "Speichern abgebrochen."
        : "PSD konnte nicht gespeichert werden: " + e.message,
      e.name !== "AbortError",
    );
  } finally {
    setSaveBusy(false);
  }
};
$("#saveDialog").addEventListener("cancel", (ev) => {
  if (busy) ev.preventDefault();
});
