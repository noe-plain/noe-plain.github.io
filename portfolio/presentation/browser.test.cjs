const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createHash } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium, firefox } = require(process.env.PLAYWRIGHT_MODULE || '../diashow/tests/node_modules/playwright');

const root = join(__dirname, '../..');
const server = createServer(async (req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if (!/^\/(presentation(?:-ausgabe)?\.html|css\/diashow-header\.css|portfolio\/presentation\/[\w-]+\.(mjs|css|svg)|portfolio\/shared\/[\w-]+\.mjs|fonts\/diashow\/[\w-]+\.woff2)$/.test(path)) {res.writeHead(404).end();return;}
  try { const data=await readFile(join(root,path));res.writeHead(200,{'Content-Type':path.endsWith('.mjs')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.woff2')?'font/woff2':path.endsWith('.svg')?'image/svg+xml':'text/html'}).end(data); }
  catch {res.writeHead(404).end();}
});
let browser,url;
before(async()=>{
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  url=`http://127.0.0.1:${server.address().port}/presentation.html`;
  browser=await (process.env.PRESENTATION_BROWSER==='firefox'?firefox:chromium).launch({executablePath:process.env.PRESENTATION_BROWSER_EXECUTABLE});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server.close(resolve));});
const pixel = Buffer.from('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','base64');
const alternate = {
  'Wartebild.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAAAFElEQVR4nGNICZhGEmIY1TA0NQAAUXXOQZI2Q5QAAAAASUVORK5CYII=','base64'),
  'Zweites-Foto.png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAAAFElEQVR4nGNYFTCNJMQwqmFoagAAXmv6AXoBg8cAAAAASUVORK5CYII=','base64'),
};
const asset = name=>({name,mimeType:'image/png',buffer:name==='Programm.png'||name==='Erstes-Foto.png'?pixel:alternate[name]});
const id = (page,target)=>page.locator('#'+target);
const stage = page=>id(page,'projection').locator('.face');

test('build four types, persist the deck, navigate photos and bypass or follow a timed cue', {timeout:30_000}, async t=>{
  const errors=[]; const page=await browser.newPage({timezoneId:'Europe/Zurich',viewport:{width:375,height:780}});
  page.on('pageerror',e=>errors.push(e.message)); page.setDefaultTimeout(5500);
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  await page.clock.install({time:new Date('2026-12-10T16:58:00+01:00')});
  {const response=await page.goto(url); assert(response?.ok(), String(response?.status())+" "+(await page.content()).slice(0,400));}
  await page.locator('#add-menu button').first().waitFor();
  assert.equal(await page.locator('#add-menu button:visible').count(),4);
  assert.equal(await page.locator('#add-menu svg[aria-hidden=true]').count(),4);
  assert.equal(await id(page,'cue-fields').isVisible(),false);
  assert.equal(await page.getByRole('group',{name:'Präsentationsdatei (.pre)'}).getByRole('button').count(),2);
  await id(page,'project-name').fill('Konzertabend');
  assert.equal(await id(page,'theme').getAttribute('value'),'#db5461');
  assert.equal(await id(page,'theme-code').textContent(),'#DB5461');
  assert.equal(await page.locator('html').evaluate(el=>getComputedStyle(el).getPropertyValue('--on-theme').trim()),'#000000');
  await id(page,'theme').click();
  await id(page,'colour-hex').fill('#1833cc');
  await id(page,'colour-apply').click();
  await id(page,'title').fill('Willkommen');
  assert(await id(page,'preview').locator('.slide-rule').isVisible());
  await id(page,'body').fill('Schön, dass ihr da seid.');
  assert.equal(await id(page,'body').evaluate(el=>getComputedStyle(el).resize),'vertical');
  const add = async type => {
    await page.locator(`[data-add="${type}"]`).click();
  };
  const addFiles = async (...names) => {
    await id(page,'files').setInputFiles(names.map(asset));
    await page.waitForFunction(()=>!document.querySelector('#present').disabled);
    assert.equal(await id(page,'photo-list').locator('img').count(),names.length,await id(page,'notice').textContent());
  };
  await add('split');await id(page,'title').fill('Zum Programm');await addFiles('Programm.png');
  await id(page,'side').selectOption('left');
  assert.equal(await id(page,'preview').locator('.face').getAttribute('data-side'),'left');
  await add('image');await addFiles('Wartebild.png');
  const singleLibrary=page.getByRole('region',{name:'Bild',exact:true});
  const fileActions=singleLibrary.getByRole('group',{name:'Bilddatei'});
  assert(await fileActions.getByRole('button',{name:'Bild ersetzen'}).isVisible());
  assert(await fileActions.getByRole('button',{name:'Entfernen',exact:true}).isVisible());
  const imageDisplay=page.getByRole('region',{name:'Darstellung'});
  assert(await imageDisplay.getByRole('button',{name:'Fokuspunkt setzen'}).isVisible());
  await id(page,'fit').selectOption('contain');
  assert.equal(await id(page,'photo-focus').isVisible(),false);
  await id(page,'fit').selectOption('cover');
  assert.equal(await id(page,'photo-selection').isVisible(),false);
  assert.equal(await id(page,'photo-list').isVisible(),false);
  assert.equal(await id(page,'seconds-field').isVisible(),false);
  await add('show');await addFiles('Erstes-Foto.png','Zweites-Foto.png');
  const gallery=page.getByRole('region',{name:'Bilder',exact:true});
  assert(await gallery.getByRole('button',{name:'Bilder hinzufügen'}).isVisible());
  assert.equal(await gallery.getByRole('group',{name:'Bildreihenfolge'}).getByRole('button').count(),2);
  assert(await page.getByRole('region',{name:'Wiedergabe'}).getByRole('spinbutton',{name:'Bilddauer in Sekunden'}).isVisible());
  assert(await page.getByRole('region',{name:'Darstellung'}).getByRole('combobox',{name:'Bildausschnitt'}).isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await id(page,'cue-enabled').check();
  assert.equal(await id(page,'cue-date').inputValue(),'2026-12-10');
  await id(page,'cue-tomorrow').click();
  assert.equal(await id(page,'cue-date').inputValue(),'2026-12-11');
  await id(page,'pick-date').click();
  await id(page,'calendar-next').click();
  assert.match(await id(page,'calendar-month').textContent(),/Januar 2027/);
  await id(page,'calendar-prev').click();
  const selectedDay=page.locator('#calendar-days [aria-pressed="true"]');
  await selectedDay.focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter');
  assert.deepEqual(await id(page,'cue-date').inputValue(),'2026-12-10');
  await id(page,'cue-time').fill('17:00');
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='Auf diesem Gerät gespeichert');
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  assert.equal(await id(page,'project-name').inputValue(),'Konzertabend');
  assert.match(await page.locator('h1').evaluate(el=>getComputedStyle(el).fontFamily), /Zodiak/);
  assert.equal(await page.locator('html').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
  assert.equal(await id(page,'theme').getAttribute('value'),'#1833cc');
  assert.equal(await id(page,'slides').locator('li').count(),4);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1040,height:820});
  assert(await page.evaluate(()=>{
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    return Math.abs(rect('.project-files .name').left-rect('.filmstrip').left)<1 &&
      Math.abs(rect('.file-actions').left-rect('.workpane').left)<1 &&
      rect('.presentation-colour').top>=rect('#add-menu').bottom;
  }));
  await page.setViewportSize({width:375,height:780});
  await id(page,'present').click();await stage(page).waitFor();
  assert.equal(await page.getByRole('group',{name:'Weitere Aktionen'}).getByRole('button').count(),2);
  assert.equal(await stage(page).locator('h2').textContent(),'Willkommen');
  await page.keyboard.press('ArrowRight');assert.equal(await stage(page).getAttribute('data-type'),'split');
  await page.keyboard.press('ArrowRight');assert.equal(await stage(page).getAttribute('data-type'),'image');
  await page.keyboard.press('ArrowRight');assert.equal(await stage(page).getAttribute('data-type'),'show');
  await page.keyboard.press('Shift+ArrowRight');assert.equal(await stage(page).locator('img').getAttribute('alt'),'Zweites-Foto.png');
  await page.keyboard.press('Shift+ArrowLeft');assert.equal(await stage(page).locator('img').getAttribute('alt'),'Programm.png');
  for(const [width,height] of [[1024,768],[1440,530],[375,760]]) {
    await page.setViewportSize({width,height});
    if (!await page.locator('.view-body:fullscreen').count()) await page.keyboard.press('f');
    await page.waitForFunction(()=>document.fullscreenElement===document.querySelector('.view-body'));
    assert(await id(page,'projection').evaluate(el=>Math.abs(el.getBoundingClientRect().width-innerWidth)<2&&Math.abs(el.getBoundingClientRect().height-innerHeight)<2));
    await id(page,'full').click();
    await page.waitForFunction(()=>!document.fullscreenElement);
    await id(page,'full').click();
    await page.waitForFunction(()=>document.fullscreenElement===document.querySelector('.view-body'));
    await id(page,'full').click();
    await page.waitForFunction(()=>!document.fullscreenElement);
  }
  await page.keyboard.press('Escape');await id(page,'viewer').waitFor({state:'hidden'});
  await id(page,'present').click();
  await page.clock.fastForward(150_000);
  await page.locator('#projection .face[data-type=show]').waitFor();
  assert.match(await id(page,'show-position').textContent(),/Folie 4/);
  await page.keyboard.press('Escape');await id(page,'viewer').waitFor({state:'hidden'});
  const saving=page.waitForEvent('download',{timeout:6500});await id(page,'save-file').click();const exported=await saving;
  assert.equal(exported.suggestedFilename(),'Konzertabend.pre');
  const file=await readFile(await exported.path());
  const fresh=await browser.newPage({timezoneId:'Europe/Zurich'});
  t.after(()=>fresh.close());
  await fresh.goto(url);await fresh.waitForFunction(()=>!document.querySelector('#open-file').disabled);
  await id(fresh,'project-file').setInputFiles({name:'falsch.pre',mimeType:'application/zip',buffer:Buffer.from('x')});
  await fresh.waitForFunction(()=>document.querySelector('#notice').textContent.includes('bleibt unverändert'));
  await id(fresh,'project-file').setInputFiles({name:'Konzertabend.pre',mimeType:'application/zip',buffer:file});
  await id(fresh,'open-dialog').waitFor();
  assert.match(await id(fresh,'open-description').textContent(),/4 Folien, 3 Bilder/);
  await id(fresh,'open-confirm').click();await fresh.waitForFunction(()=>!document.querySelector('#open-dialog').open);
  assert.equal(await id(fresh,'theme').getAttribute('value'),'#1833cc');
  await id(fresh,'slides').locator('button[data-index]').last().click();
  assert.equal(await id(fresh,'cue-date').inputValue(),'2026-12-10');
  assert.equal(await id(fresh,'cue-time').inputValue(),'17:00');
  assert.equal(await id(fresh,'photo-list').locator('img').count(),2);
  if(process.env.PRESENTATION_SCREENSHOT){await page.setViewportSize({width:1024,height:860});await id(page,'slides').getByRole('button',{name:/Zum Programm/}).click();await page.screenshot({path:process.env.PRESENTATION_SCREENSHOT});}
});

