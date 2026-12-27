import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const engine = process.env.DIASHOW_BROWSER ?? 'chromium';
const launcher = { chromium, firefox }[engine];
assert(launcher, `Unknown browser: ${engine}`);
const photos = {
  'Rot.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAUCAIAAABj86gYAAAAIElEQVR4nGM4oWRMU8QwasGoBaMWjFowasGoBaMWEIMAz1fIn6Gh6wkAAAAASUVORK5CYII=', 'base64'),
  'Blau.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAUCAIAAABj86gYAAAAIElEQVR4nGMQ8b5DU8QwasGoBaMWjFowasGoBaMWEIMApU4TritS0b8AAAAASUVORK5CYII=', 'base64'),
  'Gruen.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAUCAIAAABj86gYAAAAIElEQVR4nGOQmW5DU8QwasGoBaMWjFowasGoBaMWEIMAMzxVn8odGs0AAAAASUVORK5CYII=', 'base64'),
};
const prefix = '/images/diashow/irland/';
const manifest = {
  startImageId: 'sample-1',
  images: Object.keys(photos).map((name, index) => ({
    id: `sample-${index + 1}`, name, alt: name, width: 32, height: 20,
    src: '.' + prefix + name, thumb: '.' + prefix + name,
  })),
};
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2',
};
// The browser suite checks the real entry points with fixed, tiny local images.
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/portfolio/diashow/images.json') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(manifest));
    return;
  }
  if (pathname.startsWith(prefix) && Object.hasOwn(photos, pathname.slice(prefix.length))) {
    response.writeHead(200, { 'Content-Type': 'image/png' });
    response.end(photos[pathname.slice(prefix.length)]);
    return;
  }
  if (/^(?:\/diashow(?:-ausgabe)?\.html|\/css\/diashow[\w-]*\.css|\/fonts\/diashow\/[\w-]+\.woff2|\/portfolio\/diashow\/(?:vendor\/)?[\w-]+\.m?js|\/portfolio\/shared\/[\w-]+\.mjs|\/mkw-studio\/studio\/static\/numeric-expression\.js)$/.test(pathname)) {
    try {
      const data = await readFile(join(root, pathname));
      response.writeHead(200, { 'Content-Type': mime[extname(pathname)] });
      response.end(data);
      return;
    } catch { /* fall through to 404 */ }
  }
  response.writeHead(404).end();
});

