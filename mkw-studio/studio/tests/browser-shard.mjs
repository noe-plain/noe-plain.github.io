export function selectBrowserShard(tests, shard, total) {
  if (shard === undefined && total === undefined) return tests;

  if (![shard, total].every(value => typeof value === 'string' && /^[1-9]\d*$/.test(value))) {
    throw new Error('MKW_TEST_SHARD and MKW_TEST_SHARD_COUNT must both be positive integers');
  }
  const [index, count] = [Number(shard), Number(total)];
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count || count > tests.length) {
    throw new Error('Browser shard must be in range and each shard must have tests');
  }
  if (new Set(tests.map(name => name.replace(/\.cjs$/, ''))).size !== tests.length) {
    throw new Error('Browser suite list must not contain duplicates when sharded');
  }

  // Separate jobs have separate browsers, servers and artifact directories.
  // Keep the original relative order within each job.
  return tests.filter((_, offset) => offset % count === index - 1);
}
