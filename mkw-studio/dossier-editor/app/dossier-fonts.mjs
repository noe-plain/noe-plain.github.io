const limit = 5 * 1024 * 1024;
const maxFaces = 4;
const invalid = () => new Error("Wähle gültige, einzelne OTF- oder TTF-Schriftdateien.");

export function fontInfo(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12 || bytes.length > limit) throw invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = (at) => view.getUint16(at);
  const u32 = (at) => view.getUint32(at);
  if (![0x00010000, 0x4f54544f].includes(u32(0))) throw invalid();
  const count = u16(4), tables = new Map();
  if (count < 1 || count > 128 || 12 + count * 16 > bytes.length) throw invalid();
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16, id = u32(at), offset = u32(at + 8), length = u32(at + 12);
    if (offset > bytes.length || length > bytes.length - offset || tables.has(id)) throw invalid();
    tables.set(id, { offset, length });
  }
  const os = tables.get(0x4f532f32), name = tables.get(0x6e616d65);
  if (!os || os.length < 10 || !name || name.length < 6 || tables.has(0x66766172)) throw invalid();
  const embedding = u16(os.offset + 8);
  // Only the unambiguous flags compatible with a subset embedded into a
  // finished PDF. This technical check does not substitute for the licence.
  if (![0, 4, 8].includes(embedding))
    throw new Error("Diese Schriftdatei erlaubt die benötigte PDF-Einbettung als Teilschrift nicht.");
  const start = name.offset, records = u16(start + 2), data = u16(start + 4);
  if (records > 1024 || data > name.length || data < 6 + records * 12) throw invalid();
  const decoder = new TextDecoder("utf-16be", { fatal: true });
  let selected;
  for (let i = 0; i < records; i++) {
    const at = start + 6 + i * 12, platform = u16(at), language = u16(at + 4);
    const kind = u16(at + 6), length = u16(at + 8), offset = u16(at + 10);
    if ((kind !== 16 && kind !== 1) || (platform !== 3 && platform !== 0)) continue;
    if (!length || length > 240 || length % 2 || data + offset + length > name.length) continue;
    const rank = (kind === 16 ? 4 : 0) + (language === 1033 ? 2 : 0) + (platform === 3 ? 1 : 0);
    if (selected?.rank >= rank) continue;
    let family;
    try { family = decoder.decode(bytes.subarray(start + data + offset, start + data + offset + length)).trim(); }
    catch { continue; }
    if (!family || /[\p{Cc}\p{Cf}]/u.test(family)) continue;
    selected = { family, rank };
  }
  if (!selected) throw invalid();
  return { family: selected.family };
}

export async function localFontFamily(files) {
  if (!files.length) return null;
  if (files.length > maxFaces) throw new Error("Pro Schriftfamilie sind bis zu vier Schnitte möglich.");
  let family;
  const faces = [];
  for (const file of files) {
    if (file.size > limit) throw invalid();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { family: name } = fontInfo(bytes);
    if (family && family !== name) throw new Error("Wähle in dieser Gruppe nur Schnitte derselben Schriftfamilie.");
    family = name;
    // Let the browser validate before passing bytes to the PDF worker.
    const probe = new FontFace("Dossier Font Probe", bytes.buffer);
    try { await probe.load(); } catch { throw invalid(); }
    faces.push(bytes);
  }
  return { family, faces };
}
