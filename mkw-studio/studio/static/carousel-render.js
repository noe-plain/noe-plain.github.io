"use strict";
// Designer render: see ARCHITECTURE.md for ownership and load order.
function carouselPaintBounds(o, includeCampaignShadow = false) {
  let b = carouselObjectBounds(o);
  if (o.type === "text") {
    const layout = carouselTextLayout(o),
      offset = carouselTextOffset(o, layout),
      left = Math.min(0, ...layout.lines.map((l) => l.x)),
      right = Math.max(o.w, ...layout.lines.map((l) => l.x + l.width)),
      top = Math.min(0, offset),
      bottom = Math.max(o.h, offset + layout.height);
    const points = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ].map(([x, y]) => carouselToWorld(o, { x, y }));
    b = {
      x: Math.min(...points.map((p) => p.x)),
      y: Math.min(...points.map((p) => p.y)),
      w:
        Math.max(...points.map((p) => p.x)) -
        Math.min(...points.map((p) => p.x)),
      h:
        Math.max(...points.map((p) => p.y)) -
        Math.min(...points.map((p) => p.y)),
    };
  }
  const pad =
    includeCampaignShadow && o.type === "logo" && o.campaignRole === "logo"
      ? LOGO_SHADOW_PADDING + 4
      : ["image", "logo"].includes(o.type)
        ? 0
        : carouselVisualPadding(o) +
          carouselEffectValue(o, "blur") * 3 +
          (o.type === "text"
            ? Math.max(0, (o.familyOutlineWidth ?? 0) / 2)
            : 0);
  return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
}
function carouselClipFrames(ctx, frames) {
  ctx.beginPath();
  for (const frame of frames) ctx.rect(frame.x, frame.y, frame.w, frame.h);
  ctx.clip();
}

// Only the newest completed frame may appear after an asynchronous image fill.
function carouselShapePreview(project) {
  const canvas = makeCanvas(1, 1),
    buffer = makeCanvas(1, 1);
  canvas.className = "carousel-shape-preview";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  $("#carouselArtwork").append(canvas);
  let drawing = false,
    latest = null;
  const current = () => canvas.isConnected && project === p;
  async function draw(shape) {
    latest = { shape };
    if (drawing) return;
    drawing = true;
    try {
      while (latest && current()) {
        const { shape } = latest;
        latest = null;
        if (!shape) {
          canvas.hidden = true;
          continue;
        }
        const c = project.carousel,
          zoom = carouselZoom;
        carouselAssignArtboard(shape, false);
        const bounds = carouselPaintBounds(shape),
          visible = MKWSpreadUI.visible(),
          x = Math.floor(Math.max(bounds.x, visible.x) * zoom),
          y = Math.floor(Math.max(bounds.y, visible.y) * zoom),
          w =
            Math.ceil(
              Math.min(bounds.x + bounds.w, visible.x + visible.w) * zoom,
            ) - x,
          h =
            Math.ceil(
              Math.min(bounds.y + bounds.h, visible.y + visible.h) * zoom,
            ) - y;
        if (w < 1 || h < 1) {
          canvas.hidden = true;
          continue;
        }
        const density = Math.min(
          devicePixelRatio || 1,
          2,
          Math.sqrt(4000000 / (w * h)),
        );
        buffer.width = Math.max(1, Math.ceil(w * density));
        buffer.height = Math.max(1, Math.ceil(h * density));
        const ctx = buffer.getContext("2d");
        ctx.setTransform(
          density * zoom,
          0,
          0,
          density * zoom,
          -x * density,
          -y * density,
        );
        if (MKWCarouselPolicy.isFree(c))
          carouselClipFrames(ctx, MKWCarouselPolicy.frames(c));
        const frame = MKWCarouselPolicy.contentFrame(c, shape);
        if (frame) carouselClipFrames(ctx, [frame]);
        ctx.translate(shape.x, shape.y);
        await carouselPaintVector(ctx, shape, previewImage, project);
        if (latest || !current()) continue;
        canvas.width = buffer.width;
        canvas.height = buffer.height;
        canvas.getContext("2d").drawImage(buffer, 0, 0);
        Object.assign(canvas.style, {
          left: x + "px",
          top: y + "px",
          width: w + "px",
          height: h + "px",
        });
        canvas.hidden = false;
      }
    } catch (error) {
      if (current()) {
        canvas.hidden = true;
        status(error, "error");
      }
    } finally {
      drawing = false;
    }
  }
  return { draw, remove: () => canvas.remove() };
}

