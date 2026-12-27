import { inspectImageHeader } from '../shared/image-header.mjs';
import { decodeWithTimeout } from './image-decode.mjs';
import { DEFAULT_DURATION, MAX_IMAGES, MAX_PIXELS, durationValue, wrap, moveImage, scheduleTime, validScheduledAt, scheduleDayLabel, clockLabel, pointerTravelled, imageFileError, Playback, PresentationSession } from './model.mjs?v=20261227-deadline';
import { playableTextSlides, textSlideContent, resolveTextSlideImage } from './text-model.mjs';
import { createTextView } from './text-view.mjs';
import { createTextEditor } from './text-editor.mjs';
import { readRecord, writeRecord, writeRecords } from './storage.mjs';
import { createProjectUI } from './project-ui.mjs?v=20261227-image-header';
import { createScreenAwake } from './screen-awake.mjs';
import { normalizeSections, pruneSections, sectionItems, availableSections, createSectionsEditor, createSectionSwitcher } from './sections.mjs';

const $ = id => document.getElementById(id);
const state = { restoring: true, projectBusy: false, projectName: 'Diashow', collectionKind: 'irland', collectionId: 'irland-v1', images: [], defaults: [], custom: false, startIndex: 0, previewIndex: 0, seconds: DEFAULT_DURATION, fit: 'cover', scheduledAt: null, playback: null, presenting: false, startReady: false, previewReady: false, importing: false, importVersion: 0, controlsVisible: false, lastIndex: -1, textDeck: [], activeTextDeck: [], activeTextNumbers: [], textIndex: 0, mode: 'images', returnToEditor: false };
let layoutRevisionId = 'irland-v1';
let mediaRevision = 0, layoutRevision = 0, mediaSaving = false, mediaDirty = false, fullMediaSave = false, mediaSaveBlocked = false;
let controlsPressed = false, wakeGeneration = 0, wakeAction = { mode: 'images', timing: 'normal' }, missedMode = 'images';
let audience = null, audienceReady = false, audienceWakeStatus = '', lastAudiencePayload = '', presentationPayload = { kind: 'standby' }, masked = '', previousModeForMask = '', activePhase = 'all', activeImages = [], failures = new Set();
let preflightGeneration = 0, preflightPattern = false;
state.sections = normalizeSections();
state.focusById = {};
const imagePosition = image => {
  const focus = image && Object.hasOwn(state.focusById, image.id) && state.focusById[image.id];
  return focus ? `${focus.x}% ${focus.y}%` : '50% 50%';
};
function cleanFocus(value, images = null) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const allowed = images && new Set(images.map(image => image.id));
  return Object.fromEntries(Object.entries(value).slice(0, MAX_IMAGES).filter(([id, point]) => id && id.length <= 100 && (!allowed || allowed.has(id)) && [point?.x, point?.y].every(n => Number.isInteger(n) && n >= 0 && n <= 100)));
}
function settingsExtras({ prune = false } = {}) {
  // Keep recently removed IDs in browser storage so Undo restores the setup too.
  return { sections: prune ? pruneSections(state.sections, state.images, textEditor?.slides || []) : normalizeSections(state.sections),
    focusById: cleanFocus(state.focusById, prune ? state.images : null) };
}
function drawFocusDot() {
  $('focus-dot').style.left = $('focus-x').value+'%';
  $('focus-dot').style.top = $('focus-y').value+'%';
}
function refreshFocusControls() {
  const image = state.images[state.previewIndex], point = image && Object.hasOwn(state.focusById, image.id) && state.focusById[image.id];
  $('image-focus-setting').hidden = !image || !state.previewReady || state.fit !== 'cover';
  $('focus-x').value = point?.x ?? 50; $('focus-y').value = point?.y ?? 50;
  const source = $('focus-source'), src = $('image-focus-setting').hidden ? null : image.src;
  if (!src) source.removeAttribute('src');
  else if(source.getAttribute('src') !== src) source.src = src;
  drawFocusDot();
}
function updateFocus(reset = false) {
  const image = state.images[state.previewIndex]; if (!image) return;
  if (reset) delete state.focusById[image.id];
  else state.focusById = { ...state.focusById, [image.id]: { x: +$('focus-x').value, y: +$('focus-y').value } };
  if (reset) refreshFocusControls(); else drawFocusDot();
  previewView.position(image); textEditor?.setImages(state.images, state.fit, state.collectionId);
  if (reset) scheduleMediaSave();
}

let previewVersion = 0, startVersion = 0, startAsset = null;
let controlsTimer, motionOrigin = null, lastPointer = null, touchOrigin = null, suppressClick = false, preload = [], closing = false;
const ownedURLs = new Set();
let pickerUpload = null, lastRemoval = null;
const galleryBusy = () => state.restoring || state.projectBusy || state.importing || state.presenting;
function pickerNotice(message = '', error = false) { const status = $('picker-status'); text(status, message); status.classList.toggle('is-error', error); }
function syncGalleryControls() {
  const blocked = galleryBusy(), filtered = pickerFiltered();
  $('manage-images').disabled = blocked;
  $('picker-add').disabled = blocked || state.images.length >= MAX_IMAGES;
  $('picker-undo').hidden = !lastRemoval;
  $('picker-undo').disabled = blocked || state.images.length >= MAX_IMAGES;
  for (const control of $('picker-grid').querySelectorAll('button')) control.disabled = blocked || control.matches('.reorder-handle') && filtered;
}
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
    position(image) { for (const layer of layers) layer.style.objectPosition = imagePosition(image); },
    clear() { ++version; loaded = ''; for (const layer of layers) { layer.removeAttribute('src'); layer.alt = ''; layer.classList.remove('is-current'); } },
    async show(image, index, count) {
      if (!image) return false;
      const request = ++version;
      if (loaded === image.src) { layers[active].style.objectPosition = imagePosition(image); return true; }
      const target = layers[1 - active];
      target.style.objectPosition = imagePosition(image);
      target.classList.remove('is-current'); target.setAttribute('aria-hidden', 'true'); target.alt = image.alt || `${state.custom ? 'Eigenes Bild' : 'Irland'}, Bild ${index + 1} von ${count}`; target.src = image.src;
      try {
        try {
          await decodeWithTimeout(target);
        } catch (error) {
          if (request !== version) return false;
          if (error?.name === 'TimeoutError') throw error;
          // A reused image layer can reject decode while it changes source in Firefox.
          // Check that the new source itself decodes before retrying the layer once.
          const probe = new Image(); probe.src = image.src;
          await decodeWithTimeout(probe);
          if (request !== version) return false;
          if (!(target.complete && target.currentSrc === probe.currentSrc && target.naturalWidth)) await decodeWithTimeout(target);
        }
        if (request !== version || !target.naturalWidth) return false;
        layers[active].classList.remove('is-current'); layers[active].setAttribute('aria-hidden', 'true'); target.setAttribute('aria-hidden', 'false'); target.classList.add('is-current'); active = 1 - active; loaded = image.src;
        return true;
      } catch {
        if (request === version) { target.removeAttribute('src'); onError?.(image, index); }
        return false;
      }
    }
  };
}
const previewView = viewport($('preview-viewport'), () => {
  $('preview-loading').hidden = false; text($('preview-loading'), 'Dieses Bild konnte nicht geladen werden. Wähle ein anderes Bild.');
});
const presentationView = viewport($('presenter-viewport'), (image, index) => skipFailed(image, index));

