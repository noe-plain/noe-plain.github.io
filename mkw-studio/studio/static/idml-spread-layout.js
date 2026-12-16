/* Plan InDesign island spreads without changing page geometry or export order. */
(function (root) {
  "use strict";

  // InDesign allows at most ten pages in an island spread.
  // https://helpx.adobe.com/indesign/desktop/create-and-organize-pages/create-documents/create-multi-page-spreads.html
  const maxSpreadPages = 10;
  const spreadGap = 72;

  function plan(pages, { join = false, mixed = false } = {}) {
    if (!Array.isArray(pages) || !pages.length)
      throw new Error("IDML braucht mindestens eine Seite.");

    const spreads = [];
    for (const [index, page] of pages.entries()) {
      if (
        !page ||
        !Number.isFinite(page.width) ||
        !Number.isFinite(page.height) ||
        page.width <= 0 ||
        page.height <= 0
      )
        throw new Error("Ungültiges IDML-Seitenformat.");

      const previousSpread = spreads[spreads.length - 1];
      const previous =
        previousSpread?.pages[previousSpread.pages.length - 1]?.page;
      const sameRun =
        typeof page.rowId === "string" &&
        page.rowId.length > 0 &&
        page.rowId === previous?.rowId &&
        // With no supplied ordinals the caller guarantees contiguous membership.
        ((page.rowIndex === undefined && previous.rowIndex === undefined) ||
          (Number.isSafeInteger(previous.rowIndex) &&
            previous.rowIndex >= 0 &&
            Number.isSafeInteger(page.rowIndex) &&
            page.rowIndex === previous.rowIndex + 1));
      if (
        join === true &&
        sameRun &&
        (mixed === true ||
          (page.width === previous.width && page.height === previous.height)) &&
        previousSpread.pages.length < maxSpreadPages
      ) {
        const x = previousSpread.width;
        previousSpread.pages.push({ page, index, x, y: 0 });
        previousSpread.width += page.width;
        previousSpread.height = Math.max(previousSpread.height, page.height);
        continue;
      }

      spreads.push({
        width: page.width,
        height: page.height,
        y: previousSpread
          ? previousSpread.y + previousSpread.height + spreadGap
          : 0,
        pages: [{ page, index, x: 0, y: 0 }],
      });
    }
    return spreads;
  }

  const api = Object.freeze({ plan, maxSpreadPages, spreadGap });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MKWIDMLSpreadLayout = api;
})(globalThis);
