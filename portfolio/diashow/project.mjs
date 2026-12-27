import { ZipWriter, openZip, MAX_ARCHIVE_BYTES, MAX_ENTRY_BYTES, MAX_MANIFEST_BYTES, validPath } from './zip.mjs?v=20261227-store-photos';
import { MAX_IMAGES, durationValue, validScheduledAt } from './model.mjs?v=20261227-deadline';
import { validSections } from './sections.mjs';
import { MAX_TEXT_SLIDES, MAX_TITLE, MAX_BODY, validImageId } from './text-model.mjs';

const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const invalid = () => Error('Die Datei enthält keine vollständige, unterstützte Diashow. Deine aktuelle Diashow bleibt erhalten.');
const shortString = (value, max = 100) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\x00-\x1f]/.test(value);
export async function sha256(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join(''); }
export function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) return { mime: 'image/png', ext: 'png' };
  const ascii = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, Math.min(64, bytes.length)))) return { mime: 'image/avif', ext: 'avif' };
  throw Error('Ein Bild in der ZIP hat ein ungültiges oder nicht unterstütztes Dateiformat.');
}
export function validateProject(data) {
  if (!data || data.format !== 'noe-diashow-project' || data.version !== 1) throw invalid();
  const { images, slides, settings, collection } = data;
  if (!shortString(data.name) || !collection || !shortString(collection.id) || !['irland', 'custom'].includes(collection.kind) || !Array.isArray(images) || images.length > MAX_IMAGES || !Array.isArray(slides) || slides.length > MAX_TEXT_SLIDES || !images.length && !slides.length) throw invalid();
  const ids = new Set(), paths = new Map(); let total = 0;
  for (const image of images) {
    if (!image || !shortString(image.id) || ids.has(image.id) || !shortString(image.name, 1000) || typeof image.alt !== 'string' || image.alt.length > 2000 || !validPath(image.path) || !image.path.startsWith('bilder/') || !/^[a-f0-9]{64}$/.test(image.sha256) || !Number.isInteger(image.bytes) || image.bytes < 1 || image.bytes > MAX_ENTRY_BYTES || ![image.width, image.height].every(n => Number.isInteger(n) && n > 0 && n <= 3840)) throw invalid();
    if (image.sourceDigest !== undefined && !/^[a-f0-9]{64}$/.test(image.sourceDigest)) throw invalid();
    const previous = paths.get(image.path);
    if (previous && (previous.sha256 !== image.sha256 || previous.bytes !== image.bytes || previous.width !== image.width || previous.height !== image.height)) throw invalid();
    if (!previous) total += image.bytes;
    ids.add(image.id); paths.set(image.path, image);
  }
  if (total > MAX_ARCHIVE_BYTES) throw invalid();
  const slideIds = new Set();
  for (const slide of slides) {
    if (!slide || !shortString(slide.id) || slideIds.has(slide.id) || typeof slide.title !== 'string' || slide.title.length > MAX_TITLE || typeof slide.body !== 'string' || slide.body.length > MAX_BODY || (slide.collectionId !== null && !shortString(slide.collectionId)) || (slide.imageId !== undefined && !validImageId(slide.imageId))) throw invalid();
    slideIds.add(slide.id);
  }
  if (!settings || durationValue(settings.seconds) === null || !['cover', 'contain'].includes(settings.fit) || typeof settings.scheduled !== 'boolean' || typeof settings.startTime !== 'string' || settings.startTime !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.startTime) || settings.scheduled && !settings.startTime || images.length && (!ids.has(settings.startImageId) || !ids.has(settings.previewImageId)) || data.selectedSlideId !== null && !slideIds.has(data.selectedSlideId)) throw invalid();
  if (settings.scheduledAt !== undefined && settings.scheduledAt !== null && (!settings.scheduled || !validScheduledAt(settings.scheduledAt))) throw invalid();
  if (settings.sections !== undefined && !validSections(settings.sections)) throw invalid();
  if (settings.focusById !== undefined) {
    const focus = settings.focusById;
    if (!focus || typeof focus !== 'object' || Array.isArray(focus) ||
      Object.entries(focus).some(([id, point]) => !ids.has(id) || !point ||
        [point.x, point.y].some(n => !Number.isInteger(n) || n < 0 || n > 100))) throw invalid();
  }
  return data;
}
function imagePath(index, name, ext) {
  const stem = name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'Bild';
  return `bilder/${String(index + 1).padStart(3, '0')}-${stem}.${ext}`;
}

export async function saveProject(project, { onProgress = () => {}, resolveImage } = {}) {
  const writer = new ZipWriter(), images = [], deduplicated = new Map();
  for (const [index, image] of project.images.entries()) {
    onProgress({ percent: Math.round(index / Math.max(1, project.images.length) * 92), message: `Bild ${index + 1} von ${project.images.length} wird gepackt …` });
    const blob = image.file instanceof Blob ? image.file : await resolveImage(image);
    if (!(blob instanceof Blob) || blob.size > MAX_ENTRY_BYTES) throw Error('Ein Bild fehlt oder ist zu gross. Bitte die Diashow prüfen.');
    const bytes = new Uint8Array(await blob.arrayBuffer()), type = imageType(bytes), hash = await sha256(bytes);
    let path = deduplicated.get(hash);
    // Prepared photos are already compressed. STORE avoids a second expensive encode.
    if (!path) { path = imagePath(index, image.name, type.ext); writer.add(path, bytes, { compress: false }); deduplicated.set(hash, path); }
    images.push({ id: image.id, name: image.name, alt: image.alt || '', width: image.width, height: image.height, path, sha256: hash, bytes: bytes.length, ...(image.sourceDigest ? { sourceDigest: image.sourceDigest } : {}) });
  }
  const data = validateProject({ ...project, images, format: 'noe-diashow-project', version: 1 });
  const manifest = encoder.encode(JSON.stringify(data));
  if (manifest.length > MAX_MANIFEST_BYTES) throw invalid();
  onProgress({ percent: 96, message: 'Textfolien und Einstellungen werden gepackt …' }); writer.add('diashow.json', manifest);
  const blob = writer.finish(); onProgress({ percent: 100, message: 'ZIP ist bereit.' }); return blob;
}

export async function loadProject(file, { onProgress = () => {} } = {}) {
  onProgress({ percent: 0, message: 'ZIP wird geprüft …' });
  const zip = await openZip(file); let data;
  try { data = validateProject(JSON.parse(decoder.decode(await zip.read('diashow.json')))); } catch (error) { throw error instanceof SyntaxError ? invalid() : error; }
  const paths = new Set(data.images.map(image => image.path));
  if (zip.entries.size !== paths.size + 1 || [...zip.entries.keys()].some(path => path !== 'diashow.json' && !paths.has(path))) throw invalid();
  const assets = new Map(), images = [];
  for (const [index, image] of data.images.entries()) {
    onProgress({ percent: Math.round(5 + index / Math.max(1, data.images.length) * 75), message: `Bild ${index + 1} von ${data.images.length} wird geprüft …` });
    let blob = assets.get(image.path);
    if (!blob) {
      if (zip.entries.get(image.path)?.size !== image.bytes) throw invalid();
      const bytes = await zip.read(image.path);
      if (await sha256(bytes) !== image.sha256) throw Error('Ein Bild wurde verändert oder ist beschädigt. Die ZIP wird nicht übernommen.');
      const type = imageType(bytes);
      if (!image.path.endsWith(`.${type.ext}`)) throw invalid();
      blob = new Blob([bytes], { type: type.mime }); assets.set(image.path, blob);
    }
    images.push({ ...image, file: blob });
  }
  return { ...data, images };
}
