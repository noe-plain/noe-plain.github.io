const assert = require('node:assert/strict');
const test = require('node:test');

test('browser shards preserve every suite exactly once and leave unsharded runs unchanged', async () => {
  const { selectBrowserShard } = await import('./browser-shard.mjs');
  const suites = ['one', 'two', 'three', 'four', 'five'];
  assert.equal(selectBrowserShard(suites), suites);
  const first = selectBrowserShard(suites, '1', '2');
  const second = selectBrowserShard(suites, '2', '2');
  assert.deepEqual(first, ['one', 'three', 'five']);
  assert.deepEqual(second, ['two', 'four']);
  assert.deepEqual([...first, ...second].sort(), [...suites].sort());
});

test('browser shards reject invalid, empty and duplicate selections', async () => {
  const { selectBrowserShard } = await import('./browser-shard.mjs');
  for (const [shard, count] of [['2', undefined], [undefined, '2'], ['0', '2'], ['03', '2'], ['3', '2'], ['1', '3'], ['1', '2x'], ['1', '9007199254740993']]) {
    assert.throws(() => selectBrowserShard(['one', 'two'], shard, count));
  }
  assert.throws(() => selectBrowserShard(['one', 'one.cjs'], '1', '2'), /duplicates/);
});
