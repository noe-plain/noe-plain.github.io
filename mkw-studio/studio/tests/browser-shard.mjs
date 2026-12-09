// Approximate seconds for the ten slowest suites per engine. Rounded mean of
// successful Actions runs #350 and #351 (timestamps between "Browser:" log
// lines); held out #352 to check the partition. Unknown/new suites get 5s.
const DEFAULT_SECONDS = 5;
const weights = new Map([
  ['chromium', new Map(Object.entries({
    'bezier-game': 40, 'large-project-frames': 40, 'five-person-check': 36,
    'seven-perspectives': 35, 'subject-import': 32, 'sponsors-help': 26,
    'native-incremental-save': 18, 'mkw-zip-linked': 16, 'material-controls': 14,
    'settings-redesign': 13,
  }))],
  ['firefox', new Map(Object.entries({
    'bezier-game': 44, 'five-person-check': 43, 'seven-perspectives': 36,
    'large-project-frames': 28, 'sponsors-help': 24, 'jxl-export': 21,
    'subject-import': 20, 'settings-redesign': 16, 'material-controls': 15,
    'campaign-preview': 15,
  }))],
]);

export function selectBrowserShard(tests, shard, total, browser) {
  if (shard === undefined && total === undefined) return tests;

  if (![shard, total].every(value => typeof value === 'string' && /^[1-9]\d*$/.test(value))) {
    throw new Error('MKW_TEST_SHARD and MKW_TEST_SHARD_COUNT must both be positive integers');
  }
  const [index, count] = [Number(shard), Number(total)];
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count || count > tests.length) {
    throw new Error('Browser shard must be in range and each shard must have tests');
  }
  const names = tests.map(name => name.replace(/\.cjs$/, ''));
  if (new Set(names).size !== names.length) {
    throw new Error('Browser suite list must not contain duplicates when sharded');
  }

  const timings = weights.get(browser);
  if (!timings) return tests.filter((_, offset) => offset % count === index - 1);

  const byDuration = names
    .map((name, offset) => ({ name, offset, seconds: timings.get(name) ?? DEFAULT_SECONDS }))
    .sort((a, b) => b.seconds - a.seconds || (a.name > b.name) - (a.name < b.name));
  const load = Array(count).fill(0);
  const assignment = Array(tests.length);
  for (const { offset, seconds } of byDuration) {
    // Keep equal loads deterministic by favoring the lowest shard index.
    let lightest = 0;
    for (let i = 1; i < count; i++) {
      if (load[i] < load[lightest]) lightest = i;
    }
    assignment[offset] = lightest;
    load[lightest] += seconds;
  }

  // Separate jobs still run in the original suite order on isolated runners.
  return tests.filter((_, offset) => assignment[offset] === index - 1);
}
