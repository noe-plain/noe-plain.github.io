/* Experimental IDML packages. No DOM, project mutation or editor command. */
(function (root) {
  "use strict";
  const namespace = "http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging";
  const mime = "application/vnd.adobe.indesign-idml-package";
  const encoder = new TextEncoder();
  function xml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[c],
    );
  }
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    const chunks = [],
      central = [];
    let offset = 0,
      centralLength = 0;
    for (const [name, content] of files) {
      const path = encoder.encode(name),
        data = encoder.encode(content),
        crc = crc32(data);
      const local = new Uint8Array(30 + path.length),
        view = new DataView(local.buffer);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(10, 0, true);
      view.setUint16(12, 33, true);
      view.setUint32(14, crc, true);
      view.setUint32(18, data.length, true);
      view.setUint32(22, data.length, true);
      view.setUint16(26, path.length, true);
      local.set(path, 30);
      const entry = new Uint8Array(46 + path.length),
        cv = new DataView(entry.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(14, 33, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, path.length, true);
      cv.setUint32(42, offset, true);
      entry.set(path, 46);
      chunks.push(local, data);
      central.push(entry);
      offset += local.length + data.length;
      centralLength += entry.length;
    }
    const end = new Uint8Array(22),
      ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralLength, true);
    ev.setUint32(16, offset, true);
    const result = new Uint8Array(offset + centralLength + end.length);
    let position = 0;
    for (const chunk of [...chunks, ...central, end]) {
      result.set(chunk, position);
      position += chunk.length;
    }
    return result;
  }
  function pageSize(w, h) {
    if (![w, h].every((v) => Number.isInteger(v) && v >= 240 && v <= 4000))
      throw Error(
        "Seitenformat: ganze Pixelwerte von 240 bis 4000 erforderlich.",
      );
    return { width: w * 0.75, height: h * 0.75 };
  }
  function validateName(name) {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 80 ||
      /[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/u.test(
        name.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""),
      )
    )
      throw Error("Ungültiger Dokumentname.");
  }
  const part = (kind, body) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><idPkg:${kind} xmlns:idPkg="${namespace}" DOMVersion="21.5">${body}</idPkg:${kind}>`;
  const position = (x, y) => {
    const pair = `${x} ${y}`;
    return `<PathPointType Anchor="${pair}" LeftDirection="${pair}" RightDirection="${pair}"/>`;
  };
  function graphicFrame(
    {
      base64,
      width,
      height,
      x,
      y,
      w,
      h,
      scale,
      dx,
      dy,
      name = "MKW-IDML-Pruefgrafik.png",
      polygon,
    },
    suffix,
  ) {
    const element = polygon ? "Polygon" : "Rectangle",
      corners = polygon
        ? polygon.map(({ x, y }) => position(x, y)).join("")
        : [position(0, 0), position(0, h), position(w, h), position(w, 0)].join(
            "",
          ),
      png = "$ID/Portable Network Graphics (PNG)";
    return `<${element} Self="u${element}${suffix}" ItemLayer="uLayer" ContentType="GraphicType" ItemTransform="1 0 0 1 ${x} ${y}" FillColor="Swatch/None" StrokeColor="Swatch/None" StrokeWeight="0"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties><Image Self="uImage${suffix}" ImageTypeName="${png}" Space="$ID/#Links_RGB" ActualPpi="72 72" ItemTransform="${scale} 0 0 ${scale} ${dx} ${dy}"><Properties><Contents><![CDATA[${base64}]]></Contents><GraphicBounds Left="0" Top="0" Right="${width}" Bottom="${height}"/></Properties><Link Self="uLink${suffix}" LinkResourceURI="file:/${xml(name)}" LinkResourceFormat="${png}" StoredState="Embedded" CanEmbed="true" CanUnembed="true" ImportPolicy="NoAutoImport" ExportPolicy="NoAutoExport"/></Image></${element}>`;
  }
  function validateGraphic(graphic, size) {
    if (graphic === undefined) return undefined;
    if (!graphic || typeof graphic !== "object")
      throw Error("Ungültiges Prüfbild.");
    const { base64, x, y, w, h, scale, dx, dy } = graphic;
    if (
      typeof base64 !== "string" ||
      base64.length > 800000 ||
      base64.length < 64 ||
      base64.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
    )
      throw Error("Ein kleines PNG in Base64 ist erforderlich.");
    const header = atob(base64.slice(0, 32));
    if (
      header.slice(0, 8) !== "\x89PNG\r\n\x1a\n" ||
      header.slice(8, 16) !== "\0\0\0\rIHDR"
    )
      throw Error("Das Prüfbild ist kein PNG.");
    const read = (i) =>
        header.charCodeAt(i) * 0x1000000 +
        header.charCodeAt(i + 1) * 0x10000 +
        header.charCodeAt(i + 2) * 0x100 +
        header.charCodeAt(i + 3),
      width = read(16),
      height = read(20);
    if (!width || !height || width > 2048 || height > 2048)
      throw Error("Das Prüfbild ist zu gross.");
    if (
      ![x, y, w, h, scale, dx, dy].every(Number.isFinite) ||
      x < 0 ||
      y < 72 ||
      w <= 0 ||
      h <= 0 ||
      x + w > size.width ||
      y + h > size.height ||
      scale < 0.1 ||
      scale > 8 ||
      dx > 0 ||
      dy > 0 ||
      dx + width * scale < w ||
      dy + height * scale < h
    )
      throw Error(
        "Bildposition oder Ausschnitt liegen ausserhalb des Prüfrahmens.",
      );
    return { base64, x, y, w, h, scale, dx, dy, width, height };
  }
  function spreadParts(
    { width, height, text, y = 0, graphic, bold = false },
    index,
    plural,
  ) {
    const number = index + 1,
      suffix = plural ? String(number) : "",
      withText = text !== undefined,
      storyId = "uStory" + suffix,
      storyPath = "Stories/Story_" + storyId + ".xml",
      spreadId = "uSpread" + suffix,
      spreadPath = "Spreads/Spread_" + spreadId + ".xml";
    const points = withText
      ? [
          position(36, 36),
          position(36, height - 36),
          position(width - 36, height - 36),
          position(width - 36, 36),
        ].join("")
      : "";
    const frame = withText
      ? `<TextFrame Self="uFrame${suffix}" ItemLayer="uLayer" ParentStory="${storyId}" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ItemTransform="1 0 0 1 0 0"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${points}</PathPointArray></GeometryPathType></PathGeometry></Properties></TextFrame>`
      : "";
    const spread = part(
      "Spread",
      `<Spread Self="${spreadId}" PageCount="1" BindingLocation="0" AllowPageShuffle="false" ItemTransform="1 0 0 1 0 ${y}"><Page Self="uPage${suffix}" Name="${number}" AppliedMaster="n" GeometricBounds="0 0 ${height} ${width}" ItemTransform="1 0 0 1 0 0"><MarginPreference ColumnCount="1" ColumnGutter="0" Top="0" Bottom="0" Left="0" Right="0" ColumnsPositions="0 ${width}"/></Page>${frame}${graphic ? graphicFrame(graphic, suffix) : ""}</Spread>`,
    );
    const story = withText
      ? part(
          "Story",
          `<Story Self="${storyId}"><ParagraphStyleRange><CharacterStyleRange PointSize="${bold ? 26 : 18}" FontStyle="${bold ? "Bold" : "Regular"}"><Properties><AppliedFont type="string">Arial</AppliedFont></Properties><Content>${xml(text)}</Content></CharacterStyleRange></ParagraphStyleRange></Story>`,
        )
      : null;
    return { spreadPath, spread, storyId, storyPath, story };
  }
  // Plain shapes are real page items, not pictures of vectors.
  const fillReference = (color) =>
    color === "#000000" ? "Color/Black" : "Color/RGB" + color.slice(1);
  function solidShape(item, suffix) {
    const element = item.polygon ? "Polygon" : "Rectangle",
      corners = item.polygon
        ? item.polygon.map(({ x, y }) => position(x, y)).join("")
        : [
            position(0, 0),
            position(0, item.h),
            position(item.w, item.h),
            position(item.w, 0),
          ].join("");
    return `<${element} Self="u${element}${suffix}" ItemLayer="uLayer" ContentType="Unassigned" ItemTransform="1 0 0 1 ${item.x} ${item.y}" FillColor="${fillReference(item.color)}" StrokeColor="Swatch/None" StrokeWeight="0"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties></${element}>`;
  }
  function studioParts(page, index) {
    const { width, height, items, y } = page,
      number = index + 1,
      spreadId = "uSpreadStudio" + number,
      spreadPath = "Spreads/Spread_" + spreadId + ".xml",
      stories = [];
    const elements = items
      .map((item, i) => {
        const suffix = "Studio" + number + "Item" + i;
        if (item.kind === "image") return graphicFrame(item, suffix);
        if (item.kind === "rect") return solidShape(item, suffix);
        const storyId = "uStory" + suffix,
          storyPath = "Stories/Story_" + storyId + ".xml",
          fill = fillReference(item.color),
          story = part(
            "Story",
            `<Story Self="${storyId}"><ParagraphStyleRange Justification="LeftAlign"><CharacterStyleRange FontStyle="Regular" PointSize="${item.size}" FillColor="${fill}"><Properties><AppliedFont type="string">Arial</AppliedFont></Properties><Content>${xml(item.text)}</Content></CharacterStyleRange></ParagraphStyleRange></Story>`,
          ),
          corners = [
            position(0, 0),
            position(0, item.h),
            position(item.w, item.h),
            position(item.w, 0),
          ].join("");
        stories.push({ storyId, storyPath, story });
        return `<TextFrame Self="uFrame${suffix}" ItemLayer="uLayer" ParentStory="${storyId}" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ItemTransform="1 0 0 1 ${item.x} ${item.y}"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties></TextFrame>`;
      })
      .join("");
    const spread = part(
      "Spread",
      `<Spread Self="${spreadId}" PageCount="1" BindingLocation="0" AllowPageShuffle="false" ItemTransform="1 0 0 1 0 ${y}"><Page Self="uPageStudio${number}" Name="${number}" AppliedMaster="n" GeometricBounds="0 0 ${height} ${width}" ItemTransform="1 0 0 1 0 0"><MarginPreference ColumnCount="1" ColumnGutter="0" Top="0" Bottom="0" Left="0" Right="0" ColumnsPositions="0 ${width}"/></Page>${elements}</Spread>`,
    );
    return { spread, spreadPath, stories };
  }
  function documentPackage(name, pages) {
    validateName(name);
    // InDesign seeds a blank document from this preference before reading
    // the declared spreads. A value above 1 can prepend surplus blank pages.
    const { width, height } = pages[0],
      count = pages.length,
      parts = pages.map((page, index) =>
        page.items
          ? studioParts(page, index)
          : spreadParts(page, index, count > 1),
      ),
      stories = parts.flatMap(
        (entry) => entry.stories ?? (entry.story === null ? [] : [entry]),
      ),
      colors = [
        ...new Set(
          pages.flatMap((page) =>
            (page.items ?? [])
              .filter(
                ({ kind, color }) =>
                  ["text", "rect"].includes(kind) && color !== "#000000",
              )
              .map(({ color }) => color.slice(1)),
          ),
        ),
      ];
    const colorXML = colors
      .map((color) => {
        const rgb = color
          .match(/../g)
          .map((byte) => parseInt(byte, 16))
          .join(" ");
        return `<Color Self="Color/RGB${color}" Name="RGB ${color}" Model="Process" Space="RGB" ColorValue="${rgb}"/>`;
      })
      .join("");
    return zip([
      ["mimetype", mime],
      [
        "META-INF/container.xml",
        `<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="designmap.xml" media-type="text/xml"/></rootfiles></container>`,
      ],
      [
        "designmap.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><?aid style="50" type="document" readerVersion="6.0" featureSet="257"?><Document xmlns:idPkg="${namespace}" DOMVersion="21.5" Self="d" StoryList="${stories.map(({ storyId }) => storyId).join(" ")}" Name="${xml(name)}" ActiveLayer="uLayer"><idPkg:Graphic src="Resources/Graphic.xml"/><idPkg:Fonts src="Resources/Fonts.xml"/><idPkg:Styles src="Resources/Styles.xml"/><idPkg:Preferences src="Resources/Preferences.xml"/><Layer Self="uLayer" Name="MKW" Visible="true" Locked="false" Printable="true"/>${parts.map(({ spreadPath }) => `<idPkg:Spread src="${spreadPath}"/>`).join("")}${stories.map(({ storyPath }) => `<idPkg:Story src="${storyPath}"/>`).join("")}</Document>`,
      ],
      ["Resources/Graphic.xml", part("Graphic", colorXML)],
      ["Resources/Fonts.xml", part("Fonts", "")],
      ["Resources/Styles.xml", part("Styles", "")],
      [
        "Resources/Preferences.xml",
        part(
          "Preferences",
          `<DocumentPreference PageWidth="${width}" PageHeight="${height}" PagesPerDocument="1" FacingPages="false" AllowPageShuffle="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0"/>`,
        ),
      ],
      ...parts.map(({ spreadPath, spread }) => [spreadPath, spread]),
      ...stories.map(({ storyPath, story }) => [storyPath, story]),
    ]);
  }
  function emptyPage({ w, h, name = "MKW IDML Test" } = {}) {
    return documentPackage(name, [pageSize(w, h)]);
  }
  function validateText(text) {
    if (
      typeof text !== "string" ||
      !text.trim() ||
      Array.from(text).length > 150 ||
      /[\u0000-\u001f\u007f\u0085\u2028\u2029\ud800-\udfff\ufffe\uffff]/u.test(
        text,
      )
    )
      throw Error(
        "Ein einzelner kurzer Absatz ohne Steuerzeichen ist erforderlich.",
      );
  }
  function oneTextFrame({ w, h, name = "MKW IDML Test", text } = {}) {
    validateText(text);
    return documentPackage(name, [{ ...pageSize(w, h), text }]);
  }
  // This stage deliberately uses one upright page and one story per spread.
  function textFramePerPage({ name = "MKW IDML Seitentest", pages } = {}) {
    if (!Array.isArray(pages) || pages.length < 2 || pages.length > 8)
      throw Error(
        "Für den Mehrseitentest sind zwei bis acht Einzelseiten erforderlich.",
      );
    let y = 0;
    const layout = Array.from(pages, (page) => {
      if (!page || typeof page !== "object") throw Error("Ungültige Seite.");
      const { w, h, text, graphic, bold = false } = page,
        size = pageSize(w, h);
      validateText(text);
      if (typeof bold !== "boolean")
        throw Error("Ungültige Schriftformatierung.");
      const next = {
        ...size,
        text,
        y,
        graphic: validateGraphic(graphic, size),
        bold,
      };
      y += size.height + 72;
      return next;
    });
    return documentPackage(name, layout);
  }
  // Separate from the native-validated reference constructors: keep their bytes stable.
  function studioDocument({ name, pages }) {
    if (!Array.isArray(pages) || !pages.length || pages.length > 20)
      throw Error("Für IDML sind 1 bis 20 Seiten pro Datei möglich.");
    let y = 0,
      base64Total = 0;
    const prepared = Array.from(pages, (page) => {
      const size = pageSize(page.w, page.h);
      if (!Array.isArray(page.items) || page.items.length > 120)
        throw Error("Zu viele Inhalte auf einer IDML-Seite.");
      const items = Array.from(page.items, (item) => {
        if (!item) throw Error("Ungültiges IDML-Element.");
        const { kind, x, y, w, h } = item;
        if (
          ![x, y, w, h].every(Number.isFinite) ||
          x < 0 ||
          y < 0 ||
          w <= 0 ||
          h <= 0 ||
          x + w > size.width + 0.001 ||
          y + h > size.height + 0.001
        )
          throw Error("Ein IDML-Rahmen liegt ausserhalb der Seite.");
        if (kind === "text") {
          validateText(item.text);
          if (
            !/^#[0-9a-f]{6}$/i.test(item.color) ||
            !Number.isFinite(item.size) ||
            item.size < 4 ||
            item.size > 400
          )
            throw Error("Ungültiges IDML-Textformat.");
          return { ...item, color: item.color.toLowerCase() };
        }
        let polygon;
        if (item.polygon !== undefined) {
          if (
            !["rect", "image"].includes(kind) ||
            !Array.isArray(item.polygon) ||
            item.polygon.length < 3 ||
            item.polygon.length > 16
          )
            throw Error("Ungültiger IDML-Polygonrahmen.");
          polygon = Array.from(item.polygon, (point) => {
            if (
              !point ||
              !Number.isFinite(point.x) ||
              !Number.isFinite(point.y) ||
              point.x < 0 ||
              point.y < 0 ||
              point.x > w + 0.001 ||
              point.y > h + 0.001
            )
              throw Error("Ein IDML-Pfadpunkt liegt ausserhalb des Rahmens.");
            return { x: point.x, y: point.y };
          });
          const area = polygon.reduce((sum, point, i) => {
            const next = polygon[(i + 1) % polygon.length];
            return sum + point.x * next.y - point.y * next.x;
          }, 0);
          if (Math.abs(area) < 0.001)
            throw Error("Der IDML-Polygonrahmen hat keine Fläche.");
        }
        if (kind === "rect") {
          if (!/^#[0-9a-f]{6}$/i.test(item.color))
            throw Error("Ungültige IDML-Formfarbe.");
          return { kind, x, y, w, h, color: item.color.toLowerCase(), polygon };
        }
        if (kind !== "image") throw Error("Unbekanntes IDML-Element.");
        const { base64, scale, dx, dy, name } = item;
        if (
          typeof base64 !== "string" ||
          base64.length > 15000000 ||
          base64.length < 64 ||
          base64.length % 4 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) ||
          ![scale, dx, dy].every(Number.isFinite) ||
          scale <= 0 ||
          scale > 32 ||
          !/^[A-Za-z0-9._-]+\.png$/.test(name)
        )
          throw Error("Ungültiges eingebettetes IDML-Bild.");
        const header = atob(base64.slice(0, 32));
        if (
          header.slice(0, 8) !== "\x89PNG\r\n\x1a\n" ||
          header.slice(12, 16) !== "IHDR"
        )
          throw Error("Eingebettetes IDML-Bild ist kein PNG.");
        const dimension = (i) =>
          Array.from(header.slice(i, i + 4)).reduce(
            (v, b) => v * 256 + b.charCodeAt(0),
            0,
          );
        const width = dimension(16),
          height = dimension(20);
        if (!width || !height || width > 4000 || height > 4000)
          throw Error("Das eingebettete IDML-Bild ist zu gross.");
        base64Total += base64.length;
        if (base64Total > 45000000)
          throw Error("IDML-Datei zu gross. Bitte weniger Seiten exportieren.");
        return {
          kind,
          base64,
          x,
          y,
          w,
          h,
          scale,
          dx,
          dy,
          name,
          width,
          height,
          polygon,
        };
      });
      const next = { ...size, y, items };
      y += size.height + 72;
      return next;
    });
    return documentPackage(name, prepared);
  }
  const api = Object.freeze({
    emptyPage,
    oneTextFrame,
    textFramePerPage,
    studioDocument,
  });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWIDML = api;
})(globalThis);