function notice(message = '', error = false) { text($('import-status'), message); $('import-status').classList.toggle('is-error', error); }
function durationInputValue() {
  const raw = $('duration').value;
  const integer = globalThis.MKWNumericExpression?.parse(raw);
  return durationValue(integer ?? raw);
}
function canLaunch(mode = 'images') { if (state.projectBusy) return false; if (mode === 'texts') return state.textDeck.length > 0 && !state.importing && !state.restoring; return state.images.length > 0 && state.startReady && !state.importing && !state.restoring && durationInputValue() !== null && (!$('scheduled').checked || scheduleTime($('start-time').value) !== null); }
function updateAvailability() {
  syncUnloadGuard();
  state.textDeck = playableTextSlides(textEditor?.slides || [], state.images, state.collectionId);
  textEditor?.setImages(state.images, state.fit, state.collectionId);
  $('launch-texts').disabled = !canLaunch('texts') || !state.textDeck.includes(textEditor?.selectedSlide);
  if (state.presenting && !state.playback.images && state.images.length && canLaunch()) {
    activeImages = sectionItems(state.images, state.sections, 'images', activePhase);
    if (activeImages.length) state.playback.images = new Playback(activeImages.length, { startIndex: state.startIndex, seconds: state.seconds, startAt: Math.max(Date.now(), state.scheduledAt ?? 0) });
    if (state.playback.mode === 'texts') state.playback.images?.suspend();
  }
  $('launch').disabled = !canLaunch(); $('choose-start').disabled = state.images.length === 0 || state.importing;
  $('preview-prev').disabled = $('preview-next').disabled = state.images.length < 2 || state.importing;
  $('upload-button').disabled = $('restore-defaults').disabled = state.importing || state.restoring;
  $('project-open').disabled = state.restoring || state.importing || state.projectBusy;
  $('project-save').disabled = state.restoring || state.importing || state.projectBusy || !textEditor?.isReady || !state.images.length && !textEditor?.slides.length || durationInputValue() === null || $('scheduled').checked && !scheduleTime($('start-time').value);
  $('export-text-slides').disabled = $('export-conflict').disabled = $('project-save').disabled;
  $('import-text-slides').disabled = $('project-open').disabled;
  if ($('image-picker').open) syncGalleryControls(); else $('manage-images').disabled = galleryBusy();
}
function rememberSettings() {
  try { localStorage.setItem('noe.diashow.settings.v1', JSON.stringify({ seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, scheduledAt: state.scheduledAt, name: state.projectName })); } catch {}
  scheduleMediaSave();
}
function applySettings(saved) {
  state.seconds = durationValue(saved?.seconds) || DEFAULT_DURATION; state.fit = saved?.fit === 'contain' ? 'contain' : 'cover';
  state.projectName = typeof saved?.name === 'string' && saved.name.trim() ? saved.name.slice(0, 100) : 'Diashow';
  $('scheduled').checked = saved?.scheduled === true && !!scheduleTime(saved.startTime); $('start-time').value = typeof saved?.startTime === 'string' ? saved.startTime : '';
  state.scheduledAt = $('scheduled').checked && validScheduledAt(saved?.scheduledAt) ? saved.scheduledAt : null;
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
function rememberSchedule() {
  state.scheduledAt = $('scheduled').checked ? scheduleTime($('start-time').value) : null;
  updateSchedule(); rememberSettings();
}
function updateFit() {
  state.fit = document.querySelector('input[name="fit"]:checked').value;
  previewView.fit(state.fit); presentationView.fit(state.fit);
  text($('fit-note'), state.fit === 'cover' ? 'Füllt die Fläche. Bildränder können abgeschnitten werden.' : 'Zeigt das ganze Bild. Freie Flächen bleiben weiss.');
  rememberSettings(); refreshFocusControls(); textEditor?.setImages(state.images, state.fit, state.collectionId);
}
function updateSchedule() {
  const enabled = $('scheduled').checked; $('schedule-field').hidden = !enabled;
  const valid = !enabled || scheduleTime($('start-time').value) !== null;
  if (!enabled || !valid) state.scheduledAt = null;
  const confirm = enabled && valid && state.scheduledAt === null;
  $('start-time').setAttribute('aria-invalid', String(!valid)); $('schedule-note').classList.toggle('is-error', !valid);
  $('schedule-note').classList.toggle('sr-only', valid && !confirm); $('schedule-note').classList.toggle('field-note', !valid || confirm);
  if (!enabled || !valid || confirm) text($('schedule-day'), '');
  if (!enabled) text($('schedule-note'), 'Startet direkt beim Öffnen.');
  else if (!valid) text($('schedule-note'), 'Bitte eine Startuhrzeit wählen.');
  else if (confirm) text($('schedule-note'), 'Datum fehlt. Bitte beim Start bestätigen oder die Uhrzeit neu wählen.');
  else {
    const day = scheduleDayLabel(state.scheduledAt);
    text($('schedule-day'), day);
    text($('schedule-note'), `${day} um ${clockLabel(state.scheduledAt)}. Grossansicht vorher öffnen.`);
  }
  updateAvailability();
}
function preloadPhotos(photos) {
  const wanted = new Set(photos.filter(Boolean).map(photo => photo.src));
  for (const image of preload) if (!wanted.has(image.src)) image.removeAttribute('src');
  preload = preload.filter(image => wanted.has(image.src));
  for (const src of wanted) {
    if (preload.some(image => image.src === src)) continue;
    const image = new Image(); image.decoding = 'async'; image.src = src;
    decodeWithTimeout(image).catch(() => {}); preload.push(image);
  }
}
function nextPhotos(images, index) {
  return Array.from({ length: Math.min(2, Math.max(0, images.length - 1)) }, (_, n) => images[wrap(index + n + 1, images.length)]);
}
function upcomingPhotos(snapshot) {
  if (!snapshot) return [];
  if (snapshot.mode === 'texts') return state.activeTextDeck.slice(snapshot.index + 1, snapshot.index + 3)
    .map(slide => state.images[resolveTextSlideImage(slide, state.images, state.collectionId)]).filter(Boolean);
  return nextPhotos(activeImages, snapshot.index).filter(image => !failures.has(image.id));
}
async function showPreview(index = state.previewIndex) {
  if (!state.images.length) return;
  const request = ++previewVersion;
  state.previewIndex = wrap(index, state.images.length); const selected = state.previewIndex;
  state.previewReady = false; refreshFocusControls(); updateAvailability();
  text($('preview-position'), `${String(selected + 1).padStart(2, '0')} / ${String(state.images.length).padStart(2, '0')}`);
  $('preview-position').setAttribute('aria-label', `Vorschau: Bild ${selected + 1} von ${state.images.length}`);
  scheduleMediaSave();
  const ready = await previewView.show(state.images[selected], selected, state.images.length);
  if (request !== previewVersion) return;
  state.previewReady = ready; refreshFocusControls(); if (ready) $('preview-loading').hidden = true;
  updateAvailability(); if (ready && !state.presenting) preloadPhotos(nextPhotos(state.images, selected));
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
    await decodeWithTimeout(asset);
    if (request !== startVersion) return;
    state.startReady = asset.naturalWidth > 0;
  } catch { if (request !== startVersion) return; state.startReady = false; }
  $('start-image-error').hidden = state.startReady;
  if (!state.startReady) $('choose-start').setAttribute('aria-describedby', 'start-image-error');
  updateAvailability();
}
function useCollection(images, custom, { id = custom ? crypto.randomUUID() : 'irland-v1', kind = custom ? 'custom' : 'irland', startId, previewId, save = true } = {}) {
  if (state.collectionId !== id) { state.sections = normalizeSections(); state.focusById = {}; }
  if (id !== state.collectionId || !custom) discardRemoval();
  state.collectionId = id;
  state.collectionKind = kind;
  state.images = [...images]; state.custom = custom;
  state.startIndex = custom ? 0 : Math.max(0, images.findIndex(image => image.id === state.defaultStartId));
  if (startId) state.startIndex = Math.max(0, images.findIndex(image => image.id === startId));
  state.previewIndex = previewId ? Math.max(0, images.findIndex(image => image.id === previewId)) : state.startIndex;
  text($('collection-name'), kind === 'irland' ? 'Bilder aus Irland' : 'Deine Bilder');
  text($('upload-label'), custom ? 'Bilder ersetzen' : 'Eigene Bilder wählen');
  text($('collection-count'), `${images.length} ${images.length === 1 ? 'Bild' : 'Bilder'}`);
  text($('collection-note'), custom ? 'Werden in diesem Browser auf deinem Gerät gespeichert.' : 'Schon bereit. Du kannst direkt loslegen.');
  $('restore-defaults').hidden = !custom; updateStartImage(); showPreview();
  if (!images.length) { state.startReady = state.previewReady = false; previewView.clear(); $('start-thumb').removeAttribute('src'); text($('preview-position'), ''); text($('start-image-text'), 'Keine Bilder'); $('preview-loading').hidden = false; text($('preview-loading'), 'Diese Diashow enthält nur Textfolien.'); }
  if (save && !state.restoring) scheduleMediaSave(true);
}

