import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { saveProject, loadProject, validateProject } from './project.mjs';
import { resolveTextSlideImage } from './text-model.mjs';
import { ZipWriter, openZip, validPath, MAX_ARCHIVE_BYTES } from './zip.mjs';

const manifest = JSON.parse(fs.readFileSync(new URL('./images.json', import.meta.url)));
const original = new Uint8Array(fs.readFileSync(new URL('../../' + manifest.images[0].src, import.meta.url)));
const image = { ...manifest.images[0], id: 'image-a', file: new Blob([original], { type: 'image/webp' }) };
function snapshot() {
  return {
    name: 'Irland – Test', collection: { id: 'collection-a', kind: 'custom' }, images: [image, { ...image, id: 'image-b', name: 'Anderer Originalname.JPG' }],
    slides: [{ id: 'text-a', title: 'Titel &shy; Test', body: 'Weiche Zeile\nzweite Zeile\n\nAbsatz <b>bleibt Text</b>', collectionId: null }, { id: 'text-b', title: '', body: 'Bild 2', collectionId: 'collection-a' }, { id: 'text-c', title: '', body: '', collectionId: null }],
    selectedSlideId: 'text-b', settings: { seconds: 17, fit: 'contain', scheduled: true, startTime: '23:59', startImageId: 'image-b', previewImageId: 'image-a' }
  };
}

test('Full ZIP round trip preserves exact image bytes, Unicode filenames, text, empty slides, references and every setting', async () => {
  const input = snapshot(), progress = [];
  const zip = await saveProject(input, { onProgress: value => progress.push(value.percent) });
  const restored = await loadProject(zip);
  assert.deepEqual(restored.settings, input.settings); assert.deepEqual(restored.slides, input.slides);
  assert.equal(restored.name, input.name); assert.equal(restored.selectedSlideId, input.selectedSlideId);
  assert.equal(restored.images[1].name, input.images[1].name);
  for (const entry of restored.images) assert.deepEqual(new Uint8Array(await entry.file.arrayBuffer()), original);
  assert.equal((await openZip(zip)).entries.size, 2, 'identical binary images are stored only once');
  assert.equal(progress.at(-1), 100);
  const savedAgain = await loadProject(await saveProject(restored));
  assert.deepEqual(new Uint8Array(await savedAgain.images[0].file.arrayBuffer()), original, 'opening and saving never re-encodes the prepared image');
});

test('The chosen date and time is portable; legacy projects still open for confirmation', async () => {
  const input = snapshot();
  assert.equal((await loadProject(await saveProject(input))).settings.scheduledAt, undefined);
  input.settings.scheduledAt = Date.parse('2026-12-10T23:59:00+01:00');
  assert.equal((await loadProject(await saveProject(input))).settings.scheduledAt, input.settings.scheduledAt);
  input.settings.scheduledAt = '23:59';
  await assert.rejects(saveProject(input));
});

test('Text-only projects remain portable without any image or external image URLs', async () => {
  const input = snapshot(); input.images = []; input.settings.startImageId = input.settings.previewImageId = null;
  const restored = await loadProject(await saveProject(input));
  assert.equal(restored.images.length, 0); assert.deepEqual(restored.slides, input.slides);
});

test('ZIP chooses DEFLATE only when smaller; incompressible data uses STORE and both restore exactly', async () => {
  const writer = new ZipWriter(), random = crypto.getRandomValues(new Uint8Array(8192));
  writer.add('diashow.json', new TextEncoder().encode('a'.repeat(10000)));
  writer.add('bilder/001-random.webp', random);
  const zip = await openZip(writer.finish());
  assert.equal(zip.entries.get('diashow.json').method, 8); assert.equal(zip.entries.get('bilder/001-random.webp').method, 0);
  assert.deepEqual(await zip.read('bilder/001-random.webp'), random);
  assert.equal((await zip.read('diashow.json')).length, 10000);
});

test('Broken settings, duplicate identities, extreme text, unknown versions and broken image references are rejected', async () => {
  const good = await loadProject(await saveProject(snapshot()));
  for (const mutate of [
    data => data.version = 99, data => data.settings.seconds = 0, data => data.settings.startTime = '24:60',
    data => data.settings.previewImageId = 'missing', data => data.images[1].id = data.images[0].id,
    data => data.slides[0].body = 'x'.repeat(12001), data => data.slides[1].id = data.slides[0].id,
    data => data.images[0].width = 100000, data => data.images[1].width = data.images[0].width - 1, data => data.images[0].path = '../outside.jpg'
  ]) {
    const bad = structuredClone(good); mutate(bad); assert.throws(() => validateProject(bad));
  }
  // Missing / unconfirmed text image references are deliberately retained for the editor to review.
  good.slides[1].body = 'Bild 999'; assert.equal(validateProject(good), good);
});

