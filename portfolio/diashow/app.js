import { DEFAULT_DURATION, MAX_IMAGES, MAX_PIXELS, durationValue, wrap, moveImage, scheduleTime, clockLabel, pointerTravelled, imageFileError, Playback, PresentationSession } from './model.mjs';
import { playableTextSlides, textSlideContent } from './text-model.mjs';
import { createTextView } from './text-view.mjs';
import { createTextEditor } from './text-editor.mjs';
import { readRecord, writeRecord, writeRecords } from './storage.mjs';
import { createProjectUI } from './project-ui.mjs';
import { createScreenAwake } from './screen-awake.mjs';

const $ = id => document.getElementById(id);
const state = { restoring: true, projectBusy: false, projectName: 'Diashow', collectionKind: 'irland', collectionId: 'irland-v1', images: [], defaults: [], custom: false, startIndex: 0, previewIndex: 0, seconds: DEFAULT_DURATION, fit: 'cover', scheduledAt: null, playback: null, presenting: false, startReady: false, previewReady: false, importing: false, importVersion: 0, controlsVisible: false, lastIndex: -1, textDeck: [], activeTextDeck: [], activeTextNumbers: [], textIndex: 0, mode: 'images', returnToEditor: false };
let mediaRevision = 0, layoutRevision = 0, mediaSaving = false, mediaDirty = false, fullMediaSave = false, mediaSaveBlocked = false;
let controlsPressed = false, wakeGeneration = 0, wakeMode = 'images';
let previewVersion = 0, startVersion = 0, startAsset = null;
let controlsTimer, motionOrigin = null, lastPointer = null, touchOrigin = null, suppressClick = false, preload = [], closing = false;
const ownedURLs = new Set();
const dialog = $('presentation-dialog'), presenter = $('presenter'), surface = $('presentation-surface'), controls = $('presentation-controls');
let textEditor;
const projectedText = createTextView($('presenter-text'));
const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
const screenAwake = createScreenAwake({ api: navigator.wakeLock, visible: () => !document.hidden, status(value) {
  if (value === 'active') { $('screen-awake-warning').hidden = true; text($('screen-awake-state'), 'Bildschirm bleibt wach'); }
  else if (value === 'released' || value === 'unavailable') { $('screen-awake-warning').hidden = false; text($('screen-awake-state'), 'Bildschirm-Wachhalten prüfen'); }
} });
if (!screenAwake.supported) $('screen-awake-warning').hidden = false;

function viewport(element, onError) {
  const layers = [...element.querySelectorAll('img')]; let active = 0, version = 0, loaded = '';
  return {
    fit(value) { for (const layer of layers) layer.style.objectFit = value; },
    clear() { ++version; loaded = ''; for (const layer of layers) { layer.removeAttribute('src'); layer.alt = ''; layer.classList.remove('is-current'); } },
    async show(image, index, count) {
      if (!image) return false;
      const request = ++version;
      if (loaded === image.src) return true;
      const target = layers[1 - active];
      target.classList.remove('is-current'); target.setAttribute('aria-hidden', 'true'); target.alt = image.alt || `${state.custom ? 'Eigenes Bild' : 'Irland'}, Bild ${index + 1} von ${count}`; target.src = image.src;
      try {
        await target.decode();
        if (request !== version || !target.naturalWidth) return false;
        layers[active].classList.remove('is-current'); layers[active].setAttribute('aria-hidden', 'true'); target.setAttribute('aria-hidden', 'false'); target.classList.add('is-current'); active = 1 - active; loaded = image.src;
        return true;
      } catch {
        if (request === version) onError?.(image, index);
        return false;
      }
    }
  };
}
const previewView = viewport($('preview-viewport'), () => {
  $('preview-loading').hidden = false; text($('preview-loading'), 'Dieses Bild konnte nicht geladen werden. Wähle ein anderes Bild.');
});
const presentationView = viewport($('presenter-viewport'), () => {
  text($('presentation-announcement'), 'Dieses Bild konnte nicht geladen werden. Mit der rechten Pfeiltaste kannst du es überspringen.');
});

