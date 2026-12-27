export const DEFAULT_DURATION = 60;
export const MAX_IMAGES = 500;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_PIXELS = 100_000_000;
export function durationValue(value) {
  const result = Number(value);
  return String(value).trim() && Number.isInteger(result) && result >= 1 && result <= 3600 ? result : null;
}
export function wrap(index, count) { return count > 0 ? ((index % count) + count) % count : 0; }
export function moveImage(images, from, to) {
  if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < images.length)) throw new RangeError('Ungültige Bildposition.');
  const result = [...images], [image] = result.splice(from, 1);
  result.splice(to, 0, image);
  return result;
}
export function clockLabel(milliseconds) {
  return new Date(milliseconds).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
}
export function scheduleTime(value, now = Date.now()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number), date = new Date(now);
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() < Math.floor(now / 60000) * 60000) date.setDate(date.getDate() + 1);
  return Math.max(now, date.getTime());
}
// Persist the chosen instant, not a relative "next occurrence" on reload.
export function validScheduledAt(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 253402300799999;
}
export function scheduleDayLabel(value, now = Date.now()) {
  if (!validScheduledAt(value)) return '';
  const date = new Date(value), today = new Date(now), tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Heute';
  if (date.toDateString() === tomorrow.toDateString()) return 'Morgen';
  return date.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function pointerTravelled(origin, point, threshold = 50) {
  return !!origin && !!point && Number.isFinite(origin.x) && Number.isFinite(origin.y) && Number.isFinite(point.x) && Number.isFinite(point.y) && Math.hypot(point.x - origin.x, point.y - origin.y) >= threshold;
}
export function imageFileError(file) {
  if (!/\.(?:jpe?g|png|webp|avif)$/i.test(file.name) || file.type && !/^image\/(?:jpeg|png|webp|avif)$/i.test(file.type)) return 'Bitte JPG, PNG, WebP oder AVIF verwenden.';
  if (!file.size) return 'Die Datei ist leer.';
  if (file.size > MAX_FILE_BYTES) return 'Ein Bild darf höchstens 50 MB gross sein.';
  return '';
}
export class Playback {
  constructor(count, { startIndex = 0, seconds = DEFAULT_DURATION, startAt = Date.now() } = {}) {
    if (!Number.isInteger(count) || count < 1 || !durationValue(seconds) || !Number.isFinite(startAt)) throw new RangeError('Ungültige Diashow-Einstellungen.');
    this.count = count; this.baseIndex = wrap(startIndex, count); this.duration = seconds * 1000; this.anchor = startAt; this.pausedAt = null; this.suspendedAt = null;
  }
  snapshot(now = Date.now()) {
    const clock = this.pausedAt ?? this.suspendedAt ?? now;
    const elapsed = Math.max(0, clock - this.anchor), waiting = clock < this.anchor;
    return { index: wrap(this.baseIndex + Math.floor(elapsed / this.duration), this.count), waiting, paused: this.pausedAt !== null, untilStart: Math.max(0, this.anchor - clock), remaining: waiting ? this.duration : this.duration - elapsed % this.duration };
  }
  step(amount, now = Date.now()) {
    const current = this.snapshot(now);
    this.baseIndex = wrap(current.index + amount, this.count); this.anchor = now;
    if (this.pausedAt !== null) this.pausedAt = now;
    return this.snapshot(now);
  }
  startNow(now = Date.now()) { this.baseIndex = this.snapshot(now).index; this.anchor = now; this.pausedAt = null; return this.snapshot(now); }
  togglePause(now = Date.now()) {
    if (this.snapshot(now).waiting) return this.snapshot(now);
    if (this.pausedAt === null) this.pausedAt = now;
    else { this.anchor += now - this.pausedAt; this.pausedAt = null; }
    return this.snapshot(now);
  }
  suspend(now = Date.now()) { if (this.suspendedAt === null) this.suspendedAt = now; }
  resume(now = Date.now()) {
    if (this.suspendedAt === null) return;
    const elapsed = Math.max(0, now - this.suspendedAt);
    // A scheduled start remains a wall-clock deadline; returning after it starts on the held picture.
    this.anchor = this.anchor > this.suspendedAt ? Math.max(this.anchor, now) : this.anchor + elapsed;
    if (this.pausedAt !== null) this.pausedAt += elapsed;
    this.suspendedAt = null;
  }
}

export class PresentationSession {
  constructor(imageCount, textCount, { mode = 'images', textIndex = 0, now = Date.now(), ...options } = {}) {
    if (!Number.isInteger(imageCount) || imageCount < 0) throw new RangeError('Ungültige Bilder.');
    if (!Number.isInteger(textCount) || textCount < 0) throw new RangeError('Ungültige Textfolien.');
    this.images = imageCount > 0 ? new Playback(imageCount, options) : null;
    this.textCount = textCount; this.textIndex = wrap(textIndex, textCount); this.mode = 'images'; this.textsVisited = false;
    if (mode === 'texts' || !this.images) this.switchMode('texts', now);
    if (!this.images && !textCount) throw new RangeError('Keine Folien vorhanden.');
  }
  switchMode(mode, now = Date.now()) {
    if (!['images', 'texts'].includes(mode) || mode === this.mode || mode === 'images' && !this.images || mode === 'texts' && !this.textCount) return false;
    if (mode === 'texts') this.images?.suspend(now); else this.images?.resume(now);
    if (mode === 'texts') this.textsVisited = true;
    this.mode = mode; return true;
  }
  textAction(now = Date.now(), { restart = false, resume = false } = {}) {
    if (!this.textCount) return false;
    if (!restart && !resume && this.textsVisited && this.textIndex === this.textCount - 1) return false;
    const previous = this.textIndex, wasText = this.mode === 'texts';
    if (restart || !this.textsVisited) this.textIndex = 0;
    else if (!resume) this.textIndex = Math.min(this.textCount - 1, this.textIndex + 1);
    if (!wasText) this.switchMode('texts', now);
    return !wasText || previous !== this.textIndex || restart || resume;
  }
  snapshot(now = Date.now()) {
    return this.mode === 'images' ? { ...this.images.snapshot(now), mode: 'images', count: this.images.count, manual: false } : { mode: 'texts', index: this.textIndex, count: this.textCount, manual: true, paused: false, waiting: false };
  }
  step(amount, now = Date.now()) {
    if (this.mode === 'texts') this.textIndex = Math.max(0, Math.min(this.textCount - 1, this.textIndex + amount));
    else if (this.images.snapshot(now).waiting) return false;
    else this.images.step(amount, now);
  }
  seek(index, now = Date.now()) {
    if (this.mode === 'texts') this.textIndex = Math.max(0, Math.min(this.textCount - 1, index));
    else if (!this.images.snapshot(now).waiting) this.images.step(index - this.images.snapshot(now).index, now);
  }
  togglePause(now = Date.now()) { return this.mode === 'images' ? this.images.togglePause(now) : null; }
  startNow(now = Date.now()) { if (this.mode === 'images') this.images.startNow(now); }
}
