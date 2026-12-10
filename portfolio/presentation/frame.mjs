const make = (tag,text='',className='') => {
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(className)el.className=className;
  return el;
};
export function createFrameRenderer() {
  function fitCopy(words, slide) {
    const split = slide.type==='split';
    const h = words.querySelector('h2'), p = words.querySelector('p');
    // Scale down only when text needs more room. Approximate first, then fit in the actual layout.
    let heading=split?4.7:6.3, body=split?2.55:3.1;
    for (let i=0;i<16;i++) {
      words.style.setProperty('--heading','calc(var(--unit) * '+heading+')'); words.style.setProperty('--copy','calc(var(--unit) * '+body+')');
      if (words.scrollHeight <= words.clientHeight+1 && h.scrollWidth <= h.clientWidth+1 && p.scrollWidth <= p.clientWidth+1) break;
      heading*=.92; body*=.92;
    }
  }
  const textResize = new ResizeObserver(entries => { for (const {target} of entries) if (target._slide) fitCopy(target,target._slide); });
  function render(host,slide,pic,isPreview=false) {
    const prev = host.querySelector('.words'); if (prev) textResize.unobserve(prev);
    const face = make('div','','face'); face.dataset.type=slide.type; face.dataset.side=slide.side; face.style.setProperty('--fit',slide.fit);
    if (slide.type==='text'||slide.type==='split') {
      const words = make('div','','words'), heading = make('h2',slide.title || (isPreview && !slide.body ? 'Dein Titel' : '')), body=make('p',slide.body);
      heading.hidden=!heading.textContent; body.hidden=!body.textContent;
      const rule=make('div','','slide-rule');rule.setAttribute('aria-hidden','true');rule.hidden=heading.hidden&&body.hidden;
      words.append(heading,rule,body); words._slide=slide;
      face.append(words); textResize.observe(words);
    }
    if (slide.type!=='text') {
      const visual=make('div','','visual');
      if (pic) visual.append(pic);
      else if (isPreview) visual.append(make('span',slide.type==='show'?'Bilder für die Diashow auswählen':'Bild auswählen','empty'));
      face.append(visual);
    }
    host.replaceChildren(face);
    const words=face.querySelector('.words'); if (words) fitCopy(words,slide);
  }
  function clear(host) {
    const words=host.querySelector('.words');if(words)textResize.unobserve(words);
    host.replaceChildren();
  }
  return {render,clear};
}