async function carouselPaint(
  ctx,
  slide = null,
  scale = 1,
  transparent = false,
  editingId = null,
  objects = null,
  isCurrent = () => true,
  loadImage = image,
  project = p,
  clipArtwork = true,
  decorations = !objects,
  folderEffects = true,
  outputRegion = null,
  sponsorTones = null,
) {
  const c = project.carousel;
  if (
    (objects || c.objects).some(
      (o) => o.type === "text" && MKWTextHyphen.requires(o),
    )
  ) {
    await MKWTextHyphen.ensure();
    if (!isCurrent()) return;
  }
  carouselKeepLogosOnTop(c);
  ctx.save();
  ctx.scale(scale, scale);
  const frames = MKWCarouselPolicy.frames(c);
  if (slide !== null) {
    const frame = frames[slide];
    ctx.beginPath();
    ctx.rect(0, 0, frame.w, frame.h);
    ctx.clip();
    ctx.translate(-frame.x, -frame.y);
  } else if (MKWCarouselPolicy.isFree(c) && clipArtwork) {
    carouselClipFrames(ctx, frames);
  }
  if (!transparent) {
    if (MKWCarouselPolicy.isFree(c))
      for (const frame of slide === null ? frames : [frames[slide]]) {
        ctx.fillStyle = frame.bg;
        ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
      }
    else {
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, c.w * c.n, c.h);
    }
  }
  const drawing = objects || c.objects;
  const campaignBoards = project.campaign
    ? new Map(project.boards.map((board) => [board.campaignPage, board]))
    : null;
  const campaignFrames =
    campaignBoards && new Map(frames.map((frame) => [frame.id, frame]));
  const shadows = new Map();
  if (campaignBoards && !transparent)
    for (const logo of drawing) {
      if (
        logo.type !== "logo" ||
        logo.campaignRole !== "logo" ||
        !carouselObjectVisible(logo, c)
      )
        continue;
      const board = campaignBoards.get(logo.pageId);
      if (board?.elements.logo.visible && !board.family?.enabled)
        shadows.set(logo.pageId, logo);
    }
  const folderGroups = new Map();
  if (folderEffects && c.folders?.some(carouselHasEffects)) {
    const folders = new Map(
      c.folders.filter(carouselHasEffects).map((folder) => [folder.id, folder]),
    );
    for (const o of drawing) {
      const folder = folders.get(o.folderId);
      if (
        !folder ||
        folder.visible === false ||
        o.visible === false ||
        o.id === editingId
      )
        continue;
      if (!folderGroups.has(folder.id))
        folderGroups.set(folder.id, { folder, objects: [] });
      folderGroups.get(folder.id).objects.push(o);
    }
  }
  const compositeRegion = slide === null ? outputRegion : frames[slide];
  for (const original of drawing) {
    if (!isCurrent()) break;
    const group = folderGroups.get(original.folderId);
    if (group) {
      if (group.objects[0] === original)
        await carouselPaintFolderEffect(
          ctx,
          group.folder,
          group.objects,
          scale,
          isCurrent,
          loadImage,
          project,
          clipArtwork,
          compositeRegion,
        );
      continue;
    }
    const o = project.campaign
      ? MKWCampaignUI.decorate(
          original,
          project,
          campaignBoards.get(original.pageId),
        )
      : original;
    if (!carouselObjectVisible(o, c) || o.id === editingId) continue;
    // Photos clipped to other slides must not repeatedly decode during each export.
    if (
      slide !== null &&
      o.type === "image" &&
      !carouselImageOnSlide(o, slide, c)
    )
      continue;
    ctx.save();
    const contentFrame = MKWCarouselPolicy.contentFrame(c, o);
    if (contentFrame && clipArtwork) {
      const frame = contentFrame;
      if (
        slide !== null &&
        !MKWCarouselPolicy.intersects(frames[slide], frame)
      ) {
        ctx.restore();
        continue;
      }
      carouselClipFrames(ctx, [frame]);
    }
    if (campaignBoards && (o.type === "text" || o.campaignRole)) {
      const frame = campaignFrames.get(o.pageId);
      const board = campaignBoards.get(o.pageId);
      const shadow = shadows.get(o.pageId);
      if (frame && shadow && (o.type === "text" || o.type === "logo")) {
        shadows.delete(o.pageId);
        await MKWCampaignMigration.paintLogoShadow(
          ctx,
          shadow,
          board,
          frame,
          project,
        );
      }
      if (
        frame &&
        (MKWCampaignMigration.paintText(ctx, original, board, frame) ||
          MKWCampaignMigration.paintContrast(ctx, original, board, frame))
      ) {
        ctx.restore();
        continue;
      }
    }
    if (carouselHasEffects(o)) {
      await carouselPaintEffect(ctx, o, scale, loadImage, project);
      ctx.restore();
      continue;
    }
    if (
      o.type === "logo" &&
      campaignFrames?.has(o.pageId) &&
      (await MKWCampaignMigration.paintLogo(
        ctx,
        o,
        campaignBoards.get(o.pageId),
        campaignFrames.get(o.pageId),
        project,
      ))
    ) {
      ctx.restore();
      continue;
    }
    if (
      (o.campaignRole === "background" || o.campaignRole === "angle") &&
      campaignFrames?.has(o.pageId) &&
      (await MKWCampaignMigration.paintPhoto(
        ctx,
        o,
        campaignBoards.get(o.pageId),
        campaignFrames.get(o.pageId),
        scale,
        loadImage,
        project,
      ))
    ) {
      ctx.restore();
      continue;
    }
    ctx.globalAlpha = o.opacity ?? 1;
    ctx.globalCompositeOperation = o.blend || "source-over";
    ctx.translate(o.x, o.y);
    if (o.angle) ctx.rotate((o.angle * Math.PI) / 180);
    if (o.type === "text") {
      if (o.familyStrokeOnTop) ctx.fontKerning = "none";
      ctx.fillStyle = studioPaintRGBA(o.color, o.textAlpha ?? 1);
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const layout = carouselTextLayout(o, ctx),
        offset = carouselTextOffset(o, layout),
        outline = MKWFamily.textOutline(o);
      for (const line of layout.lines) {
        for (const run of line.runs) {
          carouselPaintTextRun(
            ctx,
            run,
            line.x + run.x,
            line.y + run.dy + offset,
            studioPaintRGBA(run.color || o.color, o.textAlpha ?? 1),
            !!o.campaignFamily,
            outline,
          );
        }
      }
    } else if (carouselIsVector(o)) {
      await carouselPaintVector(ctx, o, loadImage, project);
    } else if (o.type === "gradient") {
      if (o.gradientFillMode === "image") ctx.globalAlpha *= o.startAlpha ?? 1;
      ctx.fillStyle = await studioCanvasPaint(
        ctx,
        o,
        "fill",
        loadImage,
        project,
      );
      ctx.fill(carouselImageMask(o));
    } else if (o.type === "logo") {
      const im = await carouselLogoImage(o, project);
      ctx.drawImage(im, 0, 0, o.w, o.h);
    } else if (o.type === "angle" && MKWAnglePolicy.solid(o)) {
      carouselPaintSolidAngle(ctx, o, scale);
    } else {
      carouselClipPhoto(ctx, o, scale);
      await carouselPaintPhoto(ctx, o, loadImage, 0, project);
    }
    ctx.restore();
  }
  if (decorations && isCurrent())
    await paintCarouselSponsors(
      ctx,
      project,
      slide,
      frames,
      decorations,
      sponsorTones,
    );
  ctx.restore();
}

