import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeWithTimeout } from './image-decode.mjs';

test('Image decoding settles successfully, rejects malformed inputs and times out a stalled decoder', async () => {
  await decodeWithTimeout({ decode: async () => {} }, 50);
  await assert.rejects(decodeWithTimeout({ decode: async () => { throw Error('Invalid image'); } }, 50), /Invalid image/);
  await assert.rejects(decodeWithTimeout({ decode: () => new Promise(() => {}) }, 10), { name: 'TimeoutError' });
});
