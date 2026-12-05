import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditHistory } from './history.mjs';

test('An inserted paragraph is one undo step, with redo and immutable snapshots', () => {
  const draft = { slides: [{ body: '' }], selected: 0 };
  const history = new EditHistory(draft);
  draft.slides[0].body = 'Alpha'; history.push(draft, { group: 'body', now: 1 });
  draft.slides[0].body += '\n\n'; history.push(draft);
  const previous = history.undo(); assert.equal(previous.slides[0].body, 'Alpha');
  previous.slides[0].body = 'Mutated outside history';
  assert.equal(history.redo().slides[0].body, 'Alpha\n\n');
  assert.equal(history.undo().slides[0].body, 'Alpha');
  assert.equal(history.undo().slides[0].body, '');
  assert.equal(history.canUndo, false);
});

test('Typing coalesces within a field, but changes of field, pauses and undo branch separately', () => {
  const history = new EditHistory('');
  history.push('A', { group: 'body', now: 0 });
  history.push('Alpha', { group: 'body', now: 100 });
  assert.equal(history.undo(), ''); assert.equal(history.redo(), 'Alpha');
  history.push('Title', { group: 'title', now: 200 });
  history.push('Title later', { group: 'title', now: 1200 });
  assert.equal(history.undo(), 'Title'); assert.equal(history.undo(), 'Alpha');
  history.push('New branch', { group: 'body', now: 1300 });
  assert.equal(history.canRedo, false); assert.equal(history.undo(), 'Alpha');
});

test('Deletion and reorder restore content and selection, with bounded history', () => {
  const history = new EditHistory({ slides: ['A', 'B'], selected: 1 }, 5);
  history.push({ slides: ['B', 'A'], selected: 0 });
  history.push({ slides: ['A'], selected: 0 });
  assert.deepEqual(history.undo(), { slides: ['B', 'A'], selected: 0 });
  assert.deepEqual(history.undo(), { slides: ['A', 'B'], selected: 1 });
  for (let i = 0; i < 20; i++) history.push({ slides: [String(i)], selected: 0 });
  assert.equal(history.items.length, 5); assert.equal(history.canRedo, false);
});