// Effects process photo pixels before applying the unchanged crop boundary.
function carouselClipPhoto(ctx, o, scale) {
  if (o.type === "angle") {
    const path = carouselAngleMask(o);
    ctx.save();
    ctx.shadowColor =
      o.glowColor +
      Math.round(o.glowAlpha * 255)
        .toString(16)
        .padStart(2, "0");
    ctx.shadowBlur = o.glow * scale;
    ctx.fillStyle = "#ffffff";
    if (MKWAnglePolicy.solid(o)) {
      const outside = new Path2D(),
        pad = Math.ceil(o.glow * 3) + 4;
      outside.rect(-pad, -pad, o.w + 2 * pad, o.h + 2 * pad);
      outside.addPath(path);
      ctx.clip(outside, "evenodd");
    }
    ctx.fill(path);
    ctx.restore();
    ctx.clip(path);
  } else ctx.clip(carouselImageMask(o));
}

function carouselPaintSolidAngle(ctx, o, scale) {
  carouselClipPhoto(ctx, o, scale);
  const value = MKWAnglePolicy.fill(o);
  ctx.fillStyle = value.colour;
  ctx.fill(carouselAngleMask(o));
}

async function carouselPaintPhoto(ctx, o, loadImage, edgePad = 0, project = p) {
  const im = project.images.find((im) => im.id === o.imageId);
  if (!im) {
    ctx.fillStyle = "#68768b";
    ctx.fillRect(0, 0, o.w, o.h);
    return;
  }
  const bitmap = await loadImage(im.data, project),
    transform = MKWPhotoTransform.geometry(o, im),
    fit = transform.scale,
    w = im.width * fit,
    h = im.height * fit,
    x = -w / 2,
    y = -h / 2,
    bw = bitmap.width,
    bh = bitmap.height;
  ctx.save();
  ctx.translate(transform.x, transform.y);
  if (transform.angle) ctx.rotate((transform.angle * Math.PI) / 180);
  ctx.scale(transform.flipX, transform.flipY);
  ctx.drawImage(bitmap, x, y, w, h);
  if (edgePad) {
    // Clamp the source edge for the blur kernel. Final compositing still clips
    // to the actual photo footprint, so uncovered areas never become filled.
    const columns = [
        [0, 1, x - edgePad, edgePad],
        [0, bw, x, w],
        [bw - 1, 1, x + w, edgePad],
      ],
      rows = [
        [0, 1, y - edgePad, edgePad],
        [0, bh, y, h],
        [bh - 1, 1, y + h, edgePad],
      ];
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) {
        if (row === 1 && col === 1) continue;
        const [sx, sw, dx, dw] = columns[col],
          [sy, sh, dy, dh] = rows[row];
        ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
      }
  }
  ctx.restore();
}

function carouselImageOnSlide(o, slide, c = p.carousel) {
  const b = carouselObjectBounds(o);
  return MKWCarouselPolicy.intersects(b, MKWCarouselPolicy.frame(c, slide));
}

function carouselToolUI() {
  if (!$("#carouselEditor")) return;
  document
    .querySelectorAll("button[data-tool]")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", btn.dataset.tool === carouselUI.tool),
    );
  $("#carouselViewport").dataset.tool = carouselUI.space
    ? "hand"
    : carouselUI.content
      ? "content"
      : carouselUI.tool;
  $("#carouselToolName").textContent = carouselToolNames[carouselUI.tool];
  $("#carouselHint").textContent = {
    select: carouselUI.content
      ? "Bildinhalt verschieben · Escape: zurück zum Rahmen"
      : "Rahmen auswählen und verschieben · Doppelklick: Bildinhalt · Shift: Mehrfachauswahl",
    content:
      "Bildinhalt im Rahmen verschieben · Doppelklick auf ein Bild zum Umschalten",
    text: "Textrahmen aufziehen · Doppelklick auf Text zum Schreiben",
    image: "Bildrahmen aufziehen, danach Bild auswählen",
    gradient:
      "Verlaufsrahmen aufziehen · auf bestehendem Verlauf Richtung ziehen",
    angle: "Winkelrahmen aufziehen · Bildfüllung rechts auswählen",
    hand: "Montagefläche ziehen · Leertaste: vorübergehend Handwerkzeug",
    builder: "Über Formbereiche ziehen: vereinen · Alt/Option: entfernen",
    curve: "Shift+C · Punkt anklicken: Ecke / Kurve · Ziehen: Kurvengriffe",
    path: "Klicken: Punkte setzen · Ziehen: Kurve · Enter / Doppelklick: fertig · Escape: abbrechen",
    shape: "Form aufziehen · Shift: gleiche Seiten · Escape: abbrechen",
    zoom: "Klicken: vergrössern · Alt: verkleinern · Pinch oder Alt/Option + Scrollen: Zoom",
  }[carouselUI.tool];
}