test('a scheduled first slide can still be started early', {timeout:15_000},async t=>{
  const page=await browser.newPage({timezoneId:'Europe/Zurich'});
  t.after(()=>page.close());
  await page.clock.install({time:new Date('2026-12-10T16:58:00+01:00')});
  page.on('pageerror',e=>console.error(e.message));page.setDefaultTimeout(5500);
  {const response=await page.goto(url); assert(response?.ok(), String(response?.status())+" "+(await page.content()).slice(0,400));}
  await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'title').fill('Start');
  await id(page,'cue-enabled').check();await id(page,'pick-date').click();
  await page.locator('#calendar-days [data-date="2026-12-10"]').click();
  await id(page,'cue-time').fill('17:00');
  await id(page,'present').click();
  assert.match(await id(page,'show-position').textContent(),/Start um/);
  await id(page,'viewer').press('ArrowRight');
  await stage(page).getByRole('heading',{name:'Start',exact:true}).waitFor();
});

test('controls reveal only after 50px, and dual output follows the operator', {timeout:25_000},async t=>{
  const page=await browser.newPage({viewport:{width:1050,height:760},timezoneId:'Europe/Zurich'});
  t.after(()=>page.close());page.setDefaultTimeout(7000);
  await page.goto(url);
  await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'title').fill('Erste Folie');
  await page.locator('[data-add=image]').click();
  await id(page,'files').setInputFiles(asset('Wartebild.png'));
  await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'photo-focus').click();
  await id(page,'focus-target').press('Shift+ArrowDown');
  await id(page,'focus-apply').click();
  await page.waitForFunction(()=>document.querySelector('#preview img')?.style.objectPosition==='50% 100%');
  await id(page,'photo-focus').click();
  assert.equal(await id(page,'focus-marker').evaluate(el=>el.style.top),'60%');
  await id(page,'focus-cancel').click();
  await page.waitForFunction(()=>!document.querySelector('#focus-dialog').open&&document.activeElement===document.querySelector('#photo-focus'));
  const startButton=id(page,'present');
  await startButton.focus();
  // Simulate the queued close event arriving after the next control was focused.
  await id(page,'focus-dialog').dispatchEvent('close');
  assert.equal(await startButton.evaluate(el=>document.activeElement===el),true);
  await startButton.press('Enter');
  await id(page,'viewer').waitFor();
  assert.equal(await page.locator('.view-body.show-controls').count(),0);
  // Dispatch exact screen coordinates without relying on headless window placement.
  const move=x=>id(page,'viewer').dispatchEvent('pointermove',{pointerType:'mouse',screenX:x,screenY:100});
  await move(100);
  await move(132);
  assert.equal(await page.locator('.view-body.show-controls').count(),0);
  await move(155);
  await page.locator('.view-body.show-controls').waitFor();
  await page.keyboard.press('Escape');
  await id(page,'viewer').waitFor({state:'hidden'});
  assert.equal(await page.locator('link[rel=icon]').getAttribute('href'),'portfolio/presentation/favicon.svg?v=20261211-akzent');
  const opened=page.waitForEvent('popup');
  await id(page,'present-second').click();
  const audience=await opened;
  audience.setDefaultTimeout(5500);
  assert.equal(await audience.locator('link[rel=icon]').getAttribute('href'),'portfolio/presentation/favicon.svg?v=20261211-akzent');
  await audience.locator('#audience-stage h2').waitFor();
  assert.equal(await audience.locator('#audience-stage h2').textContent(),'Erste Folie');
  assert.equal(await page.locator('.operator-mode .view-controls').evaluate(el=>getComputedStyle(el).opacity),'1');
  await id(page,'full').click();
  await audience.waitForFunction(()=>!!document.fullscreenElement||document.querySelector('#audience')?.classList.contains('confirm-fullscreen'));
  if(!await audience.evaluate(()=>!!document.fullscreenElement))await audience.locator('#audience-full').click();
  await audience.waitForFunction(()=>document.fullscreenElement===document.querySelector('#audience'));
  await page.waitForFunction(()=>document.querySelector('#operator-status').textContent.includes('läuft im Vollbild'));
  assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
  assert.equal(await audience.locator('#audience-full').isVisible(),false);
  assert.match(await id(page,'full').textContent(),/verlassen/);
  await id(page,'full').click();
  await audience.waitForFunction(()=>!document.fullscreenElement);
  await page.waitForFunction(()=>document.querySelector('#full').textContent.includes('öffnen'));
  // A separate window without its own user gesture cannot enter fullscreen remotely.
  await audience.evaluate(()=>Object.defineProperty(navigator,'userActivation',{configurable:true,value:{isActive:false}}));
  await id(page,'full').click();
  await id(page,'operator-full-hint').waitFor();
  assert.match(await id(page,'operator-full-hint').textContent(),/direkten Klick/);
  await audience.locator('#audience.confirm-fullscreen').waitFor();
  assert.equal(await audience.evaluate(()=>!!document.fullscreenElement),false);
  await audience.evaluate(()=>delete navigator.userActivation);
  await audience.bringToFront();
  await audience.locator('#audience-full').click();
  await audience.waitForFunction(()=>document.fullscreenElement===document.querySelector('#audience'));
  await id(page,'operator-full-hint').waitFor({state:'hidden'});
  assert.equal(await audience.locator('#audience.confirm-fullscreen').count(),0);
  await page.getByRole('button',{name:'Weiter',exact:true}).click();
  await audience.waitForFunction(()=>document.querySelector('#audience-stage img')?.naturalWidth>0);
  assert.equal(await audience.locator('#audience-stage img').getAttribute('alt'),'Wartebild.png');
  await audience.close();
  await page.locator('.view-body.operator-mode').waitFor({state:'detached'});
  assert.equal(await id(page,'viewer').isVisible(),true);
  await page.keyboard.press('Escape');
  await id(page,'viewer').waitFor({state:'hidden'});
});

