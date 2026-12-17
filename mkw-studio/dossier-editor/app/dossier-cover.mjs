// A4 reference geometry in millimetres, converted once for the two PDF profiles.
// The 45° sides meet at a right angle. The complete mirrored crop is clipped by
// the page and the two legs, rather than a separately fitted or scaled image.
const a4 = { width: 210, height: 297 };
const mmRect = (x, y, w, h) => Object.freeze({ x:x/a4.width, y:y/a4.height, w:w/a4.width, h:h/a4.height });
// The two concert dossiers share this crop; the art dossier lowers the
// same shape for its subject. Keep the shared position as the standard.
const tipX = 104;
const tipY = 252;
const wordmarkWidth = 78;
export const coverLayout = Object.freeze({
  ratio: a4.width / a4.height,
  referenceWidth: 1190,
  contrastMargin: 50,
  angle: Object.freeze({
    leftY: (tipY - tipX) / a4.height,
    rightY: (tipY - (a4.width - tipX)) / a4.height,
    tipX: tipX / a4.width, tipY: tipY / a4.height,
  }),
  logo: mmRect(119.5, 269.5, wordmarkWidth, wordmarkWidth * 118.017 / 618.328),
  credit: mmRect(8, 272, 100, 15),
  title: mmRect(6, 12, 198, 92),
});

export function photoCrop(width, height, focus) {
  const w = Math.min(width, height * coverLayout.ratio);
  const h = Math.min(height, width / coverLayout.ratio);
  return { x: (width - w) * focus.x, y: (height - h) * focus.y, w, h };
}

export function contrastRegion(width, height, rect, padding = 0) {
  const px = padding * width / coverLayout.referenceWidth;
  const left = Math.max(0, Math.floor(rect.x * width - px));
  const top = Math.max(0, Math.floor(rect.y * height - px));
  const right = Math.min(width, Math.ceil((rect.x + rect.w) * width + px));
  const bottom = Math.min(height, Math.ceil((rect.y + rect.h) * height + px));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

const srgb = Array.from({ length: 256 }, (_, n) => {
  const c = n / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export function coverInk(rgba) {
  // Compare the lower tenth percentile of contrast in both directions.
  // A specular highlight or a few dark hairs should not control the whole logo.
  const histogram = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = 0.2126 * srgb[rgba[i]] + 0.7152 * srgb[rgba[i + 1]] + 0.0722 * srgb[rgba[i + 2]];
    histogram[Math.round(lum * 255)]++;
  }
  function quantile(q) {
    const rank = Math.floor((rgba.length / 4 - 1) * q);
    let count = 0;
    for (let i = 0; i < histogram.length; i++) {
      count += histogram[i];
      if (count > rank) return i / 255;
    }
    return 1;
  }
  const darkInk = 0.2126 * srgb[35] + 0.7152 * srgb[31] + 0.0722 * srgb[32];
  const near = quantile(0.1), far = quantile(0.9);
  const ratio = (a, b) => (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
  const black = near <= darkInk && far >= darkInk ? 1 : Math.min(ratio(near,darkInk),ratio(far,darkInk));
  const white = 1.05 / (quantile(0.9) + 0.05);
  return white > black ? "white" : "black";
}

// The Studio's downward image angle consists of a 90° outer and inner tip,
// with parallel legs joined as a six-point path. On the Dossier cover the
// footer is part of the image angle, so the artboard clips its outer edge.
// Keep the measured inner seam and size the legs in physical A4 coordinates.
const endBleed = 1;
const legEnd = Math.max(tipX, a4.width - tipX) + endBleed;
const legThickness = (a4.height - tipY + legEnd + endBleed) / Math.SQRT2;
export function coverAnglePoints(width, height) {
  const inset = legThickness * Math.SQRT2;
  return [
    [tipX, tipY + inset],
    [tipX - legEnd, tipY - legEnd + inset],
    [tipX - legEnd, tipY - legEnd],
    [tipX, tipY],
    [tipX + legEnd, tipY - legEnd],
    [tipX + legEnd, tipY - legEnd + inset],
  ].map(([x, y]) => [x * width / a4.width, y * height / a4.height]);
}

export function mirrorCoverPhoto(context, bitmap, focus, { width, height }) {
  const { x, y, w, h } = photoCrop(bitmap.width, bitmap.height, focus);
  const paint = () => context.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
  // The visible page remains opaque, even when the supplied image is transparent.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  paint();
  context.save();
  try {
    const points = coverAnglePoints(width, height);
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.closePath();
    context.clip();
    context.fillRect(0, 0, width, height);
    context.save();
    try {
      context.translate(width, 0);
      context.scale(-1, 1);
      paint();
    } finally {
      context.restore();
    }

    // Match the restrained light seam seen in the print covers: a few
    // translucent concentric strokes, clipped to the photo within the angle.
    context.beginPath();
    context.moveTo(...points[2]);
    context.lineTo(...points[3]);
    context.lineTo(...points[4]);
    context.lineJoin = "round";
    for (const [strokeMm, alpha] of [[2.2, 0.04], [1.35, 0.07], [0.75, 0.13], [0.32, 0.22]]) {
      context.lineWidth = strokeMm * width / a4.width;
      context.strokeStyle = "rgba(255,255,255," + alpha + ")";
      context.stroke();
    }
  } finally {
    context.restore();
  }
}
