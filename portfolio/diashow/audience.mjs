import { createTextView } from './text-view.mjs';
import { MAX_BODY, MAX_TITLE, textSlideContent } from './text-model.mjs';

const output = document.getElementById('output');
const imageHost = document.getElementById('output-image');
const textHost = document.getElementById('output-text');
const fullscreen = document.getElementById('output-fullscreen');
const textView = createTextView(textHost);
const opener = window.opener;
const origin = window.location.origin;

let revision = 0;
let shownImage = null;
let shownText = null;
let pendingImage = null;

function tellOpener(type, detail = {}) {
  if (opener && !opener.closed) opener.postMessage({ type, ...detail }, origin);
}

function show(kind) {
  output.dataset.kind = kind;
  output.setAttribute('aria-label', kind === 'black' ? 'Diashow-Ausgabe – Schwarzbild' : 'Diashow-Ausgabe');
  imageHost.hidden = kind !== 'image';
  textHost.hidden = kind !== 'text';
  if (kind !== 'image' && shownImage) {
    imageHost.replaceChildren();
    shownImage = null;
  }
  if (kind !== 'text' && shownText) {
    textView.show({});
    shownText = null;
  }
}

function setImageDetails(image, payload) {
  const fit = payload.fit === 'contain' ? 'contain' : 'cover';
  const alt = typeof payload.alt === 'string' ? payload.alt : '';
  image.alt = alt;
  image.style.objectFit = fit;
  image.style.objectPosition = /^(?:100|[0-9]{1,2})% (?:100|[0-9]{1,2})%$/.test(payload.objectPosition || '') ? payload.objectPosition : '50% 50%';
}

function reportImageError(payload) {
  show('standby');
  tellOpener('mkw-diashow-output-error', { reason: 'image', positionKey: payload.positionKey });
}

function displayImage(payload, source, version) {
  if (shownImage?.src === source) {
    setImageDetails(shownImage, payload);
    return;
  }

  const image = new Image();
  pendingImage = { image, payload };
  setImageDetails(image, payload);
  image.draggable = false;
  image.decoding = 'async';
  image.src = source;
  image.decode().then(() => {
    if (version !== revision) return;
    pendingImage = null;
    shownImage = image;
    imageHost.replaceChildren(image);
    show('image');
  }).catch(() => {
    if (version !== revision) return;
    const latest = pendingImage.payload;
    pendingImage = null;
    reportImageError(latest);
  });
}

function imageSource(src) {
  if (typeof src !== 'string' || !src.trim()) return null;
  try {
    const url = new URL(src, document.baseURI);
    return url.origin === origin && ['http:', 'https:', 'blob:'].includes(url.protocol) && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

window.addEventListener('message', ({ origin: senderOrigin, source, data }) => {
  if (!opener || source !== opener || senderOrigin !== origin || data?.type !== 'mkw-diashow-output') return;
  const payload = data.payload;
  if (!payload || !['standby', 'black', 'image', 'text'].includes(payload.kind)) return;

  const src = payload.kind === 'image' ? imageSource(payload.src) : null;
  if (src && pendingImage?.image.src === src) {
    pendingImage.payload = payload;
    setImageDetails(pendingImage.image, payload);
    return;
  }

  const version = ++revision;
  pendingImage?.image.removeAttribute('src');
  pendingImage = null;
  if (payload.kind === 'image') {
    if (src) displayImage(payload, src, version);
    else reportImageError(payload);
  } else if (payload.kind === 'text') {
    const slide = {
      title: typeof payload.slide?.title === 'string' ? payload.slide.title.slice(0, MAX_TITLE) : '',
      body: typeof payload.slide?.body === 'string' ? payload.slide.body.slice(0, MAX_BODY) : ''
    };
    if (textSlideContent(slide).kind !== 'text') {
      show('standby');
      return;
    }
    if (shownText?.title === slide.title && shownText.body === slide.body) return;
    shownText = slide;
    show('text');
    textView.show(slide);
  } else {
    if (payload.kind === 'black') fullscreen.blur();
    show(payload.kind);
  }
});

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await output.requestFullscreen();
  } catch {
    tellOpener('mkw-diashow-output-error', { reason: 'fullscreen' });
  }
}

if (document.fullscreenEnabled) {
  fullscreen.hidden = false;
  fullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? 'Vollbild verlassen' : 'Vollbild öffnen';
    fullscreen.blur();
  });
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'f' || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    event.preventDefault();
    toggleFullscreen();
  });
}

tellOpener('mkw-diashow-output-ready');