function pickerFiltered() { return !!$('picker-search').value.trim(); }
function matchesPicker(image, index, query) {
  if (!query) return true;
  const number = query.match(/^(?:bild\s*)?0*(\d+)$/u);
  return image.name?.toLocaleLowerCase('de-CH').includes(query)
    || image.alt?.toLocaleLowerCase('de-CH').includes(query)
    || (number !== null && Number(number[1]) === index + 1);
}
function pickerCard(index) { return $('picker-grid').querySelector(`.picker-card[data-index="${index}"]`); }
function focusPicker(index) {
  const card = pickerCard(index);
  (card?.querySelector('.picker-image') || $('picker-search')).focus({ preventScroll: true });
  card?.scrollIntoView({ block: 'nearest' });
}
function renderPicker() {
  const grid = $('picker-grid'), query = $('picker-search').value.trim().toLocaleLowerCase('de-CH'); grid.replaceChildren();
  for (const [index, image] of state.images.entries()) {
    if (!matchesPicker(image, index, query)) continue;
    const button = document.createElement('button'); button.type = 'button'; button.className = 'picker-image'; button.dataset.index = index;
    const number = String(index + 1).padStart(2, '0');
    button.setAttribute('aria-label', `Bild ${number} als Startbild wählen: ${image.alt || image.name}`); button.setAttribute('aria-pressed', String(index === state.startIndex));
    const img = new Image(); img.src = image.thumb; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    const label = document.createElement('span'); label.textContent = `Bild ${number}`;
    const name = document.createElement('span'); name.className = 'picker-filename'; name.textContent = image.name || image.alt;
    button.append(img, label, name);
    button.addEventListener('click', () => { state.startIndex = index; updateStartImage(); $('image-picker').close(); });
    const card = document.createElement('div'); card.className = 'picker-card'; card.dataset.index = index;
    const handle = document.createElement('button'); handle.type = 'button'; handle.className = 'reorder-handle'; handle.dataset.index = index;
    handle.setAttribute('aria-label', `Bild ${index + 1} verschieben`); handle.setAttribute('aria-describedby', 'reorder-help');
    handle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/></svg>';
    const actions = document.createElement('div'); actions.className = 'picker-image-actions';
    for (const [action, run] of [
      ['Ersetzen', () => pickGalleryFiles(image.id)],
      ['Entfernen', () => removeGalleryImage(image.id)]
    ]) {
      const control = document.createElement('button'); control.type = 'button'; control.textContent = action;
      control.setAttribute('aria-label', `Bild ${index + 1} ${action.toLocaleLowerCase('de-CH')}`);
      control.addEventListener('click', run); actions.append(control);
    }
    card.append(button, handle, actions); grid.append(card);
  }
  $('picker-empty').hidden = grid.childElementCount > 0;
  text($('picker-count'), query ? `${grid.childElementCount} von ${state.images.length} Bildern` : '');
  text($('picker-empty'), state.images.length ? 'Keine Bilder gefunden.' : 'Noch keine Bilder vorhanden.');
  $('picker-filter-hint').hidden = !query;
  syncGalleryControls();
}
let pickerOpener;
function openPicker(event) {
  pickerOpener = event.currentTarget;
  $('picker-search').value = ''; pickerNotice(); renderPicker(); $('image-picker').showModal();
  focusPicker(state.startIndex);
}
function reorder(from, to) {
  if (from === to || pickerFiltered() || galleryBusy()) return;
  textEditor?.pinImageReferences?.();
  const start = state.images[state.startIndex], preview = state.images[state.previewIndex];
  state.images = moveImage(state.images, from, to);
  state.startIndex = state.images.indexOf(start); state.previewIndex = state.images.indexOf(preview);
  updateStartImage(); showPreview(); renderPicker();
  const handle = pickerCard(to)?.querySelector('.reorder-handle');
  handle?.focus({ preventScroll: true }); handle?.scrollIntoView({ block: 'nearest' });
  text($('reorder-status'), `Bild von Position ${from + 1} auf Position ${to + 1} verschoben. Das Startbild bleibt erhalten.`);
}
$('picker-grid').addEventListener('keydown', event => {
  if (!document.activeElement.matches('.picker-image,.reorder-handle') || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const cards = [...$('picker-grid').children], card = document.activeElement.closest('.picker-card'), index = cards.indexOf(card); if (index < 0) return;
  const columns = getComputedStyle($('picker-grid')).gridTemplateColumns.split(' ').length;
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : Math.min(cards.length - 1, Math.max(0, index + offset));
  event.preventDefault();
  if (document.activeElement.matches('.reorder-handle')) reorder(Number(card.dataset.index), Number(cards[target].dataset.index));
  else cards[target]?.querySelector('.picker-image').focus();
});
let sorting = null;
function clearSort() {
  sorting = null;
  $('picker-grid').querySelectorAll('.is-dragging,.is-drop-target').forEach(card => card.classList.remove('is-dragging', 'is-drop-target'));
}
$('picker-grid').addEventListener('pointerdown', event => {
  const handle = event.target.closest('.reorder-handle'); if (!handle || galleryBusy() || pickerFiltered() || event.button !== 0) return;
  sorting = { pointerId: event.pointerId, from: Number(handle.dataset.index), to: null, x: event.clientX, y: event.clientY, moved: false };
  handle.setPointerCapture(event.pointerId);
});
$('picker-grid').addEventListener('pointermove', event => {
  if (!sorting || sorting.pointerId !== event.pointerId) return;
  if (!sorting.moved && Math.hypot(event.clientX - sorting.x, event.clientY - sorting.y) < 5) return;
  sorting.moved = true; event.preventDefault();
  const grid = $('picker-grid'); pickerCard(sorting.from)?.classList.add('is-dragging');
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
      return { ...item, stock: true, src: source.href, thumb: thumb.href };
    });
    state.defaultStartId = data.startImageId;
    state.defaults = images; if (!state.custom && !state.importing && !state.restoring) useCollection(images, false);
  } catch {
    text($('preview-loading'), 'Die Standardbilder konnten nicht geladen werden.'); notice('Du kannst stattdessen eigene Bilder auswählen.', true); updateAvailability();
  }
}
function guardUnsavedMedia(event) {
  event.preventDefault(); event.returnValue = '';
}
function syncUnloadGuard() {
  // A failed transaction is still unsaved work, even when automatic retries stop.
  if (state.projectBusy || state.importing || mediaSaving || mediaDirty) window.addEventListener('beforeunload', guardUnsavedMedia);
  else window.removeEventListener('beforeunload', guardUnsavedMedia);
}
function scheduleMediaSave(full = false) {
  if (state.restoring || !state.images.length && !state.custom) return;
  mediaDirty = true; fullMediaSave ||= full;
  syncUnloadGuard();
  if (!mediaSaveBlocked) queueMicrotask(saveMedia);
  else $('media-storage-retry').hidden = false;
}
async function saveMedia() {
  if (mediaSaving || !mediaDirty || state.restoring || mediaSaveBlocked) return;
  mediaSaving = true;
  let writingFullMedia = false;
  try {
    while (mediaDirty) {
      mediaDirty = false;
      writingFullMedia = fullMediaSave; fullMediaSave = false;
      const id = state.collectionId, snapshot = [...state.images], custom = state.custom;
      const startId = snapshot[state.startIndex]?.id, previewId = snapshot[state.previewIndex]?.id;
      const settings = { seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, scheduledAt: state.scheduledAt, name: state.projectName, ...settingsExtras() };
      const layoutData = { collectionId: id, order: snapshot.map(image => image.id), startId, previewId, settings };
      if (writingFullMedia) {
        const data = { id, custom, kind: state.collectionKind, images: snapshot.map(({ id, name, alt, width, height, file, thumbnail, sourceDigest, stock }) => ({ id, name, alt, width, height, file, thumbnail, sourceDigest, stock })) };
        const layoutKey = `layout-${id}`;
        const expectedLayout = id === layoutRevisionId ? layoutRevision : (await readRecord(layoutKey))?.revision || 0;
        const result = await writeRecords([
          { key: 'media', revision: mediaRevision, data },
          { key: layoutKey, revision: expectedLayout, data: layoutData }
        ]);
        mediaRevision = result.media.revision; layoutRevision = result[layoutKey].revision; layoutRevisionId = id;
      } else {
        const saved = await writeRecord(`layout-${id}`, layoutData, layoutRevision); layoutRevision = saved.revision;
      }
      writingFullMedia = false;
      if (id !== state.collectionId) { mediaDirty = true; fullMediaSave = true; }
    }
    $('media-storage-error').hidden = true;
    $('media-storage-retry').hidden = true;
    if (state.custom && state.collectionKind !== 'irland') text($('collection-name'), 'Deine Bilder · gespeichert');
  } catch (error) {
    // Only a successfully committed transaction can acknowledge the snapshot.
    mediaDirty = true; fullMediaSave ||= writingFullMedia; mediaSaveBlocked = true;
    $('media-storage-error').hidden = false;
    $('media-storage-retry').hidden = false;
    text($('media-storage-error'), error?.name === 'RevisionConflict'
      ? 'Ein anderer Tab hat die Diashow geändert. Deine Änderungen sind nur in diesem Fenster. Speichere sie zuerst als ZIP, bevor du neu lädst.'
      : 'Die Änderungen konnten nicht dauerhaft gespeichert werden. Versuche es erneut oder speichere die Diashow als ZIP, bevor du diese Seite verlässt.');
    if (state.custom && state.collectionKind !== 'irland') text($('collection-name'), 'Deine Bilder');
  } finally {
    mediaSaving = false;
    $('media-storage-retry').disabled = false;
    syncUnloadGuard();
  }
}
$('media-storage-retry').addEventListener('click', () => {
  if (mediaSaving || !mediaDirty) return;
  mediaSaveBlocked = false;
  $('media-storage-retry').disabled = true;
  saveMedia();
});
async function initializeMedia() {
  const results = await Promise.allSettled([loadDefaults(), readRecord('media')]);
  let saved = results[1].status === 'fulfilled' ? results[1].value : null;
  try {
    if (results[1].status === 'rejected') throw results[1].reason;
    mediaRevision = saved?.revision || 0;
    let images = state.defaults, custom = false, id = 'irland-v1';
    if (saved?.data?.custom && Array.isArray(saved.data.images) && saved.data.images.length <= MAX_IMAGES) {
      const stock = new Map(state.defaults.map(image => [image.id, image]));
      if (!saved.data.images.every(image => typeof image.id === 'string' && (image.stock === true ? stock.has(image.id) : image.file instanceof Blob && image.thumbnail instanceof Blob))) throw Error();
      images = saved.data.images.map(image => image.stock === true ? stock.get(image.id) : { ...image, src: newURL(image.file), thumb: newURL(image.thumbnail) }); custom = true; id = saved.data.id;
    }
    const layout = await readRecord(`layout-${id}`); layoutRevision = layout?.revision || 0; layoutRevisionId = id;
    if (layout?.data?.collectionId === id) {
      const byId = new Map(images.map(image => [image.id, image]));
      const ordered = (layout.data.order || []).map(key => byId.get(key)).filter(Boolean);
      images = [...new Set([...ordered, ...images])];

    }
    if (images.length || saved?.data?.custom) useCollection(images, custom, { id, kind: saved?.data?.kind || (custom ? 'custom' : 'irland'), startId: layout?.data?.startId, previewId: layout?.data?.previewId, save: false });
    if (layout?.data?.collectionId === id && layout.data.settings) {
      state.sections = normalizeSections(layout.data.settings.sections); state.focusById = cleanFocus(layout.data.settings.focusById);
      applySettings(layout.data.settings); previewView.position(state.images[state.previewIndex]); refreshFocusControls();
    }
  } catch {
    mediaSaveBlocked = true;
    if (state.defaults.length) useCollection(state.defaults, false, { save: false });
    $('media-storage-error').hidden = false; text($('media-storage-error'), 'Gespeicherte Bilder konnten nicht geladen werden. Bildverweise auf andere Sammlungen müssen vor der Wiedergabe neu bestätigt werden.');
  } finally { state.restoring = false; updateAvailability(); }
}
function newURL(blob) { const url = URL.createObjectURL(blob); ownedURLs.add(url); return url; }
function releaseURL(url) { if (ownedURLs.delete(url)) URL.revokeObjectURL(url); }
async function contentDigest(file) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
function discardRemoval() {
  if (!lastRemoval) return;
  releaseURL(lastRemoval.image.src); releaseURL(lastRemoval.image.thumb);
  lastRemoval = null;
}
function galleryIds() { return { startId: state.images[state.startIndex]?.id, previewId: state.images[state.previewIndex]?.id }; }
function editGallery(images, selection = galleryIds()) {
  useCollection(images, true, { id: state.collectionId, kind: 'custom', ...selection });
  if ($('image-picker').open) renderPicker();
}
function removeGalleryImage(id) {
  if (galleryBusy()) return;
  const index = state.images.findIndex(image => image.id === id);
  if (index < 0) return;
  textEditor?.pinImageReferences?.();
  discardRemoval();
  const selection = galleryIds(), images = [...state.images];
  const [image] = images.splice(index, 1);
  const nextId = images[Math.min(index, images.length - 1)]?.id;
  lastRemoval = { image, index, selection };
  editGallery(images, { startId: selection.startId === id ? nextId : selection.startId, previewId: selection.previewId === id ? nextId : selection.previewId });
  pickerNotice(`Bild ${index + 1} entfernt.`);
  $('picker-undo').focus();
}
function undoGalleryRemoval() {
  if (galleryBusy() || !lastRemoval || state.images.length >= MAX_IMAGES) return;
  const { image, index, selection } = lastRemoval;
  if (state.images.some(item => item.id === image.id)) return;
  textEditor?.pinImageReferences?.();
  lastRemoval = null;
  const images = [...state.images]; images.splice(index, 0, image);
  editGallery(images, selection);
  pickerNotice(`Bild ${index + 1} wiederhergestellt.`);
  focusPicker(index);
}
function pickGalleryFiles(id = null) {
  if (galleryBusy()) return;
  pickerUpload = { mode: id ? 'replace' : 'append', id };
  const input = $('picker-files'); input.multiple = !id; input.click();
}
async function importImages(files, { mode = 'album', id } = {}) {
  if (!files.length || galleryBusy()) return;
  const replaceIndex = mode === 'replace' ? state.images.findIndex(image => image.id === id) : -1;
  if (mode === 'replace' && replaceIndex < 0) return;
  if (mode === 'replace') files = files.slice(0, 1);
  const report = (message, error = false) => {
    if (mode === 'album' || !$('image-picker').open) notice(message, error); else pickerNotice(message, error);
  };
  const existing = mode === 'album' ? [] : state.images.filter(image => image.id !== id);
  const available = mode === 'append' ? MAX_IMAGES - existing.length : MAX_IMAGES;
  const fingerprinted = new Set(existing.map(image => image.sourceDigest).filter(Boolean));
  if (files.reduce((sum, file) => sum + file.size, 0) > 2 * 1024 ** 3) { report('Bitte höchstens 2 GB Bilder auf einmal auswählen.', true); return; }
  if (files.length > MAX_IMAGES) { report('Bitte höchstens 500 Bilder auf einmal auswählen.', true); return; }
  const version = ++state.importVersion, accepted = [], errors = []; state.importing = true; updateAvailability();
  const progress = $(mode === 'album' ? 'import-progress' : 'picker-progress');
  progress.hidden = false; progress.max = files.length; progress.value = 0;
  for (const [index, file] of files.entries()) {
    if (version !== state.importVersion) break;
    report(`Bilder vorbereiten – ${index + 1} von ${files.length}`);
    const invalid = imageFileError(file);
    if (invalid) errors.push(`${file.name.slice(0, 100)}: ${invalid}`);
    else if (accepted.length >= available) errors.push(`${file.name.slice(0, 100)}: Maximal ${MAX_IMAGES} Bilder insgesamt.`);
    else {
      let source, thumb, img, canvas;
      try {
        const type = file.type || 'image/' + file.name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg');
        await inspectImageHeader(file,{maxPixels:MAX_PIXELS,type});
        const sourceDigest = await contentDigest(file);
        if (fingerprinted.has(sourceDigest)) {
          errors.push(`${file.name.slice(0, 100)}: Datei mit identischem Inhalt bereits vorhanden.`);
          continue;
        }
        source = newURL(file); img = new Image(); img.src = source; await decodeWithTimeout(img);
        if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > MAX_PIXELS) throw Error('Das Bild ist zu gross oder nicht lesbar.');
        canvas = document.createElement('canvas'); const scale = Math.min(1, 480 / img.naturalWidth, 270 / img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .8)); if (!blob) throw Error('Vorschaubild konnte nicht erstellt werden.');
        thumb = newURL(blob);
        const displayScale = Math.min(1, 3840 / img.naturalWidth, 3840 / img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * displayScale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * displayScale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const display = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .90)); if (!display) throw Error('Das Bild konnte nicht vorbereitet werden.');
        releaseURL(source); source = newURL(display);
        fingerprinted.add(sourceDigest);
        accepted.push({ id: mode === 'replace' ? id : crypto.randomUUID(), sourceDigest, name: file.name, src: source, thumb, file: display, thumbnail: blob, width: canvas.width, height: canvas.height });
      } catch (error) { if (source) releaseURL(source); if (thumb) releaseURL(thumb); errors.push(`${file.name.slice(0, 100)}: Die Datei ist beschädigt, zu gross oder konnte nicht als Bild geöffnet werden.`); }
      finally { img?.removeAttribute('src'); if(canvas)canvas.width=canvas.height=1; progress.value = index + 1; }
    }
    progress.value = index + 1; await new Promise(resolve => setTimeout(resolve, 0));
  }
  state.importing = false; progress.hidden = true;
  if (version !== state.importVersion) { for (const item of accepted) { releaseURL(item.src); releaseURL(item.thumb); } updateAvailability(); return; }
  if (accepted.length) {
    if (mode === 'album') {
      const previous = state.images; useCollection(accepted, true);
      for (const image of previous) { releaseURL(image.src); releaseURL(image.thumb); }
    } else {
      textEditor?.pinImageReferences?.();
      const images = [...state.images];
      if (mode === 'replace') {
        const previous = images[replaceIndex]; images[replaceIndex] = accepted[0];
        editGallery(images); releaseURL(previous.src); releaseURL(previous.thumb);
      } else editGallery([...images, ...accepted]);
      if ($('image-picker').open) {
        if (mode === 'replace') focusPicker(replaceIndex); else $('picker-add').focus();
      }
    }
    const success = mode === 'replace' ? `Bild ${replaceIndex + 1} ersetzt.` : `${accepted.length} ${accepted.length === 1 ? 'Bild' : 'Bilder'} bereit.`;
    report(errors.length ? `${success} ${errors.length} ${errors.length === 1 ? 'Datei übersprungen' : 'Dateien übersprungen'}: ${errors.join(' – ')}` : mode === 'album' ? '' : success, !!errors.length);
  } else {
    if (!state.custom && !state.images.length && state.defaults.length) useCollection(state.defaults, false);
    report(errors.length ? `${errors.join(' – ')} Deine bisherige Auswahl bleibt erhalten.` : 'Es wurden keine neuen Bilder ausgewählt. Deine bisherige Auswahl bleibt erhalten.', true);
  }
  updateAvailability();
}