let browser;
let url;
before(async () => {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/diashow.html`;
  browser = await launcher.launch({ executablePath: process.env.DIASHOW_BROWSER_EXECUTABLE });
}, { timeout: 12_000 });
after(async () => {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
});

async function open(t, { missingPhoto, ...options } = {}) {
  const context = await browser.newContext({ timezoneId: 'Europe/Zurich', reducedMotion: 'reduce', ...options });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  // OS wake lock is not available on all headless Linux machines.
  // Its availability and release paths are covered by screen-awake.test.mjs.
  await context.addInitScript(() => {
    window.testWakeLocks = [];
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: async () => {
        const lock = Object.assign(new EventTarget(), { released: false, async release() {
          if (!this.released) { this.released = true; this.dispatchEvent(new Event('release')); }
        } });
        window.testWakeLocks.push(lock); return lock;
      } },
    });
  });
  context.on('page', page => {
    page.setDefaultTimeout(6_000);
    page.on('pageerror', error => errors.push(error.message));
  });
  const page = await context.newPage();
  if (missingPhoto) await page.route('**' + prefix + missingPhoto, route => route.fulfill({ status: 404 }));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#launch').disabled);
  return page;
}

const upload = (name, buffer = photos[name]) => ({ name, buffer, mimeType: 'image/png' });
const byId = (page, id) => page.locator('#' + id);
const button = (page, name) => page.getByRole('button', { name, exact: true });
const current = page => page.locator('#presenter-viewport img.is-current');
function outputIs(page, kind) {
  return page.locator(`#output[data-kind="${kind}"]`).waitFor({ state: 'visible' });
}
async function start(page) {
  await button(page, 'Diashow starten').click();
  await byId(page, 'presentation-dialog').waitFor();
}

test('First use: choose images, preview, and start on a narrow screen', { timeout: 18_000 }, async t => {
  const page = await open(t, { viewport: { width: 375, height: 760 } });
  assert.equal(await byId(page, 'open-audience').isVisible(), false);
  assert.equal(await page.getByRole('navigation',{name:'Werkzeuge'}).locator('[aria-current=page]').textContent(),'Diashow');
  assert.equal(await page.getByRole('link',{name:'Presentation',exact:true}).getAttribute('href'),'presentation.html');
  assert.match(await page.locator('.tool-header').evaluate(el=>getComputedStyle(el).borderBottomStyle),/solid/);
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Eigene Bilder wählen').click();
  await (await chooser).setFiles([
    upload('Rot.png'), upload('Blau.png'), upload('Kopie.png', photos['Rot.png']),
    upload('Kaputt.png', Buffer.from('unlesbares PNG')),
  ]);
  await page.waitForFunction(() => document.querySelector('#collection-count').textContent === '2 Bilder' &&
    !document.querySelector('#launch').disabled);
  const status = await byId(page, 'import-status').textContent();
  assert.match(status, /Kopie.png/);
  assert.match(status, /Kaputt.png/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await button(page, 'Nächstes Bild in der Vorschau').click();
  await page.waitForFunction(() => document.querySelector('#preview-viewport img.is-current')?.alt.endsWith('Bild 2 von 2'));
  await start(page);
  await current(page).waitFor({ state: 'attached' });
  assert.match(await byId(page, 'presentation-position').textContent(), /Bild 1 von 2/);
});

test('A missed start is explicit and a failed slide does not stop playback', { timeout: 18_000 }, async t => {
  const page = await open(t, { missingPhoto: 'Blau.png' });
  await page.clock.setFixedTime(new Date('2026-12-10T16:58:00+01:00'));
  await byId(page, 'scheduled').check();
  await byId(page, 'start-time').fill('17:00');
  assert.equal(await byId(page, 'schedule-day').textContent(), 'Heute');
  await page.clock.setFixedTime(new Date('2026-12-10T17:02:00+01:00'));
  await button(page, 'Diashow starten').click();
  await byId(page, 'missed-start-dialog').waitFor();
  assert(await button(page, 'Morgen warten').isVisible());
  await button(page, 'Jetzt starten').click();
  await current(page).waitFor({ state: 'attached' });
  assert.equal(await current(page).getAttribute('alt'), 'Rot.png');
  await page.keyboard.press('ArrowRight');
  await page.locator('#presenter-viewport img.is-current[alt="Gruen.png"]').waitFor({ state: 'attached' });
  assert.match(await byId(page, 'presentation-asset-notice').textContent(), /Blau.png/);
});

test('General rehearsal, separate audience window, and masked playback', { timeout: 18_000 }, async t => {
  const page = await open(t);
  await page.locator('.operator-options summary').click();
  const popup = page.waitForEvent('popup');
  await button(page, 'Publikumsfenster öffnen').click();
  const audience = await popup;
  await outputIs(audience, 'standby');
  await button(page, 'Generalprobe').click();
  await page.locator('#preflight-results [data-kind=assets]').filter({ hasText: '3 Bilder lesbar' }).waitFor();
  await byId(page, 'preflight-pattern').click();
  await outputIs(audience, 'text');
  await byId(page, 'close-preflight').click();
  await outputIs(audience, 'standby');

  await page.locator('#image-focus-setting summary').click();
  await page.waitForFunction(() => document.querySelector('#focus-source')?.naturalWidth > 0);
  const preview = page.locator('#preview-viewport img.is-current');
  const measure = () => preview.evaluate(el => {
    const r=el.getBoundingClientRect(),frame=el.parentElement.getBoundingClientRect();
    return [r.width,r.height,frame.width,frame.height,getComputedStyle(el).objectFit,getComputedStyle(el).transform];
  });
  const before = await measure();
  await byId(page, 'focus-source').scrollIntoViewIfNeeded();
  const box = await byId(page, 'focus-source').boundingBox();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();
  await page.mouse.move(box.x+box.width+12,box.y+box.height*.5,{steps:6});
  assert.equal(await byId(page, 'focus-x').inputValue(),'100');
  await page.mouse.up();
  assert.deepEqual(await measure(),before);
  const focus = '100% '+ await byId(page, 'focus-y').inputValue() +'%';
  assert.equal(await preview.evaluate(el => el.style.objectPosition),focus);
  await byId(page, 'open-sections').click();
  const phases = page.locator('#section-editor fieldset').first().locator('select');
  await phases.nth(0).selectOption('before');
  await phases.nth(2).selectOption('after');
  await byId(page, 'close-sections').click();

  await start(page);
  await outputIs(audience, 'image');
  const image = audience.locator('#output-image img');
  assert.equal(await image.getAttribute('alt'), 'Rot.png');
  assert.equal(await image.evaluate(el => el.style.objectPosition), focus);
  assert.equal(await page.locator('#section-switcher button').count(), 3);
  assert.doesNotMatch(await byId(page, 'section-switcher').textContent(), /Pause/);
  for (const [key, mode] of [['k', 'black'], ['w', 'standby']]) {
    await page.keyboard.press(key);
    await outputIs(audience, mode);
    await page.keyboard.press(key);
    await outputIs(audience, 'image');
    assert.equal(await image.getAttribute('alt'), 'Rot.png');
  }
  await page.locator('#section-switcher button').last().click();
  await audience.locator('#output-image img[alt="Gruen.png"]').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await outputIs(audience, 'standby');
});

test('Search and edit the gallery without losing a linked photo on ZIP round-trip', { timeout: 18_000 }, async t => {
  const page = await open(t);
  const uploadInput = byId(page, 'image-files');
  await uploadInput.setInputFiles([upload('Rot.png'), upload('Blau.png')]);
  await page.waitForFunction(() => document.querySelector('#collection-count').textContent === '2 Bilder' &&
    !document.querySelector('#launch').disabled);
  await byId(page, 'open-text-editor').click();
  await byId(page, 'add-text-slide').click();
  await byId(page, 'text-title').fill('Bild 2');
  await page.locator('#text-preview-image[alt="Blau.png"]').waitFor();
  await byId(page, 'finish-text-editor').click();

  await byId(page, 'manage-images').click();
  const cards = page.locator('#picker-grid .picker-card');
  await byId(page, 'picker-search').fill('Blau');
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.locator('.reorder-handle').isDisabled(), true);
  await byId(page, 'picker-search').clear();
  await cards.nth(1).locator('.reorder-handle').press('ArrowLeft');
  await cards.first().getByRole('button', { name: /entfernen$/ }).click();
  assert.equal(await cards.count(), 1);
  await byId(page, 'picker-undo').click();
  assert.equal(await cards.count(), 2);
  await byId(page, 'close-picker').click();
  await byId(page, 'open-text-editor').click();
  await page.locator('#text-preview-image[alt="Blau.png"]').waitFor();
  await byId(page, 'finish-text-editor').click();

  await byId(page, 'project-save').click();
  await byId(page, 'project-name').fill('Regression');
  const downloading = page.waitForEvent('download');
  await byId(page, 'project-confirm').click();
  const download = await downloading;
  const archive = await readFile(await download.path());
  const fresh = await open(t);
  await byId(fresh, 'project-file').setInputFiles({ name: 'Regression.zip', buffer: archive, mimeType: 'application/zip' });
  await button(fresh, 'Diashow übernehmen').click();
  await fresh.waitForFunction(() => document.querySelector('#collection-count').textContent === '2 Bilder' &&
    !document.querySelector('#launch').disabled);
  await byId(fresh, 'open-text-editor').click();
  await fresh.locator('#text-preview-image[alt="Blau.png"]').waitFor();
});

test('Browser save failure retains the last committed images and the newest unsaved edit', { timeout: 18_000 }, async t => {
  const page = await open(t);
  const uploadInput = byId(page, 'image-files');
  await uploadInput.setInputFiles([upload('Rot.png')]);
  await page.waitForFunction(() => document.querySelector('#collection-name').textContent.includes('gespeichert'));
  const readMedia = () => page.evaluate(async () => {
    const { readRecord } = await import('/portfolio/diashow/storage.mjs');
    const record = await readRecord('media');
    return { revision: record.revision, names: record.data.images.map(image => image.name) };
  });
  const before = await readMedia();
  assert.deepEqual(before.names, ['Rot.png']);
  const guarded = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.equal(await guarded(), false);
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    window.restoreWrites = () => { IDBDatabase.prototype.transaction = original; };
    IDBDatabase.prototype.transaction = function (stores, mode, ...args) {
      if (mode === 'readwrite') throw new DOMException('Simulated quota error', 'QuotaExceededError');
      return original.call(this, stores, mode, ...args);
    };
  });
  await uploadInput.setInputFiles([upload('Blau.png')]);
  await byId(page, 'media-storage-error').waitFor();
  assert.equal(await guarded(), true);
  assert.deepEqual(await readMedia(), before);
  assert(await byId(page, 'project-save').isEnabled());
  await uploadInput.setInputFiles([upload('Gruen.png')]);
  await page.waitForFunction(() => document.querySelector('#preview-viewport img.is-current')?.alt.endsWith('Bild 1 von 1') &&
    document.querySelector('#launch').disabled === false);
  assert.equal(await guarded(), true);
  assert(await byId(page, 'media-storage-error').isVisible());
  assert.deepEqual(await readMedia(), before);
  await page.evaluate(() => window.restoreWrites());
  await byId(page, 'media-storage-retry').click();
  await page.waitForFunction(() => document.querySelector('#collection-name').textContent.includes('gespeichert'));
  assert.deepEqual((await readMedia()).names, ['Gruen.png']);
  assert.equal(await guarded(), false);
  // Another tab's newer record must not be overwritten by Retry.
  await page.evaluate(async () => {
    const { readRecord, writeRecord } = await import('/portfolio/diashow/storage.mjs');
    const media = await readRecord('media');
    await writeRecord('media', media.data, media.revision);
  });
  const newer = await readMedia();
  await uploadInput.setInputFiles([upload('Blau.png')]);
  await byId(page, 'media-storage-error').waitFor();
  assert.match(await byId(page, 'media-storage-error').textContent(), /anderer Tab/);
  await byId(page, 'media-storage-retry').click();
  await page.waitForFunction(() => !document.querySelector('#media-storage-retry').disabled);
  assert.deepEqual(await readMedia(), newer);
  assert.equal(await guarded(), true);
});

