"use strict";

// Encode one board at a time. Bound the archive as well as the canvas so an
// oversized selection can fail cleanly rather than exhausting browser memory.
async function quickExportJPG(
  boards,
  { meta, carousel, campaign, onProgress, signal } = {},
) {
  const maxBytes = 128 * 1024 * 1024, // Same budget as the export preview cache.
    maxFiles = 0xffff, // MKWBrowser.zip writes classic ZIP, not ZIP64.
    jpg = {
      format: "jpg",
      quality: 90,
      png8: false,
      colours: 256,
      transparent: false,
    };
  signal?.throwIfAborted();
  if (!boards.length) throw Error("Wähle mindestens ein Sujet.");
  if (boards.length > maxFiles)
    throw Error("Zu viele Sujets für eine ZIP-Datei. Wähle weniger Sujets.");
  for (const { w, h } of boards)
    if (
      !Number.isSafeInteger(w) ||
      !Number.isSafeInteger(h) ||
      w < 1 ||
      h < 1 ||
      w > 10000 ||
      h > 10000 ||
      w * h > 40000000
    )
      throw Error("Eine Slide ist für den JPG-Export zu gross oder ungültig.");

  const naming = { title: "", start: 1, ...meta };
  const names = MKW.names(naming, boards);
  const useRows = carousel?.pageStructure && !campaign;
  const encoder = new TextEncoder(),
    used = new Set(),
    items = [];
  const plan = names.map((name, index) => {
    const board = boards[index];
    if (useRows) {
      const info = MKWCarouselPolicy.slideInfo(carousel, board.carouselSlide);
      name = MKWExportNames.row(naming, board, info, "jpg");
    }
    const length = encoder.encode(name).length,
      key = name.toLowerCase();
    if (length > 255)
      throw Error("Ein Dateiname ist zu lang. Kürze Titel oder Kürzel.");
    if (used.has(key))
      throw Error("Mehrere Slides haben denselben JPG-Dateinamen.");
    used.add(key);
    return { board, name, length };
  });
  const archiveName = MKW.projectName(naming) + "_JPG.zip";
  if (plan.length > 1 && encoder.encode(archiveName).length > 255)
    throw Error("Der ZIP-Dateiname ist zu lang. Kürze Titel oder Kürzel.");

  let totalBytes = 22; // End of central directory.
  for (const { board, name, length } of plan) {
    signal?.throwIfAborted();
    const { blob } = await encodedBoard(board, jpg);
    signal?.throwIfAborted();
    if (plan.length === 1) {
      onProgress?.(1, 1);
      signal?.throwIfAborted();
      return { blob, name };
    }

    // Include both ZIP headers and both UTF-8 filename copies in the budget.
    totalBytes += blob.size + 76 + 2 * length;
    if (totalBytes > maxBytes)
      throw Error(
        "Die JPG-Auswahl ist zu gross. Exportiere weniger Sujets auf einmal.",
      );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    signal?.throwIfAborted();
    items.push({ name, bytes });
    onProgress?.(items.length, plan.length);
  }
  signal?.throwIfAborted();
  return { blob: MKWBrowser.zip(items), name: archiveName };
}
