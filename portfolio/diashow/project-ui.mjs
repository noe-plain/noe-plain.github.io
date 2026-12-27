import { inspectImageHeader } from '../shared/image-header.mjs';
import { MAX_PIXELS } from './model.mjs?v=20261227-deadline';
function job(action, payload, signal, onProgress) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Abgebrochen', 'AbortError')); return; }
    const worker = new Worker(new URL('./project-worker.mjs?v=20261227-image-header', import.meta.url), { type: 'module' });
    const finish = (error, value) => { worker.terminate(); signal.removeEventListener('abort', abort); error ? reject(error) : resolve(value); };
    const abort = () => finish(new DOMException('Abgebrochen', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => { if (event.data.progress) onProgress(event.data.progress); else if (event.data.error) finish(Error(event.data.error)); else finish(null, event.data.result); };
    worker.onerror = () => finish(Error('Die ZIP-Verarbeitung konnte nicht gestartet werden. Bitte die Seite neu laden und erneut versuchen.'));
    worker.postMessage({ action, payload });
  });
}

// Decode only to validate and make a thumbnail. The archive's full image bytes stay untouched.
async function thumbnail(image, signal) {
  await inspectImageHeader(image.file,{maxPixels:MAX_PIXELS,maxEdge:3840});
  signal.throwIfAborted();
  const url = URL.createObjectURL(image.file), img = new Image(); let timer,canvas;
  try {
    img.src = url;
    await Promise.race([img.decode(), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Ein Bild konnte nicht rechtzeitig geöffnet werden.')), 15000); })]);
    signal.throwIfAborted();
    if (img.naturalWidth !== image.width || img.naturalHeight !== image.height || img.naturalWidth > 3840 || img.naturalHeight > 3840) throw Error('Die Bildabmessungen in der ZIP stimmen nicht. Deine aktuelle Diashow bleibt erhalten.');
    canvas = document.createElement('canvas'); const scale = Math.min(1, 480 / img.naturalWidth, 270 / img.naturalHeight);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .8));
    if (!result) throw Error('Ein Vorschaubild konnte nicht erstellt werden.'); return result;
  } finally { clearTimeout(timer); if(canvas)canvas.width=canvas.height=1; img.removeAttribute('src'); URL.revokeObjectURL(url); }
}

