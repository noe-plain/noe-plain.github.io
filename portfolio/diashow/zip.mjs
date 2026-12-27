// ZIP32, single disk, STORE/DEFLATE. Binary payloads are processed one at a time.
// fflate 0.8.3 (MIT), vendored locally; no user content is sent to a service.
import { deflateSync, Inflate } from './vendor/fflate.mjs';

export const MAX_ARCHIVE_BYTES = 2 * 1024 ** 3;
export const MAX_ENTRY_BYTES = 50 * 1024 ** 2;
export const MAX_MANIFEST_BYTES = 8 * 1024 ** 2;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const invalid = () => Error('Diese ZIP ist beschädigt oder keine unterstützte Diashow-Datei.');
export const validPath = name => name === 'diashow.json' || /^bilder\/[0-9]{3}-[a-zA-Z0-9_-]{1,120}\.(webp|jpg|png|avif)$/.test(name);
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export class ZipWriter {
  constructor() { this.parts = []; this.directory = []; this.names = new Set(); this.offset = 0; this.total = 0; }
  add(name, bytes, { compress = true } = {}) {
    if (!validPath(name) || this.names.has(name) || this.names.size >= 501 || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_ENTRY_BYTES) throw invalid();
    if (this.total + bytes.length > MAX_ARCHIVE_BYTES) throw Error('Diese Diashow ist zu gross. Höchstens 2 GB sind möglich.');
    const packed = compress ? deflateSync(bytes, { level: 9 }) : bytes;
    const method = packed.length < bytes.length ? 8 : 0, data = method ? packed : bytes;
    const filename = encoder.encode(name), crc = crc32(bytes), header = new Uint8Array(30 + filename.length), local = view(header);
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x800, true); local.setUint16(8, method, true); local.setUint16(12, 33, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, bytes.length, true); local.setUint16(26, filename.length, true); header.set(filename, 30);
    const record = new Uint8Array(46 + filename.length), central = view(record);
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); record.set(header.subarray(4, 26), 6); central.setUint16(28, filename.length, true); central.setUint32(42, this.offset, true); record.set(filename, 46);
    this.total += bytes.length;
    this.names.add(name); this.directory.push(record); this.parts.push(header, new Blob([data])); this.offset += header.length + data.length;
  }
  finish() {
    const length = this.directory.reduce((n, item) => n + item.length, 0), tail = new Uint8Array(22), end = view(tail);
    if (this.offset + length + 22 > MAX_ARCHIVE_BYTES) throw Error('Die ZIP darf höchstens 2 GB gross sein.');
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.names.size, true); end.setUint16(10, this.names.size, true); end.setUint32(12, length, true); end.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...this.directory, tail], { type: 'application/zip' });
  }
}

export async function openZip(file) {
  if (!(file instanceof Blob) || file.size < 22 || file.size > MAX_ARCHIVE_BYTES) throw invalid();
  async function read(offset, length) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > file.size) throw invalid();
    return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
  }
  const end = view(await read(file.size - 22, 22)), count = end.getUint16(10, true), start = end.getUint32(16, true), length = end.getUint32(12, true);
  if (end.getUint32(0, true) !== 0x06054b50 || end.getUint32(4, true) !== 0 || end.getUint16(8, true) !== count || end.getUint16(20, true) || count < 1 || count > 501 || length > 128 * 1024 || start + length !== file.size - 22) throw invalid();
  const directory = await read(start, length), central = view(directory), entries = new Map(); let cursor = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > length || central.getUint32(cursor, true) !== 0x02014b50) throw invalid();
    const flags = central.getUint16(cursor + 8, true), method = central.getUint16(cursor + 10, true), size = central.getUint32(cursor + 24, true), compressed = central.getUint32(cursor + 20, true);
    const nameEnd = cursor + 46 + central.getUint16(cursor + 28, true), next = nameEnd + central.getUint16(cursor + 30, true) + central.getUint16(cursor + 32, true);
    if (flags & ~0x800 || ![0, 8].includes(method) || next > length || central.getUint16(cursor + 34, true) || !size || size > MAX_ENTRY_BYTES || compressed > MAX_ENTRY_BYTES || method === 0 && size !== compressed) throw invalid();
    const name = decoder.decode(directory.subarray(cursor + 46, nameEnd));
    if (!validPath(name) || entries.has(name) || name === 'diashow.json' && size > MAX_MANIFEST_BYTES) throw invalid();
    total += size; if (total > MAX_ARCHIVE_BYTES) throw invalid();
    entries.set(name, { name, flags, method, size, compressed, crc: central.getUint32(cursor + 16, true), offset: central.getUint32(cursor + 42, true) }); cursor = next;
  }
  if (cursor !== length || !entries.has('diashow.json')) throw invalid();
  const ordered = [...entries.values()].sort((a, b) => a.offset - b.offset);
  if (ordered[0].offset !== 0) throw invalid();
  for (const [i, entry] of ordered.entries()) {
    const header = await read(entry.offset, 30), local = view(header), nameLength = local.getUint16(26, true), extraLength = local.getUint16(28, true);
    const payload = entry.offset + 30 + nameLength + extraLength, next = ordered[i + 1]?.offset ?? start;
    if (local.getUint32(0, true) !== 0x04034b50 || local.getUint16(6, true) !== entry.flags || local.getUint16(8, true) !== entry.method || local.getUint32(14, true) !== entry.crc || local.getUint32(18, true) !== entry.compressed || local.getUint32(22, true) !== entry.size || payload + entry.compressed !== next || decoder.decode(await read(entry.offset + 30, nameLength)) !== entry.name) throw invalid();
    entry.payload = payload;
  }
  return {
    entries,
    async read(name) {
      const entry = entries.get(name); if (!entry) throw invalid();
      let bytes;
      if (!entry.method) bytes = await read(entry.payload, entry.compressed);
      else {
        // Bounded streaming output rejects deceptive size headers / ZIP bombs.
        const chunks = []; let size = 0;
        const inflater = new Inflate((chunk) => { size += chunk.length; if (size > entry.size) throw invalid(); chunks.push(chunk); });
        for (let offset = 0; offset < entry.compressed; offset += 16384) inflater.push(await read(entry.payload + offset, Math.min(16384, entry.compressed - offset)), offset + 16384 >= entry.compressed);
        if (size !== entry.size) throw invalid();
        bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      }
      if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) throw Error('Die ZIP-Prüfsumme stimmt nicht. Bitte die Datei erneut auswählen oder eine andere Sicherung verwenden.');
      return bytes;
    }
  };
}