function notice(message = '', error = false) { text($('import-status'), message); $('import-status').classList.toggle('is-error', error); }
function durationInputValue() {
  const raw = $('duration').value;
  const integer = globalThis.MKWNumericExpression?.parse(raw);
  return durationValue(integer ?? raw);
}
function canLaunch(mode = 'images') { if (state.projectBusy) return false; if (mode === 'texts') return state.textDeck.length > 0 && !state.importing && !state.restoring; return state.images.length > 0 && state.startReady && !state.importing && !state.restoring && durationInputValue() !== null && (!$('scheduled').checked || state.scheduledAt !== null); }
function updateAvailability() {
  state.textDeck = playableTextSlides(textEditor?.slides || [], state.images.length, state.collectionId);
  textEditor?.setImages(state.images, state.fit, state.collectionId);
  $('launch-texts').disabled = !canLaunch('texts') || !state.textDeck.includes(textEditor?.selectedSlide);
  if (state.presenting && !state.playback.images && state.images.length && canLaunch()) {
    state.playback.images = new Playback(state.images.length, { startIndex: state.startIndex, seconds: state.seconds, startAt: Math.max(Date.now(), state.scheduledAt ?? 0) });
    if (state.playback.mode === 'texts') state.playback.images.suspend();
  }
  $('launch').disabled = !canLaunch(); $('choose-start').disabled = state.images.length === 0 || state.importing;
  $('preview-prev').disabled = $('preview-next').disabled = state.images.length < 2 || state.importing;
  $('upload-button').disabled = $('restore-defaults').disabled = state.importing || state.restoring;
  $('project-open').disabled = state.restoring || state.importing || state.projectBusy;
  $('project-save').disabled = state.restoring || state.importing || state.projectBusy || !textEditor?.isReady || !state.images.length && !textEditor?.slides.length || durationInputValue() === null || $('scheduled').checked && !scheduleTime($('start-time').value);
  $('export-text-slides').disabled = $('export-conflict').disabled = $('project-save').disabled;
  $('import-text-slides').disabled = $('project-open').disabled;
}
function rememberSettings() {
  try { localStorage.setItem('noe.diashow.settings.v1', JSON.stringify({ seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, name: state.projectName })); } catch {}
  scheduleMediaSave();
}
function applySettings(saved) {
  state.seconds = durationValue(saved?.seconds) || DEFAULT_DURATION; state.fit = saved?.fit === 'contain' ? 'contain' : 'cover';
  state.projectName = typeof saved?.name === 'string' && saved.name.trim() ? saved.name.slice(0, 100) : 'Diashow';
  $('scheduled').checked = saved?.scheduled === true && !!scheduleTime(saved.startTime); $('start-time').value = typeof saved?.startTime === 'string' ? saved.startTime : '';
  $('duration').value = state.seconds; document.querySelector(`input[name="fit"][value="${state.fit}"]`).checked = true;
  updateDuration(); updateFit(); updateSchedule();
}
function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('noe.diashow.settings.v1') || '{}');
    applySettings(saved);
  } catch { applySettings({}); }
}
function updateDuration(commit = true) {
  const value = durationInputValue(), valid = value !== null;
  $('duration').setAttribute('aria-invalid', String(!valid));
  $('duration-note').classList.toggle('sr-only', valid); $('duration-note').classList.toggle('field-note', !valid); $('duration-note').classList.toggle('is-error', !valid);
  text($('duration-note'), !valid ? 'Bitte 1 bis 3600 Sekunden eingeben.' : value === 60 ? '1 Minute pro Bild' : value % 60 === 0 ? `${value / 60} Minuten pro Bild` : `${value} Sekunden pro Bild`);
  if (valid && commit) { $('duration').value = value; state.seconds = value; rememberSettings(); }
  updateAvailability();
}
function rememberSchedule() { updateSchedule(); rememberSettings(); }
function updateFit() {
  state.fit = document.querySelector('input[name="fit"]:checked').value;
  previewView.fit(state.fit); presentationView.fit(state.fit);
  text($('fit-note'), state.fit === 'cover' ? 'Füllt die Fläche. Bildränder können abgeschnitten werden.' : 'Zeigt das ganze Bild. Freie Flächen bleiben weiss.');
  rememberSettings(); textEditor?.setImages(state.images, state.fit, state.collectionId);
}
function updateSchedule() {
  const enabled = $('scheduled').checked; $('schedule-field').hidden = !enabled;
  state.scheduledAt = enabled ? scheduleTime($('start-time').value) : null;
  const valid = !enabled || state.scheduledAt !== null;
  $('start-time').setAttribute('aria-invalid', String(!valid)); $('schedule-note').classList.toggle('is-error', !valid);
  $('schedule-note').classList.toggle('sr-only', valid); $('schedule-note').classList.toggle('field-note', !valid);
  if (!valid) text($('schedule-day'), '');
  if (!enabled) text($('schedule-note'), 'Startet direkt beim Öffnen.');
  else if (!valid) text($('schedule-note'), 'Bitte eine Startuhrzeit wählen.');
  else {
    const today = new Date().toDateString() === new Date(state.scheduledAt).toDateString();
    text($('schedule-day'), today ? 'Heute' : 'Morgen');
    text($('schedule-note'), `${today ? 'Heute' : 'Morgen'} um ${clockLabel(state.scheduledAt)}. Grossansicht vorher öffnen.`);
  }
  updateAvailability();
}
function preloadNext(index) {
  preload = [];
  for (let n = 1; n <= Math.min(2, state.images.length - 1); n++) {
    const image = new Image(); image.decoding = 'async'; image.src = state.images[wrap(index + n, state.images.length)].src; image.decode().catch(() => {}); preload.push(image);
  }
}
async function showPreview(index = state.previewIndex) {
  if (!state.images.length) return;
  const request = ++previewVersion;
  state.previewIndex = wrap(index, state.images.length); const selected = state.previewIndex;
  state.previewReady = false; updateAvailability();
  text($('preview-position'), `${String(selected + 1).padStart(2, '0')} / ${String(state.images.length).padStart(2, '0')}`);
  $('preview-position').setAttribute('aria-label', `Vorschau: Bild ${selected + 1} von ${state.images.length}`);
  scheduleMediaSave();
  const ready = await previewView.show(state.images[selected], selected, state.images.length);
  if (request !== previewVersion) return;
  state.previewReady = ready; if (ready) $('preview-loading').hidden = true;
  updateAvailability(); if (ready) preloadNext(selected);
}
async function updateStartImage() {
  scheduleMediaSave();
  const image = state.images[state.startIndex];
  if (!image) return;
  $('start-thumb').src = image.thumb; text($('start-image-text'), `Bild ${state.startIndex + 1} auswählen`);
  if (state.startReady && startAsset?.src === image.src) { updateAvailability(); return; }
  const request = ++startVersion;
  state.startReady = false; $('start-image-error').hidden = true; $('choose-start').removeAttribute('aria-describedby'); updateAvailability();
  const asset = new Image(); asset.decoding = 'async'; asset.src = image.src; startAsset = asset;
  try {
    await asset.decode();
    if (request !== startVersion) return;
    state.startReady = asset.naturalWidth > 0;
  } catch { if (request !== startVersion) return; state.startReady = false; }
  $('start-image-error').hidden = state.startReady;
  if (!state.startReady) $('choose-start').setAttribute('aria-describedby', 'start-image-error');
  updateAvailability();
}
function useCollection(images, custom, { id = custom ? crypto.randomUUID() : 'irland-v1', kind = custom ? 'custom' : 'irland', startId, previewId, save = true } = {}) {
  state.collectionId = id; mediaSaveBlocked = false;
  state.collectionKind = kind;
  $('media-storage-error').hidden = true;
  state.images = [...images]; state.custom = custom;
  state.startIndex = custom ? 0 : Math.max(0, images.findIndex(image => image.id === state.defaultStartId));
  if (startId) state.startIndex = Math.max(0, images.findIndex(image => image.id === startId));
  state.previewIndex = previewId ? Math.max(0, images.findIndex(image => image.id === previewId)) : state.startIndex;
  text($('collection-name'), kind === 'irland' ? 'Bilder aus Irland' : 'Deine Bilder');
  text($('upload-label'), custom ? 'Bilder ersetzen' : 'Eigene Bilder wählen');
  text($('collection-count'), `${images.length} ${images.length === 1 ? 'Bild' : 'Bilder'}`);
  text($('collection-note'), custom ? 'Werden in diesem Browser auf deinem Gerät gespeichert.' : 'Schon bereit. Du kannst direkt loslegen.');
  $('restore-defaults').hidden = !custom || kind === 'irland' && images.length > 0; updateStartImage(); showPreview();
  if (!images.length) { state.startReady = state.previewReady = false; previewView.clear(); $('start-thumb').removeAttribute('src'); text($('preview-position'), ''); text($('start-image-text'), 'Keine Bilder'); $('preview-loading').hidden = false; text($('preview-loading'), 'Diese Diashow enthält nur Textfolien.'); }
  if (save && !state.restoring) scheduleMediaSave(true);
}