function carouselRender() {
  if (carouselUI.drag?.shape) carouselUI.drag.cancel();
  const previous = $("#carouselEditor"),
    oldViewport = $("#carouselViewport"),
    layerFocus =
      previous?.dataset.project === p.projectId
        ? carouselCaptureLayerFocus()
        : null,
    retainedView =
      previous?.dataset.project === p.projectId && oldViewport
        ? {
            x: oldViewport.scrollLeft,
            y: oldViewport.scrollTop,
            zoom: carouselZoom,
          }
        : null;
  MKWCampaignUI.releaseCards();
  MKWSpreadUI.dispose();
  MKWInspectorSplit.detach();
  MKWUIControls.designer(null);
  carouselPathDraft = null;
  carouselUI.vectorPoints = false;
  carouselEndText();
  document.body.classList.toggle("carousel-mode", carouselActive());
  document.body.classList.toggle("campaign-preview", !!p.campaign);
  $("#carouselEditor")?.remove();
  window.MKWWorkspaceScroll?.sync();
  $(".carousel-statusbar")?.remove();
  studioSyncFooter();
  if (!carouselActive()) {
    MKWPagePreviewCache.release();
    if (carouselPaintBuffer)
      carouselPaintBuffer.width = carouselPaintBuffer.height = 1;
    return false;
  }
  $("#stepPanel")?.replaceChildren();
  const c = p.carousel;
  carouselKeepLogosOnTop(c);
  if (!c.n) carouselUI.slide = null;
  if (carouselUI.slide !== null)
    carouselUI.slide = Math.max(0, Math.min(c.n - 1, carouselUI.slide));
  const firstView = !retainedView && !Number.isFinite(c.zoom);
  carouselZoom = retainedView?.zoom || c.zoom || carouselZoom;
  if (retainedView) {
    c.scrollX = retainedView.x;
    c.scrollY = retainedView.y;
  }
  carouselUI.ids = new Set(
    [...carouselUI.ids].filter((id) => c.objects.some((o) => o.id === id)),
  );
  if (!c.objects.some((o) => o.id === carouselSelection))
    carouselSelection = null;
  $("#projectName").value = p.meta.title;
  $("#projectCode").value = p.meta.code;
  $("#savePSD").hidden = false;
  const host = document.createElement("section");
  host.id = "carouselEditor";
  host.dataset.project = p.projectId;
  host.setAttribute("role", "region");
  host.setAttribute("aria-label", "Designer-Arbeitsbereich");
  host.innerHTML = `
 <nav class="carousel-contextbar studio-commandbar" aria-label="Gestaltungswerkzeuge"><span class="studio-mode-label">Designer</span><span id="carouselToolName"></span><div class="studio-tool-surface"><div class="carousel-toolrail studio-tool-group">${Object.entries(
   carouselToolNames,
 )
   .filter(
     ([key]) =>
       !["zoom", "content"].includes(key) && carouselToolAvailable(key),
   )
   .map(
     ([key, name]) =>
       `<button data-tool="${key}" aria-label="${name}" aria-pressed="${carouselUI.tool === key}">${carouselIcon(key)}<span>${name}</span></button>`,
   )
   .join(
     "",
   )}${p.campaign ? "" : `<button type="button" id="designerSponsors" aria-label="Sponsorenleiste" aria-haspopup="dialog" aria-keyshortcuts="S">${studioIcon("sponsors")}<span>Sponsorenleiste</span></button>`}</div></div><div class="studio-bar-actions"><button id="carouselExport" class="studio-action" aria-label="Export">${studioIcon("export")}<span>Export</span></button></div></nav>
 <div id="carouselViewport" tabindex="0" aria-label="Designer-Montagefläche"><div id="carouselPasteboard"><div id="carouselArtwork"><canvas id="carouselCanvas" aria-label="Designer-Gestaltung"></canvas><div id="carouselGuides"></div><div id="carouselSnapOverlay"></div><div id="carouselSelectionOverlay"></div><div id="carouselEditingOverlay"></div><div id="carouselSlideControls"></div></div></div><canvas id="carouselOutsideCanvas" aria-hidden="true"></canvas></div>
 <aside id="carouselSidebar" aria-label="Designer-Eigenschaften und Ebenen"><h2 class="visually-hidden">Designer</h2><h3 class="visually-hidden">Eigenschaften</h3><section id="carouselProperties" aria-label="Eigenschaften"></section><section class="carousel-layers-panel"><div class="carousel-section-heading"><h3>Ebenen</h3></div><div id="carouselLayers"></div></section></aside><div class="carousel-statusbar"><span id="carouselHint" hidden></span><span id="carouselCoordinates" hidden></span><div class="carousel-zoom-controls studio-zoom-controls" role="group" aria-label="Zoom"><button id="carouselFit" aria-label="Artwork einpassen" title="Artwork einpassen">${studioIcon("fit")}</button><button id="carouselZoomOut" aria-label="Ansicht verkleinern" title="Ansicht verkleinern">${studioIcon("minus")}</button><label class="studio-zoom-value"><input id="carouselZoom" aria-label="Zoom in Prozent" ${MKWFields.arithmeticAttributes} data-arithmetic-live min="5" max="200" step="1" value="${Math.round(MKWZoom.percent(carouselZoom, studioZoomReference(true)))}"><span aria-hidden="true">%</span></label><button id="carouselZoomIn" aria-label="Ansicht vergrössern" title="Ansicht vergrössern">${studioIcon("plus")}</button></div></div><input id="carouselFile" type="file" accept="image/*" multiple hidden>`;
  document.body.append(host);
  if (p.campaign) MKWCampaignUI.mount();
  MKWUIControls.explain(host);
  window.MKWWorkspaceScroll?.sync();
  MKWUIControls.designer($("#carouselSidebar"));
  $("#footerZoom").append(host.querySelector(".carousel-statusbar"));
  host
    .querySelectorAll("button[data-tool]")
    .forEach((btn) => (btn.onclick = () => carouselTool(btn.dataset.tool)));
  const sponsors = $("#designerSponsors");
  if (sponsors)
    sponsors.onclick = () => {
      carouselEndText();
      const i = carouselUI.slide ?? 0,
        frame = MKWCarouselPolicy.frame(p.carousel, i),
        board = p.boards[i];
      if (board)
        void openSponsorStrip(
          [board],
          `Gilt nur für diese Seite: ${frame.name || `Seite ${i + 1}`}.`,
          sponsors,
          p.boards.map((item, index) => {
            const slide = MKWCarouselPolicy.slideInfo(p.carousel, index);
            const number = (p.carousel.pageStructure?.startNumber ?? 1) + index;
            const name =
              slide.title === `Slide ${slide.local + 1}` ? "" : slide.title;
            return {
              board: item,
              label: `Slide ${number}${name ? `: ${name}` : ""}`,
              number,
              row: slide.row,
              rowName: !p.carousel.pageStructure
                ? "Slides"
                : slide.name.replace(/^Artboard (\d+)$/, "Reihe $1"),
              ratio: item.w / item.h,
            };
          }),
        );
    };
  const exportButton = $("#carouselExport");
  const open = (preset) => {
    carouselEndText();
    void openExport(preset);
  };
  exportButton.onclick = () => open();
  MKWQuickExport.mountShortcut(exportButton, open);
  $("#carouselZoom").oninput = ({ target }) => {
    if (MKWFields.arithmeticDraft(target) || !MKWFields.validate(target, true))
      return;
    studioSetZoomPercent(MKWFields.number(target));
  };
  $("#carouselFit").onclick = carouselFit;
  $("#carouselZoomOut").onclick = () => studioStepZoom(-20);
  $("#carouselZoomIn").onclick = () => studioStepZoom(20);
  const viewport = $("#carouselViewport");
  viewport.oncontextmenu = (event) => {
    if (
      event.ctrlKey &&
      (carouselUI.vectorPoints || ["path", "curve"].includes(carouselUI.tool))
    )
      event.preventDefault();
  };
  if (firstView)
    carouselZoom = Math.min(
      0.6,
      (viewport.clientWidth - 160) / MKWCarouselPolicy.extent(c).w,
      (viewport.clientHeight - 128) / MKWCarouselPolicy.extent(c).h,
    );
  viewport.onscroll = () => {
    if (!viewport.isConnected || p.carousel !== c) return;
    MKWSpreadUI.scroll();
    c.scrollX = viewport.scrollLeft;
    c.scrollY = viewport.scrollTop;
    carouselScheduleOutside();
  };
  viewport.onpointerdown = carouselPointer;
  viewport.ondblclick = (ev) => {
    if (carouselPathDraft || carouselUI.tool === "path") return;
    if (
      carouselUI.space ||
      carouselUI.tool === "hand" ||
      ev.target.closest(".carousel-inline-text")
    )
      return;
    const o = carouselHit(carouselPoint(ev));
    if (!o) return;
    carouselSelect([o.id]);
    if (carouselIsVector(o) && carouselHasImage(o)) {
      carouselUI.content = true;
      carouselUI.tool = "select";
      carouselToolUI();
      carouselRefresh();
      carouselPanel();
    } else if (carouselIsVector(o)) {
      carouselStartPointEditing(o);
    } else if (o.type === "text") carouselEditText(o);
    else if (carouselHasImage(o)) {
      carouselUI.content = true;
      carouselUI.tool = "select";
      carouselToolUI();
      carouselRefresh();
      carouselPanel();
    }
  };
  viewport.onwheel = (ev) => {
    if (MKWWorkspaceWheel.horizontal(ev, viewport)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) {
      ev.preventDefault();
      carouselSetZoom(carouselZoom * Math.exp(-ev.deltaY * 0.003), ev);
    } else if (ev.shiftKey) {
      ev.preventDefault();
      viewport.scrollLeft += ev.deltaY || ev.deltaX;
    }
  };
  carouselToolUI();
  carouselPanel();
  carouselRefresh();
  if (firstView) carouselCenter();
  else {
    viewport.scrollLeft =
      c.scrollX ?? (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop =
      c.scrollY ?? (viewport.scrollHeight - viewport.clientHeight) / 2;
  }
  studioSetSidebar(studioSidebarOpen);
  carouselRestoreLayerFocus(layerFocus, false);
  return true;
}

function carouselMaxZoom() {
  return 2;
}

function carouselSetZoom(value, event = null) {
  const viewport = $("#carouselViewport"),
    rect = viewport.getBoundingClientRect(),
    canvasRect = carouselOrigin(),
    screenX = event ? event.clientX : rect.left + viewport.clientWidth / 2,
    screenY = event ? event.clientY : rect.top + viewport.clientHeight / 2;
  const px = (screenX - canvasRect.left) / carouselZoom,
    py = (screenY - canvasRect.top) / carouselZoom;
  carouselZoom = Math.max(0.05, Math.min(carouselMaxZoom(), value));
  carouselRefresh();
  const next = carouselOrigin();
  viewport.scrollLeft += next.left + px * carouselZoom - screenX;
  viewport.scrollTop += next.top + py * carouselZoom - screenY;
}

function carouselCenter() {
  const v = $("#carouselViewport");
  v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2;
  v.scrollTop = (v.scrollHeight - v.clientHeight) / 2;
  p.carousel.scrollX = v.scrollLeft;
  p.carousel.scrollY = v.scrollTop;
}

function carouselFit() {
  if (p.campaign) return MKWCampaignUI.fit();
  const c = p.carousel,
    v = $("#carouselViewport");
  carouselSetZoom(
    Math.min(
      (v.clientWidth - 160) / MKWCarouselPolicy.extent(c).w,
      (v.clientHeight - 128) / MKWCarouselPolicy.extent(c).h,
    ),
  );
  carouselCenter();
}

let carouselPaintBuffer = null,
  carouselPaintPending = null,
  carouselPaintRunning = null,
  carouselPaintFrame = 0;

const carouselPaintStates = new WeakMap();
function carouselSchedulePaint(canvas, view, immediate = false) {
  canvas._requestedView = view;
  const c = p.carousel,
    { region, scale } = view,
    blurByFolder = new Map(
      (c.folders || []).map((f) => [
        f.id,
        carouselEffectValue(f, "blur") * 4 + 2,
      ]),
    ),
    objects = region
      ? c.objects.filter((o) =>
          MKWCarouselPolicy.intersects(
            carouselPadEffectBounds(
              carouselPaintBounds(o, !!p.campaign),
              blurByFolder.get(o.folderId) || 0,
            ),
            region,
          ),
        )
      : null;
  const key = JSON.stringify([
      p.carousel.w,
      p.carousel.h,
      p.carousel.n,
      p.carousel.bg,
      p.carousel.artboards,
      objects || c.objects,
      c.folders,
      c.layout,
      c.pageStructure?.groups,
      p.boards.map((b) => [b.sponsors, p.campaign ? b.family : null]),
      view,
      carouselUI.editing?.composing ? carouselUI.editing.id : null,
      MKWTextHyphen.version,
      fontStatus,
    ]),
    sources = [...p.images, ...p.logos].map((a) => a.data);
  const matches = (paint) =>
    paint?.key === key &&
    paint.project === p &&
    sources.length === paint.sources.length &&
    sources.every((src, i) => src === paint.sources[i]);
  const requested = carouselPaintPending || carouselPaintRunning;
  if (
    requested?.canvas === canvas &&
    requested.generation === carouselDraw &&
    matches(requested)
  )
    return;
  if (matches(carouselPaintStates.get(canvas))) {
    if (requested) {
      carouselDraw++;
      carouselPaintPending = null;
    }
    return;
  }
  carouselPaintPending = {
    canvas,
    objects,
    view,
    generation: ++carouselDraw,
    key,
    sources,
    project: p,
    editingId: carouselUI.editing?.composing ? carouselUI.editing.id : null,
  };
  if (carouselPaintRunning) return;
  if (immediate) {
    cancelAnimationFrame(carouselPaintFrame);
    void carouselRunPaint();
  } else if (!carouselPaintFrame) {
    carouselPaintFrame = requestAnimationFrame(carouselRunPaint);
  }
}

// Keep the previous raster at its document coordinates until its replacement
// is ready. Changing a canvas size or origin earlier clears or misplaces it.
function carouselPlaceCanvas(canvas, { region, zoom, width, height }) {
  Object.assign(canvas.style, {
    position: region ? "absolute" : "",
    left: region ? region.x * zoom + "px" : "",
    top: region ? region.y * zoom + "px" : "",
    width: width + "px",
    height: height + "px",
  });
}

function carouselPublishPaint(canvas, view, buffer) {
  const { region, zoom, rasterWidth, rasterHeight } = view;
  if (canvas.width !== rasterWidth) canvas.width = rasterWidth;
  if (canvas.height !== rasterHeight) canvas.height = rasterHeight;
  canvas._region = region;
  canvas._displayZoom = zoom;
  carouselPlaceCanvas(canvas, view);
  const out = canvas.getContext("2d");
  out.clearRect(0, 0, canvas.width, canvas.height);
  out.drawImage(buffer, 0, 0);
  if (canvas.closest(".is-paint-sampling"))
    canvas.dispatchEvent(new Event("mkw-artwork-frame"));
}

async function carouselRunPaint() {
  carouselPaintFrame = 0;
  if (carouselPaintRunning || !carouselPaintPending) return;
  const job = carouselPaintPending;
  carouselPaintPending = null;
  carouselPaintRunning = job;
  const { region, scale, rasterWidth, rasterHeight } = job.view;
  let loadingTimer = 0,
    finishLoading = () => {},
    loadingNode = null;
  if (region)
    loadingTimer = setTimeout(() => {
      if (!job.canvas.isConnected || job.project !== p) return;
      loadingNode = document.querySelector("#spreadLoading");
      if (!loadingNode) {
        loadingNode = document.createElement("div");
        loadingNode.id = "spreadLoading";
        loadingNode.textContent = "Vorschau wird aufgebaut …";
        loadingNode.setAttribute("role", "status");
        $("#carouselViewport").append(loadingNode);
      }
      loadingNode.hidden = false;
      finishLoading = MKWUIControls.loading(loadingNode);
    }, 150);
  try {
    const current = () =>
      job.generation === carouselDraw &&
      job.project === p &&
      job.canvas.isConnected;
    if (!current()) return;
    carouselPaintBuffer ??= makeCanvas(1, 1);
    if (carouselPaintBuffer.width !== rasterWidth)
      carouselPaintBuffer.width = rasterWidth;
    if (carouselPaintBuffer.height !== rasterHeight)
      carouselPaintBuffer.height = rasterHeight;
    const ctx = carouselPaintBuffer.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, carouselPaintBuffer.width, carouselPaintBuffer.height);
    if (region) ctx.translate(-region.x * scale, -region.y * scale);
    job.canvas.setAttribute("aria-busy", "true");
    await carouselPaint(
      ctx,
      null,
      scale,
      false,
      job.editingId,
      job.objects,
      current,
      previewImage,
      job.project,
      true,
      region || true,
      true,
      region,
    );
    if (current()) {
      carouselPublishPaint(job.canvas, job.view, carouselPaintBuffer);
      carouselPaintStates.set(job.canvas, {
        key: job.key,
        project: job.project,
        sources: job.sources,
      });
    }
  } catch (error) {
    status(error, "error");
  } finally {
    clearTimeout(loadingTimer);
    finishLoading();
    if (loadingNode) loadingNode.hidden = true;
    job.canvas.removeAttribute("aria-busy");
    carouselPaintRunning = null;
    if (carouselPaintPending && !carouselPaintFrame)
      carouselPaintFrame = requestAnimationFrame(carouselRunPaint);
  }
}

