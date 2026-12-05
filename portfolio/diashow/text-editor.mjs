import { MAX_TEXT_SLIDES, MAX_TITLE, MAX_BODY, normalizeTextSlides, textSlideContent } from './text-model.mjs';
import { createTextView } from './text-view.mjs';

const STORAGE = 'noe.diashow.texts.v1';
export function createTextEditor(onChange) {
  const $ = id => document.getElementById(id);
  let slides = [], selected = 0, removed = null, storageFailed = false;
  try { slides = normalizeTextSlides(JSON.parse(localStorage.getItem(STORAGE) || '[]')); } catch {}
  const view = createTextView($('text-preview-content'));
  let images = [], fit = 'cover';
  function persist() {
    try { localStorage.setItem(STORAGE, JSON.stringify(slides)); storageFailed = false; }
    catch { storageFailed = true; }
    $('text-storage-error').hidden = !storageFailed;
  }
  function preview() {
    const slide = slides[selected], data = slide ? textSlideContent(slide) : { kind: 'empty' };
    const image = data.kind === 'image' && images[data.index];
    $('text-preview-content').hidden = data.kind !== 'text';
    $('text-preview-image').hidden = !image;
    $('text-preview-image').style.objectFit = fit;
    if (image) { $('text-preview-image').src = image.src; $('text-preview-image').alt = image.alt || image.name; }
    else { $('text-preview-image').removeAttribute('src'); $('text-preview-image').alt = ''; }
    $('text-reference-error').hidden = data.kind !== 'image' || !!image;
    if (data.kind === 'image' && !image) $('text-reference-error').textContent = `Bild ${data.number} ist nicht verfügbar. Verwende eine Bildnummer von 1 bis ${images.length}. Diese Folie wird übersprungen.`;
    if (data.kind === 'text') view.show(slide);
    $('launch-texts').disabled = !(data.kind === 'text' || data.kind === 'image' && !!image);
  }
  function renderList() {
    const list = $('text-slide-list'); list.replaceChildren();
    slides.forEach((slide, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'text-slide-tab';
      button.setAttribute('aria-label', `Textfolie ${index + 1}: ${slide.title || slide.body.slice(0, 60) || 'Leer'}`);
      button.setAttribute('aria-pressed', String(index === selected));
      const number = document.createElement('span'); number.className = 'text-tab-number'; number.textContent = String(index + 1).padStart(2, '0');
      const label = document.createElement('span'); label.className = 'text-tab-label'; label.textContent = slide.title || slide.body || 'Neue Folie';
      button.append(number, label); button.addEventListener('click', () => { selected = index; render(); }); list.append(button);
    });
  }
  function render() {
    selected = Math.max(0, Math.min(selected, slides.length - 1)); renderList();
    $('text-editor-fields').hidden = !slides.length; $('text-empty').hidden = !!slides.length;
    $('text-collection').hidden = !slides.length; $('add-text-slide').disabled = slides.length >= MAX_TEXT_SLIDES;
    $('undo-text-delete').hidden = !removed;
    $('text-earlier').disabled = selected <= 0; $('text-later').disabled = selected >= slides.length - 1;
    $('text-title').value = slides[selected]?.title || ''; $('text-body').value = slides[selected]?.body || '';
    $('text-editor-position').textContent = `Folie ${selected + 1} von ${slides.length}`;
    preview(); onChange?.(slides, slides[selected]);
  }
  function changed() { persist(); preview(); renderList(); onChange?.(slides, slides[selected]); }
  $('text-title').maxLength = MAX_TITLE; $('text-body').maxLength = MAX_BODY;
  for (const [id, field] of [['text-title', 'title'], ['text-body', 'body']]) $(id).addEventListener('input', () => {
    if (!slides[selected]) return; slides[selected][field] = $(id).value; changed();
  });
  $('text-body').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    event.preventDefault(); const input = event.currentTarget;
    if (input.value.length - (input.selectionEnd - input.selectionStart) + 2 > MAX_BODY) return;
    input.setRangeText('\n\n', input.selectionStart, input.selectionEnd, 'end');
    slides[selected].body = input.value; changed();
  });
  $('add-text-slide').addEventListener('click', () => {
    if (slides.length >= MAX_TEXT_SLIDES) return;
    slides.push({ id: crypto.randomUUID(), title: '', body: '' }); selected = slides.length - 1; persist(); render(); $('text-title').focus();
  });
  $('delete-text-slide').addEventListener('click', () => {
    if (!slides.length) return;
    removed = { slide: slides[selected], index: selected }; slides.splice(selected, 1); persist(); render(); $('add-text-slide').focus({ preventScroll: true });
  });
  $('undo-text-delete').addEventListener('click', () => {
    if (!removed || slides.length >= MAX_TEXT_SLIDES) return;
    selected = Math.min(removed.index, slides.length); slides.splice(selected, 0, removed.slide); removed = null; persist(); render(); $('text-title').focus();
  });
  for (const [id, amount] of [['text-earlier', -1], ['text-later', 1]]) $(id).addEventListener('click', () => {
    const target = selected + amount; if (target < 0 || target >= slides.length) return;
    const [slide] = slides.splice(selected, 1); slides.splice(target, 0, slide); selected = target; persist(); render(); $(id).focus();
  });
  $('open-text-help').addEventListener('click', () => $('text-help-dialog').showModal());
  $('close-text-help').addEventListener('click', () => $('text-help-dialog').close());
  function open() {
    render();
    if (!$('text-editor-dialog').open) $('text-editor-dialog').showModal();
    (slides.length ? $('text-title') : $('add-text-slide')).focus({ preventScroll: true });
  }
  function close() { if ($('text-editor-dialog').open) $('text-editor-dialog').close(); }
  $('open-text-editor').addEventListener('click', open);
  $('close-text-editor').addEventListener('click', close);
  $('finish-text-editor').addEventListener('click', close);
  $('text-editor-dialog').addEventListener('close', () => {
    if (!$('presentation-dialog').open) $('open-text-editor').focus({ preventScroll: true });
  });
  // Delay initial notification until the caller has received this editor handle.
  queueMicrotask(render);
  return { open, close, get isOpen() { return $('text-editor-dialog').open; }, get slides() { return slides; }, get selectedSlide() { return slides[selected]; }, setImages(value, imageFit) { images = value; fit = imageFit; preview(); }, setSelected(slide) { const index = slides.indexOf(slide); if (index >= 0) { selected = index; render(); } } };
}
