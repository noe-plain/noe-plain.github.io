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

test('duration balancing uses the engine, keeps original order and includes new tests', async () => {
  const { selectBrowserShard } = await import('./browser-shard.mjs');
  const suites = ['new-a', 'bezier-game.cjs', 'native-incremental-save', 'new-b', 'jxl-export'];
  const firstChrome = selectBrowserShard(suites, '1', '2', 'chromium');
  const secondChrome = selectBrowserShard(suites, '2', '2', 'chromium');
  const firstFirefox = selectBrowserShard(suites, '1', '2', 'firefox');
  const secondFirefox = selectBrowserShard(suites, '2', '2', 'firefox');
  assert.deepEqual(firstChrome, ['bezier-game.cjs']);
  assert.deepEqual(firstFirefox, ['bezier-game.cjs']);
  assert.deepEqual(secondChrome, ['new-a', 'native-incremental-save', 'new-b', 'jxl-export']);
  assert.deepEqual(secondFirefox, secondChrome);

  const engineSet = ['large-project-frames', 'bezier-game', 'jxl-export', 'native-incremental-save', 'new'];
  assert.notDeepEqual(
    selectBrowserShard(engineSet, '1', '2', 'chromium'),
    selectBrowserShard(engineSet, '1', '2', 'firefox'),
  );
  assert.equal(selectBrowserShard(suites, undefined, undefined, 'chromium'), suites);
});

test('known and unknown suites occur exactly once across every weighted shard', async () => {
  const { selectBrowserShard } = await import('./browser-shard.mjs');
  const suites = ['new-d', 'bezier-game', 'new-c', 'five-person-check', 'new-b', 'new-a'];
  for (const browser of ['chromium', 'firefox']) {
    for (let count = 1; count <= suites.length; count++) {
      const shards = Array.from({ length: count }, (_, i) =>
        selectBrowserShard(suites, String(i + 1), String(count), browser),
      );
      assert(shards.every(shard => shard.length > 0));
      assert.deepEqual(shards.flat().sort(), [...suites].sort());
      for (const shard of shards) {
        assert.deepEqual(shard, suites.filter(name => shard.includes(name)));
      }
    }
  }
});