test('slides and slideshow photos can be reordered and slides removed inline', {timeout:25_000},async t=>{
  const page=await browser.newPage({viewport:{width:1050,height:900}});
  t.after(()=>page.close());page.setDefaultTimeout(6500);
  await page.goto(url);
  await id(page,'title').fill('Begrüssung');
  await page.locator('[data-add=show]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png')]);
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===2);
  assert.match(await id(page,'photo-current').textContent(),/Wartebild.png/);
  const tiles=page.locator('#photo-list .photo-tile');
  await tiles.last().dragTo(tiles.first());
  assert.equal(await tiles.first().getAttribute('title'),'Zweites-Foto.png');
  await id(page,'photo-remove').click();
  assert.equal(await tiles.count(),1);
  await id(page,'photo-undo').click();
  assert.equal(await tiles.first().getAttribute('title'),'Zweites-Foto.png');

  await page.locator('[data-add=text]').click();await id(page,'title').fill('Schluss');
  const slide=page.locator('#slides .slide-row');
  await slide.last().dragTo(slide.first());
  assert.match(await slide.first().textContent(),/Schluss/);
  await slide.first().hover();
  const remove=slide.first().getByRole('button',{name:'Folie 1 entfernen'});
  assert.equal(await remove.evaluate(el=>getComputedStyle(el).opacity),'1');
  await remove.hover();
  const geometry=await slide.first().evaluate(row=>{
    const select=row.querySelector('button[data-index]'), remove=row.querySelector('.slide-delete');
    const hit=remove.getBoundingClientRect(),card=row.getBoundingClientRect();
    const glyph=remove.querySelector('svg path').getBoundingClientRect();
    const baseline=el=>{
      const marker=document.createElement('i');
      marker.style.cssText='display:inline-block;width:0;height:0;padding:0;border:0;margin:0;vertical-align:baseline';
      el.append(marker);const y=marker.getBoundingClientRect().bottom;marker.remove();return y;
    };
    return {background:getComputedStyle(remove).backgroundColor,width:hit.width,height:hit.height,cardHeight:card.height,
      glyphOffset:Math.abs(glyph.left+glyph.width/2-hit.left-hit.width/2),
      glyphVerticalOffset:Math.abs(glyph.top+glyph.height/2-card.top-card.height/2),
      hitVerticalOffset:Math.abs(hit.top+hit.height/2-card.top-card.height/2),
      baselineOffset:Math.abs(baseline(select.firstElementChild)-baseline(select.querySelector('.slide-label > span')))};
  });
  assert.equal(geometry.background,'rgba(0, 0, 0, 0)');
  assert.equal(geometry.width,38);
  assert.equal(geometry.height,geometry.cardHeight);
  assert(geometry.glyphOffset<=.5&&geometry.glyphVerticalOffset<=.5&&geometry.hitVerticalOffset<=1&&geometry.baselineOffset<=1,JSON.stringify(geometry));
  await remove.click();
  assert.equal(await slide.count(),2);
  await id(page,'undo').click();
  assert.match(await slide.first().textContent(),/Schluss/);
});

test('editor Undo and Redo preserve images and leave native typing shortcuts alone', {timeout:25_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1000,height:820}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});page.setDefaultTimeout(5000);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  const rows=page.locator('#slides li');
  const image=page.locator('#preview img');
  const persisted=async count=>{
    await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='Auf diesem Gerät gespeichert');
    assert.equal(await page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('noe-presentation-v1');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{const db=request.result, query=db.transaction('photos').objectStore('photos').count();
        query.onsuccess=()=>{resolve(query.result);db.close();};
        query.onerror=()=>{reject(query.error);db.close();};
      };
    })),count);
  };
  await id(page,'title').fill('Konzert');
  await id(page,'title').press('End');await page.keyboard.insertText(' heute');
  await page.keyboard.press('Control+z');
  assert.equal(await id(page,'title').inputValue(),'Konzert');
  assert.equal(await rows.count(),1);
  await page.locator('[data-add="image"]').click();
  await id(page,'files').setInputFiles(asset('Wartebild.png'));
  await image.waitFor();
  await persisted(1);
  await id(page,'pick-files').focus();
  await page.keyboard.press('Meta+z');
  await image.waitFor({state:'detached'});await persisted(0);
  await page.keyboard.press('Meta+Shift+z');
  await image.waitFor();await persisted(1);
  await id(page,'photo-remove').click();
  await image.waitFor({state:'detached'});await persisted(0);
  await page.keyboard.press('Meta+z');
  await image.waitFor();await persisted(1);
  await id(page,'present').click();
  await stage(page).waitFor();
  await page.keyboard.press('Meta+Shift+z');
  assert.equal(await rows.count(),2);
  await page.keyboard.press('Escape');
  await id(page,'viewer').waitFor({state:'hidden'});
  await id(page,'pick-files').focus();
  await page.keyboard.press('Meta+Shift+z');
  await image.waitFor({state:'detached'});
  await page.keyboard.press('Meta+z');
  await image.waitFor();
  await id(page,'fit').selectOption('contain');
  await id(page,'pick-files').focus();
  await page.keyboard.press('Meta+Shift+z');
  assert.equal(await id(page,'fit').inputValue(),'contain');
  await persisted(1);
  await page.reload();
  await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await rows.nth(1).locator('[data-index]').click();
  await image.waitFor();
  assert.equal(await image.getAttribute('alt'),'Wartebild.png');
});

test('screen stays awake only while a presentation window is visible and active', {timeout:25_000}, async t=>{
  const context=await browser.newContext({viewport:{width:1050,height:800}});
  t.after(()=>context.close());
  context.setDefaultTimeout(5000);
  await context.addInitScript(()=>{
    window.mockVisible=true;
    window.lockRequests=0;window.lockReleases=0;window.denyLock=false;
    Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.mockVisible?'visible':'hidden'});
    window.setVisible=value=>{window.mockVisible=value;document.dispatchEvent(new Event('visibilitychange'));};
    Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{async request(type){
      if(type!=='screen')throw new Error('wrong lock');
      window.lockRequests++;
      if(window.denyLock)throw new DOMException('Denied','NotAllowedError');
      const token=new EventTarget();
      token.released=false;
      token.release=async()=>{if(!token.released){token.released=true;window.lockReleases++;token.dispatchEvent(new Event('release'));}};
      window.lastLock=token;return token;
    }}});
  });
  const page=await context.newPage();await page.goto(url);
  await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  assert.equal(await page.evaluate(()=>window.lockRequests),0);
  await id(page,'present').click();await page.waitForFunction(()=>window.lockRequests===1,null,{polling:50});
  await page.evaluate(()=>window.setVisible(false));await page.waitForFunction(()=>window.lockReleases===1,null,{polling:50});
  await page.evaluate(()=>window.setVisible(true));await page.waitForFunction(()=>window.lockRequests===2,null,{polling:50});
  await page.keyboard.press('Escape');await page.waitForFunction(()=>window.lockReleases===2,null,{polling:50});
  await page.evaluate(()=>{window.denyLock=true;});
  await id(page,'present').click();await page.waitForFunction(()=>!document.querySelector('#viewer-wake-note').hidden,null,{polling:50});
  await page.keyboard.press('Escape');await id(page,'viewer').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('#viewer-wake-note').hidden);
  await page.evaluate(()=>{window.denyLock=false;});
  await id(page,'title').fill('Beamer-Test');
  const outputWait=page.waitForEvent('popup');
  await id(page,'present-second').click();
  const output=await outputWait;
  await output.waitForFunction(()=>window.lockRequests===1,null,{polling:50});
  await output.locator('#audience-stage h2').waitFor();
  await page.waitForFunction(()=>window.lastLock&&!window.lastLock.released,null,{polling:50});
  await output.evaluate(()=>window.lastLock.release());
  await output.waitForFunction(()=>window.lockRequests===2&&!window.lastLock.released,null,{polling:50});
  await output.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await output.waitForFunction(()=>window.lockReleases===2,null,{polling:50});
  await id(page,'stop').click();await id(page,'viewer').waitFor({state:'hidden'});
});

