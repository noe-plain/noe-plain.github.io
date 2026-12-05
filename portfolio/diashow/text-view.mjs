import { textSlideContent } from './text-model.mjs';

// Render only text nodes: pasted HTML stays literal text, including in the projection.
export function createTextView(element, onFit) {
  const content = document.createElement('div'); content.className = 'text-slide-content';
  element.replaceChildren(content);
  let current = null, frame = 0;
  function fit() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!current || !element.clientWidth || !element.clientHeight || element.hidden) return;
      const width = element.clientWidth * .82, height = element.clientHeight * .80;
      content.style.width = `${width}px`;
      let low = .1, high = Math.min(96, element.clientHeight * .11, element.clientWidth * .085);
      // Measure the actual font, title, paragraphs and soft line breaks at this viewport size.
      for (let attempt = 0; attempt < 16; attempt++) {
        const size = (low + high) / 2; content.style.fontSize = `${size}px`;
        if (content.scrollHeight <= height && content.scrollWidth <= width + 1) low = size; else high = size;
      }
      content.style.fontSize = `${Math.max(.1, low - .1)}px`;
      onFit?.({ size: Math.max(.1, low - .1), relativeSize: (low / element.clientWidth) * 1280 });
    });
  }
  const observer = new ResizeObserver(fit); observer.observe(element);
  document.fonts.ready.then(fit).catch(() => {});
  return {
    show(slide) {
      current = slide; const data = textSlideContent(slide); content.replaceChildren();
      if (data.kind !== 'text') return;
      if (data.title) { const heading = document.createElement('h2'); heading.textContent = data.title; content.append(heading); }
      if (data.title && data.paragraphs.length) { const rule = document.createElement('div'); rule.className = 'text-slide-rule'; rule.setAttribute('aria-hidden', 'true'); content.append(rule); }
      if (data.paragraphs.length) {
        const body = document.createElement('div'); body.className = 'text-slide-body';
        for (const paragraph of data.paragraphs) { const p = document.createElement('p'); p.textContent = paragraph; body.append(p); }
        content.append(body);
      }
      fit();
    },
    fit
  };
}
