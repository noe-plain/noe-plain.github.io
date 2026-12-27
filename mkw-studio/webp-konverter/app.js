(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const maxPixels = 50_000_000, maxSourcePixels = 50_000_000, golden = (3 - Math.sqrt(5)) / 2;
  const formats = { webp: { label: 'WebP' }, jpg: { label: 'JPG' } };
  const s = {
    items: [], nextSizeId: 1, selected: 0, selectedSize: 0, step: 'edit', format: 'webp',
    loading: false, exporting: false, boards: [], drag: null, viewZoom: 100, excluded: new Set(), exportCards: []
  };
  const prettyBytes = n => n < 1_000_000 ? `${(n / 1000).toFixed(1)} KB` : `${(n / 1_000_000).toFixed(2)} MB`;
  const codecURL = new URL('assets/webp-codec.js', document.currentScript.src);
  const busy = () => s.loading || s.exporting;
  let codecPromise, zoomFrame;
  // Originals remain immutable Files. Only a bounded set of decoded images
  // is kept for painting; exports always use the original source pixels.
  const previewImages = new Map(), previewRequests = new Map();
  const previewPixelBudget = 50_000_000;
  let previewPixels = 0, previewEpoch = 0, previewRunning = false;
  async function openImage(file) {
    const url = URL.createObjectURL(file), image = new Image();
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve; image.onerror = () => reject(Error('Bild konnte nicht gelesen werden'));
        image.src = url;
      });
      if (!image.naturalWidth || !image.naturalHeight) throw Error('Keine lesbaren Pixel');
      if (image.naturalWidth * image.naturalHeight > maxSourcePixels) throw Error('Das Ausgangsbild überschreitet 50 Megapixel.');
      return { image, url };
    } catch (error) {
      releaseImage({ image, url }); throw error;
    } finally { image.onload = image.onerror = null; }
  }
  function releaseImage(loaded) {
    if (!loaded) return;
    loaded.image.removeAttribute('src'); URL.revokeObjectURL(loaded.url);
  }
  async function readImageSource(file) {
    const loaded = await openImage(file);
    try { return { file, naturalWidth: loaded.image.naturalWidth, naturalHeight: loaded.image.naturalHeight }; }
    finally { releaseImage(loaded); }
  }
  async function loadSource(source) {
    const loaded = await openImage(source.file);
    if (loaded.image.naturalWidth !== source.naturalWidth || loaded.image.naturalHeight !== source.naturalHeight) {
      releaseImage(loaded); throw Error('Die Bildmasse haben sich geändert.');
    }
    return loaded;
  }
  function removePreviewSource(source) {
    const loaded = previewImages.get(source);
    if (!loaded) return;
    previewImages.delete(source); previewPixels -= source.naturalWidth * source.naturalHeight;
    releaseImage(loaded);
  }
  function clearPreviewSources() {
    previewEpoch++; previewRequests.clear();
    for (const source of previewImages.keys()) removePreviewSource(source);
  }
  function requestPreview(canvas, source, current, render) {
    previewRequests.delete(canvas);
    const loaded = previewImages.get(source);
    if (loaded && !s.exporting && current()) {
      previewImages.delete(source); previewImages.set(source, loaded);
      render(loaded.image); return;
    }
    previewRequests.set(canvas, { source, current, render });
    void drainPreviews();
  }
  async function drainPreviews() {
    if (previewRunning || s.exporting) return;
    previewRunning = true;
    try {
      while (previewRequests.size && !s.exporting) {
        const [canvas, request] = previewRequests.entries().next().value;
        previewRequests.delete(canvas);
        if (!request.current()) continue;
        const source = request.source, epoch = previewEpoch;
        try {
          let loaded = previewImages.get(source);
          if (!loaded) {
            const pixels = source.naturalWidth * source.naturalHeight;
            while (previewImages.size && (previewImages.size >= 2 || previewPixels + pixels > previewPixelBudget))
              removePreviewSource(previewImages.keys().next().value);
            loaded = await loadSource(source);
            if (epoch !== previewEpoch || s.exporting || (!request.current() && !previewRequests.has(canvas))) {
              releaseImage(loaded); continue;
            }
            previewImages.set(source, loaded); previewPixels += pixels;
          }
          if (request.current() && !previewRequests.has(canvas)) request.render(loaded.image);
        } catch (error) {
          if (epoch === previewEpoch && request.current()) status(error.message, true);
        }
      }
    } finally { previewRunning = false; }
  }
  // Canvas backing stores are allocated only for nearby previews. Layout
  // dimensions remain independent, so scrolling never shifts the boards.
  const releaseCanvas = canvas => {
    if (canvas.width !== 1 || canvas.height !== 1) canvas.width = canvas.height = 1;
  };
  function previewObserver(onVisible) {
    const entries = new Map();
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(changes => {
      for (const change of changes) {
        const entry = entries.get(change.target);
        if (!entry) continue;
        entry.visible = change.isIntersecting;
        if (entry.visible) onVisible(entry);
        else { previewRequests.delete(entry.canvas); releaseCanvas(entry.canvas); }
      }
    }, { rootMargin: '160px' }) : null;
    return {
      watch(node, entry) {
        entries.set(node, entry);
        if (observer) observer.observe(node);
        else { entry.visible = true; onVisible(entry); }
      },
      clear() {
        observer?.disconnect();
        for (const entry of entries.values()) {
          entry.visible = false; previewRequests.delete(entry.canvas); releaseCanvas(entry.canvas);
        }
        entries.clear();
      }
    };
  }
  const boardPreviews = previewObserver(paintBoard);
  const exportPreviews = previewObserver(paintExportCard);
  function paintExportCard(card) {
    if (s.step !== 'export' || !card.valid || !card.visible) return;
    const format = s.format;
    requestPreview(card.canvas, card.job.source, () => card.visible && s.step === 'export' && s.format === format,
      image => {
        card.canvas.width = card.width; card.canvas.height = card.height;
        paint(card.canvas, card.job, format, image);
      });
  }

  function status(message, error = false) {
    $('status').textContent = s.step === 'edit' ? message : '';
    $('status').classList.toggle('error', error);
    $('dialogStatus').textContent = s.step === 'export' ? message : ''; $('dialogStatus').classList.toggle('error', error);
  }
  function validSize({ w, h }) {
    return Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= 10000 && h <= 10000 && w * h <= maxPixels;
  }
  const selectedItem = () => s.items[s.selected];
  const sizes = () => selectedItem()?.sizes || [];
  const isResize = () => !!selectedItem()?.resize;
  function sizeError() {
    for (const item of s.items) {
      if (!item.resize) continue;
      if (item.sizes.some(size => !validSize(size))) return `${item.file.name}: Jede Grösse benötigt 1 bis 10 000 px je Seite; maximal 50 Megapixel.`;
      const keys = item.sizes.map(size => `${size.w}x${size.h}`);
      if (new Set(keys).size !== keys.length) return `${item.file.name}: Diese Zielgrösse ist schon vorhanden. Bitte die doppelte Grösse ändern oder entfernen.`;
    }
    return '';
  }
  function cropFor(item, sizeId) {
    if (!item.crops[sizeId]) item.crops[sizeId] = { zoom: 1, panX: 0, panY: 0 };
    return item.crops[sizeId];
  }
  function activeSize() { return sizes().find(size => size.id === s.selectedSize) || sizes()[0] || { id: 0, w: 300, h: 600 }; }
  function webSafeName(name) {
    const umlauts = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
    return name.trim().replace(/\.(webp|jpe?g|png)$/i, '').toLowerCase()
      .replace(/[äöüß]/g, letter => umlauts[letter]).normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '').slice(0, 100).replace(/-+$/g, '') || 'bild';
  }
  // The preview and export share this plan, including name collision handling.
  function jobs() {
    const used = new Set();
    return s.items.flatMap((item, imageIndex) => {
      const targets = item.resize ? item.sizes : [{ id: 0, w: item.naturalWidth, h: item.naturalHeight }];
      return targets.map(target => {
        const base = webSafeName(item.name), dimensions = item.resize ? `-${target.w}x${target.h}` : '';
        let name = `${base}${dimensions}.${s.format}`, suffix = 2;
        while (used.has(name)) name = `${base}-${suffix++}${dimensions}.${s.format}`;
        used.add(name);
        return { source: boardSource(item, target.id), imageIndex, sizeId: target.id, w: target.w, h: target.h,
          resize: item.resize, crop: item.resize ? { ...cropFor(item, target.id) } : { zoom: 1, panX: 0, panY: 0 }, name };
      });
    });
  }
  const boardSource = (item, sizeId) => item.sources?.[sizeId] || item;
  const jobKey = job => `${job.imageIndex}:${job.sizeId}`;
  const selectedJobs = () => jobs().filter(job => !s.excluded.has(jobKey(job)));
  function renderExportCards() {
    exportPreviews.clear();
    s.exportCards = jobs().map(job => {
      const label = element('label', 'export-card'), preview = element('div', 'export-preview'), canvas = element('canvas');
      const factor = Math.min(1, 320 / job.w, 260 / job.h);
      const valid = validSize(job) || !job.resize;
      const width = valid ? Math.max(1, Math.round(job.w * factor)) : 1;
      const height = valid ? Math.max(1, Math.round(job.h * factor)) : 1;
      releaseCanvas(canvas);
      canvas.setAttribute('aria-label', job.name); preview.append(canvas);
      const checkbox = element('input'); checkbox.type = 'checkbox'; checkbox.checked = !s.excluded.has(jobKey(job)); checkbox.setAttribute('aria-label', `${job.name} exportieren`);
      const meta = element('small', '', `${job.w} × ${job.h} px`), name = element('span', 'export-name', job.name), choice = element('div', 'export-choice');
      choice.append(checkbox, meta); label.append(preview, choice, name);
      label.classList.toggle('checked', checkbox.checked);
      checkbox.addEventListener('change', () => {
        if (busy()) return;
        if (checkbox.checked) s.excluded.delete(jobKey(job)); else s.excluded.add(jobKey(job));
        label.classList.toggle('checked', checkbox.checked); ready();
      });
      return { label, checkbox, preview, canvas, width, height, valid, job, visible: false };
    });
    $('exportGrid').replaceChildren(...s.exportCards.map(card => card.label));
    for (const card of s.exportCards) exportPreviews.watch(card.preview, card);
  }
  function updateExportSelection() {
    for (const card of s.exportCards) {
      card.checkbox.checked = !s.excluded.has(jobKey(card.job));
      card.label.classList.toggle('checked', card.checkbox.checked);
    }
    ready();
  }
  function setViewZoom(value) {
    s.viewZoom = Math.min(200, Math.max(25, Number(value) || 100));
    $('viewZoom').value = s.viewZoom; $('viewZoomReset').textContent = `${s.viewZoom} %`;
    if (zoomFrame === undefined) zoomFrame = requestAnimationFrame(() => {
      zoomFrame = undefined; s.boards.forEach(drawBoard); updateControls();
    });
  }
  $('viewZoom').addEventListener('input', event => setViewZoom(event.target.value));
  $('viewZoomOut').addEventListener('click', () => setViewZoom(s.viewZoom - 10));
  $('viewZoomIn').addEventListener('click', () => setViewZoom(s.viewZoom + 10));
  $('viewZoomReset').addEventListener('click', () => setViewZoom(100));
  $('exportSelectAll').addEventListener('click', () => { if (busy()) return; s.excluded.clear(); updateExportSelection(); });
  $('exportSelectNone').addEventListener('click', () => { if (busy()) return; s.excluded = new Set(jobs().map(jobKey)); updateExportSelection(); });
  $('closeExport').addEventListener('click', () => setStep('edit'));
  $('exportDialog').addEventListener('cancel', event => { event.preventDefault(); if (!busy()) setStep('edit'); });
  function updateControls() {
    const count = s.items.length, outputs = selectedJobs().length;
    const error = sizeError(), label = formats[s.format].label;
    $('artboardCount').textContent = `${outputs} ${outputs === 1 ? 'Datei' : 'Dateien'}`;
    $('exportSummary').textContent = count
      ? `${count} ${count === 1 ? 'Bild' : 'Bilder'} → ${outputs} ${outputs === 1 ? 'Datei' : 'Dateien'} · ${label}${outputs > 1 ? ' · ZIP' : ''}`
      : 'Wähle Bilder für den Export aus.';
    $('downloadLabel').textContent = s.exporting ? 'Zeichenflächen werden exportiert …'
      : outputs > 1 ? `${outputs} Dateien als ZIP herunterladen` : `${label} herunterladen`;
    document.querySelectorAll('button, input, select').forEach(control => { control.disabled = busy(); });
    document.querySelectorAll('[data-remove-size]').forEach(button => { button.disabled = busy() || sizes().length === 1; });
    $('zoom').disabled = $('resetCrop').disabled = busy() || !count;
    for (const id of ['modeOriginal', 'modeResize', 'targetWidth', 'targetHeight', 'addSize']) $(id).disabled = busy() || !count;
    document.querySelectorAll('[data-size]').forEach(button => { button.disabled = busy() || !count; });
    $('workflowExport').disabled = busy() || !count || !!document.querySelector('.dimensions [aria-invalid="true"]');
    document.querySelectorAll('[data-add-board], [data-replace-board]').forEach(button => { button.hidden = s.step !== 'edit'; });
    $('addImages').hidden = s.step !== 'edit';
    $('download').disabled = s.step !== 'export' || busy() || !outputs || !!error;
    $('exportSelectionCount').textContent = `${outputs} von ${jobs().length} ausgewählt`;
    $('viewZoomOut').disabled = busy() || s.viewZoom <= 25; $('viewZoomIn').disabled = busy() || s.viewZoom >= 200;
  }
  function ready() {
    updateControls();
    if (busy()) return;
    if (sizeError()) status(sizeError(), true);
    else status(s.items.length ? (s.step === 'edit' ? '' : 'Wähle aus, welche Dateien du herunterladen möchtest.') : '');
  }
  function geometry(image, w, h, crop) {
    const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * crop.zoom;
    const mx = Math.max(0, (image.naturalWidth * scale - w) / 2);
    const my = Math.max(0, (image.naturalHeight * scale - h) / 2);
    crop.panX = Math.min(mx, Math.max(-mx, crop.panX));
    crop.panY = Math.min(my, Math.max(-my, crop.panY));
    return { scale, x: (w - image.naturalWidth * scale) / 2 + crop.panX, y: (h - image.naturalHeight * scale) / 2 + crop.panY };
  }
  function paint(canvas, job, format, image) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Die Bildfläche konnte nicht erstellt werden.');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (!job.resize) { ctx.drawImage(image, 0, 0, canvas.width, canvas.height); return; }
    const { scale, x, y } = geometry(job.source, job.w, job.h, job.crop);
    ctx.save(); ctx.scale(canvas.width / job.w, canvas.height / job.h);
    ctx.drawImage(image, x, y, job.source.naturalWidth * scale, job.source.naturalHeight * scale); ctx.restore();
  }
  function drawGuides(svg, resize) {
    const type = resize && s.step === 'edit' ? $('guideType').value : 'none';
    const positions = type === 'golden' ? [golden * 100, (1 - golden) * 100] : type === 'thirds' ? [100 / 3, 200 / 3] : type === 'center' ? [50] : [];
    svg.style.display = positions.length ? '' : 'none';
    svg.innerHTML = positions.map(v => `<line x1="${v}" y1="0" x2="${v}" y2="100"/><line x1="0" y1="${v}" x2="100" y2="${v}"/>`).join('');
  }
  function isSelected(board) { return board.imageIndex === s.selected && (!s.items[board.imageIndex].resize || board.sizeId === s.selectedSize); }
  function updateNames() {
    const plan = jobs();
    s.boards.forEach((board, index) => {
      board.filename.textContent = plan[index].name; board.filename.title = plan[index].name;
    });
    (s.groups || []).forEach((group, index) => {
      if (group.nameInput.value !== s.items[index].name) group.nameInput.value = s.items[index].name;
      const names = plan.filter(job => job.imageIndex === index).map(job => job.name);
      group.namePreview.textContent = names.join(' · ');
    });
  }
  function syncSelection() {
    const item = selectedItem(), target = activeSize();
    s.selectedSize = target.id;
    const resize = isResize();
    for (const [id, active] of [['modeOriginal', !resize], ['modeResize', resize]]) {
      $(id).classList.toggle('selected', active); $(id).setAttribute('aria-pressed', String(active));
    }
    $('resizeControls').hidden = !resize;
    $('sizeExplanation').textContent = resize ? 'Zeichenflächen nur für dieses Bild. Jede Grösse und jeder Ausschnitt lassen sich einzeln bearbeiten.' : 'Dieses Bild behält seine Originalmasse.';
    const activeSource = item ? boardSource(item, item.resize ? target.id : 0) : null;
    $('sizeImageName').textContent = activeSource ? activeSource.file.name : 'Zuerst ein Bild auswählen';
    $('targetWidth').value = Number.isFinite(target.w) && target.w ? target.w : '';
    $('targetHeight').value = Number.isFinite(target.h) && target.h ? target.h : '';
    for (const id of ['targetWidth', 'targetHeight']) $(id).removeAttribute('aria-invalid');
    $('dimensionFeedback').textContent = '';
    $('selectedImageNumber').textContent = item ? String(s.selected + 1).padStart(2, '0') : '–';
    $('selectedImageMeta').textContent = activeSource ? `${activeSource.naturalWidth} × ${activeSource.naturalHeight} px · ${prettyBytes(activeSource.file.size)}` : 'Wähle ein Bild auf der Arbeitsfläche.';
    const crop = item ? cropFor(item, target.id) : { zoom: 1 };
    $('zoom').value = Math.round(crop.zoom * 100); $('zoomValue').textContent = `${Math.round(crop.zoom * 100)} %`;
    $('activeArtboard').textContent = item ? `${item.file.name} · ${target.w} × ${target.h} px` : 'Noch kein Bild ausgewählt';
    s.boards.forEach(board => {
      board.card.classList.toggle('selected', isSelected(board));
      board.select.setAttribute('aria-pressed', String(isSelected(board)));
    });
    $('sizeList').querySelectorAll('[data-select-size]').forEach(button => {
      const selected = Number(button.dataset.selectSize) === s.selectedSize;
      button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
    });
    (s.groups || []).forEach((group, index) => { group.heading.classList.toggle('active', index === s.selected); group.identify.setAttribute('aria-pressed', String(index === s.selected)); });
    updateNames();
  }
  function selectBoard(imageIndex, sizeId) {
    if (busy()) return;
    s.selected = imageIndex;
    s.selectedSize = sizeId || selectedItem().sizes[0].id;
    renderSizes(); syncSelection(); updateControls();
  }
  function drawBoard(board) {
    const item = s.items[board.imageIndex], source = boardSource(item, board.sizeId);
    const target = item.resize ? item.sizes.find(size => size.id === board.sizeId) : { w: item.naturalWidth, h: item.naturalHeight };
    const valid = item.resize ? validSize(target) : target.w > 0 && target.h > 0;
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    const divisor = valid ? gcd(target.w, target.h) : 1;
    board.title.textContent = valid ? `${target.w / divisor}:${target.h / divisor}` : 'Format';
    board.dimensions.textContent = valid ? `${target.w} × ${target.h} px` : 'Grösse prüfen';
    board.frame.hidden = !valid; board.invalid.hidden = valid;
    if (!valid) { releaseCanvas(board.canvas); board.paintJob = null; return; }
    const displayScale = Math.min(.75, 480 / target.w, 540 / target.h) * s.viewZoom / 100;
    const displayWidth = Math.max(1, Math.round(target.w * displayScale));
    board.card.style.width = `${Math.max(150, displayWidth)}px`;
    board.frame.style.width = `${displayWidth}px`;
    const factor = Math.min(1, displayScale * 2);
    board.pixelWidth = Math.max(1, Math.round(target.w * factor));
    board.pixelHeight = Math.max(1, Math.round(target.h * factor));
    board.frame.style.aspectRatio = `${board.pixelWidth} / ${board.pixelHeight}`;
    const crop = cropFor(item, board.sizeId);
    if (item.resize) geometry(source, target.w, target.h, crop);
    board.paintJob = { source, ...target, resize: item.resize, crop };
    if (board.visible && s.step === 'edit') paintBoard(board);
    else releaseCanvas(board.canvas);
    board.sourceLabel.textContent = source.file.name;
    board.canvas.setAttribute('aria-label', `${source.file.name}, ${target.w} × ${target.h} Pixel`);
    board.frame.classList.toggle('draggable', item.resize && s.step === 'edit'); drawGuides(board.guides, item.resize);
  }
  function paintBoard(board) {
    if (!board.paintJob || s.step !== 'edit') return;
    const canvas = board.canvas, job = board.paintJob, format = s.format;
    requestPreview(canvas, job.source, () => board.visible && s.step === 'edit' && board.paintJob === job && s.format === format,
      image => {
        if (canvas.width !== board.pixelWidth) canvas.width = board.pixelWidth;
        if (canvas.height !== board.pixelHeight) canvas.height = board.pixelHeight;
        paint(canvas, job, format, image);
      });
  }
  function element(tag, className, text) {
    const node = document.createElement(tag); if (className) node.className = className;
    if (text !== undefined) node.textContent = text; return node;
  }
  function bindArtboard(board) {
    board.select.addEventListener('click', () => selectBoard(board.imageIndex, board.sizeId));
    board.frame.addEventListener('pointerdown', event => {
      if (busy() || event.button !== 0) return;
      selectBoard(board.imageIndex, board.sizeId);
      if (!s.items[board.imageIndex].resize || s.step !== 'edit') return;
      const crop = cropFor(s.items[board.imageIndex], board.sizeId);
      s.drag = { board, pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: crop.panX, panY: crop.panY };
      board.frame.setPointerCapture(event.pointerId);
    });
    board.frame.addEventListener('pointermove', event => {
      const drag = s.drag;
      if (!drag || drag.board !== board || event.pointerId !== drag.pointerId || busy()) return;
      const target = s.items[board.imageIndex].sizes.find(size => size.id === board.sizeId), rect = board.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const crop = cropFor(s.items[board.imageIndex], board.sizeId);
      crop.panX = drag.panX + (event.clientX - drag.x) * target.w / rect.width;
      crop.panY = drag.panY + (event.clientY - drag.y) * target.h / rect.height;
      drawBoard(board);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) board.frame.addEventListener(type, () => { s.drag = null; });
    board.frame.addEventListener('keydown', event => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!move || !s.items[board.imageIndex].resize || s.step !== 'edit' || busy()) return;
      event.preventDefault(); selectBoard(board.imageIndex, board.sizeId);
      const crop = cropFor(s.items[board.imageIndex], board.sizeId), step = event.shiftKey ? 10 : 1;
      crop.panX += move[0] * step; crop.panY += move[1] * step; drawBoard(board);
    });
  }
  function rebuildBoards() {
    s.drag = null;
    boardPreviews.clear();
    s.boards = jobs().map(job => {
      const card = element('article', 'artboard'), select = element('button', 'artboard-heading');
      select.type = 'button';
      const title = element('strong', '', 'Format'), dimensions = element('span', 'artboard-dimensions');
      select.append(title, dimensions); select.setAttribute('aria-label', `${s.items[job.imageIndex].file.name}, ${job.w} × ${job.h} Pixel bearbeiten`);
      const body = element('div', 'artboard-body'), frame = element('div', 'board-frame'); frame.tabIndex = 0;
      frame.setAttribute('aria-label', 'Bild auswählen; bei geänderter Grösse ziehen oder mit Pfeiltasten verschieben');
      const canvas = element('canvas'), guides = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      guides.setAttribute('class', 'guides'); guides.setAttribute('viewBox', '0 0 100 100'); guides.setAttribute('preserveAspectRatio', 'none'); guides.setAttribute('aria-hidden', 'true');
      frame.append(canvas, guides);
      const invalid = element('p', 'invalid-board', 'Bitte eine gültige Zielgrösse eingeben.'); body.append(frame, invalid);
      const header = element('div', 'artboard-header'), replace = element('button', 'replace-board', '↻ Ersetzen'); replace.type = 'button'; replace.dataset.replaceBoard = 'true';
      replace.setAttribute('aria-label', `Bild dieser Zeichenfläche ersetzen: ${s.items[job.imageIndex].file.name}, ${job.w} × ${job.h} Pixel`);
      replace.addEventListener('click', () => {
        if (busy() || s.step !== 'edit') return;
        replacementTarget = { item: s.items[job.imageIndex], sizeId: job.sizeId };
        $('replaceFileInput').click();
      });
      header.append(select, replace);
      const sourceLabel = element('small', 'board-source'), filename = element('div', 'artboard-filename'); card.append(header, sourceLabel, body, filename);
      const board = { ...job, card, select, title, dimensions, frame, canvas, guides, invalid, filename, sourceLabel, visible: false }; bindArtboard(board); drawBoard(board); return board;
    });
    s.groups = s.items.map((item, imageIndex) => {
      const group = element('section', 'image-group');
      group.setAttribute('aria-label', `Bild ${imageIndex + 1}: ${item.file.name}`);
      const heading = element('div', 'group-heading'), identify = element('button', 'image-identify'); identify.type = 'button';
      const number = element('span', 'image-number', String(imageIndex + 1).padStart(2, '0'));
      const caption = element('span', 'image-caption'), name = element('strong', '', item.file.name); name.title = item.file.name;
      const boards = s.boards.filter(board => board.imageIndex === imageIndex);
      const metadata = element('small', 'image-metadata', `${item.naturalWidth} × ${item.naturalHeight} px · ${prettyBytes(item.file.size)} · ${boards.length} ${boards.length === 1 ? 'Zeichenfläche' : 'Zeichenflächen'}`);
      caption.append(name, metadata); identify.append(number, caption);
      identify.addEventListener('click', () => selectBoard(imageIndex, boards[0].sizeId));
      const actions = element('div', 'group-actions'), add = element('button', 'group-add', '＋ Format'); add.type = 'button'; add.dataset.addBoard = imageIndex;
      add.setAttribute('aria-label', `Zeichenfläche für ${item.file.name} hinzufügen`);
      add.addEventListener('click', () => { if (busy() || s.step !== 'edit') return; selectBoard(imageIndex, boards[0].sizeId); $('addSize').click(); });
      actions.append(add); heading.append(identify, actions);
      const naming = element('div', 'image-naming'), label = element('label', 'image-name-label', 'Exportname · alle Zeichenflächen dieses Bildes');
      const nameInput = element('input', 'image-name-input'); nameInput.type = 'text'; nameInput.value = item.name; nameInput.spellcheck = false;
      nameInput.setAttribute('aria-label', `Exportname für ${item.file.name}`);
      label.append(nameInput);
      const resetName = element('button', 'reset-image-name', 'Originalname'); resetName.type = 'button';
      resetName.setAttribute('aria-label', `Originalnamen für ${item.file.name} wiederherstellen`);
      const namePreview = element('small', 'image-name-preview');
      nameInput.addEventListener('input', () => {
        if (busy()) return;
        item.name = nameInput.value;
        updateNames();
      });
      resetName.addEventListener('click', () => {
        if (busy()) return;
        item.name = item.file.name.replace(/\.[^.]+$/, '') || 'bild';
        updateNames();
      });
      naming.append(label, resetName, namePreview); heading.append(naming);
      const row = element('div', 'board-row'); row.append(...boards.map(board => board.card));
      group.append(heading, row); return { group, heading, identify, nameInput, namePreview, resetName };
    });
    $('artboardGrid').replaceChildren(...s.groups.map(group => group.group));
    $('emptyState').hidden = !!s.items.length; $('previewState').hidden = !s.items.length;
    $('dropArea').classList.toggle('has-artboards', !!s.items.length);
    for (const board of s.boards) boardPreviews.watch(board.frame, board);
    syncSelection(); ready();
  }
  function renderSizes() {
    $('sizeCount').textContent = `${sizes().length} ${sizes().length === 1 ? 'Grösse' : 'Grössen'}`;
    $('sizeList').replaceChildren(...sizes().map(size => {
      const row = element('div', 'size-row'), select = element('button', 'size-choice', `${size.w || '–'} × ${size.h || '–'} px`);
      select.type = 'button'; select.dataset.selectSize = size.id;
      select.addEventListener('click', () => { if (busy()) return; s.selectedSize = size.id; syncSelection(); });
      const remove = element('button', 'size-remove', '×'); remove.type = 'button'; remove.dataset.removeSize = size.id;
      remove.setAttribute('aria-label', `Grösse ${size.w} × ${size.h} entfernen`);
      remove.addEventListener('click', () => {
        if (busy() || sizes().length === 1) return;
        selectedItem().sizes = sizes().filter(value => value.id !== size.id);
        delete selectedItem().crops[size.id];
        const oldSource = selectedItem().sources?.[size.id];
        if (oldSource) { clearPreviewSources(); delete selectedItem().sources[size.id]; }
        if (s.selectedSize === size.id) s.selectedSize = sizes()[0].id;
        renderSizes(); rebuildBoards();
      });
      row.append(select, remove); return row;
    }));
  }
  function addSize(w, h) {
    if (busy() || !selectedItem()) return;
    selectedItem().resize = true;
    let size = sizes().find(size => size.w === w && size.h === h);
    if (!size) { size = { id: s.nextSizeId++, w, h }; selectedItem().sizes.push(size); }
    s.selectedSize = size.id; renderSizes(); rebuildBoards();
  }
  function mode(resize) {
    if (busy() || !selectedItem()) return;
    selectedItem().resize = resize; rebuildBoards();
  }
  function setStep(step) {
    if (busy() || (step === 'export' && !s.items.length)) return;
    s.step = step; s.drag = null;
    $('sizeSection').hidden = step === 'export';
    $('exportSection').hidden = step !== 'export';
    $('toolsTitle').textContent = 'Grösse und Ausschnitt';
    s.boards.forEach(drawBoard);
    if (step === 'export') { if (!$('exportDialog').open) $('exportDialog').showModal(); renderExportCards(); }
    else {
      exportPreviews.clear(); s.exportCards = []; $('exportGrid').replaceChildren();
      if ($('exportDialog').open) { $('exportDialog').close(); $('workflowExport').focus(); }
    }
    ready();
  }
  $('workflowExport').addEventListener('click', () => setStep('export'));
  function setFormat(format) {
    if (busy()) return;
    s.format = format;
    for (const [id, value] of [['formatWebp', 'webp'], ['formatJpg', 'jpg']]) {
      $(id).classList.toggle('selected', format === value); $(id).setAttribute('aria-pressed', String(format === value));
    }

    $('formatSummary').textContent = 'JPG / PNG / WEBP → ' + formats[format].label.toUpperCase();
    $('formatHint').textContent = format === 'jpg' ? 'Transparente Flächen werden weiss.' : 'Transparenz bleibt erhalten.';
    s.boards.forEach(drawBoard); updateNames(); if (s.step === 'export') renderExportCards(); ready();
  }
  $('modeOriginal').addEventListener('click', () => mode(false));
  $('modeResize').addEventListener('click', () => mode(true));
  $('formatWebp').addEventListener('click', () => setFormat('webp'));
  $('formatJpg').addEventListener('click', () => setFormat('jpg'));
  $('addSize').addEventListener('click', () => {
    let w = 600, h = 500;
    while (sizes().some(size => size.w === w && size.h === h)) w += 100;
    addSize(w, h);
  });
  document.querySelectorAll('[data-size]').forEach(button => button.addEventListener('click', () => addSize(...button.dataset.size.split('x').map(Number))));
  function dimensionValue(raw) {
    // If only the WebP folder was copied offline, ordinary numbers still work.
    return globalThis.MKWNumericExpression ? MKWNumericExpression.parse(raw) : (raw.trim() ? Number(raw) : NaN);
  }
  function dimensionFeedback(field, valid) {
    if (valid) field.removeAttribute('aria-invalid');
    else field.setAttribute('aria-invalid', 'true');
    const invalid = document.querySelector('.dimensions [aria-invalid="true"]');
    $('dimensionFeedback').classList.toggle('error', !!invalid);
    $('dimensionFeedback').textContent = invalid ? 'Bitte 1 bis 10 000 px je Seite und maximal 50 Megapixel eingeben.' : '';
    $('workflowExport').disabled = busy() || !s.items.length || !!invalid;
  }
  function dimensions(field, key, commit) {
    if (busy() || !selectedItem()) return;
    const target = activeSize(), value = dimensionValue(field.value),
      proposed = { ...target, [key]: value }, valid = validSize(proposed);
    dimensionFeedback(field, valid);
    if (!valid || !commit) return;
    field.value = String(value);
    if (target[key] === value) return;
    target[key] = value;
    delete selectedItem().crops[target.id];
    renderSizes();
    s.boards.filter(board => board.sizeId === target.id).forEach(board => {
      board.select.setAttribute('aria-label', `${s.items[board.imageIndex].file.name}, ${target.w} × ${target.h} Pixel bearbeiten`); drawBoard(board);
    });
    $('zoom').value = 100; $('zoomValue').textContent = '100 %';
    $('activeArtboard').textContent = s.items[s.selected] ? `${s.items[s.selected].file.name} · ${target.w} × ${target.h} px` : 'Noch kein Bild ausgewählt';
    $('sizeList').querySelectorAll('[data-select-size]').forEach(button => {
      const selected = Number(button.dataset.selectSize) === target.id;
      button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
    });
    updateNames(); ready();
  }
  for (const [id, key] of [['targetWidth', 'w'], ['targetHeight', 'h']]) {
    const field = $(id);
    field.addEventListener('input', () => dimensions(field, key, false));
    field.addEventListener('change', () => dimensions(field, key, true));
    field.addEventListener('keydown', event => {
      if (event.isComposing || busy() || !selectedItem()) return;
      if (event.key === 'Enter') { event.preventDefault(); dimensions(field, key, true); }
      else if (event.key === 'Escape' && field.value !== String(activeSize()[key])) {
        event.preventDefault(); event.stopPropagation(); field.value = activeSize()[key]; dimensionFeedback(field, true);
      }
    });
  }
  $('zoom').addEventListener('input', event => {
    if (busy() || !s.items.length) return;
    const crop = cropFor(s.items[s.selected], s.selectedSize); crop.zoom = Number(event.target.value) / 100;
    $('zoomValue').textContent = event.target.value + ' %'; s.boards.filter(isSelected).forEach(drawBoard);
  });
  $('resetCrop').addEventListener('click', () => {
    if (busy() || !s.items.length) return;
    delete s.items[s.selected].crops[s.selectedSize]; s.boards.filter(isSelected).forEach(drawBoard); syncSelection();
  });
  $('guideType').addEventListener('change', () => s.boards.forEach(board => drawGuides(board.guides, s.items[board.imageIndex].resize)));
  $('quality').addEventListener('input', event => { $('qualityValue').textContent = event.target.value + ' %'; });


  async function loadFiles(files, append = false) {
    if (busy() || s.step !== 'edit' || !files.length) return;
    s.loading = true; updateControls(); clearPreviewSources();
    const items = [], errors = [];
    try {
      for (const file of files) {
        status(`Lade ${file.name} …`);
        const supported = /^image\/(jpeg|png|webp)$/.test(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
        if (!supported) { errors.push(`${file.name}: Dateiformat nicht unterstützt`); continue; }
        try {
          const source = await readImageSource(file);
          const factor = Math.min(1, 10000 / Math.max(source.naturalWidth, source.naturalHeight));
          const item = { ...source, name: file.name.replace(/\.[^.]+$/, '') || 'bild', crops: {}, resize: false,
            sizes: [{ id: s.nextSizeId++, w: Math.max(1, Math.round(source.naturalWidth * factor)), h: Math.max(1, Math.round(source.naturalHeight * factor)) }] };
          items.push(item);
          // Show the first valid image before the rest of a batch finishes.
          // Controls remain locked until validation is complete.
          if (items.length === 1) {
            if (append) { s.selected = s.items.length; s.items.push(item); }
            else { s.items = [item]; s.excluded.clear(); s.selected = 0; }
            s.selectedSize = item.sizes[0].id; renderSizes(); rebuildBoards();
          }
        } catch (error) { errors.push(`${file.name}: ${error.message}`); }
      }
      if (items.length > 1) {
        s.items.push(...items.slice(1)); rebuildBoards();
      }
    } finally { s.loading = false; ready(); if (errors.length) status(errors.join(' · '), true); }
  }
  let replacementTarget = null;
  async function replaceBoardImage(file, target) {
    if (!file || !target || busy() || s.step !== 'edit' || !s.items.includes(target.item)) return;
    if (!(/^image\/(jpeg|png|webp)$/.test(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name)))) { status('Bitte JPG, PNG oder WebP auswählen.', true); return; }
    s.loading = true; updateControls(); clearPreviewSources();
    try {
      const source = await readImageSource(file);
      const item = target.item, sizeId = target.sizeId || item.sizes[0].id;
      if (!item.sizes.some(size => size.id === sizeId)) throw Error('Die Zeichenfläche existiert nicht mehr.');
      item.sources ||= {};
      item.sources[sizeId] = source;
      if (!item.resize) {
        item.resize = true;
        if (s.excluded.delete(`${s.items.indexOf(item)}:0`)) s.excluded.add(`${s.items.indexOf(item)}:${sizeId}`);
      }
      s.selected = s.items.indexOf(item); s.selectedSize = sizeId;
      renderSizes(); rebuildBoards(); status('Bild dieser Zeichenfläche ersetzt.');
    } catch (error) { status(error.message, true); }
    finally { s.loading = false; updateControls(); }
  }
  $('replaceFileInput').addEventListener('change', event => {
    const target = replacementTarget; replacementTarget = null;
    replaceBoardImage(event.target.files[0], target); event.target.value = '';
  });
  const addInput = $('addFileInput');
  $('addImages').addEventListener('click', () => addInput.click());
  addInput.addEventListener('change', event => { loadFiles(Array.from(event.target.files), true); addInput.value = ''; });
  const input = $('fileInput');
  $('chooseMain').addEventListener('click', () => input.click());
  input.addEventListener('change', event => { loadFiles(Array.from(event.target.files)); input.value = ''; });
  const drop = $('dropArea'); let dragDepth = 0;
  drop.addEventListener('dragenter', event => { event.preventDefault(); if (busy()) return; dragDepth++; drop.classList.add('drag-active'); $('dragOverlay').hidden = false; });
  drop.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = busy() ? 'none' : 'copy'; });
  drop.addEventListener('dragleave', event => { event.preventDefault(); dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) { drop.classList.remove('drag-active'); $('dragOverlay').hidden = true; } });
  drop.addEventListener('drop', event => { event.preventDefault(); dragDepth = 0; drop.classList.remove('drag-active'); $('dragOverlay').hidden = true; loadFiles(Array.from(event.dataTransfer.files), true); });
  function loadCodec() {
    if (!codecPromise) {
      codecPromise = (async () => {
        if (typeof window.MKWWebPCodec !== 'function') {
          // A classic local script also works for the unpacked offline copy.
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.addEventListener('load', resolve, { once: true });
            script.addEventListener('error', () => {
              script.remove();
              reject(Error('Der lokale WebP-Encoder konnte nicht geladen werden. Bitte das gesamte Tool entpacken und es erneut versuchen.'));
            }, { once: true });
            script.src = codecURL.href;
            document.head.append(script);
          });
        }
        const base64 = window.MKWWebPWasm;
        if (typeof window.MKWWebPCodec !== 'function' || typeof base64 !== 'string')
          throw Error('Der lokale WebP-Encoder ist unvollständig.');
        const raw = atob(base64), binary = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) binary[i] = raw.charCodeAt(i);
        const module = await window.MKWWebPCodec({ wasmBinary: binary });
        window.MKWWebPWasm = null;
        return module;
      })().catch(error => {
        codecPromise = undefined;
        throw error;
      });
    }
    return codecPromise;
  }
  async function fallbackWebP(canvas, quality) {
    const module=await loadCodec(), rgba=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const pointer=module._malloc(rgba.length),sizePointer=module._malloc(4);
    if(!pointer||!sizePointer){if(pointer)module._free(pointer);if(sizePointer)module._free(sizePointer);throw Error('Zu wenig Speicher für dieses Bild.')}
    let output=0;
    try{module.HEAPU8.set(rgba,pointer);output=module._webp_encode_rgba(pointer,canvas.width,canvas.height,Math.round(quality*100),0,sizePointer);const length=module.HEAPU32[sizePointer>>>2];if(!output||!length)throw Error('WebP-Kodierung fehlgeschlagen.');return new Blob([module.HEAPU8.slice(output,output+length)],{type:'image/webp'})}
    finally{if(output)module._webp_free(output);module._free(pointer);module._free(sizePointer)}
  }
  async function encodeWebP(canvas, quality) {
    // Unrecognised formats may return PNG, so check the MIME type before naming.
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
      if (blob?.type === 'image/webp') return blob;
    } catch {
      // Some browsers cannot encode a particular size natively.
    }
    return fallbackWebP(canvas, quality);
  }
  async function encodeJPG(canvas,quality){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(!blob||blob.type!=='image/jpeg')throw Error('JPG-Kodierung fehlgeschlagen.');
    return blob;
  }
  // ZIP with stored entries: image formats are already compressed.
  const ZIP32_MAX = 0xffffffff, ZIP_CRC_CHUNK = 1024 * 1024;
  const zipCrcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let crc = byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    return crc >>> 0;
  });
  async function zipCrc32(blob) {
    let crc = 0xffffffff;
    // Read bounded chunks; the final ZIP references the existing encoded blobs.
    for (let start = 0; start < blob.size; start += ZIP_CRC_CHUNK) {
      const bytes = new Uint8Array(await blob.slice(start, start + ZIP_CRC_CHUNK).arrayBuffer());
      for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ zipCrcTable[(crc ^ bytes[i]) & 255];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function zipFiles(files) {
    const tooLarge = () => Error('Die Auswahl ist zu gross für eine ZIP-Datei. Bitte weniger Bilder auswählen.');
    if (files.length > 65535) throw tooLarge();
    const encoder = new TextEncoder();
    let archiveSize = 22; // Include end of central directory in the ZIP32 limit.
    const entries = files.map(({ name, blob }) => {
      const encoded = encoder.encode(name);
      if (encoded.length > 65535 || blob.size > ZIP32_MAX) throw tooLarge();
      archiveSize += 30 + 46 + 2 * encoded.length + blob.size;
      if (archiveSize > ZIP32_MAX) throw tooLarge();
      return { name: encoded, blob };
    });
    const local = [], central = [];
    let offset = 0, centralSize = 0;
    for (const { name, blob } of entries) {
      const crc = await zipCrc32(blob);
      const header = new Uint8Array(30 + name.length), view = new DataView(header.buffer);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true); view.setUint16(6, 0x800, true); view.setUint16(12, 33, true);
      view.setUint32(14, crc, true); view.setUint32(18, blob.size, true); view.setUint32(22, blob.size, true);
      view.setUint16(26, name.length, true); header.set(name, 30);
      const entry = new Uint8Array(46 + name.length), cv = new DataView(entry.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); entry.set(header.subarray(4, 30), 6);
      cv.setUint32(42, offset, true); entry.set(name, 46);
      local.push(header, blob); central.push(entry);
      offset += header.length + blob.size; centralSize += entry.length;
    }
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: 'application/zip' });
  }
  $('download').addEventListener('click', async () => {
    if (busy() || s.step !== 'export' || !s.items.length || sizeError()) return;
    const plan = selectedJobs(), format = s.format, quality = Number($('quality').value) / 100, files = [];
    if (!plan.length) return;
    s.exporting = true; clearPreviewSources(); updateControls(); $('exportProgress').hidden = false; $('exportProgress').value = 0;
    let activeSource, loaded;
    try {
      for (const [index, job] of plan.entries()) {
        status(`Zeichenfläche ${index + 1} von ${plan.length}: ${job.name}`);
        if (activeSource !== job.source) {
          releaseImage(loaded); loaded = null;
          loaded = await loadSource(job.source); activeSource = job.source;
        }
        const canvas = document.createElement('canvas'); canvas.width = job.w; canvas.height = job.h;
        if (canvas.width !== job.w || canvas.height !== job.h) throw Error('Diese Bildgrösse ist im Browser zu hoch.');
        let blob;
        try { paint(canvas, job, format, loaded.image); blob = await (format === 'jpg' ? encodeJPG(canvas, quality) : encodeWebP(canvas, quality)); }
        finally { canvas.width = canvas.height = 1; }
        files.push({ name: job.name, blob }); $('exportProgress').value = Math.round((index + 1) / plan.length * 100);
      }
      releaseImage(loaded); loaded = null;
      if (files.length > 1) status('ZIP wird erstellt …');
      const blob = files.length === 1 ? files[0].blob : await zipFiles(files);
      const name = files.length === 1 ? files[0].name : `bilder-${format}.zip`;
      const url = URL.createObjectURL(blob), anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
      status(`${name} · ${files.length} ${files.length === 1 ? 'Datei' : 'Dateien'} · ${prettyBytes(blob.size)}`);
    } catch (error) { status(error.message || String(error), true); }
    finally {
      releaseImage(loaded); s.exporting = false; $('exportProgress').hidden = true; updateControls();
      for (const card of s.exportCards) if (card.visible && card.canvas.width === 1 && card.width > 1) paintExportCard(card);
      void drainPreviews();
    }
  });
  renderSizes(); syncSelection(); ready();
})();