test('dragging a slideshow focus point pans the crop without changing its scale', {timeout:25_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1100,height:820}});t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add=show]').click();
  const portrait=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=880;
    const ctx=canvas.getContext('2d');ctx.fillStyle='orange';ctx.fillRect(0,0,320,440);ctx.fillStyle='red';ctx.fillRect(0,440,320,440);
    return canvas.toDataURL().split(',')[1];
  });
  await id(page,'files').setInputFiles([{name:'Hochformat.png',mimeType:'image/png',buffer:Buffer.from(portrait,'base64')},asset('Wartebild.png')]);
  const preview=page.locator('#preview .visual img');
  await page.waitForFunction(()=>document.querySelector('#preview img')?.naturalHeight>0);
  const geometry=()=>preview.evaluate(img=>{
    const image=img.getBoundingClientRect(),frame=img.parentElement.getBoundingClientRect();
    const style=getComputedStyle(img);
    return {image:[image.width,image.height],frame:[frame.width,frame.height], fit:style.objectFit,transform:style.transform};
  });
  const before=await geometry();assert.deepEqual(before.image,before.frame);assert.equal(before.fit,'cover');assert.equal(before.transform,'none');
  await id(page,'photo-focus').click();await page.waitForFunction(()=>document.querySelector('#focus-image')?.naturalHeight>0);
  const b=await id(page,'focus-image').boundingBox();
  await page.mouse.move(b.x+b.width*.5,b.y+b.height*.5);await page.mouse.down();
  await page.mouse.move(b.x+b.width*.77,b.y+b.height*.96,{steps:8});
  assert(await id(page,'focus-marker').evaluate(el=>parseFloat(el.style.top)>90));
  await page.mouse.up();await id(page,'focus-apply').click();
  await page.waitForFunction(()=>document.querySelector('#preview img')?.style.objectPosition==='50% 100%');
  assert.deepEqual(await geometry(),before);
  await id(page,'photo-list').getByRole('button',{name:'Bild 2 anzeigen'}).click();
  assert.equal(await preview.evaluate(img=>getComputedStyle(img).objectPosition),'50% 50%');
  await id(page,'photo-list').getByRole('button',{name:'Bild 1 anzeigen'}).click();
  await page.waitForFunction(()=>document.querySelector('#preview img')?.style.objectPosition==='50% 100%');
});

test('operator sees saved speaker notes and the real next step, never the audience', {timeout:25_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1100,height:820}});
  t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'title').fill('Willkommen');
  await page.locator('.slide-notes summary').click();
  await id(page,'project-name').fill('Konzertabend');
  await id(page,'slide-notes').fill('Private Regienotiz');
  await page.locator('[data-add=show]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png')]);
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===2);
  await id(page,'slide-notes').fill('Hinweis zu den Bildern');
  const outputWait=page.waitForEvent('popup');
  await id(page,'present-second').click();
  const output=await outputWait;
  await output.getByRole('heading',{name:'Willkommen'}).waitFor();
  assert.equal(await id(page,'operator-notes-text').textContent(),'Private Regienotiz');
  assert.equal(await id(page,'operator-project').textContent(),'Konzertabend');
  assert.equal(await page.locator('.operator-mode').evaluate(el=>getComputedStyle(el).colorScheme),'dark');
  assert.equal(await output.locator('#audience').getByText('Bedienmonitor',{exact:false}).count(),0);
  assert(await page.locator('.operator-current,.operator-next,.operator-notes,.operator-mode .view-controls').evaluateAll(elements=>elements.every(el=>{
    const styles=getComputedStyle(el), canvas=getComputedStyle(el.closest('.operator-mode'));
    return styles.borderRadius==='0px'&&styles.backgroundColor===canvas.backgroundColor;
  })));
  assert.equal(await id(page,'operator-current-type').textContent(),'Text');
  assert.equal(await id(page,'operator-current-type').locator('path').getAttribute('d'),
    await page.locator('[data-add=text] path').getAttribute('d'));
  assert.equal(await id(page,'operator-current-label').textContent(),'Willkommen');
  await page.evaluate(()=>document.fonts.ready);
  const baselines=await page.evaluate(()=>{
    const baseline=selector=>{
      const probe=document.createElement('span');
      probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
      document.querySelector(selector).append(probe);
      const y=probe.getBoundingClientRect().bottom;probe.remove();return y;
    };
    return ['#operator-current-heading h2','#operator-current-label','#operator-current-type',
      '#operator-next-title','#operator-next-label'].map(baseline);
  });
  assert(Math.max(...baselines)-Math.min(...baselines)<1,`Card baselines: ${baselines.join(', ')}`);
  for (const [width,height] of [[1024,600],[390,640]]){
    await page.setViewportSize({width,height});
    assert(await page.locator('.operator-mode').evaluate(el=>el.scrollWidth===el.clientWidth));
    const next=await id(page,'next').boundingBox();
    assert(next && next.y+next.height<=height && next.height>=44);
    assert(await id(page,'projection').evaluate(el=>el.getBoundingClientRect().width>80));
  }
  await page.setViewportSize({width:1200,height:800});
  assert.equal(await id(page,'operator-next-preview').locator('img').getAttribute('alt'),'Wartebild.png');
  assert.equal(await output.getByText('Private Regienotiz').count(),0);
  assert(await page.locator('.view-controls').evaluate(el=>innerHeight-el.getBoundingClientRect().bottom>=22));

  const controls=await page.locator('.view-controls').evaluate(el=>{
    const a=el.querySelector('.view-primary'),b=el.querySelector('.view-secondary');
    return {top:a.getBoundingClientRect().bottom,bottom:b.getBoundingClientRect().top,line:getComputedStyle(b).borderTopWidth};
  });
  assert(controls.bottom>=controls.top&&controls.line==='1px');
  for(const [width,height] of [[1280,720],[800,600],[500,820]]){
    await output.setViewportSize({width,height});
    await output.waitForFunction(()=>{const r=document.querySelector('#audience-stage').getBoundingClientRect();
      return Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;});
    await page.waitForFunction(ratio=>Math.abs(parseFloat(document.querySelector('.view-body').style.getPropertyValue('--output-ratio'))-ratio)<.01,width/height);
  }
  await id(page,'blackout').click();await output.locator('#audience.blackout').waitFor();
  await id(page,'operator-blackout').waitFor();
  assert.equal(await output.getByText('Private Regienotiz').count(),0);
  assert.equal(await output.locator('#audience-stage .face').count(),0);
  assert.equal(await id(page,'operator-notes-text').textContent(),'Private Regienotiz');
  await id(page,'blackout').click();await output.getByRole('heading',{name:'Willkommen'}).waitFor();

  await id(page,'next').click();
  await output.getByRole('img',{name:'Wartebild.png'}).waitFor();
  assert.equal(await id(page,'operator-notes-text').textContent(),'Hinweis zu den Bildern');
  assert.equal(await id(page,'operator-current-type').textContent(),'Diashow');
  assert.equal(await id(page,'operator-current-type').locator('svg').count(),1);
  assert.equal(await id(page,'operator-next-preview').isVisible(),false);
  assert.equal(await id(page,'next').isDisabled(),true);
  await id(page,'pause').click();
  await page.keyboard.press('Shift+ArrowRight');
  await output.getByRole('img',{name:'Zweites-Foto.png'}).waitFor();
  assert.equal(await id(page,'operator-next-label').textContent(),'Letzte Folie');
  await id(page,'stop').click();
  await id(page,'viewer').waitFor({state:'hidden'});
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('.slide-notes summary').click();
  assert.equal(await id(page,'slide-notes').inputValue(),'Private Regienotiz');
});