function renderPicker() {
  const grid = $('picker-grid'); grid.replaceChildren();
  for (const [index, image] of state.images.entries()) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'picker-image'; button.dataset.index = index;
    const number = String(index + 1).padStart(2, '0');
    button.setAttribute('aria-label', `Bild ${number} als Startbild wählen: ${image.alt || image.name}`); button.setAttribute('aria-pressed', String(index === state.startIndex));
    const img = new Image(); img.src = image.thumb; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    const label = document.createElement('span'); label.textContent = `Bild ${number}`; button.append(img, label);
    button.addEventListener('click', () => { state.startIndex = index; updateStartImage(); $('image-picker').close(); });
    const card = document.createElement('div'); card.className = 'picker-card'; card.dataset.index = index;
    const handle = document.createElement('button'); handle.type = 'button'; handle.className = 'reorder-handle'; handle.dataset.index = index;
    handle.setAttribute('aria-label', `Bild ${index + 1} verschieben`); handle.setAttribute('aria-describedby', 'reorder-help');
    handle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/></svg>';
    card.append(button, handle); grid.append(card);
  }
}
function openPicker() {
  renderPicker(); $('image-picker').showModal();
  $('picker-grid').children[state.startIndex]?.querySelector('.picker-image').focus({ preventScroll: true });
  $('picker-grid').children[state.startIndex]?.scrollIntoView({ block: 'nearest' });
}
function reorder(from, to) {
  if (from === to) return;
  const start = state.images[state.startIndex], preview = state.images[state.previewIndex];
  state.images = moveImage(state.images, from, to);
  state.startIndex = state.images.indexOf(start); state.previewIndex = state.images.indexOf(preview);
  updateStartImage(); showPreview(); renderPicker();
  const handle = $('picker-grid').children[to]?.querySelector('.reorder-handle');
  handle?.focus({ preventScroll: true }); handle?.scrollIntoView({ block: 'nearest' });
  text($('reorder-status'), `Bild von Position ${from + 1} auf Position ${to + 1} verschoben. Das Startbild bleibt erhalten.`);
}
$('picker-grid').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const cards = [...$('picker-grid').children], card = document.activeElement.closest('.picker-card'), index = cards.indexOf(card); if (index < 0) return;
  const columns = getComputedStyle($('picker-grid')).gridTemplateColumns.split(' ').length;
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : Math.min(cards.length - 1, Math.max(0, index + offset));
  event.preventDefault();
  if (document.activeElement.matches('.reorder-handle')) reorder(index, target);
  else cards[target]?.querySelector('.picker-image').focus();
});
let sorting = null;
function clearSort() {
  sorting = null;
  $('picker-grid').querySelectorAll('.is-dragging,.is-drop-target').forEach(card => card.classList.remove('is-dragging', 'is-drop-target'));
}
$('picker-grid').addEventListener('pointerdown', event => {
  const handle = event.target.closest('.reorder-handle'); if (!handle || event.button !== 0) return;
  sorting = { pointerId: event.pointerId, from: Number(handle.dataset.index), to: null, x: event.clientX, y: event.clientY, moved: false };
  handle.setPointerCapture(event.pointerId);
});
$('picker-grid').addEventListener('pointermove', event => {
  if (!sorting || sorting.pointerId !== event.pointerId) return;
  if (!sorting.moved && Math.hypot(event.clientX - sorting.x, event.clientY - sorting.y) < 5) return;
  sorting.moved = true; event.preventDefault();
  const grid = $('picker-grid'); grid.children[sorting.from]?.classList.add('is-dragging');
  grid.querySelectorAll('.is-drop-target').forEach(card => card.classList.remove('is-drop-target'));
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.picker-card');
  sorting.to = target && grid.contains(target) ? Number(target.dataset.index) : null;
  if (sorting.to !== null && sorting.to !== sorting.from) target.classList.add('is-drop-target');
  const bounds = $('image-picker').getBoundingClientRect();
  if (event.clientY < bounds.top + 65) $('image-picker').scrollBy(0, -18);
  else if (event.clientY > bounds.bottom - 45) $('image-picker').scrollBy(0, 18);
});
$('picker-grid').addEventListener('pointerup', event => {
  if (!sorting || sorting.pointerId !== event.pointerId) return;
  const { from, to, moved } = sorting; clearSort();
  if (moved && to !== null && from !== to) reorder(from, to);
});
$('picker-grid').addEventListener('pointercancel', clearSort);
$('picker-grid').addEventListener('lostpointercapture', clearSort);
$('image-picker').addEventListener('close', clearSort);