export function createProjectUI({ snapshot, apply, busyChanged, saved, editor }) {
  const $ = id => document.getElementById(id), dialog = $('project-dialog');
  let controller, candidate, mode, origin, resultURL, returnToEditor = false;
  function progress({ percent, message }) { if (percent === null) $('project-progress').removeAttribute('value'); else $('project-progress').value = percent; $('project-progress').setAttribute('aria-valuetext', percent === null ? message : `${percent} Prozent`); $('project-status').textContent = message; }
  function error(error, retry = false) { $('project-status').textContent = ''; $('project-error').textContent = error.message || 'Die Datei konnte nicht verarbeitet werden.'; $('project-error').hidden = false; $('project-progress').hidden = true; $('project-confirm').hidden = !retry; $('project-cancel').textContent = retry ? 'Abbrechen' : 'Schliessen'; }
  function setup(action, button) {
    if (editor.isOpen) { returnToEditor = true; editor.close(); }
    origin = button; mode = action; candidate = null; controller = new AbortController();
    $('project-title').textContent = action === 'save' ? 'Diashow speichern' : 'Diashow öffnen';
    $('project-error').hidden = $('project-progress').hidden = $('project-summary').hidden = $('project-download').hidden = true;
    $('project-name-field').hidden = action !== 'save'; $('project-save-note').hidden = action !== 'save';
    $('project-name').disabled = action !== 'save';
    $('project-confirm').hidden = action !== 'save'; $('project-confirm').disabled = false;
    $('project-confirm').textContent = action === 'save' ? 'ZIP speichern' : 'Diashow übernehmen'; $('project-cancel').textContent = 'Abbrechen'; $('project-status').textContent = '';
    busyChanged(true); dialog.showModal();
    (action === 'save' ? $('project-name') : $('project-cancel')).focus({ preventScroll: true });
  }
  function close() { controller?.abort(); candidate = null; dialog.close(); busyChanged(false); origin?.focus({ preventScroll: true }); }
  $('project-cancel').addEventListener('click', close); dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => { controller?.abort(); candidate = null; busyChanged(false); if (returnToEditor) { returnToEditor = false; editor.open(); } });
  $('project-save').addEventListener('click', () => {
    if (dialog.open) return;
    setup('save', $('project-save')); $('project-name').value = snapshot().name;
    $('project-name').select();
  });
  $('project-open').addEventListener('click', () => $('project-file').click());
  function saveFromEditor() { if (!$('project-save').disabled) $('project-save').click(); }
  $('export-text-slides').addEventListener('click', saveFromEditor);
  $('export-conflict').addEventListener('click', saveFromEditor);
  $('import-text-slides').addEventListener('click', () => { if (!$('project-open').disabled) $('project-file').click(); });
  $('project-file').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file || dialog.open) return;
    setup('open', $('project-open')); $('project-progress').hidden = false;
    const signal = controller.signal;
    try {
      candidate = await job('open', file, signal, progress);
      const thumbs = new Map();
      for (const [index, image] of candidate.images.entries()) {
        signal.throwIfAborted(); progress({ percent: Math.round(80 + index / candidate.images.length * 20), message: `Vorschau ${index + 1} von ${candidate.images.length} wird vorbereitet …` });
        if (!thumbs.has(image.path)) thumbs.set(image.path, await thumbnail(image, signal));
        image.thumbnail = thumbs.get(image.path);
      }
      signal.throwIfAborted(); progress({ percent: 100, message: 'Vollständig geprüft. Bereit zum Öffnen.' });
      const s = candidate.settings;
      $('project-summary-name').textContent = candidate.name;
      $('project-summary-images').textContent = String(candidate.images.length); $('project-summary-texts').textContent = String(candidate.slides.length);
      $('project-summary-settings').textContent = `${s.seconds} Sekunden · ${s.fit === 'cover' ? 'Füllen' : 'Einpassen'} · ${s.scheduled ? `Startzeit ${s.startTime}` : 'Ohne Startzeit'}`;
      $('project-summary').hidden = false; $('project-confirm').hidden = false; $('project-progress').hidden = true;
      $('project-confirm').focus({ preventScroll: true });
    } catch (reason) { if (!signal.aborted) error(reason); }
  });
  $('project-form').addEventListener('submit', async event => {
    event.preventDefault(); if ($('project-confirm').disabled) return;
    const signal = controller.signal; $('project-confirm').disabled = true; $('project-error').hidden = true;
    try {
      if (mode === 'save') {
        const name = $('project-name').value.trim();
        if (!name || /[\x00-\x1f]/.test(name)) { $('project-name').focus(); throw Error('Bitte einen Namen für die Diashow eingeben.'); }
        const data = snapshot(); data.name = name;
        $('project-progress').hidden = false; $('project-name-field').hidden = true; $('project-save-note').hidden = true;
        const blob = await job('save', data, signal, progress); signal.throwIfAborted();
        if (resultURL) URL.revokeObjectURL(resultURL); resultURL = URL.createObjectURL(blob);
        const link = $('project-download'); link.href = resultURL;
        link.download = (name.replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+|\.+$/g, '') || 'Diashow') + '.zip';
        link.hidden = false; link.click(); saved(name);
        $('project-status').textContent = 'Der ZIP-Download wurde gestartet. Falls nötig, kannst du ihn hier erneut auslösen.';
        $('project-progress').hidden = true; $('project-confirm').hidden = true; $('project-cancel').textContent = 'Fertig';
      } else {
        $('project-progress').hidden = false; progress({ percent: null, message: 'Diashow wird übernommen …' });
        await apply(candidate, signal); signal.throwIfAborted(); close();
      }
    } catch (reason) {
      if (!signal.aborted) {
        if (mode === 'save') { $('project-name-field').hidden = false; $('project-save-note').hidden = false; }
        error(reason, mode === 'save');
      }
    } finally { if (!signal.aborted) $('project-confirm').disabled = false; }
  });
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 's' && (event.metaKey || event.ctrlKey) && !event.altKey && !$('presentation-dialog').open) {
      event.preventDefault();
      if (!dialog.open && !$('project-save').disabled) {
        if (editor.isOpen || !document.querySelector('dialog[open]')) $('project-save').click();
      }
    }
  });
}
