// A stalled network or decoder must not keep an active slide waiting forever.
export async function decodeWithTimeout(image, milliseconds = 12000) {
  let timer;
  try {
    await Promise.race([
      image.decode(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new DOMException('Bild konnte nicht rechtzeitig geladen werden.', 'TimeoutError')), milliseconds); })
    ]);
  } finally { clearTimeout(timer); }
}