test('24-hour dial selects hours and individual minutes; keyboard and cancel work', {timeout:20_000}, async t=>{
  const page=await browser.newPage({viewport:{width:375,height:740}});t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'cue-enabled').check();
  assert(await page.evaluate(()=>document.querySelector('#cue-time').getBoundingClientRect().top>document.querySelector('#pick-date').getBoundingClientRect().bottom));
  await id(page,'cue-time').fill('8.03');await id(page,'cue-time').press('Enter');
  assert.equal(await id(page,'cue-time').inputValue(),'08:03');
  await id(page,'pick-time').click();
  assert.equal(await id(page,'picked-time').textContent(),'08:03');
  const dial=id(page,'time-dial');await dial.scrollIntoViewIfNeeded();
  const pointer=async (value,max,radius,drag=false)=>{
    const b=await dial.boundingBox(),a=(value/max)*Math.PI*2;
    const x=b.x+b.width*(.5+radius*Math.sin(a)),y=b.y+b.height*(.5-radius*Math.cos(a));
    if(drag){await page.mouse.move(b.x+b.width*.5,b.y+b.height*.23);await page.mouse.down();await page.mouse.move(x,y,{steps:7});await page.mouse.up();}
    else await page.mouse.click(x,y);
  };
  await pointer(5,12,.27,true);
  assert.equal(await dial.getAttribute('aria-label'),'Minute');
  await pointer(23,60,.42);
  assert.equal(await id(page,'picked-time').textContent(),'17:23');
  await id(page,'time-apply').click();await id(page,'time-dialog').waitFor({state:'hidden'});
  assert.equal(await id(page,'cue-time').inputValue(),'17:23');
  await id(page,'pick-time').click();
  await dial.press('ArrowRight');await dial.press('Enter');await dial.press('ArrowRight');
  assert.equal(await id(page,'picked-time').textContent(),'18:24');
  await id(page,'time-minute').fill('77');assert.equal(await id(page,'time-apply').isDisabled(),true);
  await page.keyboard.press('Escape');assert.equal(await id(page,'cue-time').inputValue(),'17:23');
});

test('global transition applies to both slideshow pictures and separate slides and respects reduced motion', {timeout:25_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1000,height:750}});
  t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'title').fill('Anfang');
  await page.locator('[data-add=show]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png')]);
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===2);
  await id(page,'seconds').fill('10');await id(page,'seconds').press('Tab');
  await page.locator('[data-add=text]').click();await id(page,'title').fill('Schluss');
  for(const mode of ['fade','slide','dip']){
    await id(page,'deck-transition').selectOption(mode);
    await id(page,'present').click();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(v=>document.querySelector('#projection').dataset.transitioning===v,mode);
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForFunction(v=>document.querySelector('#projection').dataset.transitioning===v&&document.querySelector('#projection .face:not(.transition-ghost) img')?.alt==='Zweites-Foto.png',mode);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(v=>document.querySelector('#projection').dataset.transitioning===v&&document.querySelector('#projection .face:not(.transition-ghost) h2')?.textContent==='Schluss',mode);
    await page.keyboard.press('Escape');await id(page,'viewer').waitFor({state:'hidden'});
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await id(page,'present').click();await page.keyboard.press('ArrowRight');
  assert.equal(await id(page,'projection').getAttribute('data-transitioning'),null);
  await page.keyboard.press('Escape');await id(page,'viewer').waitFor({state:'hidden'});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await id(page,'deck-transition').selectOption('fade');
  const audienceWait=page.waitForEvent('popup');
  await id(page,'present-second').click();
  const out=await audienceWait;
  await out.getByRole('heading',{name:'Anfang'}).waitFor();
  await id(page,'next').click();
  await out.waitForFunction(()=>document.querySelector('#audience-stage').dataset.transitioning==='fade',null,{polling:25});
  await out.getByRole('img',{name:'Wartebild.png'}).waitFor();
  await id(page,'stop').click();
});

test('colour picker accepts readable pale fills and blocks the reported pink', {timeout:20_000}, async t=>{
  const page=await browser.newPage({viewport:{width:375,height:740}});t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#theme').disabled);
  await id(page,'theme').click();
  await page.evaluate(()=>document.fonts.ready);
  const measure=()=>page.evaluate(()=>['colour-dialog','colour-field','colour-hue','colour-apply'].map(id=>{
    const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();return [x,y,width,height];
  }));
  const initial=await measure();
  await id(page,'colour-hex').fill('#ff00d7');
  assert.equal(await id(page,'colour-apply').isDisabled(),true);
  assert.match(await id(page,'colour-feedback').textContent(),/6,2:1.*7:1/);
  assert.deepEqual(await measure(),initial);
  assert.equal(await id(page,'theme-code').textContent(),'#DB5461');
  await id(page,'colour-hex').fill('#12345Z');
  assert.equal(await id(page,'colour-hex').getAttribute('aria-invalid'),'true');
  assert.deepEqual(await measure(),initial);
  await id(page,'colour-hex').fill('#174078');
  assert.equal(await id(page,'colour-sample').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
  assert.deepEqual(await measure(),initial);
  const field=await id(page,'colour-field').boundingBox();
  await page.mouse.move(field.x+field.width*.6,field.y+field.height*.6);await page.mouse.down();
  const first=await id(page,'colour-hex').inputValue();
  await page.mouse.move(field.x+field.width*.72,field.y+field.height*.72,{steps:5});
  assert.notEqual(await id(page,'colour-hex').inputValue(),first);
  assert.deepEqual(await measure(),initial);await page.mouse.up();
  await page.keyboard.press('Escape');
  await id(page,'colour-dialog').waitFor({state:'hidden'});
  assert.equal(await id(page,'theme-code').textContent(),'#DB5461');
  await id(page,'theme').click();await id(page,'colour-hex').fill('#cfffff');
  assert.equal(await id(page,'colour-apply').isEnabled(),true);
  assert.equal(await id(page,'colour-sample').evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 0)');
  await id(page,'colour-apply').click();
  assert.equal(await id(page,'theme-code').textContent(),'#CFFFFF');
  const palette=await page.locator('html').evaluate(el=>['--theme','--on-theme','--ui-theme'].map(key=>getComputedStyle(el).getPropertyValue(key).trim()));
  assert.deepEqual(palette.slice(0,2),['#cfffff','#000000']);
  assert.notEqual(palette[0],palette[2]);
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='Auf diesem Gerät gespeichert');
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#theme').disabled);
  assert.equal(await id(page,'theme-code').textContent(),'#CFFFFF');
});

