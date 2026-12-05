export const MAX_TEXT_SLIDES = 100;
export const MAX_TITLE = 300;
export const MAX_BODY = 12000;
export function plainText(value) { return String(value ?? '').replace(/\r\n?/g, '\n').replace(/&shy;/gi, '\u00ad').replace(/\0/g, ''); }
export function paragraphs(value) { return plainText(value).trim().split(/\n[\t ]*\n+/).filter(part => part.trim()); }
export function textSlideContent(slide) {
  const title = plainText(slide.title).trim(), body = plainText(slide.body).trim();
  if (!title && !body) return { kind: 'empty' };
  const reference = (!title || !body) && (title || body).match(/^bild\s+(\d+)$/i);
  if (reference) return { kind: 'image', number: Number(reference[1]), index: Number(reference[1]) - 1 };
  return { kind: 'text', title, paragraphs: paragraphs(body) };
}
export function normalizeTextSlides(value) {
  if (!Array.isArray(value)) return [];
  const input = value.slice(0, MAX_TEXT_SLIDES).filter(slide => slide && typeof slide === 'object');
  const validId = id => typeof id === 'string' && id.length > 0 && id.length < 100;
  const reserved = new Set(input.map(slide => slide.id).filter(validId)), seen = new Set();
  return input.map((slide, index) => ({
    id: (() => {
      let id = slide.id;
      if (!validId(id) || seen.has(id)) { id = `text-${index}`; while (reserved.has(id) || seen.has(id)) id += '-new'; }
      seen.add(id); return id;
    })(),
    title: typeof slide.title === 'string' ? slide.title.slice(0, MAX_TITLE) : '', body: typeof slide.body === 'string' ? slide.body.slice(0, MAX_BODY) : '',
    collectionId: typeof slide.collectionId === 'string' ? slide.collectionId : null
  }));
}
export function referenceValid(slide, imageCount, collectionId) {
  const content = textSlideContent(slide);
  return content.kind === 'image' && Number.isSafeInteger(content.index) && content.index >= 0 && content.index < imageCount && (collectionId === undefined || slide.collectionId === collectionId);
}
export function playableTextSlides(slides, imageCount, collectionId) {
  return slides.filter(slide => textSlideContent(slide).kind === 'text' || referenceValid(slide, imageCount, collectionId));
}
