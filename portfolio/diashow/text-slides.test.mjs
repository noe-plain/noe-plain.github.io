import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PresentationSession } from './model.mjs';
import { paragraphs, textSlideContent, normalizeTextSlides, playableTextSlides, referenceValid, resolveTextSlideImage, pinTextSlideImages, MAX_BODY } from './text-model.mjs';

test('Concert journey: pictures advance, lyrics hold the image timer, and a final picture in the text deck stays indefinitely', () => {
  const deck = [{ body: 'Erster Liedtext' }, { body: 'Zweiter Liedtext' }, { body: 'Bild 35', collectionId: 'concert' }];
  assert.equal(playableTextSlides(deck, 35, 'concert').length, 3);
  const show = new PresentationSession(35, 3, { startAt: 0, seconds: 60, now: 0 });
  assert.equal(show.snapshot(181000).index, 3, 'pictures advance during the music');
  show.textAction(190000); assert.equal(show.snapshot(190000).index, 0);
  assert.equal(show.snapshot(999999).index, 0, 'lyrics wait for the performer');
  show.switchMode('images', 1000000); assert.equal(show.snapshot(1000000).index, 3);
  assert.equal(show.snapshot(1000000).remaining, 50000, 'the held image resumes with its remaining time');
  show.textAction(1010000); assert.equal(show.snapshot().index, 1);
  show.textAction(1020000); assert.equal(textSlideContent(deck[show.textIndex]).index, 34);
  assert.equal(show.snapshot(1000000000).index, 2); assert.equal(show.snapshot().manual, true);
  assert.equal(show.textAction(1000000001), false, 'the final image cannot accidentally wrap to the first lyric');
});

test('Scheduled presentations ignore navigation and pause until deliberate start or the deadline', () => {
  const session = new PresentationSession(35, 2, { startAt: 120000, startIndex: 29, now: 0 });
  session.step(1, 10000); session.step(-1, 20000); session.seek(0, 30000); session.seek(34, 40000); session.togglePause(50000);
  assert.deepEqual(session.snapshot(60000), { index: 29, waiting: true, paused: false, untilStart: 60000, remaining: 60000, mode: 'images', count: 35, manual: false });
  session.textAction(65000); session.switchMode('images', 70000);
  assert.equal(session.snapshot(70000).untilStart, 50000);
  session.startNow(80000); assert.equal(session.snapshot(80000).waiting, false);
  assert.equal(session.snapshot(80000).index, 29); assert.equal(session.snapshot(140000).index, 30);
});

test('A photograph reference is bound to its collection and legacy or replaced collections require confirmation', () => {
  const slides = [{ id: 'a', body: 'Bild 1', collectionId: 'own-a' }, { id: 'b', body: 'Bild 30', collectionId: 'irland-v1' }, { id: 'legacy', body: 'Bild 1' }, { id: 'text', body: 'Hello' }];
  assert.deepEqual(playableTextSlides(slides, 2, 'own-a'), [slides[0], slides[3]]);
  assert.deepEqual(playableTextSlides(slides, 35, 'irland-v1'), [slides[1], slides[3]]);
  assert.deepEqual(playableTextSlides(slides, 35, 'own-b'), [slides[3]]);
  assert.equal(referenceValid(slides[2], 35, 'irland-v1'), false);
  assert.equal(referenceValid({ body: 'Bild 36', collectionId: 'irland-v1' }, 35, 'irland-v1'), false);
});

test('Slide IDs survive reload and remain unique even with duplicate or conflicting imported IDs', () => {
  const input = [{ body: 'A' }, { id: 'text-0', body: 'B' }, { id: 'text-0', body: 'C' }, { id: '', body: 'D' }];
  const normalized = normalizeTextSlides(input);
  assert.equal(new Set(normalized.map(slide => slide.id)).size, 4);
  assert.equal(normalized[1].id, 'text-0');
  assert.deepEqual(normalizeTextSlides(JSON.parse(JSON.stringify(normalized))), normalized);
});