test('preview groups icon controls in its lower right and keeps the editor selected', {timeout:20_000}, async t=>{
  const page=await browser.newPage({viewport:{width:375,height:740}});t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  const nav=page.getByRole('navigation',{name:'Werkzeuge'});
  assert.equal(await nav.locator('[aria-current=page]').textContent(),'Presentation');
  assert.equal(await nav.getByRole('link',{name:'Diashow',exact:true}).getAttribute('href'),'diashow.html');
  assert.equal(await page.locator('.tool-header').evaluate(el=>getComputedStyle(el).borderBottomStyle),'solid');
  const wrap=page.locator('.preview-frame-editor');
  assert.equal(await wrap.locator('button svg').count(),4);
  assert.equal(await wrap.locator('button.primary').getAttribute('id'),'present-second');
  assert.equal(await id(page,'preview-prev').isDisabled(),true);
  assert.equal(await id(page,'preview-next').isDisabled(),true);
  await id(page,'title').fill('Beginn');
  await page.locator('[data-add=text]').click();await id(page,'title').fill('Schluss');
  await id(page,'preview-prev').click();
  assert.equal(await id(page,'title').inputValue(),'Beginn');
  await id(page,'preview-next').click();
  assert.equal(await id(page,'title').inputValue(),'Schluss');
  assert.equal(await id(page,'viewer').isVisible(),false);
  assert(await wrap.evaluate(el=>{
    const outer=el.getBoundingClientRect(),bar=el.querySelector('.preview-actions').getBoundingClientRect();
    return outer.right-bar.right>=5&&outer.right-bar.right<=17&&outer.bottom-bar.bottom>=5&&outer.bottom-bar.bottom<=17&&bar.left>=outer.left;
  }));
});

test('the editor stays the same width when a scrollbar becomes necessary', {timeout:20_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1080,height:1300}});t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.evaluate(()=>document.fonts.ready);
  const measure=()=>page.evaluate(()=>{
    const root=document.scrollingElement,w=document.querySelector('.workspace').getBoundingClientRect();
    const p=document.querySelector('#preview').getBoundingClientRect(),style=getComputedStyle(document.documentElement);
    return {widths:[w.left,w.width,p.left,p.width],overflow:root.scrollHeight>root.clientHeight,
      gutter:style.scrollbarGutter,mode:style.overflowY,horizontal:root.scrollWidth>root.clientWidth};
  });
  const short=await measure();
  assert.equal(short.overflow,false);assert.equal(short.mode,'auto');
  assert.equal(short.gutter,'stable both-edges');
  await page.setViewportSize({width:1080,height:550});
  const long=await measure();
  assert.equal(long.overflow,true);assert.equal(long.horizontal,false);
  assert.deepEqual(long.widths,short.widths);
  await page.keyboard.press('PageDown');
  await page.waitForFunction(()=>document.scrollingElement.scrollTop>0);
  await page.setViewportSize({width:1080,height:1300});
  await page.waitForFunction(()=>document.scrollingElement.scrollTop===0);
  assert.deepEqual((await measure()).widths,short.widths);
});

test('300 photos import, persist, play and round-trip in one slideshow', {timeout:45_000}, async t=>{
  const page=await browser.newPage();t.after(()=>page.close());page.setDefaultTimeout(9000);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add=show]').click();
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    canvas.width=64;canvas.height=48;
    const photos=new DataTransfer();
    for(let i=0;i<300;i++){
      ctx.fillStyle='#f6dec5';ctx.fillRect(0,0,64,48);
      ctx.fillStyle='#1f5e48';
      for(let bit=0;bit<9;bit++)if(i&(1<<bit))ctx.fillRect(4+bit%3*20,4+Math.floor(bit/3)*14,12,9);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      photos.items.add(new File([blob],`Foto-${i+1}.png`,{type:'image/png'}));
    }
    const input=document.querySelector('#files');input.files=photos.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===300);
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('gespeichert'));
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'slides').locator('button[data-index]').last().click();
  assert.equal(await id(page,'photo-list').locator('img').count(),300);
  await page.setViewportSize({width:1024,height:720});
  assert(await id(page,'photo-list').evaluate(grid=>{
    const [first,second]=grid.children;
    return getComputedStyle(grid).display==='grid'&&first.offsetTop===second.offsetTop&&
      second.offsetLeft>first.offsetLeft&&grid.scrollHeight>grid.clientHeight;
  }));
  const first=id(page,'photo-list').getByRole('button',{name:'Bild 1 anzeigen',exact:true});
  await first.focus();await first.press('End');
  assert.equal(await id(page,'photo-list').getByRole('button',{name:'Bild 300 anzeigen',exact:true}).getAttribute('aria-pressed'),'true');
  const save=page.waitForEvent('download');
  await id(page,'save-file').click();
  const pre=await readFile(await (await save).path());
  const fresh=await browser.newPage();t.after(()=>fresh.close());fresh.setDefaultTimeout(9000);
  await fresh.goto(url);await fresh.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(fresh,'project-file').setInputFiles({name:'300-Bilder.pre',mimeType:'application/zip',buffer:pre});
  await id(fresh,'open-dialog').waitFor();
  assert.match(await id(fresh,'open-description').textContent(),/300 Bilder/);
  await id(fresh,'open-confirm').click();await id(fresh,'open-dialog').waitFor({state:'hidden'});
  await id(fresh,'slides').locator('button[data-index]').last().click();
  await id(fresh,'photo-list').getByRole('button',{name:'Bild 300 anzeigen',exact:true}).click();
  assert.match(await id(fresh,'photo-current').textContent(),/Bild 300 von 300/);
  await id(fresh,'present').click();
  await fresh.keyboard.press('ArrowDown');
  await fresh.locator('#projection img[alt="Foto-1.png"]').waitFor();
  await fresh.keyboard.press('Shift+ArrowRight');
  await fresh.locator('#projection img[alt="Foto-2.png"]').waitFor();
});

test('reopened archives prepare bounded thumbnails without changing original photos', {timeout:30_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1024,height:850}});t.after(()=>page.close());page.setDefaultTimeout(9000);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#open-file').disabled);
  const expected=await page.evaluate(async()=>{
    const {packPresentation}=await import('/portfolio/presentation/archive.mjs');
    const {newSlide}=await import('/portfolio/presentation/model.mjs');
    const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
    const ctx=canvas.getContext('2d'), gradient=ctx.createLinearGradient(0,0,1920,1080);
    gradient.addColorStop(0,'#c43724');gradient.addColorStop(1,'#3261d8');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,1920,1080);
    const original=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
    const photos=new Map(),slide=newSlide('show');
    for(let i=0;i<30;i++){
      const id='image-'+String(i).padStart(6,'0');
      photos.set(id,{name:'Foto-'+i+'.jpg',blob:new Blob([original,String(i)],{type:'image/jpeg'})});slide.photos.push(id);
    }
    const blob=await packPresentation({name:'Grosse Bilder',slides:[slide]},photos);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
    const dt=new DataTransfer();dt.items.add(new File([blob],'Bilder.pre',{type:'application/zip'}));
    const input=document.querySelector('#project-file');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    return hash;
  });
  await id(page,'open-dialog').waitFor();await id(page,'open-confirm').click();
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===30);
  await page.waitForFunction(()=>document.querySelector('#photo-list img').naturalWidth===480);
  assert(await page.evaluate(()=>{
    const imgs=[...document.querySelectorAll('#photo-list img')];
    return imgs.every(img=>img.naturalWidth<=480)&&!imgs.at(-1).hasAttribute('src');
  }));
  const last=id(page,'photo-list').getByRole('button',{name:'Bild 30 anzeigen',exact:true});
  await last.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>[...document.querySelectorAll('#photo-list img')].at(-1).naturalWidth===480);
  await last.click();
  await page.waitForFunction(()=>document.querySelector('#preview img')?.naturalWidth===1920);
  assert(await page.evaluate(()=>[...document.querySelectorAll('#photo-list img')].every(img=>img.naturalWidth<=480)));
  const download=page.waitForEvent('download');await id(page,'save-file').click();
  assert.equal(createHash('sha256').update(await readFile(await (await download).path())).digest('hex'),expected);
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.waitForFunction(()=>document.querySelector('#photo-list img')?.naturalWidth===480);
  assert(await page.evaluate(()=>[...document.querySelectorAll('#photo-list img')].every(img=>img.naturalWidth<=480)));
});

