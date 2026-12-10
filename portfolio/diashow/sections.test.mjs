import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSections, validSections, setSection, sectionItems, availableSections, pruneSections
} from './sections.mjs';

const fixtures = () => ({
  images: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }],
  texts: [{ id: 't1' }, { id: 't2' }],
  sections: { images: { b1: 'intermission', b3: 'intermission' }, texts: { t1: 'before' } }
});

test('a project without phase assignments retains all slides and exposes no named phase', () => {
  const { images, texts } = fixtures();
  assert.deepEqual(normalizeSections(), { images: {}, texts: {} });
  assert.equal(sectionItems(images, null, 'images'), images);
  assert.equal(sectionItems(images, {}, 'images', 'unknown'), images);
  assert.deepEqual(availableSections(null, images, texts).map(item => item.id), ['all']);
});

test('sections retain stable IDs and the current collection ordering', () => {
  const { images, texts, sections } = fixtures();
  assert.deepEqual(sectionItems(images, sections, 'images', 'intermission').map(x => x.id), ['b1', 'b3']);
  const reordered = images.toReversed ? images.toReversed() : [...images].reverse();
  assert.deepEqual(sectionItems(reordered, sections, 'images', 'intermission').map(x => x.id), ['b3', 'b1']);
  assert.deepEqual(sectionItems(texts, sections, 'texts', 'before').map(x => x.id), ['t1']);
  assert.deepEqual(sectionItems(images, sections, 'images', 'before'), []);
  assert.deepEqual(availableSections(sections, images, texts).map(item => item.id), ['all', 'before', 'intermission']);
});

test('moving and clearing a slide are immutable and survive JSON round trips without an all assignment', () => {
  const { images, texts, sections } = fixtures();
  const moved = setSection(sections, 'images', 'b1', 'after');
  const cleared = setSection(moved, 'texts', 't1', '');
  assert.equal(sections.images.b1, 'intermission');
  assert.equal(sections.texts.t1, 'before');
  assert.deepEqual(cleared, { images: { b1: 'after', b3: 'intermission' }, texts: {} });
  const roundTrip = normalizeSections(JSON.parse(JSON.stringify(cleared)));
  assert.deepEqual(roundTrip, cleared);
  assert.deepEqual(availableSections(roundTrip, images, texts).map(item => item.id), ['all', 'intermission', 'after']);
});

test('remaining assignments are scoped to the supplied collections', () => {
  const { images, texts, sections } = fixtures();
  assert.deepEqual(availableSections(sections, images.slice(1, 2), texts.slice(1)).map(item => item.id), ['all']);
  assert.deepEqual(pruneSections(sections, images.slice(1), texts.slice(1)), { images: { b3: 'intermission' }, texts: {} });
});

test('invalid records and oversized maps are rejected instead of becoming playable state', () => {
  assert.equal(validSections({}), true);
  assert.equal(validSections({ images: { b1: 'intermission' } }), true);
  assert.equal(validSections({ images: { b1: 'all' } }), false);
  assert.equal(validSections({ images: ['before'] }), false);
  assert.equal(validSections({ typo: {} }), false);
  assert.equal(validSections({ texts: { ['x'.repeat(101)]: 'after' } }), false);
  const texts = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [String(i), 'after']));
  assert.equal(validSections({ texts }), false);
  assert.equal(Object.keys(normalizeSections({ texts }).texts).length, 100);
  assert.deepEqual(normalizeSections({ images: { b1: 'before', b2: 'all', b3: ['after'] }, texts: [] }), { images: { b1: 'before' }, texts: {} });
});

test('special object keys are only treated as own stable IDs, never inherited assignments', () => {
  const incoming = JSON.parse('{"images":{"__proto__":"before","constructor":"after"}}');
  assert.equal(validSections(incoming), true);
  const normalized = normalizeSections(incoming);
  assert.deepEqual(sectionItems([{ id: '__proto__' }, { id: 'toString' }], normalized, 'images', 'before'), [{ id: '__proto__' }]);
  assert.equal(Object.getPrototypeOf(normalized.images), Object.prototype);
  assert.equal(setSection(normalized, 'images', '__proto__', 'after').images.__proto__, 'after');
  assert.deepEqual(setSection(normalized, 'images', '__proto__', '').images, { constructor: 'after' });
});