test('T starts first and advances from either mode; Shift+T returns to the held text slide', () => {
  const session = new PresentationSession(35, 3, { startAt: 0, now: 0, startIndex: 29, textIndex: 2 });
  session.textAction(20000); assert.equal(session.snapshot().index, 0);
  session.textAction(30000); assert.equal(session.snapshot().index, 1);
  session.switchMode('images', 90000);
  assert.equal(session.snapshot(90000).index, 29); assert.equal(session.snapshot(90000).remaining, 40000);
  session.textAction(100000, { resume: true }); assert.equal(session.snapshot().index, 1);
  session.switchMode('images', 100500);
  session.textAction(110000); assert.equal(session.snapshot().index, 2);
  assert.equal(session.textAction(120000), false); assert.equal(session.snapshot().index, 2);
  session.step(1); assert.equal(session.snapshot().index, 2);
  session.textAction(130000, { restart: true }); assert.equal(session.snapshot().index, 0);
  session.step(-1); assert.equal(session.snapshot().index, 0);
});
test('Shift+T never advances and T cannot silently wrap or leave images when the text deck is finished', () => {
  const session = new PresentationSession(3, 2, { startAt: 0, now: 0, textIndex: 1 });
  session.textAction(1000, { resume: true }); assert.equal(session.textIndex, 0);
  session.textAction(2000, { resume: true }); assert.equal(session.textIndex, 0);
  session.switchMode('images', 3000); session.textAction(4000); assert.equal(session.textIndex, 1);
  session.switchMode('images', 5000); assert.equal(session.textAction(6000), false); assert.equal(session.mode, 'images');
  session.textAction(7000, { resume: true }); assert.equal(session.mode, 'texts'); assert.equal(session.textIndex, 1);
});
test('Explicit restart can enter texts from images, while each new full-screen session starts fresh', () => {
  const session = new PresentationSession(3, 4, { startAt: 0, now: 0 });
  session.textAction(10000); session.step(3); session.switchMode('images', 100000);
  session.textAction(110000, { restart: true }); assert.equal(session.snapshot().index, 0);
  session.step(2); session.switchMode('images', 120000);
  const reopened = new PresentationSession(3, 4, { startAt: 0, now: 0 });
  reopened.textAction(1); assert.equal(reopened.snapshot().index, 0);
  assert.equal(session.textIndex, 2);
});

