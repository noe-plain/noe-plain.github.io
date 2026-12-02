const { launch } = require('./browser.cjs');
(async()=>{
 const browser=await launch();
 try{
  const results=[];
  for(const mode of ['plain','prevent','capture','capture-release']){
   const page=await browser.newPage({hasTouch:true});
   await page.setContent('<div id="target" style="width:600px;height:400px;touch-action:none;background:#ddd"></div>');
   await page.evaluate(mode=>{
    window.events=[]; const el=document.querySelector('#target');
    for(const t of ['pointerdown','pointerup','pointercancel','lostpointercapture','mousedown','mouseup','click']) el.addEventListener(t,e=>events.push([t,e.pointerType,e.pointerId,e.buttons]));
    el.addEventListener('pointerdown',e=>{ if(mode!=='plain') e.preventDefault(); if(mode.startsWith('capture'))el.setPointerCapture(e.pointerId);});
    el.addEventListener('pointerup',e=>{if(mode==='capture-release'&&el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);});
   },mode);
   await page.touchscreen.tap(100,100);
   await page.mouse.click(300,100);
   const immediate=await page.evaluate(()=>events.splice(0));
   await page.waitForTimeout(1000);
   await page.mouse.click(400,100);
   results.push({mode,immediate,later:await page.evaluate(()=>events)});
   await page.close();
  }
  console.log('::error title=Minimal Firefox pointer probe::'+JSON.stringify(results));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
