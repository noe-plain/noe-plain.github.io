const assert=require('node:assert/strict'),{launch,waitForProjectReady,artifact}=require('./browser.cjs');
(async()=>{const browser=await launch();try{const page=await browser.newPage({viewport:{width:1500,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(process.env.STUDIO_URL);await page.locator('#startDesigner').click();await page.locator('#setupName').fill('Randausgleich');await page.locator('#cw').fill('600');await page.locator('#ch').fill('750');await page.locator('#cn').fill('1');await page.locator('#createProject').click();await waitForProjectReady(page);
const rows=await page.evaluate(()=>{const result=[];for(const [font,text] of [['Replica LL Regular','Ekh'],['Replica LL','Ekh'],['Replica LL Regular','SO'],['Harriet Regular','Ekh'],['Harriet Regular','SO']]){const a=MKWCarouselPolicy.frame(p.carousel,0),o=carouselDefault('text',{pageId:a.id,x:a.x+a.left,y:a.y+a.top,w:a.w-a.left-a.right,h:Math.min(400,a.h-a.top-a.bottom),font,size:100,text,opticalAlign:true});const line=carouselTextLayout(o).lines[0],c=makeCanvas(600,200),ctx=exportContext(c);ctx.textBaseline='top';for(const run of line.runs)carouselPaintTextRun(ctx,run,100+line.x+run.x,run.dy+4,'#000');const pixels=ctx.getImageData(0,0,600,200).data,edges=[];for(let y=0;y<200;y++){for(let x=0;x<600;x++)if(pixels[(y*600+x)*4+3]>64){edges.push(x);break;}}const inset=Math.floor(edges.length*.12),core=edges.slice(inset,edges.length-inset).sort((a,b)=>a-b);p.carousel.objects=[o];const warning=carouselWarning(o);o.x-=10;const outside=carouselWarning(o);result.push({font,text,min:Math.min(...edges),stem:core[Math.floor(core.length/2)],hang:line.ink.overhangLeft,warning,outside});}return result;});
for(const r of rows){assert.equal(r.warning,'',JSON.stringify(r));assert(r.outside,JSON.stringify(r));if(r.text==='Ekh'){assert(Math.abs(r.stem-100)<=2.5,JSON.stringify(r));if(r.font.startsWith('Replica'))assert(Math.abs(r.min-100)<=2.5,JSON.stringify(r));}else{assert(r.min<100,JSON.stringify(r));assert(Math.abs(r.min+r.hang-100)<=2.5,JSON.stringify(r));}}
await page.evaluate(()=>{const o=p.carousel.objects[0];o.x+=10;changed(false);});await page.locator('#carouselExport').click();await page.evaluate(()=>MKWFooterFeedback.report('Test: neue Exportmeldung','error','export'));await page.locator('#exportMessages summary').click();assert(await page.locator('#exportMessageList').isVisible());await page.waitForFunction(()=>document.querySelector('#exportMessageList').textContent.includes('Test: neue Exportmeldung'));await page.keyboard.press('Escape');assert.equal(await page.locator('#exportMessages').getAttribute('open'),null);await page.locator('#reviewExport').click();await page.locator('#reviewImage').waitFor({state:'visible'});assert(await page.locator('.export-viewbar #reviewCurrentExport').isVisible());// A fitted portrait is height-limited; the old wide stage measured empty
// chrome rather than the actual subject. Check the largest uncropped fit.
const fit = await page.locator("#reviewImage").evaluate(async (image) => {
  await image.decode();
  const rect = image.getBoundingClientRect();
  const stage = image.closest(".review-stage").getBoundingClientRect();
  const hero = image.closest(".review-hero").getBoundingClientRect();
  const fittedWidth = Math.min(hero.width, hero.height * image.naturalWidth / image.naturalHeight);
  return {
    width: rect.width,
    fittedWidth,
    frameDelta: Math.max(Math.abs(stage.width - rect.width), Math.abs(stage.height - rect.height)),
    centerDelta: Math.abs(rect.x + rect.width / 2 - (hero.x + hero.width / 2)),
    ratioDelta: Math.abs(rect.height - (rect.width * image.naturalHeight / image.naturalWidth)),
  };
});
assert(fit.fittedWidth > 0 && Math.abs(fit.width - fit.fittedWidth) <= 1, JSON.stringify(fit));
assert(fit.frameDelta <= 1 && fit.centerDelta <= 1 && fit.ratioDelta <= 1, JSON.stringify(fit));
await page.locator('#reviewPixels').click();assert(await page.locator('.review-original-pixels').count());await page.locator('#reviewFit').click();await page.screenshot({path:artifact('export-preview-focus-optical.png')});assert.deepEqual(errors,[]);console.log('PASS straight sans/serif stems, permitted curves/serifs without false warning, real out-of-zone warning, export messages and image-prioritised review',rows);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