async function loadDefaults() {
  try {
    const response = await fetch(new URL('./images.json', import.meta.url)); if (!response.ok) throw Error();
    const data = await response.json();
    if (!Array.isArray(data.images) || !data.images.length || data.images.length > MAX_IMAGES) throw Error();
    const allowed = new URL('./images/diashow/irland/', location.href);
    const images = data.images.map(item => {
      const source = new URL(item.src, location.href), thumb = new URL(item.thumb, location.href);
      if (source.origin !== allowed.origin || thumb.origin !== allowed.origin || !source.pathname.startsWith(allowed.pathname) || !thumb.pathname.startsWith(allowed.pathname)) throw Error();
      return { ...item, src: source.href, thumb: thumb.href };
    });
    state.defaultStartId = data.startImageId;
    state.defaults = images; if (!state.custom && !state.importing && !state.restoring) useCollection(images, false);
  } catch {
    text($('preview-loading'), 'Die Standardbilder konnten nicht geladen werden.'); notice('Du kannst stattdessen eigene Bilder auswählen.', true); updateAvailability();
  }
}
function scheduleMediaSave(full = false) {
  if (state.restoring || mediaSaveBlocked || !state.images.length && !state.custom) return;
  mediaDirty = true; fullMediaSave ||= full;
  queueMicrotask(saveMedia);
}
async function saveMedia() {
  if (mediaSaving || !mediaDirty || state.restoring || mediaSaveBlocked) return;
  mediaSaving = true;
  try {
    while (mediaDirty) {
      mediaDirty = false;
      const id = state.collectionId, snapshot = [...state.images], custom = state.custom;
      const startId = snapshot[state.startIndex]?.id, previewId = snapshot[state.previewIndex]?.id;
      const settings = { seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, name: state.projectName };
      if (fullMediaSave) {
        fullMediaSave = false;
        const data = { id, custom, kind: state.collectionKind, images: snapshot.map(({ id, name, alt, width, height, file, thumbnail }) => ({ id, name, alt, width, height, file, thumbnail })) };
        const saved = await writeRecord('media', data, mediaRevision); mediaRevision = saved.revision;
        const layout = await readRecord(`layout-${id}`); layoutRevision = layout?.revision || 0;
      }
      const data = { collectionId: id, order: snapshot.map(image => image.id), startId, previewId, settings };
      const saved = await writeRecord(`layout-${id}`, data, layoutRevision); layoutRevision = saved.revision;
      if (id !== state.collectionId) { mediaDirty = true; fullMediaSave = true; }
    }
    if (state.custom && state.collectionKind !== 'irland') text($('collection-name'), 'Deine Bilder · gespeichert');
  } catch {
    mediaSaveBlocked = true; $('media-storage-error').hidden = false;
    text($('media-storage-error'), 'Diese Auswahl konnte nicht dauerhaft gespeichert werden. Möglicherweise ist der Browserspeicher voll oder ein anderer Tab hat den Stand geändert. Die Bilder bleiben für diese Präsentation verfügbar.');
  } finally { mediaSaving = false; }
}
async function initializeMedia() {
  const results = await Promise.allSettled([loadDefaults(), readRecord('media')]);
  let saved = results[1].status === 'fulfilled' ? results[1].value : null;
  try {
    mediaRevision = saved?.revision || 0;
    let images = state.defaults, custom = false, id = 'irland-v1';
    if (saved?.data?.custom && Array.isArray(saved.data.images) && saved.data.images.length <= MAX_IMAGES) {
      if (!saved.data.images.every(image => image.file instanceof Blob && image.thumbnail instanceof Blob && typeof image.id === 'string')) throw Error();
      images = saved.data.images.map(image => ({ ...image, src: newURL(image.file), thumb: newURL(image.thumbnail) })); custom = true; id = saved.data.id;
    }
    const layout = await readRecord(`layout-${id}`); layoutRevision = layout?.revision || 0;
    if (layout?.data?.collectionId === id) {
      const byId = new Map(images.map(image => [image.id, image]));
      const ordered = (layout.data.order || []).map(key => byId.get(key)).filter(Boolean);
      images = [...new Set([...ordered, ...images])];
      if (layout.data.settings) applySettings(layout.data.settings);
    }
    if (images.length || saved?.data?.custom) useCollection(images, custom, { id, kind: saved?.data?.kind || (custom ? 'custom' : 'irland'), startId: layout?.data?.startId, previewId: layout?.data?.previewId, save: false });
  } catch {
    if (state.defaults.length) useCollection(state.defaults, false, { save: false });
    $('media-storage-error').hidden = false; text($('media-storage-error'), 'Gespeicherte Bilder konnten nicht geladen werden. Bildverweise auf andere Sammlungen müssen vor der Wiedergabe neu bestätigt werden.');
  } finally { state.restoring = false; updateAvailability(); }
}
function newURL(blob) { const url = URL.createObjectURL(blob); ownedURLs.add(url); return url; }
function releaseURL(url) { if (ownedURLs.delete(url)) URL.revokeObjectURL(url); }
async function importImages(files) {
  if (!files.length || state.importing || state.projectBusy || state.restoring) return;
  if (files.reduce((sum, file) => sum + file.size, 0) > 2 * 1024 ** 3) { notice('Bitte höchstens 2 GB Bilder auf einmal auswählen.', true); return; }
  if (files.length > MAX_IMAGES) { notice('Bitte höchstens 500 Bilder auf einmal auswählen.', true); return; }
  const version = ++state.importVersion, accepted = [], errors = [], seen = new Set(); state.importing = true; updateAvailability();
  $('import-progress').hidden = false; $('import-progress').max = files.length; $('import-progress').value = 0;
  for (const [index, file] of files.entries()) {
    if (version !== state.importVersion) break;
    notice(`Bilder vorbereiten · ${index + 1} von ${files.length}`);
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    const invalid = imageFileError(file);
    if (invalid) errors.push(`${file.name.slice(0, 100)}: ${invalid}`);
    else if (!seen.has(key)) {
      let source, thumb, img;
      try {
        seen.add(key); source = newURL(file); img = new Image(); img.src = source; await img.decode();
        if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > MAX_PIXELS) throw Error('Das Bild ist zu gross oder nicht lesbar.');
        const canvas = document.createElement('canvas'), scale = Math.min(1, 480 / img.naturalWidth, 270 / img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .8)); if (!blob) throw Error('Vorschaubild konnte nicht erstellt werden.');
        thumb = newURL(blob);
        const displayScale = Math.min(1, 3840 / img.naturalWidth, 3840 / img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * displayScale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * displayScale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const display = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .90)); if (!display) throw Error('Das Bild konnte nicht vorbereitet werden.');
        releaseURL(source); source = newURL(display);
        accepted.push({ id: crypto.randomUUID(), name: file.name, src: source, thumb, file: display, thumbnail: blob, width: canvas.width, height: canvas.height });
        canvas.width = canvas.height = 1;
      } catch (error) { if (source) releaseURL(source); if (thumb) releaseURL(thumb); errors.push(`${file.name.slice(0, 100)}: Die Datei ist beschädigt, zu gross oder konnte nicht als Bild geöffnet werden.`); }
      finally { img?.removeAttribute('src'); }
    }
    $('import-progress').value = index + 1; await new Promise(resolve => setTimeout(resolve, 0));
  }
  state.importing = false; $('import-progress').hidden = true;
  if (version !== state.importVersion) { for (const item of accepted) { releaseURL(item.src); releaseURL(item.thumb); } updateAvailability(); return; }
  if (accepted.length) {
    const previous = state.custom ? state.images : []; useCollection(accepted, true);
    for (const image of previous) { releaseURL(image.src); releaseURL(image.thumb); }
    notice(errors.length ? `${accepted.length} Bilder bereit. ${errors.length} ${errors.length === 1 ? 'Datei wurde' : 'Dateien wurden'} übersprungen. ${errors.join(' · ')}` : '', !!errors.length);
  } else { if (!state.images.length && state.defaults.length) useCollection(state.defaults, false); notice(errors[0] || 'Es wurden keine neuen Bilder ausgewählt. Deine bisherige Auswahl bleibt erhalten.', true); }
  updateAvailability();
}

