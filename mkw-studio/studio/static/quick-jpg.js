"use strict";

// Encode one board at a time; the caller owns the shared ZIP budget.
async function quickExportJPG(
  boards,
  { meta, carousel, campaign, addFile, onProgress, signal },
) {
  const jpg = {
    format: "jpg",
    quality: 90,
    png8: false,
    colours: 256,
    transparent: false,
  };
  signal?.throwIfAborted();
  if (!boards.length) throw Error("Wähle mindestens ein Sujet.");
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
  const used = new Set();
  const plan = names.map((name, index) => {
    const board = boards[index];
    if (useRows) {
      const info = MKWCarouselPolicy.slideInfo(carousel, board.carouselSlide);
      name = MKWExportNames.row(naming, board, info, "jpg");
    }
    const key = name.toLowerCase();
    if (used.has(key))
      throw Error("Mehrere Slides haben denselben JPG-Dateinamen.");
    used.add(key);
    return { board, name };
  });
  for (const [i, { board, name }] of plan.entries()) {
    signal.throwIfAborted();
    const { blob } = await encodedBoard(board, jpg);
    await addFile(name, blob);
    onProgress(i + 1);
  }
}
