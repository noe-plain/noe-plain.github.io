// The reference PDFs' A4 covers are rasterised at 1190 × 1684.
// Coordinates are normalised so the cover looks the same in both PDF profiles.
export const coverLayout = Object.freeze({
  ratio: 210 / 297,
  referenceWidth: 1190,
  contrastMargin: 50,
  angle: Object.freeze({ sideY: 0.55, tipY: 0.92 }),
  logo: Object.freeze({ x: 0.573, y: 0.912, w: 0.37, h: (0.37 * 210 / 297) * (118.017 / 618.328) }),
  credit: Object.freeze({ x: 0.034, y: 0.912, w: 0.48, h: 0.06 }),
  title: Object.freeze({ x: 0.03, y: 0.038, w: 0.94, h: 0.21 }),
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

export function mirrorCoverPhoto(context, bitmap, focus, { width, height }) {
  const { x, y, w, h } = photoCrop(bitmap.width, bitmap.height, focus);
  const paint = () => context.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
  // The visible page remains opaque, even when the supplied image is transparent.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  paint();
  context.save();
  try {
    const { sideY, tipY } = coverLayout.angle;
    context.beginPath();
    context.moveTo(0, sideY * height);
    context.lineTo(width / 2, tipY * height);
    context.lineTo(width, sideY * height);
    context.lineTo(width, height);
    context.lineTo(0, height);
    context.closePath();
    context.clip();
    context.fillRect(0, 0, width, height);
    context.translate(width, 0);
    context.scale(-1, 1);
    paint();
  } finally {
    context.restore();
  }
}