test('A saved start time stays on its intended date across reload and midnight', { timeout: 18_000 }, async t => {
  const page = await open(t);
  await page.clock.setFixedTime(new Date('2026-12-10T23:57:00+01:00'));
  await byId(page, 'scheduled').check();
  await byId(page, 'start-time').fill('23:59');
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('noe.diashow.settings.v1')));
  assert.equal(first.scheduledAt, Date.parse('2026-12-10T23:59:00+01:00'));
  await page.waitForFunction(async expected => {
    const { readRecord } = await import('/portfolio/diashow/storage.mjs');
    return (await readRecord('layout-irland-v1'))?.data?.settings?.scheduledAt === expected;
  }, first.scheduledAt);
  await page.clock.setFixedTime(new Date('2026-12-11T00:01:00+01:00'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#launch').disabled);
  assert.equal(await byId(page, 'schedule-day').textContent(), '10.12.2026');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('noe.diashow.settings.v1')).scheduledAt), first.scheduledAt);
  await button(page, 'Diashow starten').click();
  await byId(page, 'missed-start-dialog').waitFor();
  await button(page, 'Heute warten').click();
  await byId(page, 'presentation-dialog').waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('noe.diashow.settings.v1')).scheduledAt), Date.parse('2026-12-11T23:59:00+01:00'));
});

