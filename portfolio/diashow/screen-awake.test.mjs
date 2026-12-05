import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScreenAwake } from './screen-awake.mjs';

class Sentinel extends EventTarget {
  released = false; releases = 0;
  async release() { if (!this.released) { this.released = true; this.releases++; this.dispatchEvent(new Event('release')); } }
}

test('A visible presentation holds one screen lock and always releases it when finished', async () => {
  const lock = new Sentinel(), calls = [], states = [];
  const awake = createScreenAwake({ api: { async request(type) { calls.push(type); return lock; } }, status: value => states.push(value) });
  assert.deepEqual(await Promise.all([awake.start(), awake.start(), awake.ensure()]), [true, true, true]);
  assert.deepEqual(calls, ['screen']); assert.equal(awake.active, true); assert.ok(states.includes('active'));
  await awake.stop(); assert.equal(awake.active, false); assert.equal(lock.releases, 1);
  await awake.stop(); assert.equal(lock.releases, 1);
});

test('A grant arriving after Escape is released immediately instead of leaking a screen lock', async () => {
  let grant; const lock = new Sentinel();
  const awake = createScreenAwake({ api: { request() { return new Promise(resolve => { grant = resolve; }); } } });
  const pending = awake.start(); await Promise.resolve(); await awake.stop(); grant(lock);
  assert.equal(await pending, false); assert.equal(lock.released, true); assert.equal(awake.active, false);
});

test('An old delayed grant cannot replace the lock of a newly opened presentation', async () => {
  const grants = [], old = new Sentinel(), current = new Sentinel();
  const awake = createScreenAwake({ api: { request() { return new Promise(resolve => grants.push(resolve)); } } });
  const first = awake.start(); await Promise.resolve(); await awake.stop();
  const second = awake.start(); await Promise.resolve(); grants[1](current); assert.equal(await second, true);
  grants[0](old); assert.equal(await first, false); assert.equal(old.released, true); assert.equal(current.released, false);
  assert.equal(awake.active, true); await awake.stop(); assert.equal(current.released, true);
});

test('Returning from the background reacquires the released lock without duplicate active grants', async () => {
  let visible = true, requests = 0, lock;
  const awake = createScreenAwake({ api: { async request() { requests++; return lock = new Sentinel(); } }, visible: () => visible });
  await awake.start(); visible = false; await lock.release();
  assert.equal(await awake.ensure(), false); assert.equal(requests, 1);
  visible = true; assert.equal(await awake.ensure(), true); assert.equal(requests, 2);
  await awake.stop();
});

test('Unsupported or rejected wake locks report failure rather than pretending to prevent sleep', async () => {
  const states = [], missing = createScreenAwake({ api: undefined, status: value => states.push(value) });
  assert.equal(missing.supported, false); assert.equal(await missing.start(), false); assert.ok(states.includes('unavailable'));
  const rejected = createScreenAwake({ api: { async request() { throw Error('Battery saving mode'); } }, status: value => states.push(value) });
  assert.equal(await rejected.start(), false); assert.equal(rejected.active, false); await rejected.stop();
});

test('Unexpected release in a visible presentation triggers a recovery attempt', async () => {
  let requests = 0, lock;
  const awake = createScreenAwake({ api: { async request() { requests++; return lock = new Sentinel(); } } });
  await awake.start(); await lock.release();
  await new Promise(resolve => setTimeout(resolve, 280));
  assert.equal(requests, 2); assert.equal(awake.active, true); await awake.stop();
});
