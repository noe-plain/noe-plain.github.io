import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { durationValue, wrap, moveImage, scheduleTime, pointerTravelled, imageFileError, Playback, MAX_FILE_BYTES } from './model.mjs';

test('Sorting keeps every picture exactly once, including the chosen start picture, without changing defaults', () => {
  const defaults = Array.from({ length: 35 }, (_, i) => ({ id: `irland-${i + 1}` }));
  const start = defaults[29];
  let images = moveImage(defaults, 29, 0);
  assert.equal(images[0], start); assert.equal(defaults[29], start);
  images = moveImage(images, 0, 34);
  assert.equal(images[34], start); assert.equal(new Set(images).size, 35);
  assert.deepEqual(images.map(x => x.id).sort(), defaults.map(x => x.id).sort());
  assert.deepEqual(moveImage(images, 0, 0), images);
  assert.deepEqual(moveImage([start], 0, 0), [start]);
  for (const [from, to] of [[-1, 0], [0, 35], [1.5, 0], [0, NaN]]) assert.throws(() => moveImage(images, from, to), RangeError);
});

test('A minute really is 60 seconds, with correct wraparound and background catch-up', () => {
  const show = new Playback(35, { startAt: 1000 });
  assert.equal(show.snapshot(60999).index, 0); assert.equal(show.snapshot(61000).index, 1);
  assert.equal(show.snapshot(1000 + 34 * 60000).index, 34);
  assert.equal(show.snapshot(1000 + 35 * 60000).index, 0);
  assert.equal(show.snapshot(1000 + 137 * 60000).index, 32);
  assert.equal(show.snapshot(31000).remaining, 30000);
});
test('Manual navigation resets the timer and a one-picture show remains valid', () => {
  const show = new Playback(3, { startAt: 0 });
  assert.equal(show.step(-1, 20000).index, 2); assert.equal(show.snapshot(79999).index, 2); assert.equal(show.snapshot(80000).index, 0);
  const single = new Playback(1, { startAt: 0 }); assert.equal(single.step(1, 1).index, 0); assert.equal(single.snapshot(86400000).index, 0);
  assert.equal(wrap(-1, 35), 34); assert.equal(wrap(1, 0), 0);
});
test('Pause preserves the remaining time and manual navigation stays paused', () => {
  const show = new Playback(3, { startAt: 0 });
  show.togglePause(35000); assert.equal(show.snapshot(100000).remaining, 25000); assert.equal(show.snapshot(100000).index, 0);
  show.togglePause(100000); assert.equal(show.snapshot(124999).index, 0); assert.equal(show.snapshot(125000).index, 1);
  show.togglePause(130000); show.step(1, 140000); assert.equal(show.snapshot(999999).index, 2); assert.equal(show.snapshot(999999).paused, true);
});
test('Scheduled start waits without drifting and can be deliberately started now', () => {
  const show = new Playback(3, { startIndex: 2, startAt: 120000 });
  assert.equal(show.snapshot(100000).waiting, true); assert.equal(show.snapshot(100000).untilStart, 20000); assert.equal(show.snapshot(100000).index, 2);
  assert.equal(show.togglePause(100000).paused, false);
  assert.equal(show.snapshot(180000).index, 0);
  show.startNow(200000); assert.equal(show.snapshot(200000).waiting, false); assert.equal(show.snapshot(200000).remaining, 60000);
});
test('A past clock time means tomorrow, a current minute starts now, invalid times are rejected', () => {
  const now = new Date(2026, 11, 5, 14, 30, 45).getTime();
  assert.equal(scheduleTime('15:00', now), new Date(2026, 11, 5, 15, 0).getTime());
  assert.equal(scheduleTime('13:00', now), new Date(2026, 11, 6, 13, 0).getTime());
  assert.equal(scheduleTime('14:30', now), now);
  for (const value of ['', '25:00', '12:60', 'a:b', '<script>', '1:23']) assert.equal(scheduleTime(value, now), null);
});
test('Controls require at least fifty pixels of cumulative mouse travel', () => {
  assert.equal(pointerTravelled(null, { x: 100, y: 100 }), false);
  assert.equal(pointerTravelled({ x: 20, y: 20 }, { x: 69.99, y: 20 }), false);
  assert.equal(pointerTravelled({ x: 20, y: 20 }, { x: 70, y: 20 }), true);
  assert.equal(pointerTravelled({ x: 20, y: 20 }, { x: 50, y: 60 }), true);
  assert.equal(pointerTravelled({ x: 0, y: 0 }, { x: NaN, y: 0 }), false);
});
test('Empty, malformed and excessive inputs cannot start a slideshow', () => {
  for (const value of ['', ' ', 'abc', '0', '-1', '1.5', '3601', Infinity, NaN]) assert.equal(durationValue(value), null);
  assert.equal(durationValue('60'), 60); assert.equal(durationValue(1), 1); assert.equal(durationValue(3600), 3600);
  assert.throws(() => new Playback(0)); assert.throws(() => new Playback(2, { seconds: 0 })); assert.throws(() => new Playback(2, { startAt: NaN }));
  assert.ok(imageFileError({ name: 'script.svg', type: 'image/svg+xml', size: 200 }));
  assert.ok(imageFileError({ name: 'fake.jpg', type: 'text/html', size: 200 }));
  assert.ok(imageFileError({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }));
  assert.ok(imageFileError({ name: 'large.jpg', type: 'image/jpeg', size: MAX_FILE_BYTES + 1 }));
  assert.equal(imageFileError({ name: 'Bild.JPG', type: '', size: 10 }), '');
});
test('All 35 standard images and thumbnails exist, preserve source names and stay inside the website', () => {
  const folder = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(folder, '../..');
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'images.json')));
  assert.equal(manifest.images.length, 35); const names = new Set();
  assert.equal(manifest.images[29].id, manifest.startImageId);
  for (const image of manifest.images) {
    assert.ok(image.name.endsWith('.jpg')); assert.ok(!names.has(image.id)); names.add(image.id);
    assert.ok(image.width > 0 && image.height > 0 && image.width <= 3200 && image.height <= 3200);
    assert.ok(image.alt.length > 10);
    for (const key of ['src', 'thumb']) { const full = path.resolve(root, image[key]); assert.ok(full.startsWith(path.join(root, 'images/diashow/irland') + path.sep)); assert.ok(fs.statSync(full).size > 0); }
  }
});