test('Legacy saved start times require explicit confirmation, never silently defer', { timeout: 18_000 }, async t => {
  const page = await open(t);
  await page.clock.setFixedTime(new Date('2026-12-10T17:02:00+01:00'));
  await page.evaluate(async () => {
    const { readRecord, writeRecord } = await import('/portfolio/diashow/storage.mjs');
    const layout = await readRecord('layout-irland-v1');
    const settings = { seconds: 60, fit: 'cover', scheduled: true, startTime: '17:00', name: 'Diashow' };
    localStorage.setItem('noe.diashow.settings.v1', JSON.stringify(settings));
    if (layout) await writeRecord('layout-irland-v1', { ...layout.data, settings }, layout.revision);
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('#launch').disabled);
  assert.match(await byId(page, 'schedule-note').textContent(), /Datum fehlt/);
  await button(page, 'Diashow starten').click();
  await byId(page, 'missed-start-dialog').waitFor();
  assert.equal(await byId(page, 'missed-start-title').textContent(), 'Startzeit bestätigen');
  await button(page, 'Jetzt starten').click();
  await current(page).waitFor({ state: 'attached' });
  assert.equal(await current(page).getAttribute('alt'), 'Rot.png');
});

test('Projector has its own session wake lock and next image follows the selected section', { timeout: 18_000 }, async t => {
  const page = await open(t);
  await page.locator('.operator-options summary').click();
  const popup = page.waitForEvent('popup');
  await button(page, 'Publikumsfenster öffnen').click();
  const audience = await popup; await outputIs(audience, 'standby');
  assert.equal(await audience.evaluate(() => window.testWakeLocks.length), 0, 'idle audience does not keep a screen awake');
  await audience.evaluate(() => {
    window.outputMessages = [];
    window.addEventListener('message', ({ data }) => { if (data?.type === 'mkw-diashow-output') window.outputMessages.push(data); });
    // Real browser visibility is platform-dependent in headless tests.
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
  await byId(page, 'open-sections').click();
  const phases = page.locator('#section-editor fieldset').first().locator('select');
  await phases.nth(0).selectOption('before');
  await phases.nth(2).selectOption('before');
  await phases.nth(1).selectOption('after');
  await byId(page, 'close-sections').click();
  await start(page);
  await outputIs(audience, 'image');
  await audience.waitForFunction(() => window.testWakeLocks.some(lock => !lock.released));
  await page.locator('#section-switcher').getByRole('button', { name: 'Vor dem Konzert' }).click();
  await audience.waitForFunction(() => {
    const last = window.outputMessages.at(-1);
    return last?.payload.positionKey?.startsWith('before:') && last.nextSrc?.endsWith('Gruen.png');
  });
  await page.keyboard.press('ArrowRight');
  await audience.locator('#output-image img[alt="Gruen.png"]').waitFor({ state: 'visible' });
  await page.keyboard.press('k'); await outputIs(audience, 'black');
  assert.equal(await audience.evaluate(() => window.testWakeLocks.filter(lock => !lock.released).length), 1);
  await page.keyboard.press('k'); await outputIs(audience, 'image');

  // Visibility change after a system release reacquires the audience's own lock.
  const count = await audience.evaluate(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const lock = window.testWakeLocks.at(-1);
    await lock.release(); return window.testWakeLocks.length;
  });
  await audience.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await audience.waitForFunction(previous => window.testWakeLocks.length > previous && !window.testWakeLocks.at(-1).released, count);
  await page.evaluate(() => {
    window.outputPulses = 0;
    window.addEventListener('message', ({ data }) => { if (data?.type === 'mkw-diashow-output-tick') window.outputPulses++; });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  });
  await page.waitForFunction(() => window.outputPulses > 0);
  await page.evaluate(() => { delete document.hidden; });
  await page.keyboard.press('Escape'); await outputIs(audience, 'standby');
  await audience.waitForFunction(() => window.testWakeLocks.every(lock => lock.released));
});

test('A late audience decode cannot replace a newer slide', { timeout: 18_000 }, async t => {
  const page = await open(t);
  await page.locator('.operator-options summary').click();
  const popup = page.waitForEvent('popup');
  await button(page, 'Publikumsfenster öffnen').click();
  const audience = await popup; await outputIs(audience, 'standby');
  await audience.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    window.delayedDecodes = [];
    HTMLImageElement.prototype.decode = function () {
      if (this.src.endsWith('Blau.png')) return new Promise(resolve => window.delayedDecodes.push(resolve));
      return original.call(this);
    };
    window.seenBlue = false;
    new MutationObserver(() => {
      if (document.querySelector('#output-image img[alt="Blau.png"]')) window.seenBlue = true;
    }).observe(document.querySelector('#output-image'), { childList: true });
  });
  await start(page);
  await audience.locator('#output-image img[alt="Rot.png"]').waitFor({ state: 'visible' });
  await page.keyboard.press('ArrowRight');
  await audience.waitForFunction(() => window.delayedDecodes.length >= 2);
  await page.keyboard.press('ArrowRight');
  await audience.locator('#output-image img[alt="Gruen.png"]').waitFor({ state: 'visible' });
  const stayed = await audience.evaluate(async () => {
    for (const resolve of window.delayedDecodes.splice(0)) resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
    return !window.seenBlue && document.querySelector('#output-image img')?.alt === 'Gruen.png';
  });
  assert.equal(stayed, true);
});

