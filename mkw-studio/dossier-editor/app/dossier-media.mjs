import { sha256 } from "../../studio/static/mkw-zip/zip-reader.mjs";

import { coverLayout, photoCrop, mirrorCoverPhoto, contrastRegion, coverInk } from "./dossier-cover.mjs";

export const formats = Object.freeze({
  auto: "Originalformat",
  wide: "Querformat (16:9)",
  square: "Quadrat",
  portrait: "Hochformat (3:4)",
});
export const ratios = Object.freeze({
  wide: 16 / 9,
  square: 1,
  portrait: 3 / 4,
});
const maxFile = 50 * 1024 ** 2;
const bad = () =>
  new Error(
    "Wähle ein gültiges JPG-, PNG- oder WebP-Bild (bis 50 MB und 40 Megapixel).",
  );

export function rasterInfo(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (offset, ...values) =>
    values.every((value, i) => bytes[offset + i] === value);
  const tag = (offset, s) =>
    at(offset, ...Array.from(s, (c) => c.charCodeAt(0)));
  let width, height, mime;
  if (
    bytes.length >= 33 &&
    at(0, 137, 80, 78, 71, 13, 10, 26, 10) &&
    v.getUint32(8) === 13 &&
    tag(12, "IHDR")
  ) {
    mime = "image/png";
    width = v.getUint32(16);
    height = v.getUint32(20);
  } else if (at(0, 255, 216, 255)) {
    mime = "image/jpeg";
    let p = 2;
    while (p + 4 <= bytes.length && bytes[p++] === 255) {
      while (bytes[p] === 255) p++;
      if (p + 3 > bytes.length) break;
      const marker = bytes[p++];
      if (marker === 0xda || marker === 0xd9 || marker === 0) break;
      const len = v.getUint16(p);
      if (len < 2 || p + len > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && len >= 8) {
        height = v.getUint16(p + 3);
        width = v.getUint16(p + 5);
        break;
      }
      p += len;
    }
  } else if (
    bytes.length >= 30 &&
    tag(0, "RIFF") &&
    tag(8, "WEBP") &&
    v.getUint32(4, true) + 8 === bytes.length &&
    v.getUint32(16, true) <= bytes.length - 20
  ) {
    mime = "image/webp";
    if (tag(12, "VP8X") && v.getUint32(16, true) === 10 && !(bytes[20] & 2)) {
      width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    } else if (
      tag(12, "VP8L") &&
      v.getUint32(16, true) >= 5 &&
      bytes[20] === 47
    ) {
      const size = v.getUint32(21, true);
      width = (size & 0x3fff) + 1;
      height = ((size >>> 14) & 0x3fff) + 1;
    } else if (
      tag(12, "VP8 ") &&
      v.getUint32(16, true) >= 10 &&
      at(23, 157, 1, 42)
    ) {
      width = v.getUint16(26, true) & 0x3fff;
      height = v.getUint16(28, true) & 0x3fff;
    }
  }
  if (
    !width ||
    !height ||
    width > 16000 ||
    height > 16000 ||
    width * height > 40000000
  )
    throw bad();
  return { mime, width, height };
}

export async function importRaster(file) {
  if (!(file instanceof Blob) || !file.size || file.size > maxFile) throw bad();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = rasterInfo(bytes);
  const blob = file.slice(0, file.size, info.mime);
  let image;
  try {
    image = await createImageBitmap(blob, { resizeWidth: 1, resizeHeight: 1 });
  } catch {
    throw bad();
  } finally {
    image?.close();
  }
  return {
    blob,
    meta: {
      ...info,
      hash: await sha256(bytes),
      bytes: file.size,
      name: (file.name || "Bild").slice(0, 250),
    },
  };
}

export function cropRaster(width, height, { format, focus }) {
  const ratio = ratios[format] ?? width / height;
  const w = Math.min(width, height * ratio);
  const h = Math.min(height, width / ratio);
  return {
    x: (width - w) * focus.x,
    y: (height - h) * focus.y,
    w,
    h,
  };
}

const pdfProfiles = Object.freeze({
  mail: Object.freeze({ edge: 1000, quality: 0.76, compressOpaque: true }),
  high: Object.freeze({ edge: 3000, quality: 0.95, compressOpaque: false }),
});

export async function pdfRaster(blob, placement, profile = "high", {cover = false, checkCurrent = () => {}} = {}) {
  if (!Object.hasOwn(pdfProfiles, profile))
    throw new Error("Unbekannte PDF-Qualität.");
  if (!(blob instanceof Blob) || !blob.size || blob.size > maxFile) throw bad();
  const options = pdfProfiles[profile];
  const info = rasterInfo(new Uint8Array(await blob.arrayBuffer()));
  checkCurrent();
  const bitmap = await createImageBitmap(blob);
  try {
    checkCurrent();
    const { x, y, w, h } = cover ? photoCrop(bitmap.width, bitmap.height, placement.focus)
      : cropRaster(bitmap.width, bitmap.height, placement);
    const scale = Math.min(1, options.edge / Math.max(w, h));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(w * scale)),
      Math.max(1, Math.round(h * scale)),
    );
    const context = canvas.getContext("2d", {
      willReadFrequently: options.compressOpaque,
    });
    context.imageSmoothingQuality = "high";
    let coverInks;
    if (cover) {
      mirrorCoverPhoto(context, bitmap, placement.focus, canvas);
      coverInks = Object.fromEntries(["logo", "title", "credit"].map((key) => {
        const rect = contrastRegion(canvas.width, canvas.height, coverLayout[key], key === "logo" ? coverLayout.contrastMargin : 0);
        return [key, coverInk(context.getImageData(rect.x, rect.y, rect.w, rect.h).data)];
      }));
    } else {
      context.drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height);
    }
    let opaque = cover || info.mime === "image/jpeg";
    if (!opaque && options.compressOpaque) {
      const alpha = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      ).data;
      opaque = true;
      for (let i = 3; i < alpha.length; i += 4) {
        if (alpha[i] !== 255) {
          opaque = false;
          break;
        }
      }
    }
    const mime = opaque ? "image/jpeg" : "image/png";
    return {
      bytes: new Uint8Array(
        await (
          await canvas.convertToBlob({ type: mime, quality: options.quality })
        ).arrayBuffer(),
      ),
      ext: opaque ? "jpg" : "png",
      pixels: [canvas.width, canvas.height],
      sourcePixels: [w, h],
      ...(coverInks ? { coverInks } : {}),
      // The two profiles change sampling, not the page-space aspect ratio.
      ratio: w / h,
    };
  } finally {
    bitmap.close();
  }
}
