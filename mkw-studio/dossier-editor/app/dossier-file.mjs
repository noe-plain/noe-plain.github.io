// Portable v1: plain UTF-8 project.json and content-addressed media in STORED ZIP.
import { readDossier } from "./dossier-model.mjs";
import { crc32, sha256 } from "../../studio/static/mkw-zip/zip-reader.mjs";
import { archiveBlob } from "../../studio/static/mkw-zip/zip-writer.mjs";

const maxArchive = 128 * 1024 ** 2;
const maxJSON = 4 * 1024 ** 2;
const mime = "application/zip";
const entryLimit = 251;
const entryName = /^(project\.json|media\/[a-f0-9]{64}\.bin)$/;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const encode = new TextEncoder();
const invalid = () =>
  Error("Die Dossierdatei ist beschädigt oder hat ein unbekanntes Format.");
const mediaPath = (hash) => "media/" + hash + ".bin";
const view = (bytes) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function matches(bytes, type) {
  const chunk = (...parts) => parts.every((n, i) => bytes[i] === n);
  if (type === "image/png") return chunk(137, 80, 78, 71, 13, 10, 26, 10);
  if (type === "image/jpeg") return chunk(255, 216, 255);
  if (type === "image/webp")
    return (
      chunk(82, 73, 70, 70) &&
      bytes[8] === 87 &&
      bytes[9] === 69 &&
      bytes[10] === 66 &&
      bytes[11] === 80
    );
  // Active SVG is deliberately not accepted at the file boundary, pending a
  // separately verified vector sanitizer/normalization path.
  return false;
}
async function checkedAsset(blob, meta) {
  if (
    !(blob instanceof Blob) ||
    blob.size !== meta.bytes ||
    !matches(new Uint8Array(await blob.slice(0, 12).arrayBuffer()), meta.mime)
  )
    throw Error(
      "Ein Bild im Dossier fehlt oder hat ein nicht unterstütztes Format.",
    );
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if ((await sha256(bytes)) !== meta.hash)
    throw Error("Ein Bild im Dossier ist beschädigt.");
  return { blob: blob.slice(0, blob.size, meta.mime), crc: crc32(bytes) };
}

export async function encodeDossier(project, assets = new Map()) {
  const data = readDossier(project);
  const json = encode.encode(JSON.stringify(data));
  let size = json.byteLength + 22;
  if (
    json.byteLength > maxJSON ||
    !(assets instanceof Map) ||
    assets.size !== data.assets.length
  )
    throw invalid();
  for (const meta of data.assets) size += meta.bytes + 220;
  if (size > maxArchive)
    throw Error("Die Dossierdatei wäre grösser als 128 MB.");
  const items = [{ name: "project.json", data: json, crc: crc32(json) }];
  for (const meta of data.assets) {
    const checked = await checkedAsset(assets.get(meta.hash), meta);
    items.push({
      name: mediaPath(meta.hash),
      data: checked.blob,
      crc: checked.crc,
    });
  }
  const zip = archiveBlob(items);
  if (zip.size > maxArchive) throw invalid();
  return zip.slice(0, zip.size, mime);
}

async function catalogue(file) {
  if (!(file instanceof Blob) || file.size < 22 || file.size > maxArchive)
    throw invalid();
  async function chunk(offset, size) {
    if (offset < 0 || size < 0 || offset + size > file.size) throw invalid();
    return new Uint8Array(
      await file.slice(offset, offset + size).arrayBuffer(),
    );
  }
  const end = view(await chunk(file.size - 22, 22));
  const count = end.getUint16(10, true),
    length = end.getUint32(12, true),
    start = end.getUint32(16, true);
  if (
    end.getUint32(0, true) !== 0x06054b50 ||
    end.getUint32(4, true) !== 0 ||
    end.getUint16(8, true) !== count ||
    end.getUint16(20, true) !== 0 ||
    count < 1 ||
    count > entryLimit ||
    length > count * 160 ||
    start + length !== file.size - 22
  )
    throw invalid();
  const central = await chunk(start, length),
    cd = view(central);
  let c = 0,
    local = 0;
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (c + 46 > central.byteLength || cd.getUint32(c, true) !== 0x02014b50)
      throw invalid();
    const flags = cd.getUint16(c + 8, true),
      method = cd.getUint16(c + 10, true);
    const crc = cd.getUint32(c + 16, true),
      packed = cd.getUint32(c + 20, true);
    const len = cd.getUint32(c + 24, true),
      nameLen = cd.getUint16(c + 28, true);
    const offset = cd.getUint32(c + 42, true),
      next = c + 46 + nameLen;
    if (
      (flags !== 0 && flags !== 0x800) ||
      method !== 0 ||
      packed !== len ||
      next > central.byteLength ||
      cd.getUint32(c + 30, true) !== 0 ||
      cd.getUint16(c + 34, true) !== 0 ||
      offset !== local
    )
      throw invalid();
    const name = utf8.decode(central.subarray(c + 46, next));
    if (
      !entryName.test(name) ||
      entries.has(name) ||
      len === 0 ||
      len > (name === "project.json" ? maxJSON : 50 * 1024 ** 2)
    )
      throw invalid();
    const localBytes = await chunk(offset, 30 + nameLen);
    const header = view(localBytes);
    if (
      header.getUint32(0, true) !== 0x04034b50 ||
      header.getUint16(6, true) !== flags ||
      header.getUint16(8, true) !== method ||
      header.getUint32(14, true) !== crc ||
      header.getUint32(18, true) !== len ||
      header.getUint32(22, true) !== len ||
      header.getUint16(26, true) !== nameLen ||
      header.getUint16(28, true) !== 0 ||
      utf8.decode(localBytes.subarray(30)) !== name
    )
      throw invalid();
    const data = offset + 30 + nameLen;
    local = data + len;
    if (local > start) throw invalid();
    entries.set(name, { offset: data, len, crc });
    c = next;
  }
  if (c !== length || local !== start) throw invalid();
  return { entries, chunk };
}

export async function decodeDossier(file) {
  const { entries, chunk } = await catalogue(file);
  const descriptor = entries.get("project.json");
  if (!descriptor) throw invalid();
  const json = await chunk(descriptor.offset, descriptor.len);
  if (crc32(json) !== descriptor.crc) throw invalid();
  let model;
  try {
    model = readDossier(JSON.parse(utf8.decode(json)));
  } catch {
    throw invalid();
  }
  if (entries.size !== model.assets.length + 1) throw invalid();
  const assets = new Map();
  for (const meta of model.assets) {
    const entry = entries.get(mediaPath(meta.hash));
    if (!entry || entry.len !== meta.bytes) throw invalid();
    const { blob, crc } = await checkedAsset(
      file.slice(entry.offset, entry.offset + entry.len),
      meta,
    );
    if (crc !== entry.crc) throw invalid();
    assets.set(meta.hash, blob);
  }
  return { model, assets };
}