test('300 distinct photos import and round-trip through the actual ZIP worker', { timeout: 60_000 }, async t => {
  const page = await open(t);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = 64; canvas.height = 48;
    const photos = new DataTransfer();
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = '#f6dec5'; ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = '#1f5e48';
      for (let bit = 0; bit < 9; bit++) if (i & (1 << bit)) ctx.fillRect(4 + bit % 3 * 20, 4 + Math.floor(bit / 3) * 14, 12, 9);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      photos.items.add(new File([blob], 'Foto-' + (i + 1) + '.png', {type:'image/png'}));
    }
    const input = document.querySelector('#image-files'); input.files = photos.files;
    input.dispatchEvent(new Event('change', { bubbles:true }));
  });
  await page.waitForFunction(() => document.querySelector('#collection-count').textContent === '300 Bilder' &&
    !document.querySelector('#launch').disabled, null, {timeout:30_000});
  const download = async page => {
    await byId(page, 'project-save').click();
    await byId(page, 'project-name').fill('300 Fotos');
    const pending = page.waitForEvent('download', {timeout:20_000});
    await byId(page, 'project-confirm').click();
    return readFile(await (await pending).path());
  };
  const archive = await download(page);
  const { openZip } = await import('../zip.mjs'), { loadProject } = await import('../project.mjs');
  const zip = await openZip(new Blob([archive]));
  assert.equal(zip.entries.size, 301);
  assert.equal([...zip.entries.values()].filter(entry => entry.name.startsWith('bilder/') && entry.method === 0).length, 300);
  const original = await loadProject(new Blob([archive]));
  const fresh = await open(t);
  await byId(fresh, 'project-file').setInputFiles({name:'300 Fotos.zip',buffer:archive,mimeType:'application/zip'});
  await button(fresh, 'Diashow übernehmen').click({timeout:20_000});
  await fresh.waitForFunction(() => document.querySelector('#collection-count').textContent === '300 Bilder' &&
    !document.querySelector('#launch').disabled, null, {timeout:20_000});
  const recovered = await loadProject(new Blob([await download(fresh)]));
  assert.deepEqual(recovered.images.map(i => [i.id,i.name,i.sha256,i.width,i.height]),
    original.images.map(i => [i.id,i.name,i.sha256,i.width,i.height]));
});