test('project media can be reused across photo slides and slideshows without another stored copy', {timeout:25_000}, async t=>{
  const page=await browser.newPage();t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add=show]').click();
  assert(await id(page,'pick-library').isDisabled());
  await id(page,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png'),asset('Programm.png')]);
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===3);
  assert(await id(page,'pick-library').isDisabled());
  await page.locator('[data-add=image]').click();
  await id(page,'pick-library').click();
  const media=id(page,'media-dialog');
  await id(page,'media-search').fill('zweites');
  assert.equal(await id(page,'media-results').getByRole('button').count(),1);
  await media.getByRole('button',{name:'Zweites-Foto.png'}).click();
  await id(page,'media-apply').click();
  await page.locator('#preview img[alt="Zweites-Foto.png"]').waitFor();
  await page.locator('[data-add=show]').click();
  await id(page,'pick-library').click();
  await media.getByRole('button',{name:'Wartebild.png'}).click();
  await media.getByRole('button',{name:'Programm.png'}).click({modifiers:['Shift']});
  assert.equal(await id(page,'media-results').locator('[aria-pressed=true]').count(),3);
  const middle=media.getByRole('button',{name:'Zweites-Foto.png'});
  await middle.click({modifiers:['Control']});assert.equal(await middle.getAttribute('aria-pressed'),'false');
  await middle.click({modifiers:['Meta']});assert.equal(await middle.getAttribute('aria-pressed'),'true');
  await middle.click({modifiers:['Meta']});assert.equal(await middle.getAttribute('aria-pressed'),'false');
  await id(page,'media-apply').click();
  assert.equal(await id(page,'photo-list').locator('img').count(),2);
  const saving=page.waitForEvent('download');await id(page,'save-file').click();
  const file=await readFile(await (await saving).path());
  await id(page,'project-file').setInputFiles({name:'Mediathek.pre',mimeType:'application/zip',buffer:file});
  await id(page,'open-dialog').waitFor();
  assert.match(await id(page,'open-description').textContent(),/4 Folien, 3 Bilder/);
});

test('operator countdowns follow the real slideshow loop and next timed slide', {timeout:25_000}, async t=>{
  const page=await browser.newPage({timezoneId:'Europe/Zurich'});t.after(()=>page.close());
  page.setDefaultTimeout(5500);
  const now=new Date('2026-12-10T16:59:50+01:00');
  await page.clock.install({time:new Date(now.getTime()-1000)});
  await page.clock.pauseAt(now);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add=show]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png')]);
  await page.locator('#photo-list img').nth(1).waitFor({state:'attached'});
  await id(page,'seconds').fill('2');await id(page,'seconds').press('Tab');
  await page.locator('[data-add=text]').click();await id(page,'title').fill('Programm');
  await id(page,'cue-enabled').check();await id(page,'pick-date').click();
  await page.locator('#calendar-days [data-date="2026-12-10"]').click();
  await id(page,'cue-time').fill('17:00');
  const opened=page.waitForEvent('popup');await id(page,'present-second').click();const out=await opened;
  out.setDefaultTimeout(5500);
  await id(page,'next').click();
  assert.match(await id(page,'operator-photo-timer').textContent(),/2 s/);
  assert.match(await id(page,'operator-cue-timer').textContent(),/10 s.*Programm.*17:00/);
  await page.clock.runFor(1000);
  assert.match(await id(page,'operator-photo-timer').textContent(),/1 s/);
  await page.clock.runFor(1000);
  await out.locator('#audience-stage img[alt="Zweites-Foto.png"]').waitFor();
  await page.clock.runFor(2000);
  await out.locator('#audience-stage img[alt="Wartebild.png"]').waitFor();
  await id(page,'pause').click();
  assert.match(await id(page,'operator-photo-timer').textContent(),/pausiert/);
  await page.clock.runFor(2000);
  assert.match(await id(page,'operator-cue-timer').textContent(),/4 s/);
  await page.clock.runFor(4000);
  await out.getByRole('heading',{name:'Programm'}).waitFor();
  assert.equal(await id(page,'operator-cue-timer').isVisible(),false);
  await id(page,'previous').click();
  await id(page,'next').click();
  await out.getByRole('heading',{name:'Programm'}).waitFor();
});
const ready=async p=>{await p.goto(url);await p.waitForFunction(()=>!document.querySelector('#present').disabled);};
const saved=p=>p.waitForFunction(()=>document.querySelector('#save-status').textContent==='Auf diesem Gerät gespeichert');
const last=p=>id(p,'slides').locator('button[data-index]').last().click();
const shots=p=>id(p,'photo-list').locator('img');
const getFile=async p=>{const [d]=await Promise.all([p.waitForEvent('download'),id(p,'save-file').click()]);return readFile(await d.path());};
const selectPre=async(p,buffer)=>{await id(p,'project-file').setInputFiles({name:'Probe.pre',mimeType:'application/zip',buffer});await id(p,'open-dialog').waitFor();};
test('a stale editor must not overwrite another editor’s newer draft', {timeout:20000},async t=>{
 const ctx=await browser.newContext();t.after(()=>ctx.close());
 const a=await ctx.newPage();await ready(a);
 await id(a,'project-name').fill('Generalprobe');
 await a.locator('[data-add=show]').click();
 await id(a,'files').setInputFiles([asset('Wartebild.png'),asset('Zweites-Foto.png')]);
 await a.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===2);await saved(a);
 const b=await ctx.newPage();await ready(b);await last(b);
 const importTab=await ctx.newPage();await ready(importTab);
 assert.equal(await shots(b).count(),2);
 await id(a,'photo-remove').click();await saved(a);
 await id(b,'project-name').fill('Alter Tab');
 await b.waitForFunction(()=>!document.querySelector('#save-status').textContent.includes('Speichert'));
 const c=await ctx.newPage();await ready(c);await last(c);
 assert.equal(await id(c,'project-name').inputValue(),'Generalprobe');
 assert.equal(await shots(c).count(),1);
 assert.match(await id(b,'save-status').textContent(),/anderen Tab/);
 const stale=await getFile(b);
 const fresh=await browser.newPage();t.after(()=>fresh.close());
 await ready(fresh);await selectPre(fresh,stale);
 assert.match(await id(fresh,'open-description').textContent(),/Alter Tab.*2 Bilder/);
 // Confirming .pre replacement from the older tab must not overwrite the saved copy either.
 await selectPre(importTab,stale);await id(importTab,'open-confirm').click();
 await importTab.waitForFunction(()=>document.querySelector('#open-description').textContent.includes('anderen Tab'));
 await ready(c);await last(c);
 assert.equal(await id(c,'project-name').inputValue(),'Generalprobe');
 assert.equal(await shots(c).count(),1);
 await id(c,'project-name').fill('Weiterarbeiten');await saved(c);
 await ready(c);assert.equal(await id(c,'project-name').inputValue(),'Weiterarbeiten');
});

test('oversized source headers are rejected before browser decode and valid photographs still import', {timeout:20_000},async t=>{
  const page=await browser.newPage();t.after(()=>page.close());
  await page.addInitScript(()=>{
    window.sourceDecodes=0;const decode=HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode=function(){if(this.src.startsWith('blob:'))window.sourceDecodes++;return decode.call(this);};
  });
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add=show]').click();
  const huge=Buffer.from(pixel);huge.writeUInt32BE(20000,16);huge.writeUInt32BE(20000,20);
  await id(page,'files').setInputFiles({name:'Zu gross.png',mimeType:'image/png',buffer:huge});
  await page.waitForFunction(()=>!document.querySelector('#present').disabled&&document.querySelector('#notice').textContent.includes('Zu gross.png'));
  assert.equal(await page.evaluate(()=>window.sourceDecodes),0);
  assert.equal(await id(page,'photo-list').locator('img').count(),0);
  await page.evaluate(async()=>{
    const c=document.createElement('canvas');c.width=128;c.height=96;const ctx=c.getContext('2d'),dt=new DataTransfer();
    for(const [type,colour] of [['jpeg','#bb3311'],['webp','#1133bb'],['png','#11bb33']]){
      ctx.fillStyle=colour;ctx.fillRect(0,0,128,96);
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/'+type,.9));
      dt.items.add(new File([blob],'Foto.'+type,{type:blob.type}));
    }
    const input=document.querySelector('#files');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>!document.querySelector('#present').disabled&&document.querySelectorAll('#photo-list img').length===3);
  assert.equal(await page.evaluate(()=>window.sourceDecodes),3);
});

