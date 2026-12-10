import { MAX_TEXT_SLIDES, MAX_TITLE, MAX_BODY, normalizeTextSlides, textSlideContent, resolveTextSlideImage, pinTextSlideImages, validImageId, playableTextSlides } from './text-model.mjs';
import { createTextView } from './text-view.mjs';
import { EditHistory } from './history.mjs';
import { readRecord, writeRecord, subscribeRecords } from './storage.mjs';

const LEGACY = 'noe.diashow.texts.v1', DRAFT = 'noe.diashow.text-draft.v2';
export function createTextEditor(onChange, { imagePosition = () => '50% 50%' } = {}) {
  const $ = id => document.getElementById(id);
  let slides = [], selected = 0, images = [], fit = 'cover', collectionId = '', revision = 0;
  let history = new EditHistory({ slides, selected }), saving = false, saveTask, dirty = false, blocked = false, timer, restoredDraft = false, ready = false;
  const view = createTextView($('text-preview-content'), result => { $('text-readability-warning').hidden = result.relativeSize >= 24; });
  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    if (tag === 'button') node.type = 'button';
    return node;
  }
  const chooseImage = element('button', 'secondary-button', 'Bild auswählen');
  chooseImage.id = 'choose-text-image';
  chooseImage.setAttribute('aria-haspopup', 'dialog');
  $('text-title').closest('.text-inputs').append(chooseImage);
  const imagePicker = element('dialog', 'image-picker');
  imagePicker.id = 'text-image-picker';
  imagePicker.setAttribute('aria-labelledby', 'text-image-picker-title');
  imagePicker.setAttribute('aria-describedby', 'text-image-picker-note');
  const pickerHeading = element('div', 'picker-heading');
  const pickerTitle = element('h2', '', 'Bild für diese Folie auswählen');
  pickerTitle.id = 'text-image-picker-title';
  const cancelImage = element('button', 'text-button', 'Abbrechen');
  pickerHeading.append(pickerTitle, cancelImage);
  const pickerNote = element('p', 'picker-help');
  pickerNote.id = 'text-image-picker-note';
  const imageGrid = element('div', 'picker-grid');
  imageGrid.id = 'text-image-grid';
  imageGrid.setAttribute('role', 'group');
  imageGrid.setAttribute('aria-label', 'Bildminiaturen. Mit den Pfeiltasten zwischen Bildern wechseln und mit Enter auswählen.');
  const imageActions = element('div', 'text-editor-footer');
  const applyImage = element('button', 'secondary-button', 'Bild verwenden');
  applyImage.id = 'apply-text-image';
  imageActions.append(applyImage);
  imagePicker.append(pickerHeading, pickerNote, imageGrid, imageActions);
  document.body.append(imagePicker);
  let imageChoice = null, chosenCollection = null, chosenSlide = null;
  function selectPickerImage(button) {
    for (const previous of imageGrid.querySelectorAll('[aria-pressed=true]')) previous.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    imageChoice = button.dataset.imageId;
    applyImage.disabled = false;
  }
  chooseImage.addEventListener('click', () => {
    const slide = slides[selected];
    if (!slide || !images.length) return;
    const kind = textSlideContent(slide).kind, current = resolveTextSlideImage(slide, images, collectionId);
    chosenCollection = collectionId; chosenSlide = slide; imageChoice = null;
    pickerNote.textContent = kind === 'text'
      ? 'Wählst du ein Bild und bestätigst die Auswahl, ersetzt das Bild Titel und Text dieser Folie. Du kannst das rückgängig machen.'
      : 'Wähle das Bild, das auf dieser Folie erscheinen soll, und bestätige die Auswahl.';
    applyImage.textContent = kind === 'text' ? 'Text durch Bild ersetzen' : 'Bild verwenden';
    applyImage.disabled = true;
    const buttons = images.map((image, index) => {
      const name = image.name || image.alt;
      const button = element('button', 'picker-image');
      const thumb = element('img'), label = element('span', '', `Bild ${index + 1}`);
      thumb.src = image.thumb || image.src; thumb.alt = ''; thumb.loading = 'lazy'; thumb.decoding = 'async';
      button.dataset.imageId = image.id;
      button.setAttribute('aria-label', name ? `Bild ${index + 1}: ${name}` : label.textContent);
      button.setAttribute('aria-pressed', 'false');
      button.tabIndex = index === Math.max(0, current) ? 0 : -1;
      button.append(thumb, label);
      return button;
    });
    imageGrid.replaceChildren(...buttons);
    if (current >= 0) selectPickerImage(buttons[current]);
    imagePicker.showModal();
    buttons[Math.max(0, current)].focus();
  });
  imageGrid.addEventListener('focusin', event => {
    const button = event.target.closest('.picker-image');
    if (!button) return;
    const previous = imageGrid.querySelector('[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    button.tabIndex = 0;
  });
  imageGrid.addEventListener('click', event => {
    const button = event.target.closest('.picker-image');
    if (button) { button.focus(); selectPickerImage(button); }
  });
  imageGrid.addEventListener('keydown', event => {
    const directions = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (event.altKey || event.ctrlKey || event.metaKey || !directions.includes(event.key)) return;
    const buttons = [...imageGrid.children], index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    const cols = getComputedStyle(imageGrid).gridTemplateColumns.split(' ').length;
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - cols, ArrowDown: index + cols, Home: 0, End: buttons.length - 1 }[event.key];
    event.preventDefault();
    buttons[Math.max(0, Math.min(target, buttons.length - 1))]?.focus();
  });
  applyImage.addEventListener('click', () => {
    const index = images.findIndex(image => image.id === imageChoice);
    const slide = slides[selected];
    if (!slide || slide !== chosenSlide || collectionId !== chosenCollection || index < 0) return;
    slide.title = `Bild ${index + 1}`; slide.body = '';
    bindReference(slide);
    imagePicker.close(); changed(); render();
  });
  cancelImage.addEventListener('click', () => imagePicker.close());
  imagePicker.addEventListener('close', () => {
    imageGrid.replaceChildren(); imageChoice = chosenCollection = chosenSlide = null;
    if (!chooseImage.disabled && $('text-editor-dialog').open) chooseImage.focus({ preventScroll: true });
  });

  function snapshot() { return { slides, selected }; }
  function status(message, error = false) { $('text-save-state').textContent = message; $('text-save-state').classList.toggle('is-error', error); }
  function backup() { try { sessionStorage.setItem(DRAFT, JSON.stringify(slides)); } catch {} }
  async function flush() {
    clearTimeout(timer);
    if (!ready || saving || !dirty || blocked) return;
    saving = true; dirty = false; const savingSlides = structuredClone(slides);
    try {
      const result = await (saveTask = writeRecord('texts', savingSlides, revision)); revision = result.revision;
      if (!dirty) { status('In diesem Browser gespeichert'); if (!restoredDraft) { try { sessionStorage.removeItem(DRAFT); } catch {} } }
    } catch (error) {
      blocked = true; dirty = true; backup(); $('text-conflict').hidden = false;
      $('text-conflict-message').textContent = error.name === 'RevisionConflict' ? 'Ein anderer Tab hat einen neueren Stand gespeichert. Dein Entwurf bleibt in diesem Tab gesichert.' : 'Speichern ist gerade nicht möglich. Dein Entwurf bleibt in diesem Tab. Lade zur Sicherheit eine Kopie herunter.';
      status('Entwurf noch nicht gemeinsam gespeichert', true);
    } finally { saving = false; if (dirty && !blocked) timer = setTimeout(flush, 150); }
  }
  function queueSave() {
    dirty = true; backup(); $('text-storage-error').hidden = true;
    status(blocked ? 'Dein Entwurf ist separat gesichert' : 'Wird gespeichert …', blocked);
    clearTimeout(timer); timer = setTimeout(flush, 150);
  }
  function changed(group = null) {
    history.push(snapshot(), { group }); queueSave();
    preview(); renderList(); historyButtons(); onChange?.(slides, slides[selected]);
  }
  function pinImageReferences() {
    // Migrate past snapshots too, so undo cannot restore a position from the old order.
    for (const entry of history.items) pinTextSlideImages(entry.slides, images, collectionId);
    if (pinTextSlideImages(slides, images, collectionId)) { queueSave(); void flush(); }
  }
  function referenceState(slide) {
    const data = slide ? textSlideContent(slide) : { kind: 'empty' };
    const index = slide ? resolveTextSlideImage(slide, images, collectionId) : -1;
    const canOfferCandidate = data.kind === 'image' && (slide.collectionId !== collectionId || !validImageId(slide.imageId));
    const candidate = images[index] ?? (canOfferCandidate ? images[data.index] : null);
    return { data, candidate, valid: index !== -1 };
  }
  function preview() {
    const slide = slides[selected], { data, candidate, valid } = referenceState(slide);
    $('text-readability-warning').hidden = true;
    $('text-preview-content').hidden = data.kind !== 'text';
    $('text-preview-image').hidden = !candidate;
    $('text-preview-image').style.objectFit = fit;
    $('text-preview-image').style.objectPosition = candidate ? imagePosition(candidate) : '';
    chooseImage.disabled = !ready || !slide || !images.length;
    if (candidate) { $('text-preview-image').src = candidate.src; $('text-preview-image').alt = candidate.alt || candidate.name; }
    else { $('text-preview-image').removeAttribute('src'); $('text-preview-image').alt = ''; }
    $('text-reference-check').hidden = !(candidate && !valid);
    $('confirm-image-reference').hidden = !(candidate && !valid);
    $('text-reference-error').hidden = data.kind !== 'image' || valid;
    if (data.kind === 'image' && !valid) $('text-reference-error').textContent = candidate ? 'Dieser Bildverweis gehört zu einer anderen oder noch nicht bestätigten Bildsammlung. Prüfe die Vorschau und bestätige das richtige Bild.' : images.length ? `Das verknüpfte Bild ist nicht verfügbar. Wähle eine andere Nummer von 1 bis ${images.length}.` : 'In dieser Diashow sind keine Bilder verfügbar.';
    if (data.kind === 'text' && $('text-editor-dialog').open) view.show(slide);
    $('launch-texts').disabled = !ready || !(data.kind === 'text' || valid);
  }
  function renderList() {
    const list = $('text-slide-list'); list.replaceChildren(); let empty = 0, invalid = 0;
    slides.forEach((slide, index) => {
      const { data, valid } = referenceState(slide); const issue = data.kind === 'empty' ? 'Leer' : data.kind === 'image' && !valid ? 'Prüfen' : '';
      if (issue === 'Leer') empty++; if (issue === 'Prüfen') invalid++;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'text-slide-tab';
      button.setAttribute('aria-label', `Textfolie ${index + 1}: ${slide.title || slide.body.slice(0, 60) || 'Leer'}${issue ? `, ${issue}` : ''}`); button.setAttribute('aria-pressed', String(index === selected));
      const number = document.createElement('span'); number.className = 'text-tab-number'; number.textContent = `Folie ${index + 1}${issue ? ` · ${issue}` : ''}`;
      const label = document.createElement('span'); label.className = 'text-tab-label'; label.textContent = slide.title || slide.body || 'Neue Folie';
      button.append(number, label); button.addEventListener('click', () => { selected = index; render(); }); list.append(button);
    });
    const count = playableTextSlides(slides, images, collectionId).length;
    $('text-ready-summary').textContent = `${count} von ${slides.length} Folien bereit${empty ? ` · ${empty} leer` : ''}${invalid ? ` · ${invalid} Bildverweise prüfen` : ''}`;
  }
  function historyButtons() { $('undo-text-delete').disabled = !history.canUndo; $('redo-text-edit').disabled = !history.canRedo; }
  function render() {
    selected = Math.max(0, Math.min(selected, slides.length - 1)); renderList();
    $('text-editor-fields').hidden = !slides.length; $('text-empty').hidden = !!slides.length; $('text-collection').hidden = !slides.length;
    $('add-text-slide').disabled = !ready || slides.length >= MAX_TEXT_SLIDES;
    $('text-earlier').disabled = selected <= 0; $('text-later').disabled = selected >= slides.length - 1;
    $('text-title').value = slides[selected]?.title || ''; $('text-body').value = slides[selected]?.body || '';
    $('text-editor-position').textContent = `Folie ${selected + 1} von ${slides.length}`;
    historyButtons(); preview(); onChange?.(slides, slides[selected]);
  }
  function bindReference(slide, previous) {
    const data = textSlideContent(slide);
    if (data.kind === 'image' && previous?.kind === 'image' && previous.index === data.index) return;
    slide.collectionId = data.kind === 'image' ? collectionId : null;
    const imageId = data.kind === 'image' ? images[data.index]?.id : undefined;
    if (validImageId(imageId)) slide.imageId = imageId;
    else delete slide.imageId;
  }
  function updateField(field, value) {
    const slide = slides[selected], previous = textSlideContent(slide);
    slide[field] = value; bindReference(slide, previous);
  }
  $('text-title').maxLength = MAX_TITLE; $('text-body').maxLength = MAX_BODY;
  for (const [id, field] of [['text-title', 'title'], ['text-body', 'body']]) $(id).addEventListener('input', () => {
    if (!slides[selected]) return; updateField(field, $(id).value); changed(`${slides[selected].id}:${field}`);
  });
  $('text-body').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    event.preventDefault(); const input = event.currentTarget;
    if (input.value.length - (input.selectionEnd - input.selectionStart) + 2 > MAX_BODY) return;
    input.setRangeText('\n\n', input.selectionStart, input.selectionEnd, 'end'); updateField('body', input.value); changed();
  });
  $('add-text-slide').addEventListener('click', () => {
    if (!ready || slides.length >= MAX_TEXT_SLIDES) return;
    slides.push({ id: crypto.randomUUID(), title: '', body: '', collectionId: null }); selected = slides.length - 1; changed(); render(); $('text-title').focus();
  });
  $('delete-text-slide').addEventListener('click', () => { if (slides.length) { slides.splice(selected, 1); changed(); render(); $('add-text-slide').focus({ preventScroll: true }); } });
  function undo(redo = false) {
    if (!(redo ? history.canRedo : history.canUndo)) return;
    const previous = redo ? history.redo() : history.undo(); slides = previous.slides; selected = previous.selected;
    dirty = true; backup(); render(); status('Wird gespeichert …'); clearTimeout(timer); timer = setTimeout(flush, 150);
  }
  $('undo-text-delete').addEventListener('click', () => undo()); $('redo-text-edit').addEventListener('click', () => undo(true));
  $('text-editor-dialog').addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y') { event.preventDefault(); undo(event.shiftKey || event.key.toLowerCase() === 'y'); }
  });
  for (const [id, amount] of [['text-earlier', -1], ['text-later', 1]]) $(id).addEventListener('click', () => {
    const target = selected + amount; if (target < 0 || target >= slides.length) return;
    const [slide] = slides.splice(selected, 1); slides.splice(target, 0, slide); selected = target; changed(); render(); $(id).focus();
  });
  $('confirm-image-reference').addEventListener('click', () => { if (slides[selected] && referenceState(slides[selected]).candidate) { bindReference(slides[selected]); changed(); render(); } });
  $('reload-text-slides').addEventListener('click', async () => {
    try { const saved = await readRecord('texts'); slides = normalizeTextSlides(saved?.data || []); revision = saved?.revision || 0; blocked = dirty = false; $('text-conflict').hidden = true; restoredDraft = false; history = new EditHistory(snapshot()); status('Gespeicherten Stand geladen. Dein vorheriger Entwurf bleibt separat gesichert.'); render(); $('restore-text-draft').hidden = false; } catch { status('Der gespeicherte Stand konnte nicht geladen werden.', true); }
  });
  $('restore-text-draft').addEventListener('click', () => {
    try { const draft = normalizeTextSlides(JSON.parse(sessionStorage.getItem(DRAFT) || '[]')); if (draft.length) { slides = draft; selected = 0; restoredDraft = true; blocked = true; dirty = true; history = new EditHistory(snapshot()); $('text-conflict').hidden = false; $('text-conflict-message').textContent = 'Dein gesicherter Entwurf ist geöffnet. Du kannst ihn herunterladen oder wieder den gemeinsam gespeicherten Stand laden.'; render(); } } catch {}
  });
  $('open-text-help').addEventListener('click', () => $('text-help-dialog').showModal()); $('close-text-help').addEventListener('click', () => $('text-help-dialog').close());
  function open() { if (!$('text-editor-dialog').open) $('text-editor-dialog').showModal(); render(); (slides.length ? $('text-title') : $('add-text-slide')).focus({ preventScroll: true }); }
  function close() { flush(); if ($('text-editor-dialog').open) $('text-editor-dialog').close(); }
  $('open-text-editor').addEventListener('click', open); $('close-text-editor').addEventListener('click', close); $('finish-text-editor').addEventListener('click', close);
  $('text-editor-dialog').addEventListener('close', () => { if (!$('presentation-dialog').open) $('open-text-editor').focus({ preventScroll: true }); });
  window.addEventListener('beforeunload', event => { if (dirty || saving) { backup(); event.preventDefault(); event.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  subscribeRecords(async key => {
    if (key !== 'texts' || !ready || saving) return;
    try { const saved = await readRecord('texts'); if (!saved || saved.revision === revision) return; if (dirty || blocked) { blocked = true; backup(); $('text-conflict').hidden = false; $('text-conflict-message').textContent = 'Ein anderer Tab hat einen neueren Stand gespeichert. Dein Entwurf ist separat gesichert.'; status('Bitte Fassungen prüfen', true); } else { slides = normalizeTextSlides(saved.data); revision = saved.revision; history = new EditHistory(snapshot()); render(); status('Änderungen aus anderem Tab übernommen'); } } catch {}
  });
  const initialized = (async () => {
    try {
      let saved = await readRecord('texts');
      if (!saved) { let legacy = []; try { legacy = normalizeTextSlides(JSON.parse(localStorage.getItem(LEGACY) || '[]')); } catch {} try { saved = await writeRecord('texts', legacy, 0); } catch (error) { if (error.current) saved = error.current; else throw error; } }
      slides = normalizeTextSlides(saved.data); revision = saved.revision; status('In diesem Browser gespeichert');
    } catch { try { slides = normalizeTextSlides(JSON.parse(localStorage.getItem(LEGACY) || '[]')); } catch {} blocked = true; $('text-conflict').hidden = false; $('text-conflict-message').textContent = 'Der Browserspeicher ist nicht verfügbar. Lade eine Kopie deiner Textfolien herunter.'; status('Nur in diesem Tab verfügbar', true); }
    try { const draft = normalizeTextSlides(JSON.parse(sessionStorage.getItem(DRAFT) || '[]')); if (draft.length) { $('restore-text-draft').hidden = false; } } catch {}
    ready = true; history = new EditHistory(snapshot()); render();
  })();
  return {
    open, close, flush, pinImageReferences, get isReady() { return ready; }, get slides() { return slides; }, get selectedSlide() { return slides[selected]; }, get isOpen() { return $('text-editor-dialog').open; },
    async prepareReplacement() { await initialized; clearTimeout(timer); if (saving) await saveTask.catch(() => {}); if (dirty && !blocked) await flush(); return revision; },
    replace(value, selectedId, savedRevision) {
      backup(); clearTimeout(timer); slides = structuredClone(value); selected = Math.max(0, slides.findIndex(slide => slide.id === selectedId)); revision = savedRevision;
      blocked = dirty = restoredDraft = false; $('text-conflict').hidden = true; $('restore-text-draft').hidden = false;
      history = new EditHistory(snapshot()); status('In diesem Browser gespeichert'); render();
    },
    setImages(value, imageFit, id) { images = value; fit = imageFit; collectionId = id; if ($('text-editor-dialog').open) { preview(); renderList(); } },
    setSelected(slide) { const index = slides.indexOf(slide); if (index >= 0) { selected = index; render(); } }
  };
}
