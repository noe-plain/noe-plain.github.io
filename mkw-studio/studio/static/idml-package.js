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
  const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    return crc;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    const chunks = [],
      central = [];
    let offset = 0,
      centralLength = 0;
    for (const [name, content] of files) {
      const path = encoder.encode(name),
        data =
          content instanceof Uint8Array ? content : encoder.encode(content),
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
  function transparency(glow, blend, feather, suffix) {
    const layer =
      blend && (blend.opacity !== 100 || blend.mode !== "Normal")
        ? `<BlendingSetting BlendMode="${blend.mode}" Opacity="${blend.opacity}"/>`
        : "";
    const halo = glow
      ? `<OuterGlowSetting Applied="true" BlendMode="Normal" Opacity="${glow.opacity}" Size="${glow.size}" Spread="0" Noise="0" EffectColor="${fillReference(glow.color)}"/>`
      : "";
    const fade = feather
      ? `<GradientFeatherSetting Applied="true" Angle="${feather.angle}" Length="${feather.length}" GradientStart="${feather.start.join(" ")}">${feather.stops
          .map(
            (stop, i) =>
              `<OpacityGradientStop Self="uFeather${suffix}Stop${i}" Opacity="${stop.opacity}" Location="${stop.at}"${i ? ' Midpoint="50"' : ""}/>`,
          )
          .join("")}</GradientFeatherSetting>`
      : "";
    return layer || halo || fade
      ? `<TransparencySetting>${layer}${halo}${fade}</TransparencySetting>`
      : "";
  }
  function pageItemTransform(x, y, rotation = 0) {
    if (!rotation) return `1 0 0 1 ${x} ${y}`;
    const angle = (rotation * Math.PI) / 180,
      cos = Number(Math.cos(angle).toFixed(10)),
      sin = Number(Math.sin(angle).toFixed(10));
    return `${cos} ${sin} ${-sin} ${cos} ${x} ${y}`;
  }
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
      rotation,
      basis,
      glow,
      blend,
      format,
    },
    suffix,
  ) {
    const element = polygon ? "Polygon" : "Rectangle",
      corners = polygon
        ? polygon.map(({ x, y }) => position(x, y)).join("")
        : [position(0, 0), position(0, h), position(w, h), position(w, 0)].join(
            "",
          ),
      graphicType =
        format === "psd"
          ? "$ID/Photoshop"
          : "$ID/Portable Network Graphics (PNG)";
    return `<${element} Self="u${element}${suffix}" ItemLayer="uLayer" ContentType="GraphicType" ItemTransform="${pageItemTransform(x, y, rotation)}" FillColor="Swatch/None" StrokeColor="Swatch/None" StrokeWeight="0"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties><Image Self="uImage${suffix}" ImageTypeName="${graphicType}" Space="$ID/#Links_RGB" ActualPpi="72 72" ItemTransform="${basis ? basis.join(" ") : `${scale} 0 0 ${scale}`} ${dx} ${dy}"><Properties><Contents><![CDATA[${base64}]]></Contents><GraphicBounds Left="0" Top="0" Right="${width}" Bottom="${height}"/></Properties><Link Self="uLink${suffix}" LinkResourceURI="file:/${xml(name)}" LinkResourceFormat="${graphicType}" StoredState="Embedded" CanEmbed="true" CanUnembed="true" ImportPolicy="NoAutoImport" ExportPolicy="NoAutoExport"/></Image>${transparency(glow, blend)}</${element}>`;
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
  const fillReference = (color) => "Color/RGB" + color.slice(1);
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
    const gradient = item.gradient;
    const fill = gradient
      ? `Gradient/MKW${gradient.id}`
      : fillReference(item.color);
    const placement = gradient
      ? ` GradientFillAngle="${gradient.angle}" GradientFillLength="${gradient.length}" GradientFillStart="${gradient.start.join(" ")}"`
      : "";
    return `<${element} Self="u${element}${suffix}" ItemLayer="uLayer" ContentType="Unassigned" ItemTransform="${pageItemTransform(item.x, item.y, item.rotation)}" FillColor="${fill}"${placement} StrokeColor="Swatch/None" StrokeWeight="0"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties>${transparency(
      item.glow,
      gradient
        ? { opacity: gradient.opacity, mode: gradient.blend }
        : item.blend,
      item.feather,
      suffix,
    )}</${element}>`;
  }
  function pathShape(item, suffix) {
    const element = item.contours[0].open ? "GraphicLine" : "Polygon";
    const geometry = item.contours
      .map(
        ({ open, points }) =>
          `<GeometryPathType PathOpen="${open}"><PathPointArray>${points.map(({ anchor, left, right }) => `<PathPointType Anchor="${anchor.join(" ")}" LeftDirection="${left.join(" ")}" RightDirection="${right.join(" ")}"/>`).join("")}</PathPointArray></GeometryPathType>`,
      )
      .join("");
    return `<${element} Self="uPath${suffix}" ItemLayer="uLayer" ContentType="Unassigned" ItemTransform="1 0 0 1 ${item.x} ${item.y}" FillColor="${item.color ? fillReference(item.color) : "Swatch/None"}" StrokeColor="${item.stroke ? fillReference(item.stroke.color) : "Swatch/None"}" StrokeWeight="${item.stroke?.weight ?? 0}"${item.stroke ? ` EndCap="${item.stroke.cap}" EndJoin="${item.stroke.join}" MiterLimit="4"` : ""}><Properties><PathGeometry>${geometry}</PathGeometry></Properties>${transparency(null, item.blend)}</${element}>`;
  }
  // Local composer overrides can be lost on later paragraphs. Use one
  // native paragraph style for measured stories so the text can still reflow.
  const measuredStyle = "ParagraphStyle/MKWText";
  const measuredParagraphStyle = `<RootParagraphStyleGroup Self="uParagraphStyles"><ParagraphStyle Self="${measuredStyle}" Name="MKW Text" Composer="HL Single" Hyphenation="false"/></RootParagraphStyleGroup>`;
  function studioPage(page, index, fontStyleId, dx, dy) {
    const { width, height, items } = page,
      number = index + 1,
      stories = [];
    const markup = items.map((element, i) => {
      const item = { ...element, x: element.x + dx, y: element.y + dy };
      const suffix = "Studio" + number + "Item" + i;
      if (item.kind === "image") return graphicFrame(item, suffix);
      if (item.kind === "rect") return solidShape(item, suffix);
      if (item.kind === "path") return pathShape(item, suffix);
      const storyId = "uStory" + suffix,
        storyPath = "Stories/Story_" + storyId + ".xml",
        fill = fillReference(item.color),
        paragraphStyle =
          item.firstBaseline !== undefined
            ? ` AppliedParagraphStyle="${measuredStyle}"`
            : "",
        formatted = item.paragraphs
          ?.map((paragraph, j) => {
            const runs = paragraph.runs
              .map((run, k) => {
                const end =
                  j < item.paragraphs.length - 1 &&
                  k === paragraph.runs.length - 1
                    ? "<Br/>"
                    : "";
                return `<CharacterStyleRange AppliedCharacterStyle="${fontStyleId(run)}" PointSize="${run.size}" Tracking="${run.tracking}" BaselineShift="${run.baselineShift}" Underline="${run.underline}" StrikeThru="${run.strike}"${run.capitalization === "AllCaps" ? ' Capitalization="AllCaps"' : ""} FillColor="${fillReference(run.color)}"><Properties><Leading type="unit">${run.leading}</Leading></Properties><Content>${xml(run.text)}</Content>${end}</CharacterStyleRange>`;
              })
              .join("");
            const indents =
              paragraph.leftIndent === undefined
                ? ""
                : ` LeftIndent="${paragraph.leftIndent}" FirstLineIndent="${paragraph.firstLineIndent}"`;
            return `<ParagraphStyleRange${paragraphStyle}${indents} Justification="${paragraph.justification}" SpaceBefore="${paragraph.spaceBefore}" SpaceAfter="${paragraph.spaceAfter}">${runs}</ParagraphStyleRange>`;
          })
          .join(""),
        story = part(
          "Story",
          formatted
            ? `<Story Self="${storyId}">${formatted}</Story>`
            : `<Story Self="${storyId}"><ParagraphStyleRange Justification="LeftAlign"><CharacterStyleRange FontStyle="Regular" PointSize="${item.size}" FillColor="${fill}"><Properties><AppliedFont type="string">Arial</AppliedFont></Properties><Content>${xml(item.text)}</Content></CharacterStyleRange></ParagraphStyleRange></Story>`,
        ),
        corners = [
          position(0, 0),
          position(0, item.h),
          position(item.w, item.h),
          position(item.w, 0),
        ].join("");
      stories.push({ storyId, storyPath, story });
      return `<TextFrame Self="uFrame${suffix}" ItemLayer="uLayer" ParentStory="${storyId}" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ItemTransform="${pageItemTransform(item.x, item.y, item.rotation)}"><Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>${corners}</PathPointArray></GeometryPathType></PathGeometry></Properties>${item.firstBaseline !== undefined ? `<TextFramePreference FirstBaselineOffset="FixedHeight" MinimumFirstBaselineOffset="${item.firstBaseline}"/>` : ""}${transparency(null, item.blend)}</TextFrame>`;
    });
    const elements = [],
      spreadArtwork = [],
      decorations = [];
    for (let i = 0; i < items.length; ) {
      const destination =
        items[i].spreadRole === "artwork"
          ? spreadArtwork
          : items[i].spreadRole === "decoration"
            ? decorations
            : elements;
      let end = i + 1;
      const group = items[i].group;
      while (
        group &&
        end < items.length &&
        items[end].group?.id === group.id &&
        items[end].spreadRole === items[i].spreadRole
      )
        end++;
      if (group && end - i > 1) {
        destination.push(
          `<Group Self="uGroupStudio${number}Item${i}" Name="${xml(group.name)}" Locked="${group.locked}" ItemLayer="uLayer" ItemTransform="1 0 0 1 0 0">${markup.slice(i, end).join("")}</Group>`,
        );
      } else destination.push(markup[i]);
      i = end;
    }
    const xmlPage = `<Page Self="uPageStudio${number}" Name="${number}" AppliedMaster="n" GeometricBounds="0 0 ${height} ${width}" ItemTransform="1 0 0 1 ${dx} ${dy}"><MarginPreference ColumnCount="1" ColumnGutter="0" Top="0" Bottom="0" Left="0" Right="0" ColumnsPositions="0 ${width}"/></Page>`;
    return {
      xmlPage,
      elements: elements.join(""),
      spreadArtwork: spreadArtwork.join(""),
      decorations: decorations.join(""),
      stories,
    };
  }
  function studioSpread(group, fontStyleId) {
    const [first] = group.pages,
      joined = group.pages.length > 1;
    const binding = joined ? 1 : 0;
    const spreadId = "uSpreadStudio" + (first.index + 1);
    const spreadPath = "Spreads/Spread_" + spreadId + ".xml";
    // Joined spreads use the binding as the origin, per Adobe's IDML cookbook.
    const pages = group.pages.map(({ page, index, x, y }) =>
      studioPage(
        page,
        index,
        fontStyleId,
        x - (joined ? first.page.width : 0),
        y - (joined ? group.height / 2 : 0),
      ),
    );
    const spread = part(
      "Spread",
      `<Spread Self="${spreadId}" PageCount="${pages.length}" BindingLocation="${binding}" AllowPageShuffle="false" ItemTransform="1 0 0 1 0 ${group.y + (joined ? group.height / 2 : 0)}">${pages.map((p) => p.xmlPage).join("")}${pages.map((p) => p.elements).join("")}${pages.map((p) => p.spreadArtwork).join("")}${pages.map((p) => p.decorations).join("")}</Spread>`,
    );
    return { spread, spreadPath, stories: pages.flatMap((p) => p.stories) };
  }
  function documentPackage(name, pages, join = false, mixed = false) {
    validateName(name);
    const fonts = new Map();
    function fontStyleId({ fontFamily, fontStyle }) {
      const name = `${fontFamily} · ${fontStyle}`;
      if (!fonts.has(name)) {
        // Bind each run to an explicit style. Direct font overrides can inherit
        // the document's default face when InDesign reads later paragraphs.
        fonts.set(name, {
          id: `CharacterStyle/MKWFont${fonts.size + 1}`,
          fontFamily,
          fontStyle,
        });
      }
      return fonts.get(name).id;
    }
    // InDesign seeds a blank document from this preference before reading
    // the declared spreads. A value above 1 can prepend surplus blank pages.
    const { width, height } = pages[0],
      count = pages.length,
      parts = pages[0].items
        ? (join
            ? (typeof module === "object"
                ? require("./idml-spread-layout.js")
                : root.MKWIDMLSpreadLayout
              ).plan(pages, { join, mixed })
            : pages.map((page, index) => ({
                y: page.y,
                pages: [{ page, index, x: 0, y: 0 }],
              }))
          ).map((group) => studioSpread(group, fontStyleId))
        : pages.map((page, index) => spreadParts(page, index, count > 1)),
      stories = parts.flatMap(
        (entry) => entry.stories ?? (entry.story === null ? [] : [entry]),
      ),
      colors = [
        ...new Set(
          pages.flatMap((page) =>
            (page.items ?? [])
              .filter(
                ({ kind, glow }) =>
                  ["text", "rect", "path"].includes(kind) || glow,
              )
              .flatMap(({ color, glow, paragraphs, stroke, gradient }) => [
                ...(gradient?.stops.map(({ color }) => color) ?? []),
                glow?.color,
                stroke?.color,
                color,
                ...(paragraphs ?? []).flatMap((p) =>
                  p.runs.map((r) => r.color),
                ),
              ])
              .filter(Boolean)
              .map((color) => color.slice(1)),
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
    const gradientXML = pages
      .flatMap(({ items = [] }) =>
        items.flatMap(({ gradient: g }) =>
          g
            ? [
                `<Gradient Self="Gradient/MKW${g.id}" Name="MKW Verlauf ${g.id}" Type="${g.type}">${g.stops
                  .map(
                    (stop) =>
                      `<GradientStop StopColor="${fillReference(stop.color)}" Location="${stop.at}" Midpoint="50"/>`,
                  )
                  .join("")}</Gradient>`,
              ]
            : [],
        ),
      )
      .join("");
    const transparencyPreference = pages.some((page) =>
      page.items?.some((item) => item.feather),
    )
      ? '<TransparencyPreference BlendingSpace="RGB"/>'
      : "";
    const characterStyles = fonts.size
      ? `<RootCharacterStyleGroup Self="uCharacterStyles">${Array.from(
          fonts,
          ([name, { id, fontFamily, fontStyle }]) =>
            `<CharacterStyle Self="${id}" Name="${xml(name)}" FontStyle="${xml(fontStyle)}"><Properties><AppliedFont type="string">${xml(fontFamily)}</AppliedFont></Properties></CharacterStyle>`,
        ).join("")}</RootCharacterStyleGroup>`
      : "";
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
      ["Resources/Graphic.xml", part("Graphic", colorXML + gradientXML)],
      ["Resources/Fonts.xml", part("Fonts", "")],
      [
        "Resources/Styles.xml",
        part(
          "Styles",
          characterStyles +
            (pages.some((page) =>
              page.items?.some(
                (item) => item.paragraphs && item.firstBaseline !== undefined,
              ),
            )
              ? measuredParagraphStyle
              : ""),
        ),
      ],
      [
        "Resources/Preferences.xml",
        part(
          "Preferences",
          `<DocumentPreference PageWidth="${width}" PageHeight="${height}" PagesPerDocument="1" FacingPages="false" AllowPageShuffle="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0"/>${transparencyPreference}`,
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
  function validGradient(gradient, validStop) {
    return (
      gradient &&
      Array.isArray(gradient.start) &&
      gradient.start.length === 2 &&
      gradient.start.every((n) => Number.isFinite(n) && Math.abs(n) <= 16000) &&
      Number.isFinite(gradient.length) &&
      gradient.length >= 0.001 &&
      gradient.length <= 16000 &&
      Number.isFinite(gradient.angle) &&
      Math.abs(gradient.angle) <= 180 &&
      Array.isArray(gradient.stops) &&
      gradient.stops.length >= 2 &&
      gradient.stops.length <= 32 &&
      Array.from(gradient.stops).every(
        (stop, i) =>
          stop &&
          Number.isFinite(stop.at) &&
          stop.at >= 0 &&
          stop.at <= 100 &&
          (!i || stop.at > gradient.stops[i - 1].at) &&
          validStop(stop),
      )
    );
  }
  function studioDocument({ name, pages, join = false, mixed = false }) {
    if (!Array.isArray(pages) || !pages.length || pages.length > 100)
      throw Error("Für IDML sind 1 bis 100 Seiten pro Datei möglich.");
    const sizes = pages.map((page) => ({
      ...pageSize(page.w, page.h),
      rowId: page.rowId,
      rowIndex: page.rowIndex,
    }));
    const spreadByStart = new Map();
    if (join) {
      const layout =
        typeof module === "object"
          ? require("./idml-spread-layout.js")
          : root.MKWIDMLSpreadLayout;
      for (const spread of layout.plan(sizes, { join: true, mixed }))
        if (spread.pages[0].page.rowId)
          spreadByStart.set(spread.pages[0].index, spread);
    }
    let y = 0,
      base64Total = 0,
      gradientId = 0;
    const prepared = Array.from(pages, (page, pageIndex) => {
      const size = sizes[pageIndex];
      if (!Array.isArray(page.items) || page.items.length > 120)
        throw Error("Zu viele Inhalte auf einer IDML-Seite.");
      const items = Array.from(page.items, (item) => {
        if (!item) throw Error("Ungültiges IDML-Element.");
        const { kind, x, y, w, h } = item;
        if (
          item.blend !== undefined &&
          (!item.blend ||
            !["Normal", "Multiply", "Screen"].includes(item.blend.mode) ||
            !Number.isFinite(item.blend.opacity) ||
            item.blend.opacity <= 0 ||
            item.blend.opacity > 100)
        )
          throw Error("Ungültige IDML-Transparenz.");

        const group = item.group;
        if (
          group !== undefined &&
          (!group ||
            !Number.isInteger(group.id) ||
            group.id < 0 ||
            typeof group.name !== "string" ||
            group.name.length > 160 ||
            /[\x00-\x1f\x7f]/.test(group.name) ||
            typeof group.locked !== "boolean")
        )
          throw Error("Ungültige IDML-Gruppe.");
        const role = item.spreadRole;
        const spread =
          role === "artwork" ? spreadByStart.get(pageIndex) : undefined;
        if (
          (role !== undefined && !["artwork", "decoration"].includes(role)) ||
          (role === "artwork" && !spread)
        )
          throw Error("Ungültige IDML-Druckbogenposition.");
        const allowedWidth = spread?.width ?? size.width;
        const allowedHeight = spread?.height ?? size.height;
        // An unclipped glowing angle on a single page can extend onto the
        // pasteboard. The page edge, not a newly cut path, clips the output.
        const bleed = spread
          ? 3000
          : pages.length === 1 &&
              item.allowPageEdge === true &&
              item.polygon?.length === 6 &&
              item.glow
            ? 3000
            : 0;
        const rotation = item.rotation ?? 0;
        if (
          !Number.isFinite(rotation) ||
          Math.abs(rotation) > 360 ||
          (rotation &&
            (!["rect", "image", "text"].includes(kind) || item.gradient))
        )
          throw Error("Ungültige IDML-Rahmendrehung.");
        const radians = (rotation * Math.PI) / 180,
          xs = [0, w * Math.cos(radians)],
          ys = [0, w * Math.sin(radians)],
          offsetX = -h * Math.sin(radians),
          offsetY = h * Math.cos(radians),
          left = x + Math.min(...xs) + Math.min(0, offsetX),
          right = x + Math.max(...xs) + Math.max(0, offsetX),
          top = y + Math.min(...ys) + Math.min(0, offsetY),
          bottom = y + Math.max(...ys) + Math.max(0, offsetY);
        if (
          ![x, y, w, h].every(Number.isFinite) ||
          left < -(bleed + (rotation ? 0.001 : 0)) ||
          top < -(bleed + (rotation ? 0.001 : 0)) ||
          w <= 0 ||
          h <= 0 ||
          (bleed &&
            (left >= allowedWidth ||
              top >= allowedHeight ||
              right <= 0 ||
              bottom <= 0)) ||
          right > allowedWidth + bleed + 0.001 ||
          bottom > allowedHeight + bleed + 0.001
        )
          throw Error("Ein IDML-Rahmen liegt ausserhalb der Seite.");
        if (kind === "text") {
          if (
            item.firstBaseline !== undefined &&
            (!Number.isFinite(item.firstBaseline) ||
              item.firstBaseline < 0.5 ||
              item.firstBaseline > h)
          )
            throw Error("Ungültige IDML-Textgrundlinie.");
          if (!item.paragraphs) validateText(item.text);
          else {
            if (
              !Array.isArray(item.paragraphs) ||
              !item.paragraphs.length ||
              item.paragraphs.length > 100
            )
              throw Error("Ungültige IDML-Absätze.");
            for (const paragraph of item.paragraphs) {
              if (
                !paragraph ||
                !["LeftAlign", "CenterAlign", "RightAlign"].includes(
                  paragraph.justification,
                ) ||
                ![paragraph.spaceBefore, paragraph.spaceAfter].every(
                  (v) => Number.isFinite(v) && v >= 0 && v <= 3000,
                ) ||
                !Array.isArray(paragraph.runs) ||
                !paragraph.runs.length ||
                paragraph.runs.length > 100
              )
                throw Error("Ungültiger IDML-Absatz.");
              const { leftIndent = 0, firstLineIndent = 0 } = paragraph;
              if (
                ![leftIndent, firstLineIndent].every(Number.isFinite) ||
                leftIndent < 0 ||
                leftIndent >= w ||
                leftIndent + firstLineIndent < -0.001 ||
                leftIndent + firstLineIndent >= w
              )
                throw Error("Ungültiger IDML-Absatzeinzug.");
              const blank = paragraph.blank === true;
              if (
                (paragraph.blank !== undefined &&
                  typeof paragraph.blank !== "boolean") ||
                (blank && paragraph.runs.length !== 1)
              )
                throw Error("Ungültiger leerer IDML-Absatz.");
              for (const run of paragraph.runs) {
                if (
                  !run ||
                  typeof run.text !== "string" ||
                  (blank ? run.text !== "" : !run.text) ||
                  run.text.length > 10000 ||
                  /[\x00-\x1f\x7f]/.test(run.text) ||
                  ![run.fontFamily, run.fontStyle].every(
                    (v) =>
                      typeof v === "string" && /^[A-Za-z0-9 ]{1,64}$/.test(v),
                  ) ||
                  !/^#[a-f0-9]{6}$/.test(run.color) ||
                  ![
                    run.size,
                    run.leading,
                    run.tracking,
                    run.baselineShift,
                  ].every(Number.isFinite) ||
                  run.size < 4 ||
                  run.size > 400 ||
                  run.leading < 0.5 ||
                  run.leading > 3000 ||
                  Math.abs(run.tracking) > 1000 ||
                  Math.abs(run.baselineShift) > 300 ||
                  (run.capitalization !== undefined &&
                    run.capitalization !== "AllCaps") ||
                  ![run.underline, run.strike].every(
                    (v) => typeof v === "boolean",
                  )
                )
                  throw Error("Ungültiger IDML-Zeichenstil.");
              }
            }
          }
          if (
            !/^#[0-9a-f]{6}$/i.test(item.color) ||
            !Number.isFinite(item.size) ||
            item.size < 4 ||
            item.size > 400
          )
            throw Error("Ungültiges IDML-Textformat.");
          return { ...item, color: item.color.toLowerCase() };
        }
        if (kind === "path") {
          const contours = item.contours,
            stroke = item.stroke;
          if (
            !Array.isArray(contours) ||
            !contours.length ||
            contours.length > 32 ||
            contours.some(
              (c) =>
                !c ||
                typeof c.open !== "boolean" ||
                (c.open && contours.length !== 1) ||
                !Array.isArray(c.points) ||
                c.points.length < (c.open ? 2 : 3) ||
                c.points.length > 1024 ||
                Array.from(c.points).some(
                  (p) =>
                    !p ||
                    [p.anchor, p.left, p.right].some(
                      (v) =>
                        !Array.isArray(v) ||
                        v.length !== 2 ||
                        Array.from(v).some(
                          (n) => !Number.isFinite(n) || Math.abs(n) > 16000,
                        ),
                    ),
                ),
            ) ||
            (item.color && !/^#[0-9a-f]{6}$/i.test(item.color)) ||
            (stroke &&
              (!/^#[0-9a-f]{6}$/i.test(stroke.color) ||
                !Number.isFinite(stroke.weight) ||
                stroke.weight <= 0 ||
                stroke.weight > 225 ||
                !["ButtEndCap", "RoundEndCap", "ProjectingEndCap"].includes(
                  stroke.cap,
                ) ||
                !["MiterEndJoin", "RoundEndJoin", "BevelEndJoin"].includes(
                  stroke.join,
                ))) ||
            (!item.color && !stroke)
          )
            throw Error("Ungültiger IDML-Formpfad.");
          return {
            kind,
            x,
            y,
            w,
            h,
            contours,
            color: item.color?.toLowerCase(),
            stroke,
          };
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
        let glow;
        if (item.glow !== undefined) {
          const g = item.glow;
          if (
            !polygon ||
            !g ||
            !/^#[a-f0-9]{6}$/i.test(g.color) ||
            !Number.isFinite(g.size) ||
            g.size <= 0 ||
            g.size > 600 ||
            !Number.isFinite(g.opacity) ||
            g.opacity <= 0 ||
            g.opacity > 100
          )
            throw Error("Ungültiges IDML-Leuchten.");
          glow = {
            size: g.size,
            opacity: g.opacity,
            color: g.color.toLowerCase(),
          };
        }
        if (kind === "rect") {
          const g = item.gradient;
          let gradient;
          if (g !== undefined) {
            if (
              !g ||
              !["Linear", "Radial"].includes(g.type) ||
              !["Normal", "Multiply", "Screen"].includes(g.blend) ||
              !Number.isFinite(g.opacity) ||
              g.opacity <= 0 ||
              g.opacity > 100 ||
              !validGradient(g, (stop) => /^#[0-9a-f]{6}$/i.test(stop.color))
            )
              throw Error("Ungültiger IDML-Verlauf.");
            gradient = {
              ...g,
              id: ++gradientId,
              stops: g.stops.map(({ color, at }) => ({
                color: color.toLowerCase(),
                at,
              })),
            };
          }
          const feather = item.feather;
          if (
            feather !== undefined &&
            (gradient ||
              !validGradient(
                feather,
                (stop) =>
                  Number.isFinite(stop.opacity) &&
                  stop.opacity >= 0 &&
                  stop.opacity <= 100,
              ))
          )
            throw Error("Ungültiger IDML-Transparenzverlauf.");
          if (!gradient && !/^#[0-9a-f]{6}$/i.test(item.color))
            throw Error("Ungültige IDML-Formfarbe.");
          return {
            kind,
            x,
            y,
            w,
            h,
            color: item.color?.toLowerCase(),
            gradient,
            feather,
            polygon,
            glow,
          };
        }
        if (kind !== "image") throw Error("Unbekanntes IDML-Element.");
        const { base64, scale, dx, dy, name, basis, format = "png" } = item;
        const goodName =
          format === "psd"
            ? /^[A-Za-z0-9._-]+\.psd$/.test(name)
            : format === "png" && /^[A-Za-z0-9._-]+\.png$/.test(name);
        const invalidBasis =
          basis !== undefined &&
          (!Array.isArray(basis) ||
            basis.length !== 4 ||
            Array.from(basis).some(
              (v) => !Number.isFinite(v) || Math.abs(v) > 32,
            ) ||
            Math.abs(basis[0] * basis[3] - basis[1] * basis[2]) < 1e-8);
        if (
          typeof base64 !== "string" ||
          base64.length > 15000000 ||
          base64.length < 64 ||
          base64.length % 4 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) ||
          ![scale, dx, dy].every(Number.isFinite) ||
          invalidBasis ||
          (!basis && (scale <= 0 || scale > 32)) ||
          !goodName
        )
          throw Error("Ungültiges eingebettetes IDML-Bild.");
        const header = atob(base64.slice(0, 36));
        if (format === "psd") {
          if (
            header.slice(0, 6) !== "8BPS\0\x01" ||
            header.charCodeAt(23) !== 8 ||
            header.charCodeAt(25) !== 3
          )
            throw Error("Eingebettetes IDML-PSD muss RGB mit 8 Bit sein.");
        } else if (
          header.slice(0, 8) !== "\x89PNG\r\n\x1a\n" ||
          header.slice(12, 16) !== "IHDR"
        )
          throw Error("Eingebettetes IDML-Bild ist kein PNG.");
        const dimension = (i) =>
          Array.from(header.slice(i, i + 4)).reduce(
            (v, b) => v * 256 + b.charCodeAt(0),
            0,
          );
        const width = dimension(format === "psd" ? 18 : 16),
          height = dimension(format === "psd" ? 14 : 20);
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
          basis,
          glow,
          format,
        };
      });
      const grouped = items.map((item, index) => ({
        ...item,
        group: page.items[index].group,
        spreadRole: page.items[index].spreadRole,
        blend: page.items[index].blend,
        rotation: page.items[index].rotation,
      }));
      const next = {
        ...size,
        y,
        items: grouped,
        rowId: page.rowId,
        rowIndex: page.rowIndex,
      };
      y += size.height + 72;
      return next;
    });
    return documentPackage(name, prepared, join === true, mixed === true);
  }
  function editableArchive(idml, project) {
    if (
      !(idml instanceof Uint8Array) ||
      !(project instanceof Uint8Array) ||
      ![idml, project].every(
        (bytes) =>
          bytes.length >= 22 &&
          bytes[0] === 0x50 &&
          bytes[1] === 0x4b &&
          bytes[2] === 0x03 &&
          bytes[3] === 0x04,
      )
    )
      throw Error(
        "IDML und MKW konnten nicht als ZIP-Dateien bestätigt werden.",
      );
    if (idml.length + project.length > 128 * 1024 * 1024)
      throw Error(
        "Das ZIP mit der vollständigen MKW-Datei ist zu gross (maximal 128 MB).",
      );
    return zip([
      ["Layout.idml", idml],
      ["Projekt.mkw", project],
    ]);
  }
  const api = Object.freeze({
    editableArchive,
    emptyPage,
    oneTextFrame,
    textFramePerPage,
    studioDocument,
  });
  if (typeof module !== "undefined") module.exports = api;
  else root.MKWIDML = api;
})(globalThis);