async function carouselWaitForPaint() {
  while (carouselPaintRunning || carouselPaintPending || carouselPaintFrame)
    await new Promise((resolve) => requestAnimationFrame(resolve));
}

function carouselRefresh() {
  if (!carouselActive() || !$("#carouselCanvas")) return;
  const c = p.carousel,
    extent = MKWCarouselPolicy.extent(c);
  $("#carouselEditor").classList.toggle(
    "free-artboards",
    MKWCarouselPolicy.isFree(c),
  );
  carouselKeepLogosOnTop(c);
  carouselZoom = Math.max(0.05, Math.min(carouselZoom, carouselMaxZoom()));
  studioSyncZoomLimits(true, carouselZoom, 0.05, carouselMaxZoom());
  const structured = MKWSpreadUI.active();
  $("#carouselEditor").classList.toggle("structured-pages", structured);
  $("#carouselExport").disabled = !c.n;
  MKWQuickExport.setShortcutEnabled($("#carouselExport"), !!c.n);
  if ($("#designerSponsors")) $("#designerSponsors").disabled = !c.n;
  const s = carouselZoom,
    rasterScale = Math.min(
      s,
      16000 / extent.w,
      16000 / extent.h,
      Math.sqrt(24000000 / (extent.w * extent.h)),
    ),
    canvas = $("#carouselCanvas");
  c.zoom = s;
  const width = extent.w * s,
    height = extent.h * s;
  $("#carouselArtwork").style.width = width + "px";
  $("#carouselArtwork").style.height = height + "px";
  const viewport = $("#carouselViewport");
  carouselPasteboardSpace(viewport, width, height);
  const regional =
    structured ||
    p.images.some((asset) => MKWProjectAssets.deferred(asset.data));
  let view = {
    region: null,
    zoom: s,
    scale: rasterScale,
    width,
    height,
    rasterWidth: Math.max(1, Math.ceil(extent.w * rasterScale)),
    rasterHeight: Math.max(1, Math.ceil(extent.h * rasterScale)),
  };
  if (regional) {
    const v = MKWSpreadUI.visible(),
      x = Math.max(0, Math.min(extent.w, Math.floor(v.x))),
      y = Math.max(0, Math.min(extent.h, Math.floor(v.y))),
      w = Math.max(1, Math.min(extent.w - x, Math.ceil(v.x + v.w) - x)),
      h = Math.max(1, Math.min(extent.h - y, Math.ceil(v.y + v.h) - y)),
      scale = Math.min(
        s * Math.min(2, devicePixelRatio || 1),
        Math.sqrt(4000000 / (w * h)),
      );
    view = {
      region: { x, y, w, h },
      zoom: s,
      scale,
      width: w * s,
      height: h * s,
      rasterWidth: Math.max(1, Math.ceil(w * scale)),
      rasterHeight: Math.max(1, Math.ceil(h * scale)),
    };
  }
  carouselScheduleOutside();
  const zoomField = $("#carouselZoom"),
    zoomValue = Math.round(MKWZoom.percent(s, studioZoomReference(true)));
  zoomField.value = zoomValue;
  zoomField.style.width = String(zoomValue).length + "ch";
  zoomField.min = Math.floor(MKWZoom.percent(0.05, studioZoomReference(true)));
  zoomField.max = Math.ceil(
    MKWZoom.percent(carouselMaxZoom(), studioZoomReference(true)),
  );
  // Zoom can reproject the previous bitmap without changing its document origin.
  if (!view.region && !canvas._region) carouselPlaceCanvas(canvas, view);
  else if (canvas._region && canvas._displayZoom !== s) {
    const region = canvas._region;
    carouselPlaceCanvas(canvas, {
      region,
      zoom: s,
      width: region.w * s,
      height: region.h * s,
    });
    canvas._displayZoom = s;
  }
  carouselSchedulePaint(canvas, view);
  $("#carouselGuides").hidden = !carouselUI.guides;
  const gridStyle = MKWDesignerGrid.style(c),
    guideView = structured ? MKWSpreadUI.visible() : null,
    guideFrames = MKWCarouselPolicy.isFree(c)
      ? MKWCarouselPolicy.frames(c)
          .map((a, index) => ({ ...a, index }))
          .filter(
            (a) => !guideView || MKWCarouselPolicy.intersects(a, guideView),
          )
      : null;
  const guideKey = JSON.stringify([
    gridStyle,
    c.w,
    c.h,
    c.n,
    c.artboards,
    guideFrames?.map((a) => a.index),
    c.top,
    c.bottom,
    c.left,
    c.right,
    s,
    carouselSelected().some((o) => o.type === "angle") ||
      carouselUI.tool === "angle",
  ]);
  if ($("#carouselGuides").dataset.layout !== guideKey) {
    $("#carouselGuides").dataset.layout = guideKey;
    $("#carouselGuides").innerHTML = MKWCarouselPolicy.isFree(c)
      ? guideFrames
          .map(
            (a, i) =>
              `<div class="slide-guide" style="left:${a.x * s}px;top:${a.y * s}px;width:${a.w * s}px;height:${a.h * s}px"><div class="sixths designer-grid" style="left:${a.left * s}px;right:${a.right * s}px;top:${a.top * s}px;bottom:${a.bottom * s}px;${MKWDesignerGrid.style(c, a.index)}"></div></div>`,
          )
          .join("")
      : Array.from(
          { length: c.n },
          (_, i) =>
            `<div class="slide-guide" style="left:${i * c.w * s}px;width:${c.w * s}px;height:${c.h * s}px"><div class="sixths designer-grid" style="left:${c.left * s}px;right:${c.right * s}px;top:${c.top * s}px;bottom:${c.bottom * s}px;${gridStyle}"></div></div>`,
        ).join("") +
        `<div class="artwork-safe" style="left:${c.left * s}px;top:${c.top * s}px;width:${(c.w * c.n - c.left - c.right) * s}px;height:${(c.h - c.top - c.bottom) * s}px"></div>`;
    if (
      !MKWCarouselPolicy.isFree(c) &&
      (carouselSelected().some((o) => o.type === "angle") ||
        carouselUI.tool === "angle")
    )
      $("#carouselGuides").insertAdjacentHTML(
        "beforeend",
        Array.from(
          { length: c.n },
          (_, i) =>
            `<div class="carousel-angle-axis vertical" style="left:${(i + 0.5) * c.w * s}px;height:${c.h * s}px"></div>`,
        ).join("") +
          `<div class="carousel-angle-axis horizontal" style="top:${(c.h * s) / 2}px;width:${c.w * c.n * s}px"></div>`,
      );
  }
  studioSetWarnings(
    c.objects.flatMap((o) => {
      const message = carouselWarning(o);
      return message ? [{ id: o.id, title: o.name, message }] : [];
    }),
  );
  const selectedPhoto = carouselSelected();
  if (selectedPhoto.length === 1) carouselUpdateWarning(selectedPhoto[0]);
  MKWInstagramPreview.render();
  carouselDrawSelection();
  carouselVectorOverlay();
  carouselCurvatureOverlay();
  carouselConstructorOverlay();
  carouselSyncColourWells();
  carouselDrawSnap();
  carouselSlideControls();
  window.MKWReviewCommentsUI?.workspace();
  if (carouselUI.editing) {
    const o = c.objects.find((o) => o.id === carouselUI.editing.id);
    if (o) carouselPositionText(carouselUI.editing.el, o);
  }
}