test('oversized source images are rejected before decoding and a stalled decode does not replace the album', {timeout:18_000}, async t => {
  const page = await open(t);
  const input = byId(page, 'image-files');
  await input.setInputFiles([upload('Rot.png'),upload('Blau.png')]);
  await page.waitForFunction(() => document.querySelector('#collection-count').textContent === '2 Bilder' &&
    !document.querySelector('#launch').disabled);
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    window.sourceDecodes = 0;
    const sources = new Set(), create = URL.createObjectURL;
    URL.createObjectURL = function(blob) {
      const url = create.call(this,blob);
      if(blob instanceof File && /^(riesig|stockend)\.png$/i.test(blob.name)) sources.add(url);
      return url;
    };
    HTMLImageElement.prototype.decode = function() {
      if(sources.has(this.src)) {
        window.sourceDecodes++;
        if(window.stallImport) return new Promise(()=>{});
        return Promise.reject(Error('Testdecoder'));
      }
      return decode.call(this);
    };
    const timeout = window.setTimeout;
    window.setTimeout = (fn,ms,...args)=>timeout(fn,ms===12000&&window.stallImport?20:ms,...args);
  });
  const huge = Buffer.from(photos['Rot.png']); huge.writeUInt32BE(20000,16); huge.writeUInt32BE(20000,20);
  await input.setInputFiles(upload('riesig.png',huge));
  await page.waitForFunction(() => document.querySelector('#import-status').textContent.includes('riesig.png') && !document.querySelector('#launch').disabled);
  assert.equal(await page.evaluate(()=>window.sourceDecodes),0);
  assert.equal(await byId(page,'collection-count').textContent(),'2 Bilder');
  await page.evaluate(()=>window.stallImport=true);
  await input.setInputFiles(upload('stockend.png',photos['Rot.png']));
  await page.waitForFunction(() => document.querySelector('#import-status').textContent.includes('stockend.png') && !document.querySelector('#launch').disabled);
  assert.equal(await page.evaluate(()=>window.sourceDecodes),1);
  assert.equal(await byId(page,'collection-count').textContent(),'2 Bilder');
  await page.evaluate(()=>window.stallImport=false);
  // Archive claims a normal 32x20 photo, but the real header is larger than the prepared-image limit.
  const {saveProject}=await import('../project.mjs');
  const archivePNG=Buffer.from(photos['Rot.png']);archivePNG.writeUInt32BE(5000,16);archivePNG.writeUInt32BE(5000,20);
  const archive=await saveProject({name:'Übergrösse',collection:{id:'test',kind:'custom'},images:[{
    id:'photo-test',name:'bad.png',alt:'',width:32,height:20,file:new Blob([archivePNG],{type:'image/png'})
  }],slides:[],selectedSlideId:null,settings:{seconds:5,fit:'contain',scheduled:false,startTime:'',startImageId:'photo-test',previewImageId:'photo-test'}});
  await byId(page,'project-file').setInputFiles({name:'bad.zip',mimeType:'application/zip',buffer:Buffer.from(await archive.arrayBuffer())});
  await byId(page,'project-error').waitFor({state:'visible'});
  assert.match(await byId(page,'project-error').textContent(),/gross oder ungültig/);
  await byId(page,'project-cancel').click();
  assert.equal(await byId(page,'collection-count').textContent(),'2 Bilder');
  // Native valid JPEG, WebP, PNG and AVIF remain accepted, including an empty JPEG MIME.
  await page.evaluate(async () => {
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=20;
    const ctx=canvas.getContext('2d'),dt=new DataTransfer();
    for(const [ext,type,colour] of [['jpg','image/jpeg','#345678'],['webp','image/webp','#abc012'],['png','image/png','#255678']]){
      ctx.fillStyle=colour;ctx.fillRect(0,0,32,20);
      const blob=await new Promise(r=>canvas.toBlob(r,type));
      dt.items.add(new File([blob],'ok.'+ext,{type:ext==='jpg'?'':type}));
    }
    const bytes=Uint8Array.from(atob('AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAdAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAgAAAAFAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAlbWRhdAoGGBE/NsAgMhMYAAAAUAAAAALl1zvfFr3MGFzI'),c=>c.charCodeAt(0));
    dt.items.add(new File([bytes],'ok.avif',{type:'image/avif'}));
    const input=document.querySelector('#image-files');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>document.querySelector('#collection-count').textContent==='4 Bilder'&&!document.querySelector('#launch').disabled);
});