test('Truncated ZIPs, changed binary data, traversal names and oversized archives fail safely', async () => {
  const zip = await saveProject(snapshot());
  await assert.rejects(openZip(zip.slice(0, -1)));
  const parsed = await openZip(zip), bytes = new Uint8Array(await zip.arrayBuffer());
  const entry = [...parsed.entries.values()].find(item => item.name.startsWith('bilder/'));
  bytes[entry.payload + Math.floor(entry.compressed / 2)] ^= 1;
  await assert.rejects(loadProject(new Blob([bytes])));
  for (const name of ['../x', '/diashow.json', 'bilder/../x.webp', 'bilder\\001-x.webp', 'bilder/001-x.svg']) assert.equal(validPath(name), false);
  assert.throws(() => new ZipWriter().add('../x', new Uint8Array([1])));
  class HugeBlob extends Blob { get size() { return MAX_ARCHIVE_BYTES + 1; } }
  await assert.rejects(openZip(new HugeBlob()));
});

test('A dishonest DEFLATE size cannot expand beyond its declared boundary', async () => {
  const writer = new ZipWriter(); writer.add('diashow.json', new TextEncoder().encode('a'.repeat(250000)));
  const bytes = new Uint8Array(await writer.finish().arrayBuffer()), data = new DataView(bytes.buffer);
  const start = data.getUint32(bytes.length - 22 + 16, true);
  data.setUint32(22, 1, true); data.setUint32(start + 24, 1, true);
  const zip = await openZip(new Blob([bytes]));
  await assert.rejects(zip.read('diashow.json'));
});

test('A missing image, modified SHA or an extra ZIP entry cannot silently yield a partial project', async () => {
  const good = await loadProject(await saveProject(snapshot()));
  for (const mode of ['missing', 'hash', 'extra']) {
    const writer = new ZipWriter(), data = structuredClone(good);
    data.images = data.images.map(({ file, ...image }) => image);
    if (mode === 'hash') for (const item of data.images) item.sha256 = '0'.repeat(64);
    writer.add('diashow.json', new TextEncoder().encode(JSON.stringify(data)));
    if (mode !== 'missing') writer.add(data.images[0].path, original);
    if (mode === 'extra') writer.add('bilder/999-extra.webp', original);
    await assert.rejects(loadProject(writer.finish()));
  }
});

test('ZIP preserves photo identity across a changed order and accepts legacy version 1 manifests', async () => {
  const input = snapshot();
  input.slides[1].imageId = 'image-b';
  input.images.reverse();
  const restored = await loadProject(await saveProject(input));
  assert.deepEqual(restored.slides, input.slides);
  assert.equal(resolveTextSlideImage(restored.slides[1], restored.images, restored.collection.id), 0);
  restored.slides[1].imageId = 'removed';
  assert.doesNotThrow(() => validateProject(restored), 'missing references stay available for editor review');
  assert.equal(resolveTextSlideImage(restored.slides[1], restored.images, restored.collection.id), -1);
  restored.slides[1].imageId = {};
  assert.throws(() => validateProject(restored));
  delete restored.slides[1].imageId;
  assert.equal(resolveTextSlideImage(restored.slides[1], restored.images, restored.collection.id), 1);
});

test('new archives store encoded photos without DEFLATE but still read legacy compressed photo entries', async () => {
  const input = snapshot();
  // A valid WebP RIFF with a large compressible unknown chunk exercises both methods.
  const header = Buffer.from(original.subarray(0, 12)), chunk = Buffer.alloc(8 + 16384);
  chunk.write('JUNK'); chunk.writeUInt32LE(16384, 4);
  header.writeUInt32LE(original.length + chunk.length - 8, 4);
  const prepared = new Uint8Array(Buffer.concat([header, original.subarray(12), chunk]));
  input.images = input.images.map(i => ({ ...i, file: new Blob([prepared], { type: 'image/webp' }) }));
  const packed = await saveProject(input), zip = await openZip(packed);
  const path = [...zip.entries.keys()].find(name => name.startsWith('bilder/'));
  assert.equal(zip.entries.get(path).method, 0);
  assert.equal(zip.entries.get('diashow.json').method, 8);
  assert.equal(zip.entries.size, 2);
  assert.deepEqual(await zip.read(path), prepared);
  const legacy = new ZipWriter();
  legacy.add(path, prepared); legacy.add('diashow.json', await zip.read('diashow.json'));
  const old = legacy.finish(), oldZip = await openZip(old);
  assert.equal(oldZip.entries.get(path).method, 8);
  const restored = await loadProject(old);
  assert.deepEqual(new Uint8Array(await restored.images[0].file.arrayBuffer()), prepared);
  const repacked = await loadProject(await saveProject(restored));
  assert.deepEqual(new Uint8Array(await repacked.images[0].file.arrayBuffer()), prepared);
  assert.deepEqual(repacked.settings, input.settings);
});
