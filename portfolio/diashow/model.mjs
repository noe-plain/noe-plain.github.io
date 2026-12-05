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
    this.count = count; this.baseIndex = wrap(startIndex, count); this.duration = seconds * 1000; this.anchor = startAt; this.pausedAt = null;
  }
  snapshot(now = Date.now()) {
    const clock = this.pausedAt ?? now;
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
}