test('Image time freezes in text mode and both modes resume on their own slide', () => {
  const session = new PresentationSession(35, 4, { startAt: 0, now: 0, startIndex: 29 });
  session.step(1, 1000); // picture 31
  assert.equal(session.snapshot(11000).remaining, 50000);
  session.switchMode('texts', 11000); session.step(2, 12000);
  assert.equal(session.snapshot(900000).index, 2);
  session.switchMode('images', 900000);
  assert.equal(session.snapshot(900000).index, 30);
  assert.equal(session.snapshot(900000).remaining, 50000);
  assert.equal(session.snapshot(949999).index, 30);
  assert.equal(session.snapshot(950000).index, 31);
  session.switchMode('texts', 951000); assert.equal(session.snapshot().index, 2);
});
test('Manual pause survives repeated mode changes and a scheduled start retains its deadline', () => {
  const session = new PresentationSession(3, 2, { startAt: 0, now: 0 });
  session.togglePause(20000); session.switchMode('texts', 25000); session.switchMode('images', 100000);
  assert.equal(session.snapshot(200000).paused, true); assert.equal(session.snapshot(200000).remaining, 40000);
  session.togglePause(200000); assert.equal(session.snapshot(239999).index, 0); assert.equal(session.snapshot(240000).index, 1);
  const scheduled = new PresentationSession(3, 2, { startAt: 100000, now: 0 });
  scheduled.switchMode('texts', 10000); scheduled.switchMode('images', 50000);
  assert.equal(scheduled.snapshot(50000).untilStart, 50000);
  scheduled.switchMode('texts', 60000); scheduled.switchMode('images', 150000);
  assert.equal(scheduled.snapshot(150000).index, 0); assert.equal(scheduled.snapshot(150000).remaining, 60000);
});
test('Text-only shows work without images; empty modes and invalid switches are harmless', () => {
  const session = new PresentationSession(0, 1, { mode: 'texts', now: 0 });
  assert.equal(session.switchMode('images', 100), false); assert.equal(session.switchMode('unknown'), false);
  session.step(-1); assert.equal(session.snapshot().index, 0);
  assert.equal(session.togglePause(), null);
  const images = new PresentationSession(1, 0, { now: 0 }); assert.equal(images.switchMode('texts'), false);
  assert.throws(() => new PresentationSession(0, 0), RangeError);
  assert.throws(() => new PresentationSession(-1, 1), RangeError);
});
test('Only a standalone Bild number is a photograph reference; titles, paragraphs and soft breaks remain text', () => {
  for (const slide of [{ title: '', body: ' Bild 30\n' }, { title: 'bild 30', body: '' }]) assert.deepEqual(textSlideContent(slide), { kind: 'image', number: 30, index: 29 });
  assert.equal(textSlideContent({ title: 'Titel', body: 'Bild 30' }).kind, 'text');
  assert.equal(textSlideContent({ body: 'Bild 30 ist schön.' }).kind, 'text');
  assert.equal(textSlideContent({ title: ' ', body: '\n' }).kind, 'empty');
  assert.deepEqual(paragraphs('Erste Zeile\nWeicher Umbruch\n\nNeuer Absatz\n\n\nLetzter Absatz'), ['Erste Zeile\nWeicher Umbruch', 'Neuer Absatz', 'Letzter Absatz']);
  assert.equal(textSlideContent({ body: 'Wort&shy;trennung' }).paragraphs[0], 'Wort\u00adtrennung');
  assert.equal(textSlideContent({ body: '<img src=x onerror=alert(1)>' }).paragraphs[0], '<img src=x onerror=alert(1)>');
});
test('Corrupted stored data, oversized decks and missing image references cannot create invalid slides', () => {
  assert.deepEqual(normalizeTextSlides({ body: 'oops' }), []);
  const deck = normalizeTextSlides([null, 3, { title: {}, body: 'x'.repeat(20000) }]);
  assert.equal(deck.length, 1); assert.equal(deck[0].title, ''); assert.equal(deck[0].body.length, MAX_BODY);
  assert.equal(normalizeTextSlides(Array.from({ length: 1000 }, () => ({ body: 'Text' }))).length, 100);
  const slides = [{ body: '' }, { body: 'Bild 0' }, { body: 'Bild 36' }, { body: 'Bild 999999999999999999999' }, { body: 'Bild 30' }, { title: 'Titel' }];
  assert.deepEqual(playableTextSlides(slides, 35), [slides[4], slides[5]]);
  assert.deepEqual(playableTextSlides(slides, 0), [slides[5]]);
});

test('Legacy positions can be pinned before sorting and still resolve to the same photo', () => {
  const images = [{ id: 'red' }, { id: 'blue' }];
  const legacy = { id: 'slide-a', body: 'Bild 2', collectionId: 'album' };
  const unconfirmed = { id: 'slide-b', body: 'Bild 2', collectionId: 'another-album' };
  assert.equal(resolveTextSlideImage(legacy, images, 'album'), 1);
  assert.equal(pinTextSlideImages([legacy, unconfirmed], images, 'album'), true);
  assert.equal(legacy.imageId, 'blue');
  assert.equal(unconfirmed.imageId, undefined);
  assert.equal(pinTextSlideImages([legacy, unconfirmed], images, 'album'), false);
  const [restored] = normalizeTextSlides(JSON.parse(JSON.stringify([legacy])));
  assert.equal(restored.body, 'Bild 2', 'visible syntax stays backward-compatible');
  assert.equal(resolveTextSlideImage(restored, [...images].reverse(), 'album'), 0);
  assert.deepEqual(playableTextSlides([restored, unconfirmed], [...images].reverse(), 'album'), [restored]);
  assert.equal(resolveTextSlideImage(restored, images, 'new-album'), -1, 'matching ID cannot bypass collection confirmation');
  assert.equal(resolveTextSlideImage(restored, [images[0], { id: 'green' }], 'album'), -1, 'no fallback to positional redirection');
});

test('Image ids valid on supported projects survive browser normalization', () => {
  const base = { id: 'slide', body: 'Bild 1', collectionId: 'album' };
  const limit = 'x'.repeat(100);
  assert.equal(normalizeTextSlides([{ ...base, imageId: limit }])[0].imageId, limit);
  for (const imageId of [false, 7, '', 'bad\0id', 'x'.repeat(101)]) {
    assert.equal(Object.hasOwn(normalizeTextSlides([{ ...base, imageId }])[0], 'imageId'), false);
  }
});