function sendAudience(payload = presentationPayload, force = false, active = state.presenting) {
  if (!audienceReady || !audience || audience.closed) return;
  const nextSrc = active && !masked ? upcomingPhotos(state.playback?.snapshot())[0]?.src ?? null : null;
  const message = { type: 'mkw-diashow-output', payload, active, nextSrc };
  const key = JSON.stringify(message);
  if (!force && lastAudiencePayload === key) return;
  lastAudiencePayload = key;
  audience.postMessage(message, location.origin);
}
const hasAudience = () => !!audience && !audience.closed;
function setOperatorMode() {
  const active = state.presenting && hasAudience();
  presenter.classList.toggle('operator-mode', active);
  $('operator-next').hidden = !active;
  if (active) revealControls();
}
function openAudience() {
  if (hasAudience()) { audience.focus(); return; }
  audienceReady = false; audienceWakeStatus = ''; lastAudiencePayload = '';
  audience = window.open(new URL('./diashow-ausgabe.html', location.href), 'mkw-diashow-publikum', 'popup,width=1000,height=650');
  text($('audience-setup-status'), audience ? 'Publikumsfenster geöffnet. Auf den Saalscreen ziehen und dort Vollbild wählen.' : 'Das Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');
  setOperatorMode();
}
window.addEventListener('message', event => {
  if (event.origin !== location.origin || !audience || event.source !== audience) return;
  if (event.data?.type === 'mkw-diashow-output-ready') {
    audienceReady = true;
    sendAudience(masked ? { kind: masked } : presentationPayload, true);
  }
  if (event.data?.type === 'mkw-diashow-output-wake' && ['active', 'released', 'unavailable', 'inactive'].includes(event.data.status)) {
    audienceWakeStatus = event.data.status;
  }
  // A visible projector can prompt a hidden operator tab to update its wall-clock timeline.
  if (event.data?.type === 'mkw-diashow-output-tick' && state.presenting && document.hidden) tick();
  if (event.data?.type === 'mkw-diashow-output-error' && event.data.reason === 'image' && event.data.positionKey === presentationPayload.positionKey && presentationPayload.kind === 'image')
    skipFailed(state.images[presentationPayload.index], presentationPayload.index);
  if (event.data?.type === 'mkw-diashow-output-error' && event.data.reason === 'fullscreen')
    text($('audience-setup-status'), 'Vollbild wurde blockiert. Öffne das Vollbild direkt im Publikumsfenster.');
});
$('open-audience').addEventListener('click', openAudience);
function setMask(kind) {
  if (!state.playback) return;
  const next = masked === kind ? '' : kind;
  if (!masked && next) {
    previousModeForMask = state.playback.mode;
    if (previousModeForMask === 'images') state.playback.images?.suspend();
  } else if (masked && !next && previousModeForMask === 'images') state.playback.images?.resume();
  masked = next;
  if (!masked) state.lastIndex = -1; else hideControls(true);
  const shield = $('presentation-mask');
  shield.hidden = !masked; shield.classList.toggle('is-black', masked === 'black');
  text(shield, masked === 'black' ? 'Schwarzbild' : 'Wartebild');
  for (const [id, value] of [['standby-picture','standby'],['black-picture','black']]) $(id).setAttribute('aria-pressed', String(masked === value));
  tick(); sendAudience(masked ? { kind: masked } : presentationPayload, true);
}
function skipFailed(image, index) {
  if (!state.presenting || masked || !image?.id || failures.has(image.id) || presentationPayload.kind !== 'image' || presentationPayload.index !== index) return;
  failures.add(image.id);
  const message = `«${image.name || 'Bild ' + (index + 1)}» konnte nicht geladen werden und wird übersprungen.`;
  text($('presentation-announcement'), message);
  text($('presentation-asset-notice'), message); $('presentation-asset-notice').hidden = false;
  const cursor = state.playback.snapshot(), isText = cursor.mode === 'texts';
  presentationView.clear();
  if (isText) {
    const next = state.activeTextDeck.findIndex((slide, n) => n > cursor.index &&
      (textSlideContent(slide).kind === 'text' || !failures.has(state.images[resolveTextSlideImage(slide, state.images, state.collectionId)]?.id)));
    if (next >= 0) { state.playback.seek(next); tick(); return; }
  } else {
    for (let n = 1; n < activeImages.length; n++) {
      const at = wrap(cursor.index + n, activeImages.length);
      if (failures.has(activeImages[at].id)) continue;
      if (cursor.waiting) state.playback.images.baseIndex = at;
      else state.playback.seek(at);
      tick(); return;
    }
  }
  $('presentation-missing').hidden = false;
  presentationPayload = { kind: 'standby' }; sendAudience();
}
function testStatus(id, message) { const li = document.createElement('li'); li.dataset.kind = id; li.textContent = message; return li; }
$('open-preflight').addEventListener('click', async () => {
  const round = ++preflightGeneration, panel = $('preflight-dialog'), list = $('preflight-results');
  const asset = testStatus('assets', 'Bilder werden geprüft …'), wake = testStatus('wake', 'Bildschirm-Wachhalten wird geprüft …');
  const output = testStatus('output', hasAudience() ? 'Publikumsfenster offen. Vollbild dort ein- und ausschalten und mit der Testkarte prüfen.' : 'Kein Publikumsfenster verbunden. Lokale Grossansicht weiterhin möglich.');
  const net = testStatus('network', navigator.onLine ? 'Online. Für echten Offlinebetrieb die ZIP vorab öffnen und ohne Internet testen.' : 'Browser meldet offline. Externe Dateien können fehlen.');
  list.replaceChildren(asset, wake, output, net); $('preflight-pattern').disabled = !audienceReady; panel.showModal();
  async function assets() {
    const missing = [];
    for (let i=0; i<state.images.length && round===preflightGeneration; i+=4) {
      await Promise.all(state.images.slice(i,i+4).map(async image => { const probe = new Image(); probe.src = image.src; try { await decodeWithTimeout(probe); } catch { missing.push(image.name); } finally { probe.removeAttribute('src'); } }));
    }
    if (round===preflightGeneration) text(asset, missing.length ? `${missing.length} Bilder fehlen: ${missing.slice(0,5).join(', ')}` : state.images.length ? `${state.images.length} Bilder lesbar.` : 'Keine Bilder ausgewählt.');
  }
  async function awake() {
    try {
      const sentinel = await navigator.wakeLock?.request('screen');
      if (!sentinel) throw Error();
      await sentinel.release();
      if (round===preflightGeneration) text(wake, 'Der Browser erlaubt Wachhalten. Die Systemeinstellungen am Saalscreen bitte trotzdem prüfen.');
    } catch { if (round===preflightGeneration) text(wake, 'Wachhalten nicht verfügbar. Ruhezustand und Displaysperre am Gerät prüfen.'); }
  }
  await Promise.all([assets(), awake()]);
});
$('preflight-pattern').addEventListener('click', () => {
  if (!audienceReady) return;
  preflightPattern = !preflightPattern;
  sendAudience(preflightPattern ? { kind:'text', slide:{ title:'Generalprobe', body:'Ist der ganze Rahmen sichtbar?\n\nText, Grösse und Kontrast am Saalbildschirm prüfen.' } } : presentationPayload, true);
  text($('preflight-pattern'), preflightPattern ? 'Testkarte ausblenden' : 'Testkarte auf dem Saalscreen');
});
$('close-preflight').addEventListener('click', () => $('preflight-dialog').close());
$('preflight-dialog').addEventListener('close', () => {
  ++preflightGeneration;
  if (preflightPattern) { preflightPattern = false; sendAudience(presentationPayload, true); text($('preflight-pattern'), 'Testkarte auf dem Saalscreen'); }
});
const sectionEditor = createSectionsEditor($('section-editor'), {onChange(value) {
  state.sections = normalizeSections(value); scheduleMediaSave();
}});
const sectionSwitcher = createSectionSwitcher($('section-switcher'), {onChange: switchSection});
$('open-sections').addEventListener('click', () => { sectionEditor.render(state.sections, state.images, textEditor?.slides || []); $('sections-dialog').showModal(); });
$('close-sections').addEventListener('click', () => $('sections-dialog').close());
function selectPhase(phase, mode, startAt, now) {
  activePhase = phase;
  activeImages = sectionItems(state.images, state.sections, 'images', phase);
  state.activeTextDeck = sectionItems(state.textDeck, state.sections, 'texts', phase);
  state.activeTextNumbers = state.activeTextDeck.map(slide => textEditor.slides.indexOf(slide) + 1);
  if (!activeImages.length && !state.activeTextDeck.length) return false;
  const canImages = activeImages.length && canLaunch(), selectedIndex = mode === 'texts' ? state.activeTextDeck.indexOf(textEditor?.selectedSlide) : 0;
  const startIndex = Math.max(0, activeImages.indexOf(state.images[state.startIndex]));
  if (!canImages && !state.activeTextDeck.length) return false;
  state.playback = new PresentationSession(canImages ? activeImages.length : 0, state.activeTextDeck.length, { mode, textIndex: Math.max(0, selectedIndex), startIndex, seconds: state.seconds, startAt, now });
  state.lastIndex = -1; return true;
}
function switchSection(phase) {
  if (!state.presenting || masked || phase === activePhase) return;
  const now = Date.now(), old = state.playback.snapshot(now);
  const firstMode = sectionItems(state.images, state.sections, 'images', phase).length && canLaunch() ? 'images' : 'texts';
  if (selectPhase(phase, firstMode, old.waiting ? state.playback.images.anchor : now, now)) tick();
}
function hideControls(immediate = false) {
  if (state.presenting && hasAudience()) return;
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
  sectionSwitcher.render(availableSections(state.sections, canLaunch() ? state.images : [], state.textDeck), activePhase);
  $('section-switcher').inert = !!masked;
  if (hasAudience()) {
    text($('operator-clock'), clockLabel(Date.now()));
    const outputStatus = masked ? masked === 'black' ? 'Schwarzbild aktiv' : 'Wartebild aktiv' : audienceReady ? 'Publikumsfenster verbunden' : 'Publikumsfenster wird verbunden …';
    text($('operator-status'), outputStatus + (['released', 'unavailable'].includes(audienceWakeStatus) ? ' – Wachhalten prüfen' : ''));
    const nextSlide = isText ? state.activeTextDeck[snapshot.index + 1] : null;
    const nextImage = isText ? nextSlide && state.images[resolveTextSlideImage(nextSlide, state.images, state.collectionId)] : activeImages.length > 1 && activeImages[wrap(snapshot.index + 1, activeImages.length)];
    const thumb = $('operator-next-photo');
    thumb.hidden = !nextImage;
    if (nextImage && thumb.getAttribute('src') !== nextImage.thumb) thumb.src = nextImage.thumb;
    text($('operator-next-title'), 'Danach: ' + (nextImage?.name || (nextSlide && textSlideContent(nextSlide).title) || '—'));
  } else if (presenter.classList.contains('operator-mode')) {
    setOperatorMode(); hideControls(true); text($('audience-setup-status'), 'Publikumsfenster geschlossen.');
  }
  const editorNumber = index => state.activeTextNumbers[index] || index + 1;
  const slideNumber = isText ? editorNumber(snapshot.index) : snapshot.index + 1;
  text($('presentation-position'), isText ? `Textfolie ${slideNumber} · ${snapshot.index + 1} von ${snapshot.count} bereit` : `Bild ${snapshot.index + 1} von ${snapshot.count}`);
  text($('presentation-state'), isText ? (snapshot.index === snapshot.count - 1 ? 'Letzte Folie' : 'T oder →: weiter') : snapshot.waiting ? `Start ${clockLabel(state.playback.images.anchor)} · noch ${clockRemaining(snapshot.untilStart)}` : snapshot.paused ? 'Pausiert' : `${Math.ceil(snapshot.remaining / 1000)} s bis zum nächsten Bild`);
  $('start-now').hidden = !snapshot.waiting; $('start-now').disabled = !!masked; $('pause').hidden = isText; $('pause').disabled = !!masked || snapshot.waiting;
  $('presentation-prev').disabled = !!masked || snapshot.waiting || snapshot.count < 2 || isText && snapshot.index === 0;
  $('presentation-next').disabled = !!masked || snapshot.waiting || snapshot.count < 2 || isText && snapshot.index === snapshot.count - 1;
  $('mode-images').disabled = !!masked || !state.playback.images; $('mode-texts').disabled = !!masked || !state.playback.textCount || state.playback.textsVisited && state.playback.textIndex === state.playback.textCount - 1;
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
  if (key !== state.lastIndex && (!document.hidden || hasAudience()) && !masked) {
    state.lastIndex = key; state.mode = snapshot.mode;
    const slide = isText ? state.activeTextDeck[snapshot.index] : null;
    const content = slide ? textSlideContent(slide) : null;
    const showText = content?.kind === 'text';
    $('presentation-missing').hidden = true;
    presenter.classList.toggle('is-text-mode', showText);
    $('presenter-text').hidden = !showText; $('presenter-viewport').hidden = showText;
    if (showText) {
      presentationPayload = { kind: 'text', slide }; projectedText.show(slide); surface.setAttribute('aria-label', [content.title, ...content.paragraphs].filter(Boolean).join(' — '));
    } else {
      const image = isText ? state.images[resolveTextSlideImage(slide, state.images, state.collectionId)] : activeImages[snapshot.index];
      const index = state.images.indexOf(image);
      if (!image) { $('presentation-missing').hidden = false; presentationPayload = { kind:'standby' }; sendAudience(); return; }
      presentationPayload = { kind: 'image', src: image.src, alt: image.alt || image.name, fit: state.fit, objectPosition: imagePosition(image), positionKey: activePhase + ':' + key + ':' + image.id, index };
      if (failures.delete(image.id)) { skipFailed(image, index); return; }
      presentationView.show(image, index, state.images.length);
      surface.setAttribute('aria-label', image?.alt || image?.name || `Bild ${index + 1}`);
    }
    // The projector prepares its own next asset; do not decode the whole album in both windows.
    preloadPhotos(hasAudience() ? [] : upcomingPhotos(snapshot));
    sendAudience();
    text($('presentation-announcement'), isText ? `Textfolie ${slideNumber} · ${snapshot.index + 1} von ${snapshot.count} bereit` : `Bild ${snapshot.index + 1} von ${snapshot.count}`);
  }
}
function next(amount = 1) { if (!masked && state.playback) { state.playback.step(amount); tick(); } }
function switchMode(mode) {
  if (masked || !state.playback?.switchMode(mode)) return;
  state.lastIndex = -1; tick();
}
function activateTexts({ restart = false, resume = false } = {}) {
  if (masked || !state.playback) return;
  const changed = state.playback.textAction(Date.now(), { restart, resume });
  if (changed) state.lastIndex = -1;
  tick();
  if (!changed && state.playback.mode === 'texts') text($('presentation-announcement'), 'Letzte Textfolie. Mit dem Button Erste Textfolie startest du von vorne.');
}
function pause() {
  if (masked) return;
  const snapshot = state.playback?.togglePause(); if (!snapshot || snapshot.waiting) return;
  tick(); text($('presentation-announcement'), snapshot.paused ? 'Diashow pausiert.' : 'Diashow läuft weiter.');
}
async function requestWakeLock() {
  if (state.presenting && !document.hidden) await screenAwake.ensure();
}
function wakeWarning(mode, timing) { wakeAction = { mode, timing }; if (!$('wake-dialog').open) $('wake-dialog').showModal(); }
function openPresentation(event, mode = 'images', allowUnprotected = false, timing = 'normal') {
  const now = Date.now();
  const previousDeadline = state.scheduledAt;
  const hasSchedule = mode === 'images' && $('scheduled').checked && scheduleTime($('start-time').value, now) !== null;
  if (hasSchedule && timing === 'normal' &&
      (previousDeadline === null || previousDeadline < Math.floor(now / 60000) * 60000)) {
    const next = scheduleTime($('start-time').value, now);
    missedMode = mode;
    text($('missed-start-title'), previousDeadline === null ? 'Startzeit bestätigen' : 'Startzeit verpasst');
    text($('missed-start-message'), previousDeadline === null
      ? `Für ${$('start-time').value} ist kein Datum gespeichert. Jetzt starten oder auf die nächste Startzeit warten?`
      : `Der angekündigte Start (${scheduleDayLabel(previousDeadline, now)}, ${clockLabel(previousDeadline)}) ist vorbei. Jetzt starten oder auf die nächste Startzeit warten?`);
    text($('missed-start-tomorrow'), `${scheduleDayLabel(next, now)} warten`);
    $('missed-start-dialog').showModal();
    return;
  }
  if (hasSchedule && timing === 'tomorrow') {
    state.scheduledAt = scheduleTime($('start-time').value, now);
    timing = 'confirmed';
    rememberSettings();
  }
  updateSchedule();
  if (!canLaunch(mode) || state.presenting) return;
  if (!screenAwake.supported && !allowUnprotected) { wakeWarning(mode, timing); return; }
  state.returnToEditor = textEditor?.isOpen || false;
  if (state.returnToEditor) textEditor.close();
  masked = ''; previousModeForMask = ''; failures = new Set();
  for (const id of ['presentation-mask', 'presentation-missing', 'presentation-asset-notice']) $(id).hidden = true;
  for (const id of ['standby-picture', 'black-picture']) $(id).setAttribute('aria-pressed', 'false');
  if (!selectPhase('all', mode, timing === 'now' ? now : Math.max(now, state.scheduledAt ?? now), now)) return;
  state.presenting = true; state.lastIndex = -1; motionOrigin = lastPointer || (event.detail ? { x: event.screenX, y: event.screenY } : null);
  hideControls(); dialog.showModal(); setOperatorMode(); surface.focus({ preventScroll: true }); document.body.style.overflow = 'hidden'; tick();
  if (!hasAudience() && presenter.requestFullscreen && document.fullscreenEnabled) presenter.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  const wakeRequest = ++wakeGeneration;
  screenAwake.start().then(active => {
    if (!active && !allowUnprotected && state.presenting && wakeRequest === wakeGeneration && !document.hidden) { closePresentation(); wakeWarning(mode, timing); }
  });
}
function closePresentation() {
  if (!state.presenting || closing) return;
  closing = true;
  const session = state.playback;
  state.textIndex = session.textIndex; state.presenting = false; state.playback = null; masked = ''; setOperatorMode(); hideControls();
  presentationPayload = { kind: 'standby' }; sendAudience(); preloadPhotos([]);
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
  // Avoid exposing controls over a single-screen show; the operator view remains accessible.
  if (hasAudience() && (event.key === 'Tab' || (event.key === 'Enter' || event.key === ' ') && event.target.closest?.('button,select,input'))) return;
  hideControls(true); motionOrigin = lastPointer ? { ...lastPointer } : null;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (['ArrowRight', 'ArrowDown', ' ', 'Spacebar', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'p', 'P', 'Escape', 'Tab', 'b', 'B', 't', 'T', 'k', 'K', 'w', 'W', 'Enter'].includes(event.key)) event.preventDefault();
  if (event.key.toLowerCase() === 'w' && !event.repeat) setMask('standby');
  else if (event.key.toLowerCase() === 'k' && !event.repeat) setMask('black');
  else if (masked && event.key !== 'Escape') return;
  else if (event.key === 'Enter' && event.shiftKey && state.playback.snapshot().waiting) { state.playback.startNow(); tick(); }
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
document.addEventListener('fullscreenchange', () => { if (state.presenting && !hasAudience() && !document.fullscreenElement) closePresentation(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.presenting) { tick(); requestWakeLock(); } });
$('launch').addEventListener('click', event => openPresentation(event, 'images'));
$('launch-texts').addEventListener('click', event => openPresentation(event, 'texts'));
$('wake-back').addEventListener('click', () => $('wake-dialog').close());
$('wake-continue').addEventListener('click', event => { $('wake-dialog').close(); openPresentation(event, wakeAction.mode, true, wakeAction.timing); });
$('missed-start-cancel').addEventListener('click', () => $('missed-start-dialog').close());
for (const [id,timing] of [['missed-start-now','now'],['missed-start-tomorrow','tomorrow']])
  $(id).addEventListener('click', event => { $('missed-start-dialog').close(); openPresentation(event, missedMode, false, timing); });
$('standby-picture').addEventListener('click', () => setMask('standby'));
$('black-picture').addEventListener('click', () => setMask('black'));
const focusPhoto = $('focus-photo');
let focusDrag = null;
function moveFocusPoint(event) {
  if (!focusDrag || event.pointerId !== focusDrag.pointer || focusDrag.image !== state.images[state.previewIndex]?.id || state.fit !== 'cover') return;
  const {left,top,width,height} = $('focus-source').getBoundingClientRect();
  if (!width || !height) return;
  const percent = value => Math.round(Math.max(0,Math.min(1,value))*100);
  $('focus-x').value = percent((event.clientX-left)/width);
  $('focus-y').value = percent((event.clientY-top)/height);
  updateFocus();
}
focusPhoto.addEventListener('pointerdown', event => {
  const image = state.images[state.previewIndex];
  if (!event.isPrimary || event.button !== 0 || !image || galleryBusy() || !state.previewReady || focusDrag) return;
  focusDrag = {pointer:event.pointerId,image:image.id};
  focusPhoto.setPointerCapture(event.pointerId);
  moveFocusPoint(event);
});
focusPhoto.addEventListener('pointermove', moveFocusPoint);
focusPhoto.addEventListener('pointerup', moveFocusPoint);
focusPhoto.addEventListener('lostpointercapture', event => {
  if (focusDrag?.pointer !== event.pointerId) return;
  focusDrag = null; scheduleMediaSave();
});
focusPhoto.addEventListener('keydown', event => {
  const steps = {ArrowLeft:['focus-x',-1],ArrowRight:['focus-x',1],ArrowUp:['focus-y',-1],ArrowDown:['focus-y',1]};
  if (!Object.hasOwn(steps,event.key) || galleryBusy() || state.fit !== 'cover') return;
  event.preventDefault();
  const [id,delta] = steps[event.key], field = $(id);
  field.value = Math.max(0,Math.min(100,+field.value + delta * (event.shiftKey ? 10 : 2)));
  updateFocus(); scheduleMediaSave();
});
$('focus-x').addEventListener('input', () => updateFocus());
$('focus-y').addEventListener('input', () => updateFocus());
for (const id of ['focus-x', 'focus-y']) $(id).addEventListener('change', () => scheduleMediaSave());
$('reset-focus').addEventListener('click', () => updateFocus(true));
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
$('choose-start').addEventListener('click', openPicker); $('manage-images').addEventListener('click', openPicker);
$('picker-search').addEventListener('input', () => { clearSort(); renderPicker(); });
$('picker-add').addEventListener('click', () => pickGalleryFiles());
$('picker-undo').addEventListener('click', undoGalleryRemoval);
$('picker-files').addEventListener('change', event => {
  if (pickerUpload) {
    const operation = pickerUpload;
    pickerUpload = null;
    importImages([...event.target.files], operation);
  }
  event.target.value = '';
});
$('close-picker').addEventListener('click', () => $('image-picker').close());
$('image-picker').addEventListener('click', event => { if (event.target !== $('image-picker')) return; const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); });
$('image-picker').addEventListener('close', () => (pickerOpener?.disabled ? $('manage-images') : pickerOpener)?.focus({ preventScroll: true }));
$('upload-button').addEventListener('click', () => $('image-files').click());
$('image-files').addEventListener('change', event => { importImages([...event.target.files]); event.target.value = ''; });
$('restore-defaults').addEventListener('click', async () => {
  if (galleryBusy()) return;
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
window.addEventListener('pagehide', () => { ++wakeGeneration; screenAwake.stop(); sendAudience({ kind: 'standby' }, true, false); preloadPhotos([]); });
window.addEventListener('pageshow', event => { if (event.persisted && state.presenting) { screenAwake.start(); state.lastIndex = -1; tick(); sendAudience(masked ? { kind: masked } : presentationPayload, true); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && !mediaSaveBlocked) saveMedia(); });
textEditor = createTextEditor(() => updateAvailability(), { imagePosition });
createProjectUI({
  editor: textEditor,
  snapshot() {
    return {
      name: state.projectName, collection: { id: state.collectionId, kind: state.collectionKind },
      images: state.images.map(({ id, name, alt, width, height, file, src, sourceDigest }) => ({ id, name, alt: alt || '', width, height, file, src, sourceDigest })),
      slides: structuredClone(textEditor.slides), selectedSlideId: textEditor.selectedSlide?.id || null,
      settings: { seconds: state.seconds, fit: state.fit, scheduled: $('scheduled').checked, startTime: $('start-time').value, scheduledAt: state.scheduledAt, startImageId: state.images[state.startIndex]?.id || null, previewImageId: state.images[state.previewIndex]?.id || null, ...settingsExtras({ prune: true }) }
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
    const images = project.images.map(({ id, name, alt, width, height, file, thumbnail, sourceDigest }) => ({ id, name, alt, width, height, file, thumbnail, sourceDigest }));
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
      mediaDirty = fullMediaSave = mediaSaveBlocked = false;
      $('media-storage-error').hidden = $('media-storage-retry').hidden = true;
      state.projectName = project.name; mediaRevision = result.media.revision; layoutRevision = result[layoutKey].revision; layoutRevisionId = id;
      $('duration').value = project.settings.seconds; document.querySelector(`input[name="fit"][value="${project.settings.fit}"]`).checked = true;
      $('scheduled').checked = project.settings.scheduled; $('start-time').value = project.settings.startTime;
      state.scheduledAt = project.settings.scheduled && validScheduledAt(project.settings.scheduledAt) ? project.settings.scheduledAt : null;
      useCollection(images.map(image => ({ ...image, src: newURL(image.file), thumb: newURL(image.thumbnail) })), true, { id, kind: project.collection.kind, startId: project.settings.startImageId, previewId: project.settings.previewImageId, save: false });
      state.sections = normalizeSections(project.settings.sections); state.focusById = cleanFocus(project.settings.focusById, images);
      previewView.position(state.images[state.previewIndex]); refreshFocusControls();
      textEditor.replace(slides, project.selectedSlideId, result.texts.revision); updateDuration(); updateFit(); updateSchedule(); rememberSettings(); notice(`«${project.name}» geöffnet.`);
      for (const image of previous) { releaseURL(image.src); releaseURL(image.thumb); }
    } finally { state.restoring = false; updateAvailability(); }
  }
});
restoreSettings(); initializeMedia(); setInterval(tick, 250);