function hideControls(immediate = false) {
  // Keyboard commands must remove an already visible toolbar without a fade-out.
  controls.style.transition = immediate ? 'none' : '';
  clearTimeout(controlsTimer); state.controlsVisible = false; controlsPressed = false; motionOrigin = lastPointer ? { ...lastPointer } : null; presenter.classList.remove('controls-visible'); controls.inert = true; controls.setAttribute('aria-hidden', 'true');
  if (controls.contains(document.activeElement)) surface.focus({ preventScroll: true });
}
function revealControls() {
  if (!state.presenting) return;
  controls.style.transition = '';
  clearTimeout(controlsTimer); state.controlsVisible = true; presenter.classList.add('controls-visible'); controls.inert = false; controls.setAttribute('aria-hidden', 'false');
  if (!controlsPressed) controlsTimer = setTimeout(hideControls, 2500);
}
function clockRemaining(ms) { const seconds = Math.ceil(ms / 1000); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }
function tick() {
  if (!state.presenting || !state.playback) return;
  const snapshot = state.playback.snapshot(), isText = snapshot.mode === 'texts';
  const editorNumber = index => state.activeTextNumbers[index] || index + 1;
  const slideNumber = isText ? editorNumber(snapshot.index) : snapshot.index + 1;
  text($('presentation-position'), isText ? `Textfolie ${slideNumber} · ${snapshot.index + 1} von ${snapshot.count} bereit` : `Bild ${snapshot.index + 1} von ${snapshot.count}`);
  text($('presentation-state'), isText ? (snapshot.index === snapshot.count - 1 ? 'Letzte Folie' : 'T oder →: weiter') : snapshot.waiting ? `Start ${clockLabel(state.playback.images.anchor)} · noch ${clockRemaining(snapshot.untilStart)}` : snapshot.paused ? 'Pausiert' : `${Math.ceil(snapshot.remaining / 1000)} s bis zum nächsten Bild`);
  $('start-now').hidden = !snapshot.waiting; $('pause').hidden = isText; $('pause').disabled = snapshot.waiting;
  $('presentation-prev').disabled = snapshot.waiting || snapshot.count < 2 || isText && snapshot.index === 0;
  $('presentation-next').disabled = snapshot.waiting || snapshot.count < 2 || isText && snapshot.index === snapshot.count - 1;
  $('mode-images').disabled = !state.playback.images; $('mode-texts').disabled = !state.playback.textCount || state.playback.textsVisited && state.playback.textIndex === state.playback.textCount - 1;
  $('mode-images').setAttribute('aria-pressed', String(!isText)); $('mode-texts').setAttribute('aria-pressed', String(isText));
  const heldImage = state.playback.images?.snapshot();
  text($('image-mode-note'), !heldImage ? 'Keine Bilder' : heldImage.waiting ? `Start ${clockLabel(state.playback.images.anchor)}` : `Bild ${heldImage.index + 1} · ${Math.ceil(heldImage.remaining / 1000)} s übrig`);
  const textNote = !state.playback.textCount ? 'Keine Textfolien' : !state.playback.textsVisited ? `Starten · Folie ${editorNumber(0)}` : state.playback.textIndex === state.playback.textCount - 1 ? 'Keine weitere Folie' : `Weiter zu Folie ${editorNumber(state.playback.textIndex + 1)}`;
  text($('text-mode-note'), textNote);
  $('mode-texts').setAttribute('aria-label', `Texte: ${textNote}. Taste T.`);
  $('mode-images').setAttribute('aria-label', `Bilder: ${$('image-mode-note').textContent}. Taste B.`);
  $('text-return-actions').hidden = !state.playback.textCount || !state.playback.textsVisited;
  $('resume-texts').disabled = !state.playback.textCount;
  text($('resume-text-label'), state.playback.textsVisited ? `Folie ${editorNumber(state.playback.textIndex)} erneut zeigen` : 'Erste Textfolie zeigen');

  $('pause').setAttribute('aria-label', snapshot.paused ? 'Diashow fortsetzen' : 'Diashow pausieren');
  $('pause-symbol').querySelector('path').setAttribute('d', snapshot.paused ? 'm9 5 10 7-10 7Z' : 'M9 5v14M15 5v14');
  const key = `${snapshot.mode}:${snapshot.index}`;
  if (key !== state.lastIndex && !document.hidden) {
    state.lastIndex = key; state.mode = snapshot.mode;
    const slide = isText ? state.activeTextDeck[snapshot.index] : null;
    const content = slide ? textSlideContent(slide) : null;
    const showText = content?.kind === 'text';
    presenter.classList.toggle('is-text-mode', showText);
    $('presenter-text').hidden = !showText; $('presenter-viewport').hidden = showText;
    if (showText) {
      projectedText.show(slide); surface.setAttribute('aria-label', [content.title, ...content.paragraphs].filter(Boolean).join(' — '));
    } else {
      const index = isText ? content.index : snapshot.index, image = state.images[index];
      presentationView.show(image, index, state.images.length); preloadNext(index);
      surface.setAttribute('aria-label', image?.alt || image?.name || `Bild ${index + 1}`);
    }
    text($('presentation-announcement'), isText ? `Textfolie ${slideNumber} · ${snapshot.index + 1} von ${snapshot.count} bereit` : `Bild ${snapshot.index + 1} von ${snapshot.count}`);
  }
}
function next(amount = 1) { if (state.playback) { state.playback.step(amount); tick(); } }
function switchMode(mode) {
  if (!state.playback?.switchMode(mode)) return;
  state.lastIndex = -1; tick();
}
function activateTexts({ restart = false, resume = false } = {}) {
  if (!state.playback) return;
  const changed = state.playback.textAction(Date.now(), { restart, resume });
  if (changed) state.lastIndex = -1;
  tick();
  if (!changed && state.playback.mode === 'texts') text($('presentation-announcement'), 'Letzte Textfolie. Mit dem Button Erste Textfolie startest du von vorne.');
}
function pause() {
  const snapshot = state.playback?.togglePause(); if (!snapshot || snapshot.waiting) return;
  tick(); text($('presentation-announcement'), snapshot.paused ? 'Diashow pausiert.' : 'Diashow läuft weiter.');
}
async function requestWakeLock() {
  if (state.presenting && !document.hidden) await screenAwake.ensure();
}
function wakeWarning(mode) { wakeMode = mode; if (!$('wake-dialog').open) $('wake-dialog').showModal(); }
function openPresentation(event, mode = 'images', allowUnprotected = false) {
  updateSchedule();
  if (!canLaunch(mode) || state.presenting) return;
  if (!screenAwake.supported && !allowUnprotected) { wakeWarning(mode); return; }
  const now = Date.now();
  state.activeTextDeck = [...state.textDeck];
  state.activeTextNumbers = state.activeTextDeck.map(slide => textEditor.slides.indexOf(slide) + 1);
  const selectedIndex = mode === 'texts' ? state.activeTextDeck.indexOf(textEditor?.selectedSlide) : 0;
  state.returnToEditor = textEditor?.isOpen || false;
  if (state.returnToEditor) textEditor.close();
  state.playback = new PresentationSession(canLaunch() ? state.images.length : 0, state.textDeck.length, { mode, textIndex: selectedIndex >= 0 ? selectedIndex : 0, startIndex: state.startIndex, seconds: state.seconds, startAt: Math.max(now, state.scheduledAt ?? now), now });
  state.presenting = true; state.lastIndex = -1; motionOrigin = lastPointer || (event.detail ? { x: event.screenX, y: event.screenY } : null);
  hideControls(); dialog.showModal(); surface.focus({ preventScroll: true }); document.body.style.overflow = 'hidden'; tick();
  if (presenter.requestFullscreen && document.fullscreenEnabled) presenter.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  const wakeRequest = ++wakeGeneration;
  screenAwake.start().then(active => {
    if (!active && !allowUnprotected && state.presenting && wakeRequest === wakeGeneration && !document.hidden) { closePresentation(); wakeWarning(mode); }
  });
}
function closePresentation() {
  if (!state.presenting || closing) return;
  closing = true;
  const session = state.playback;
  state.textIndex = session.textIndex; state.presenting = false; state.playback = null; hideControls();
  if (dialog.open) dialog.close(); document.body.style.overflow = ''; ++wakeGeneration; screenAwake.stop();
  if (document.fullscreenElement === presenter) document.exitFullscreen().catch(() => {});
  textEditor?.setSelected(state.activeTextDeck[state.textIndex]);
  if (state.returnToEditor) textEditor.open(); else $('launch').focus({ preventScroll: true });
  state.returnToEditor = false; closing = false;
}
document.addEventListener('pointermove', event => {
  if (event.pointerType && event.pointerType !== 'mouse') return;
  const point = { x: event.screenX, y: event.screenY }; lastPointer = point;
  if (!state.presenting) return;
  if (!motionOrigin) { motionOrigin = point; return; }
  if (pointerTravelled(motionOrigin, point, 50)) { motionOrigin = point; revealControls(); }
});
surface.addEventListener('pointerdown', event => {
  if (!['touch', 'pen'].includes(event.pointerType)) return;
  touchOrigin = { x: event.clientX, y: event.clientY };
  if (!state.controlsVisible) { revealControls(); suppressClick = true; }
});
surface.addEventListener('pointerup', event => {
  if (!['touch', 'pen'].includes(event.pointerType) || !touchOrigin) return;
  const delta = event.clientX - touchOrigin.x;
  if (Math.abs(delta) > 50) { next(delta < 0 ? 1 : -1); hideControls(); suppressClick = true; }
  touchOrigin = null;
});
surface.addEventListener('click', () => { if (suppressClick) { suppressClick = false; return; } next(); });
controls.addEventListener('pointerenter', () => { if (state.controlsVisible) revealControls(); });
controls.addEventListener('pointerleave', () => { if (state.controlsVisible) revealControls(); });
controls.addEventListener('pointerdown', () => { if (state.controlsVisible) { controlsPressed = true; clearTimeout(controlsTimer); } });
for (const eventName of ['pointerup', 'pointercancel']) document.addEventListener(eventName, () => { if (controlsPressed) { controlsPressed = false; if (state.controlsVisible) revealControls(); } });
document.addEventListener('keydown', event => {
  if (!state.presenting || event.isComposing) return;
  // Keyboard use never exposes controls, including Tab focus and pause commands.
  hideControls(true); motionOrigin = lastPointer ? { ...lastPointer } : null;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (['ArrowRight', 'ArrowDown', ' ', 'Spacebar', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'p', 'P', 'Escape', 'Tab', 'b', 'B', 't', 'T', 'Enter'].includes(event.key)) event.preventDefault();
  if (event.key === 'Enter' && event.shiftKey && state.playback.snapshot().waiting) { state.playback.startNow(); tick(); }
  else if (event.key.toLowerCase() === 'b') switchMode('images');
  else if (event.key.toLowerCase() === 't' && !event.repeat) activateTexts({ resume: event.shiftKey });
  else if (['ArrowRight', 'ArrowDown', ' ', 'Spacebar'].includes(event.key)) next(1);
  else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next(-1);
  else if (event.key.toLowerCase() === 'p' && !event.repeat) pause();
  else if (event.key === 'Home') { state.playback.seek(0); tick(); }
  else if (event.key === 'End') { state.playback.seek(state.playback.snapshot().count - 1); tick(); }
  else if (event.key === 'Escape') closePresentation();
  else if (event.key === 'Tab') surface.focus({ preventScroll: true });
}, true);
dialog.addEventListener('cancel', event => { event.preventDefault(); closePresentation(); });
dialog.addEventListener('close', () => { if (state.presenting) closePresentation(); });
document.addEventListener('fullscreenchange', () => { if (state.presenting && !document.fullscreenElement) closePresentation(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.presenting) { tick(); requestWakeLock(); } });
$('launch').addEventListener('click', event => openPresentation(event, 'images'));
$('launch-texts').addEventListener('click', event => openPresentation(event, 'texts'));
$('wake-back').addEventListener('click', () => $('wake-dialog').close());
$('wake-continue').addEventListener('click', event => { $('wake-dialog').close(); openPresentation(event, wakeMode, true); });
$('mode-images').addEventListener('click', () => switchMode('images')); $('mode-texts').addEventListener('click', () => activateTexts());
$('restart-texts').addEventListener('click', () => activateTexts({ restart: true }));
$('resume-texts').addEventListener('click', () => activateTexts({ resume: true })); $('exit').addEventListener('click', closePresentation);
$('pause').addEventListener('click', pause); $('presentation-prev').addEventListener('click', () => next(-1)); $('presentation-next').addEventListener('click', () => next(1));
$('start-now').addEventListener('click', () => { state.playback?.startNow(); tick(); });
$('duration').addEventListener('input', () => updateDuration(false));
$('duration').addEventListener('change', () => updateDuration());
$('duration').addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Enter') { event.preventDefault(); updateDuration(); }
  else if (event.key === 'Escape' && $('duration').value !== String(state.seconds)) {
    event.preventDefault(); event.stopPropagation(); $('duration').value = state.seconds; updateDuration(false);
  }
});
document.querySelectorAll('input[name="fit"]').forEach(input => input.addEventListener('change', updateFit));
$('scheduled').addEventListener('change', () => {
  if ($('scheduled').checked && !$('start-time').value) { const future = new Date(Date.now() + 60000); $('start-time').value = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`; }
  rememberSchedule();
});
$('start-time').addEventListener('input', rememberSchedule);
function choosePreview(amount) { showPreview(state.previewIndex + amount); }
$('preview-prev').addEventListener('click', () => choosePreview(-1)); $('preview-next').addEventListener('click', () => choosePreview(1));
$('open-help').addEventListener('click', () => $('help-dialog').showModal()); $('close-help').addEventListener('click', () => $('help-dialog').close());
$('choose-start').addEventListener('click', openPicker); $('close-picker').addEventListener('click', () => $('image-picker').close());
$('image-picker').addEventListener('click', event => { if (event.target !== $('image-picker')) return; const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); });
$('image-picker').addEventListener('close', () => $('choose-start').focus({ preventScroll: true }));
$('upload-button').addEventListener('click', () => $('image-files').click());
$('image-files').addEventListener('change', event => { importImages([...event.target.files]); event.target.value = ''; });
$('restore-defaults').addEventListener('click', async () => {
  if (!state.defaults.length) await loadDefaults();
  if (!state.defaults.length) { notice('Die Irland-Bilder sind gerade nicht verfügbar. Deine eigenen Bilder bleiben erhalten.', true); return; }
  const previous = state.custom ? state.images : []; useCollection(state.defaults, false); for (const image of previous) { releaseURL(image.src); releaseURL(image.thumb); } notice();
});
let dragDepth = 0;
document.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
document.addEventListener('drop', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
$('dropzone').addEventListener('dragenter', event => { if (![...event.dataTransfer.types].includes('Files') || state.presenting) return; event.preventDefault(); dragDepth++; $('dropzone').classList.add('is-dragging'); });
$('dropzone').addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('dropzone').classList.remove('is-dragging'); } });
$('dropzone').addEventListener('drop', event => { event.preventDefault(); dragDepth = 0; $('dropzone').classList.remove('is-dragging'); importImages([...event.dataTransfer.files]); });
window.addEventListener('pagehide', () => { ++wakeGeneration; screenAwake.stop(); });
window.addEventListener('beforeunload', event => {
  if (state.projectBusy || state.importing || mediaSaving || mediaDirty && !mediaSaveBlocked) { event.preventDefault(); event.returnValue = ''; }
});
textEditor = createTextEditor(() => updateAvailability());
createProjectUI({
  editor: textEditor,
  snapshot() {
    return {
      name: state.projectName, collection: { id: state.collectionId, kind: state.collectionKind },
      images: state.images.map(({ id, name, alt, width, height, file, src }) => ({ id, name, alt: alt || '', width, height, file, src })),
      slides: structuredClone(textEditor.slides), selectedSlideId: textEditor.selectedSlide?.id || null,
      settings: { seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, startImageId: state.images[state.startIndex]?.id || null, previewImageId: state.images[state.previewIndex]?.id || null }
    };
  },
  busyChanged(value) { state.projectBusy = value; updateAvailability(); },
  saved(name) { state.projectName = name; rememberSettings(); },
  async apply(project, signal) {
    const textRevision = await textEditor.prepareReplacement(); signal.throwIfAborted();
    while (mediaSaving || mediaDirty && !mediaSaveBlocked) { await new Promise(resolve => setTimeout(resolve, 10)); signal.throwIfAborted(); }
    // Give each opened project its own identity so other tabs cannot reuse its image references with a different order.
    const id = crypto.randomUUID(), layoutKey = `layout-${id}`;
    const slides = project.slides.map(slide => ({ ...slide, collectionId: slide.collectionId === project.collection.id ? id : slide.collectionId }));
    const images = project.images.map(({ id, name, alt, width, height, file, thumbnail }) => ({ id, name, alt, width, height, file, thumbnail }));
    let result;
    try {
      result = await writeRecords([
        { key: 'media', revision: mediaRevision, data: { id, kind: project.collection.kind, custom: true, images } },
        { key: layoutKey, revision: 0, data: { collectionId: id, order: images.map(image => image.id), startId: project.settings.startImageId, previewId: project.settings.previewImageId, settings: { ...project.settings, name: project.name } } },
        { key: 'texts', revision: textRevision, data: slides }
      ], { signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw Error(error.name === 'RevisionConflict' ? 'Ein anderer Tab hat die Diashow inzwischen geändert. Deine aktuelle Diashow bleibt erhalten. Bitte den aktuellen Stand neu laden und die ZIP erneut öffnen.' : 'Die Diashow konnte nicht vollständig im Browser gespeichert werden. Möglicherweise ist der Speicher voll. Deine aktuelle Diashow bleibt erhalten.');
    }
    const previous = state.custom ? state.images : [];
    state.restoring = true;
    try {
      state.projectName = project.name; mediaRevision = result.media.revision; layoutRevision = result[layoutKey].revision;
      $('duration').value = project.settings.seconds; document.querySelector(`input[name="fit"][value="${project.settings.fit}"]`).checked = true;
      $('scheduled').checked = project.settings.scheduled; $('start-time').value = project.settings.startTime;
      useCollection(images.map(image => ({ ...image, src: newURL(image.file), thumb: newURL(image.thumbnail) })), true, { id, kind: project.collection.kind, startId: project.settings.startImageId, previewId: project.settings.previewImageId, save: false });
      textEditor.replace(slides, project.selectedSlideId, result.texts.revision); updateDuration(); updateFit(); updateSchedule(); rememberSettings(); notice(`«${project.name}» geöffnet.`);
      for (const image of previous) { releaseURL(image.src); releaseURL(image.thumb); }
    } finally { state.restoring = false; updateAvailability(); }
  }
});
restoreSettings(); initializeMedia(); setInterval(tick, 250);
