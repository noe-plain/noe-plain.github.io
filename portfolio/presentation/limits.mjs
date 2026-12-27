// A .pre has at most 50 slides and 500 unique photos. A slide may reuse all 500.
export const MAX_SLIDES = 50;
export const MAX_PHOTOS = 500;
export const MAX_PER_SHOW = MAX_PHOTOS;
export const MAX_PHOTO_NAME = 160;
export const MAX_PREPARED_PHOTO_BYTES = 20 * 1024 ** 2;
export const MAX_ARCHIVE_MB = 768;
export const MAX_ARCHIVE_BYTES = MAX_ARCHIVE_MB * 1024 ** 2;
// Worst case: 25,000 64-byte IDs with matching focal points, escaped slide text
// (up to six JSON bytes per UTF-16 unit), and 500 escaped photo names.
// 6 MiB covers the complete bounded model; it still caps untrusted JSON allocation.
export const MAX_MANIFEST_BYTES = 6 * 1024 ** 2;
export const MAX_ENTRY_NAME_BYTES = 128;
const MAX_ZIP_OVERHEAD = (MAX_PHOTOS + 1) * (30 + 46 + 2 * MAX_ENTRY_NAME_BYTES) + 22;
// Reserve the bounded manifest and ZIP headers before accepting new photo data.
export const MAX_PROJECT_MEDIA_BYTES = MAX_ARCHIVE_BYTES - MAX_MANIFEST_BYTES - MAX_ZIP_OVERHEAD;
export const mediaFits = (currentBytes, additionalBytes) =>
  Number.isSafeInteger(currentBytes) && Number.isSafeInteger(additionalBytes) &&
  currentBytes >= 0 && additionalBytes >= 0 && currentBytes + additionalBytes <= MAX_PROJECT_MEDIA_BYTES;