function carouselRefreshMove() {
  const canvas = $("#carouselCanvas");
  if (!canvas?._requestedView) return carouselRefresh();
  carouselUpdateOutsideCandidates();
  carouselScheduleOutside();
  carouselDrawSelection();
  carouselVectorOverlay();
  carouselCurvatureOverlay();
  carouselDrawSnap();
  carouselSchedulePaint(canvas, canvas._requestedView, true);
}

function carouselDrawSelection() {
  const root = $("#carouselSelectionOverlay");
  if (!root) return;
  const items = carouselSelected().filter((o) => carouselObjectVisible(o));
  let bounds = carouselBounds(items);
  const content =
    carouselUI.content &&
    items.length === 1 &&
    carouselHasImage(items[0]) &&
    items[0].imageId;
  if (content) bounds = carouselImageBounds(items[0]);
  if (!bounds || carouselUI.editing) {
    root.innerHTML = "";
    delete root.dataset.selectionKey;
    if (carouselUI.slide !== null) {
      const c = p.carousel,
        a = MKWCarouselPolicy.frame(c, carouselUI.slide),
        frame = document.createElement("div");
      frame.className = "carousel-slide-selection";
      Object.assign(frame.style, {
        left: a.x * carouselZoom + "px",
        top: a.y * carouselZoom + "px",
        width: a.w * carouselZoom + "px",
        height: a.h * carouselZoom + "px",
      });
      root.append(frame);
    }
    return;
  }
  const ordinary =
    !carouselUI.framePoints &&
    !carouselUI.vectorPoints &&
    !(items.length === 1 && items[0].framePoints) &&
    !(
      items.length === 1 &&
      items[0].type === "gradient" &&
      carouselUI.tool === "gradient"
    );
  const key = JSON.stringify([
    items.map((o) => [o.id, carouselObjectLocked(o), o.name]),
    carouselUI.content,
    carouselUI.tool,
    ordinary,
  ]);
  const previous = root.querySelector(".carousel-frame");
  if (ordinary && root.dataset.selectionKey === key && previous) {
    carouselSelectionFrame(previous, items, bounds, content);
    return;
  }
  root.innerHTML = "";
  root.dataset.selectionKey = key;
  const s = carouselZoom;
  const frame = document.createElement("div");
  frame.className =
    "carousel-frame" +
    (carouselUI.content ? " content-selected" : "") +
    (items.every(carouselObjectLocked) ? " locked" : "");
  carouselSelectionFrame(frame, items, bounds, content);
  frame.innerHTML = `<span class="carousel-frame-label">${items.length === 1 ? esc(items[0].name) : items.length + " Elemente"}${carouselUI.content ? " · Bildinhalt" : ""}</span>`;
  const points =
    items.length === 1 &&
    ((carouselUI.framePoints &&
      ["image", "gradient"].includes(items[0].type)) ||
      (carouselUI.vectorPoints && items[0].type === "path"));
  if (
    !items.every(carouselObjectLocked) &&
    carouselUI.tool !== "hand" &&
    !carouselUI.content &&
    !points
  ) {
    for (const corner of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
      const btn = document.createElement("button");
      btn.className = "carousel-handle";
      btn.dataset.corner = corner;
      btn.setAttribute("aria-label", "Auswahl skalieren: " + corner);
      btn.onpointerdown = (ev) => {
        ev.stopPropagation();
        carouselResize(ev, corner);
      };
      frame.append(btn);
    }
  }
  if (content) {
    frame.style.pointerEvents = "auto";
    frame.onpointerdown = (ev) => {
      ev.stopPropagation();
      carouselMove(ev);
    };
    if (!carouselObjectLocked(items[0]))
      for (const corner of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
        const btn = document.createElement("button");
        btn.className = "carousel-handle";
        btn.dataset.corner = corner;
        btn.setAttribute("aria-label", "Bildinhalt skalieren: " + corner);
        btn.onpointerdown = (ev) => {
          ev.stopPropagation();
          carouselImageResize(ev, items[0], corner);
        };
        frame.append(btn);
      }
  }
  if (!content && !points && !items.every((o) => carouselObjectLocked(o))) {
    const rotate = document.createElement("button");
    rotate.className = "carousel-rotate-handle";
    rotate.title = "Drehen · Shift: 15°";
    rotate.setAttribute("aria-label", "Auswahl drehen");
    rotate.innerHTML = studioIcon("undo");
    rotate.onpointerdown = carouselRotateSelection;
    frame.append(rotate);
  }
  root.append(frame);
  if (
    items.length === 1 &&
    items[0].type === "gradient" &&
    ["linear", "radial"].includes(studioPaintRead(items[0]).kind) &&
    carouselUI.tool === "gradient"
  )
    carouselDrawGradient(items[0], root);
  if (
    items.length === 1 &&
    ["image", "gradient"].includes(items[0].type) &&
    !carouselUI.content &&
    (items[0].framePoints || points)
  )
    carouselDrawFramePoints(items[0], root, points);
}