test('A prepared image exceeding the portable-file limit is refused without replacing the existing photo', {timeout:18_000}, async t=>{
  const page=await browser.newPage({viewport:{width:1100,height:820}});
  t.after(()=>page.close());page.setDefaultTimeout(5500);
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add="image"]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png')]);
  await page.waitForFunction(()=>!document.querySelector('#present').disabled && document.querySelector('#preview img'));
  const before=await id(page,'preview').locator('img').getAttribute('src');
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,...args){
      original.call(this,blob=>{
        class Oversized extends Blob {get size(){return 20*1024**2+1;} arrayBuffer(){throw Error('Must not hash oversized blob');}}
        cb(new Oversized([blob],{type:blob.type}));
      },...args);
    };
  });
  await id(page,'files').setInputFiles([asset('Zweites-Foto.png')]);
  await page.waitForFunction(()=>!document.querySelector('#present').disabled && document.querySelector('#notice').textContent.includes('20 MB'));
  assert.equal(await id(page,'preview').locator('img').getAttribute('src'),before);
});

test('An unresponsive projector shows recovery actions and retry keeps the current slide', {timeout:24_000}, async t=>{
  const context=await browser.newContext({viewport:{width:1100,height:820}});
  t.after(()=>context.close());
  const page=await context.newPage();page.setDefaultTimeout(6000);
  await page.clock.install({time:new Date('2026-12-10T16:58:00+01:00')});
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'title').fill('Erste Folie');
  await page.locator('[data-add="text"]').click();await id(page,'title').fill('Zweite Folie');
  const match='**/presentation-ausgabe.html?*';
  await context.route(match,route=>route.fulfill({contentType:'text/html',body:'<title>Test ohne Beamer-Antwort</title>'}));
  const popup=page.waitForEvent('popup');await id(page,'present-second').click();
  const out=await popup;await out.waitForLoadState();
  await page.keyboard.press('ArrowRight');
  assert.match(await id(page,'show-position').textContent(),/Folie 2 \/ 2/);
  // Malformed or old-session acknowledgement cannot make the connection ready.
  await out.evaluate(()=>window.opener.postMessage({type:'presentation-output-ready',session:'old-connection',canFullscreen:true},location.origin));
  await page.clock.fastForward(8500);
  await id(page,'retry-output').waitFor();
  assert.match(await id(page,'operator-status').textContent(),/antwortet nicht/);
  assert(await id(page,'local-output').isVisible());
  await context.unroute(match);
  await id(page,'retry-output').click();
  await out.locator('#audience-stage h2').filter({hasText:'Zweite Folie'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#retry-output').hidden);
  assert.match(await id(page,'show-position').textContent(),/Folie 2 \/ 2/);
  assert(!await id(page,'local-output').isVisible());
});

test('A projector without a confirmed first image offers a local continuation', {timeout:24_000}, async t=>{
  const context=await browser.newContext({viewport:{width:1100,height:820}});
  t.after(()=>context.close());
  await context.addInitScript(()=>{
    if(location.pathname.endsWith('presentation-ausgabe.html')||window.opener){
      window.decodeCalls=0;
      HTMLImageElement.prototype.decode=()=>{window.decodeCalls++;return new Promise(()=>{});};
    }
  });
  const page=await context.newPage();page.setDefaultTimeout(6000);
  await page.clock.install({time:new Date('2026-12-10T16:58:00+01:00')});
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await page.locator('[data-add="image"]').click();
  await id(page,'files').setInputFiles([asset('Wartebild.png')]);
  await page.waitForFunction(()=>!document.querySelector('#present').disabled&&document.querySelector('#preview img'));
  // Make the image the first slide, so the first-frame acknowledgement is mandatory.
  await id(page,'earlier').click();
  const popup=page.waitForEvent('popup');await id(page,'present-second').click();
  const out=await popup;await out.locator('#audience').waitFor();
  await out.waitForFunction(()=>window.decodeCalls>0);
  await page.waitForFunction(()=>!document.querySelector('#full').disabled);
  await page.clock.fastForward(12500);
  await id(page,'local-output').waitFor();
  assert.match(await id(page,'operator-status').textContent(),/nicht bestätigt|nicht angezeigt/);
  await out.evaluate(()=>window.opener.postMessage({type:'presentation-output-rendered',session:new URLSearchParams(location.search).get('connection'),sequence:-1},location.origin));
  assert(await id(page,'local-output').isVisible());
  await id(page,'local-output').click();
  assert.match(await id(page,'show-position').textContent(),/Folie 1 \/ 2/);
  assert(await id(page,'viewer').isVisible());
  assert.equal(await id(page,'projection').locator('.face img').count(),1);
  assert(out.isClosed());
});

test('archive progress can be cancelled during save and open without replacing the draft', {timeout:30_000}, async t=>{
  const page=await browser.newPage();t.after(()=>page.close());
  await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  await id(page,'project-name').fill('Original');
  await page.locator('[data-add=show]').click();
  await id(page,'files').setInputFiles(asset('Programm.png'));
  await page.waitForFunction(()=>document.querySelectorAll('#photo-list img').length===1);
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('gespeichert'));
  const baseline=await getFile(page);
  // Pause the first read in the real archive phase, not the application startup or autosave.
  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    window.holdArchivePhase='hash';
    Blob.prototype.arrayBuffer=async function(){
      if(document.querySelector('#archive-dialog').open&&document.querySelector('#archive-progress').dataset.phase===window.holdArchivePhase){
        window.holdArchivePhase='';await new Promise(resolve=>window.releaseArchiveRead=resolve);
      }
      return original.call(this);
    };
  });
  let downloads=0;page.on('download',()=>downloads++);
  await id(page,'save-file').click();
  await page.waitForFunction(()=>typeof window.releaseArchiveRead==='function');
  assert.equal(await id(page,'archive-dialog').isVisible(),true);
  assert.equal(await id(page,'archive-count').textContent(),'0 von 1');
  await id(page,'archive-cancel').click();
  assert.equal(await id(page,'archive-cancel').isDisabled(),true);
  await page.evaluate(()=>{window.releaseArchiveRead();delete window.releaseArchiveRead;});
  await id(page,'archive-dialog').waitFor({state:'hidden'});
  assert.match(await id(page,'notice').textContent(),/Speichern abgebrochen/);
  assert.equal(downloads,0);
  assert.equal(await id(page,'project-name').inputValue(),'Original');
  await id(page,'project-name').fill('Aktueller Entwurf');
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('gespeichert'));
  await page.evaluate(()=>window.holdArchivePhase='read');
  await id(page,'project-file').setInputFiles({name:'Original.pre',mimeType:'application/zip',buffer:baseline});
  await page.waitForFunction(()=>typeof window.releaseArchiveRead==='function');
  assert.equal(await id(page,'archive-count').textContent(),'0 von 1');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{window.releaseArchiveRead();delete window.releaseArchiveRead;});
  await id(page,'archive-dialog').waitFor({state:'hidden'});
  assert.match(await id(page,'notice').textContent(),/Öffnen abgebrochen/);
  assert.equal(await id(page,'open-dialog').isVisible(),false);
  assert.equal(await id(page,'project-name').inputValue(),'Aktueller Entwurf');
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#present').disabled);
  assert.equal(await id(page,'project-name').inputValue(),'Aktueller Entwurf');
  await selectPre(page,baseline);
  await id(page,'open-confirm').click();await id(page,'open-dialog').waitFor({state:'hidden'});
  assert.equal(await id(page,'project-name').inputValue(),'Original');
  assert.deepEqual(await getFile(page),baseline);
});