function carouselDrawGradient(o, root) {
  const points = carouselGradientPoints(o),
    start = { x: points.start.x / o.w, y: points.start.y / o.h },
    end = { x: points.end.x / o.w, y: points.end.y / o.h },
    s = carouselZoom;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("carousel-gradient-line");
  svg.setAttribute("width", o.w * s);
  svg.setAttribute("height", o.h * s);
  Object.assign(svg.style, {
    left: o.x * s + "px",
    top: o.y * s + "px",
    transformOrigin: "0 0",
    transform: `rotate(${o.angle || 0}deg)`,
  });
  svg.innerHTML = `<line x1="${start.x * o.w * s}" y1="${start.y * o.h * s}" x2="${end.x * o.w * s}" y2="${end.y * o.h * s}"/>`;
  root.append(svg);
  for (const [key, point] of [
    ["gradientStart", start],
    ["gradientEnd", end],
  ]) {
    const handle = document.createElement("button");
    const world = carouselToWorld(o, { x: point.x * o.w, y: point.y * o.h });
    handle.className = "carousel-gradient-stop";
    handle.style.left = world.x * s + "px";
    handle.style.top = world.y * s + "px";
    handle.style.background = key === "gradientStart" ? o.color : o.endColor;
    handle.setAttribute(
      "aria-label",
      key === "gradientStart" ? "Verlauf Anfang" : "Verlauf Ende",
    );
    handle.onpointerdown = (ev) => {
      ev.stopPropagation();
      carouselGradientDrag(ev, o, key);
    };
    root.append(handle);
  }
}
