const { createServer } = require("node:http");
const { readFile, mkdtemp, writeFile, rm } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const playwright = require("playwright");

const root = resolve(__dirname, "../..");
const prefix = "/dossier-editor/app/";
const types = {
  html: "text/html",
  css: "text/css",
  mjs: "text/javascript",
  js: "text/javascript",
  typ: "text/plain",
  wasm: "application/wasm",
  dic: "application/octet-stream",
  pat: "application/octet-stream",
  txt: "text/plain",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  otf: "font/otf",
};
const desktopViewport = { width: 1800, height: 950 };
async function addTool(page, type) {
  const outputWasOpen = await page.locator("#right-rail").isVisible();
  await page.locator("#insert-end").click();
  await page.locator(`[data-block-tool="${type}"]`).click();
  if (outputWasOpen) await showOutput(page);
}
async function showOutput(page) {
  if (!(await page.locator("#right-rail").isVisible()))
    await page.locator("#export-action").click();
  await page.locator("#right-rail").waitFor();
}
async function saveProject(page) {
  if (await page.locator("#file-menu").getAttribute("open") === null)
    await page.locator("#file-menu > summary").click();
  await page.locator("#save").click();
}
async function checkDocument(page) {
  await showOutput(page);
  if (await page.locator("#preflight-panel").getAttribute("open") === null)
    await page.locator("#preflight-summary").click();
}
(async () => {
  const temp = await mkdtemp(join(tmpdir(), "dossier-pdf-"));
  let studioFontsUnavailable = false, corruptUpdate = false, validUpdate = false, unavailable = false, called = [];
  let missingAsset;
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      called.push(path);
      if (missingAsset && path.endsWith(missingAsset)) return res.writeHead(404).end();
      if (unavailable || (studioFontsUnavailable && path.includes("/static/fonts/"))) return res.writeHead(503).end();
      if (
        !/^\/(dossier-editor\/app\/(?:pdf-engine\/(?:runtime\/(?:viewer\/)?)?)?[a-zA-Z0-9.-]+\.(html|mjs|js|css|typ|wasm|ttf|dic|pat|txt|svg)|studio\/static\/ui-colour-model\.js|studio\/static\/fonts\/(?:ReplicaLL-[A-Za-z]+|Harriet[A-Za-z0-9-]+)\.otf|studio\/static\/mkw-zip\/[a-z0-9-]+\.mjs)$/.test(
          path,
        )
      )
        return res.writeHead(404).end();
      // A real cold load used to abort the larger Studio faces after six seconds.
      if (process.env.TEST_STUDIO_FONTS && path.endsWith("/HarrietText-BoldItalic.otf"))
        await new Promise(resolve => setTimeout(resolve, 6500));
      let bytes = await readFile(resolve(root, "." + path));
      if (corruptUpdate && path.endsWith("/offline-worker.js"))
        bytes = Buffer.from(bytes.toString("utf8").replace(/"version":"[a-f0-9]+"/, '"version":"corrupt-update-test"'));
      if (validUpdate && path.endsWith("/offline-worker.js"))
        bytes = Buffer.from(bytes.toString("utf8").replace(/"version":"[a-f0-9]+"/, '"version":"valid-update-test"'));
      if (corruptUpdate && path.endsWith("/editor.css"))
        bytes = Buffer.concat([bytes, Buffer.from("/* integrity mismatch */")]);
      res
        .writeHead(200, { "Content-Type": types[path.split(".").at(-1)], "Cache-Control": "no-store" })
        .end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser, offlineContext;
  try {
    const { newDossier, changeBlock, readDossier } = await import(
      "./dossier-model.mjs"
    );
    const { encodeDossier } = await import("./dossier-file.mjs");
    const { pdfData } = await import("./dossier-pdf.mjs");
    assert.throws(
      () => pdfData(readDossier({ ...newDossier("blank"), blocks: [] })),
      /Füge einen Inhalt hinzu/,
    );
    if (process.env.TEST_STUDIO_FONTS) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath:process.env.BROWSER_PATH,
      });
      const url = "http://127.0.0.1:" + server.address().port + prefix + "index.html";
      const fixture = join(temp, "font-styles.dossier");
      const project = readDossier({...newDossier("blank"),title:"Satzprobe",blocks:[
        {id:"cover",type:"cover",title:"Satzprobe",subtitle:"Vier Schnitte"},
        {id:"styles",type:"summary",title:"Überschrift",runs:[
          {text:"Text regular. "},{text:"Text bold.",bold:true},
          {break:"paragraph"},{text:"Kursive Hervorhebung.",italic:true},
        ]},
      ]});
      await writeFile(fixture, new Uint8Array(await (await encodeDossier(project)).arrayBuffer()));
      for (const offline of [false,true]) {
        const context = await browser.newContext({ acceptDownloads:true, viewport: desktopViewport });
        const page = await context.newPage();
        const got = called.length;
        studioFontsUnavailable = offline;
        await page.goto(url);
        assert.equal(await page.locator("#open").isEnabled(), true);
        assert.equal(called.slice(got).some(p=>/(?:compiler.wasm|pdf-engine\/runtime\/worker.mjs|Harriet.*\.otf)/.test(p)),false,"No PDF runtime or PDF-only font requests before opening a dossier");
        await page.locator("#file").setInputFiles(fixture);
        await page.locator("#block-styles").waitFor();
        await page.locator("#preview-jump").click();
        await showOutput(page);
        const d=page.locator("#pdf-download");
        await d.waitFor({timeout:18000}).catch(async (cause) => { throw Error(await page.locator("#pdf-status").textContent(), { cause }); });
        const [file]=await Promise.all([page.waitForEvent("download"),d.click()]);
        const fonts=execFileSync("pdffonts",[await file.path()],{encoding:"utf8"});
        if (offline) {
          assert.match(fonts,/DejaVu/);
          assert.match(await page.locator("#pdf-font-status").textContent(),/nicht verfügbar/);
        } else {
          for(const name of ["ReplicaLL-Bold","ReplicaLL-Regular"])
            assert.match(fonts,new RegExp(name + ".*yes\\s+yes"),fonts);
          assert.match(await page.locator("#pdf-font-status").textContent(),/Studio/);
          assert.match(fonts,/Harriet.*Italic.*yes\s+yes/,fonts);
          assert.deepEqual([...new Set(called.slice(got).filter(p => p.includes("/Harriet")))], ["/studio/static/fonts/HarrietText-BoldItalic.otf"]);
        }
        await context.close();
      }
      // First use of italics while writing. Simulate an unavailable optional
      // face, without losing either Replica face or exporting the stale PDF.
      studioFontsUnavailable = false;
      missingAsset = "HarrietText-BoldItalic.otf";
      const got = called.length;
      const page = await browser.newPage({ viewport:desktopViewport });
      await page.goto(url);
      await page.locator('[data-recipe="short"]').click();
      const block = page.locator('[data-block-type="summary"]').first();
      const field = block.getByLabel("Text", { exact:true });
      await field.fill("Text mit Betonung");
      await field.press("Tab");
      await showOutput(page);
      await page.waitForSelector("#pdf-download[href]", {state:"attached"});
      const original = await page.locator("#pdf-download").getAttribute("href");
      assert.ok(!called.slice(got).some(p => p.includes("/Harriet")));
      await field.focus();
      await field.selectText();
      await block.getByRole("button", {name:"Kursiv"}).click();
      await page.waitForFunction(old => {
        const link = document.querySelector("#pdf-download[href]");
        return link && link.href !== old;
      }, original);
      assert.ok(called.slice(got).some(p => p.endsWith(missingAsset)));
      assert.match(await page.locator("#pdf-font-status").textContent(), /Kursivtext/);
      await showOutput(page);
      const [updated] = await Promise.all([page.waitForEvent("download"), page.locator("#pdf-download").click()]);
      const embedded = execFileSync("pdffonts", [await updated.path()], {encoding:"utf8"});
      assert.match(embedded, /ReplicaLL-Bold/, embedded);
      assert.match(embedded, /DejaVuSerif-BoldItalic/, embedded);
      console.log("PASS real Studio OTFs loaded without installation; Replica LL regular and bold embedded; missing source falls back");
      return;
    }
    if (process.env.TEST_LOCAL_FONTS) {
      const familyDir = process.env.DOSSIER_TEST_FONT_DIR || "/usr/share/fonts/truetype/liberation";
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath:process.env.BROWSER_PATH,
      });
      const context = await browser.newContext({ acceptDownloads:true, viewport: desktopViewport });
      const page = await context.newPage();
      const errors = [];
      page.on("console", msg => { if (msg.type() === "warning") console.log(msg.text()); });
      const origin = "http://127.0.0.1:" + server.address().port;
      await context.route("**/*",route => {
        const r=route.request();
        if (new URL(r.url()).origin !== origin || r.postData()) {
          errors.push(r.url());return route.abort();
        }
        return route.continue();
      });
      await page.goto(origin + prefix + "index.html");
      await page.getByRole("button",{name:/^Kurzdossier/}).click();
      await page.locator("#title").fill("Versuch");
      await page.locator("#title").press("Tab");
      const heading = page.locator("#blocks > li").first().getByLabel("Titel",{exact:true});
      await heading.fill("Schriftversuch"); await heading.press("Tab");
      const body = page.locator("#blocks > li").nth(1).getByLabel("Text",{exact:true});
      await body.fill("Lokaler Schriftversuch mit ö und Ü."); await body.press("Tab");
      await page.locator("#preview-jump").click();
      await showOutput(page);
      const download = page.locator("#pdf-download");
      async function fonts() {
        await download.waitFor({timeout:15000});
        assert.equal(await download.getAttribute("href"),await page.locator("#pdf-open").getAttribute("href"));
        const [file] = await Promise.all([page.waitForEvent("download"),download.click()]);
        return execFileSync("pdffonts",[await file.path()],{encoding:"utf8"});
      }
      assert.match(await fonts(),/DejaVuSerif/);
      await page.locator("#fonts-open").click();
      await page.locator("#fonts-heading").setInputFiles(["Regular","Bold"].map(f=>join(familyDir,"LiberationSans-"+f+".ttf")));
      await page.locator("#fonts-body").setInputFiles(join(familyDir,"LiberationSerif-Regular.ttf"));
      await page.locator("#fonts-apply").click();
      assert.equal(await page.locator("#fonts-dialog").evaluate(d=>d.open),true);
      await page.locator("#fonts-permission").check();
      await page.locator("#fonts-apply").click();
      await page.locator("#fonts-dialog").waitFor({state:"hidden"});
      const active=await fonts();
      for(const family of ["LiberationSans","LiberationSerif"])
        assert.match(active,new RegExp(family + ".*yes\\s+yes"),active);
      assert.match(await page.locator("#pdf-font-status").textContent(),/Liberation Sans – Liberation Serif/);
      const [saved] = await Promise.all([page.waitForEvent("download"),saveProject(page)]);
      const { decodeDossier } = await import("./dossier-file.mjs");
      const savedProject=await decodeDossier(new Blob([await readFile(await saved.path())]));
      assert.equal(savedProject.assets.size,0);
      assert.doesNotMatch(JSON.stringify(savedProject.model),/Liberation/);
      await page.locator("#fonts-open").click();
      await page.locator("#fonts-remove").click();
      assert.doesNotMatch(await fonts(),/Liberation/);
      await page.reload();
      await page.locator("#title").waitFor();
      assert.match(await page.locator("#pdf-font-status").textContent(),/Ersatzschriften/);
      assert.deepEqual(errors,[]);
      console.log("PASS explicit local PDF font selection, embedded subsets, no uploads, no project persistence, and reset");
      return;
    }
    if (process.env.TEST_BRAND_COVER) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath:process.env.BROWSER_PATH,
      });
      const context = await browser.newContext({ acceptDownloads:true, viewport: desktopViewport });
      const page = await context.newPage();
      page.on("console", (msg) => { if (msg.type() === "warning") console.log(msg.text()); });
      await page.goto("http://127.0.0.1:" + server.address().port + prefix + "index.html");
      await page.getByRole("button", {name:/^Kurzdossier/}).click();
      const cover = page.locator("#blocks > li").first();
      const title = cover.getByLabel("Titel",{exact:true});
      await title.fill("Konzert und Vermittlung");
      await title.press("Tab");
      for (const [label,value] of [["Untertitel","Musik für Schulklassen"],["Bildnachweis","Fotografie Satzprobe"]]) {
        const f = cover.getByLabel(label,{exact:true}); await f.fill(value); await f.press("Tab");
      }
      const next = page.locator("#blocks > li").nth(1).getByLabel("Text",{exact:true});
      await next.fill("Text auf der Innenseite."); await next.press("Tab");
      const imageFile = cover.locator("input[type=file]");
      async function photo(dark) {
        const buffer = Buffer.from(await page.evaluate(async (dark) => {
          const c = new OffscreenCanvas(840,1188), p = c.getContext("2d");
          p.fillStyle = dark ? "#202528" : "#f2ede7"; p.fillRect(0,0,c.width,c.height);
          p.fillStyle = dark ? "#343951" : "#ca9f87"; p.fillRect(0,0,420,c.height);
          return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
        }, dark));
        await imageFile.setInputFiles({name:dark?"Dunkel.png":"Hell.png",mimeType:"image/png",buffer});
        await cover.locator(".image-crop img").waitFor();
      }
      await photo(false);
      await page.locator("#preview-jump").click();
      await showOutput(page);
      const download = page.locator("#pdf-download");
      for (const dark of [false,true]) {
        if (dark) {
          const previous = await download.getAttribute("href");
          await photo(true);
          await page.waitForFunction((previous) => {
            const a = document.querySelector("#pdf-download");
            return !a.hidden && a.href !== previous;
          },previous);
        }
        await download.waitFor({timeout:20000});
        const url = await download.getAttribute("href");
        assert.equal(url,await page.locator("#pdf-open").getAttribute("href"));
        const [saving] = await Promise.all([page.waitForEvent("download"),download.click()]);
        const dest = join(process.env.COVER_OUTPUT || temp,dark?"cover-dark.pdf":"cover-light.pdf");
        await saving.saveAs(dest);
        const page1 = (cmd,args) => execFileSync(cmd,[...args,dest,"-"],{encoding:"utf8"});
        // Poppler may expose a discretionary hyphen inside an unbroken word.
        const text = page1("pdftotext",["-f","1","-l","1"]).replaceAll("\u00ad", "").replace(/\s+/g," ");
        assert.match(text,/KONZERT UND VERMITTLUNG/);
        assert.match(text,/Musik für Schulklassen/);
        assert.match(text,/Fotografie Satzprobe/);
        assert.doesNotMatch(text,/Innenseite/);
        const boxes = page1("pdftotext",["-f","1","-l","1","-bbox"]);
        const yOf = (word) => Number([...boxes.matchAll(/<word [^>]*yMin="([\d.]+)"[^>]*>([^<]+)<\/word>/g)].find(([, , token]) => token === word)?.[1]);
        assert.ok(Math.abs(yOf("VERMITTLUNG") - yOf("KONZERT") - 64) < 0.5, "Two 64 pt title lines have a 64 pt baseline advance");
        const rb = execFileSync("pdftoppm",["-f","1","-l","1","-singlefile","-r","72",dest],{maxBuffer:4*1024*1024});
        const length = /^P6\s+(\d+)\s+(\d+)\s+255\n/.exec(rb.subarray(0,64).toString("ascii"));
        assert.ok(length);
        const [width,height]=length.slice(1).map(Number);
        const at = (x,y) => [...rb.subarray(length[0].length + 3*(width*y+x), length[0].length + 3*(width*y+x)+3)];
        const delta = (x,y) => x.reduce((sum,c,i)=>sum+Math.abs(c-y[i]),0);
        assert.ok(delta(at(1,1),at(width-2,1)) > 25);
        const mm = (x,y) => at(Math.round(x*width/210), Math.round(y*height/297));
        const lhs = mm(25, 70), rhs = mm(185, 70);
        assert.ok(delta(lhs,rhs) > 25);
        for (const [x, plain, mirrored] of [[25,lhs,rhs],[185,rhs,lhs]]) {
          assert.ok(delta(mm(x,125), mirrored) < 16, "Only the shared angle band mirrors the photo");
          assert.ok(delta(mm(x,170), plain) < 16, "The photo below the angle stays unmirrored");
          assert.ok(delta(mm(x,82), plain) < 16, "The photo above the angle stays unmirrored");
          if (dark) {
            const light = y => mm(x,y).reduce((a,b) => a+b);
            assert.ok(light(101) > light(96) + 15 && light(96) > light(82) + 10,
              "The outside glow gradually fades away from the shifted cover angle");
          }
        }
        if (dark) {
          const inner = execFileSync("pdftoppm", ["-f","2","-l","2","-singlefile","-r","72",dest], {maxBuffer:4*1024*1024});
          const offset = /^P6\s+\d+\s+\d+\s+255\n/.exec(inner.subarray(0,64).toString("ascii"))[0].length;
          const innerPixel = (x,y) => [...inner.subarray(offset + 3*(width*y+x), offset + 3*(width*y+x)+3)];
          const onInnerAngle = (x,y) => innerPixel(Math.round(x*width/210), Math.round(y*height/297)).some(c => c < 250);
          for (const x of [25,185]) {
            assert.equal(onInnerAngle(x,94), false);
            assert.equal(onInnerAngle(x,125), true);
            assert.equal(onInnerAngle(x,155), false);
          }
        }
        let markPixels = 0;
        for (let y=Math.floor(height*.908); y<height*.970; y++)
          for(let x=Math.floor(width*.573); x<width*.943; x++){
            const pixel=at(x,y);
            if(pixel.every((c)=>dark ? c>244 : c<65)) markPixels++;
          }
        assert.ok(markPixels>200, JSON.stringify({markPixels,dark,width,height}));
        assert.match(execFileSync("pdfinfo",[dest],{encoding:"utf8"}), /^Pages:\s+2$/m);
      }
      await checkDocument(page);
      await page.locator('[data-issue$=":image-ppi"]').waitFor();
      if (process.env.DOSSIER_BRAND_POSITIVE_SVG) {
        assert.ok(called.some((p)=>p.endsWith("brand-positive.svg")));
        assert.ok(called.some((p)=>p.endsWith("brand-negative.svg")));
      }
      console.log("PASS full-page A4 cover, mirrored angle, light/dark wordmark, photo credit, searchable type and effective resolution");
      return;
    }
    if (process.env.TEST_BEGINNER_PDF) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath: process.env.BROWSER_PATH,
      });
      for (const width of [390, 820, 1280]) {
        const context = await browser.newContext({acceptDownloads:true,viewport:{width,height:780}});
        const page = await context.newPage();
        await page.goto("http://127.0.0.1:" + server.address().port + prefix + "index.html");
        await page.getByRole("button",{name:/^Kurzdossier/}).click();
        const fields = [
          [page.getByLabel("Projektname", { exact:true }),"Schulkonzert"],
          [page.locator("#blocks > li").nth(0).getByLabel("Titel",{exact:true}),"Schulkonzert und Vermittlung"],
          [page.locator("#blocks > li").nth(1).getByLabel("Text",{exact:true}),"Kinder erleben eine Orchesterprobe."],
          [page.locator("#blocks > li").nth(2).getByLabel("Text",{exact:true}),"Wir suchen Unterstützung für die Anreise."],
          [page.locator("#blocks > li").nth(3).getByLabel("Kontaktperson",{exact:true}),"Kontakt: Orchesterbüro"],
        ];
        for (const [field,value] of fields) { await field.fill(value); await field.press("Tab"); }
        assert.equal(await page.locator("#pdf-panel").isVisible(), width >= 912);
        await page.locator("#fonts-open").focus();
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(()=>document.activeElement.id),"preview-jump");
        await page.keyboard.press("Enter");
        assert.equal(await page.evaluate(()=>document.activeElement.id),"pdf-summary");
        assert.ok(await page.locator("#pdf-panel").isVisible());
        await showOutput(page);
        const download = page.getByRole("link",{name:"PDF herunterladen"});
        await download.waitFor({timeout:20000});
        const [saved] = await Promise.all([page.waitForEvent("download"),download.click()]);
        const output = execFileSync("pdftotext",[await saved.path(),"-"],{encoding:"utf8"});
        const contactLayout = execFileSync("pdftotext", ["-layout", await saved.path(), "-"], {encoding:"utf8"}).replaceAll("\u00ad", "");
        assert.match(contactLayout, /Musikkollegium Winterthur {5,}Kontakt: Orchesterbüro/);
        assert.match(contactLayout, /IHR KONTAKT/);
        const boxes = execFileSync("pdftotext", ["-f", "2", "-l", "2", "-bbox", await saved.path(), "-"], {encoding:"utf8"});
        const contactPosition = [...boxes.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>KONTAKT<\/word>/g)].at(-1);
        assert.ok(contactPosition && Number(contactPosition[2]) > 650, "Contact starts near the bottom of the last page");
        if (width === 1280) {
          await page.getByRole("button", {name:"Als Vorgabe speichern"}).click();
          const nextContext = await browser.newContext({storageState: await context.storageState()});
          const next = await nextContext.newPage();
          await next.goto(page.url());
          const recipe = next.getByRole("button", {name:/^Kurzdossier/});
          assert.equal(await recipe.locator("span").evaluate((el) => getComputedStyle(el).fontWeight), "400");
          await recipe.click();
          assert.equal(await next.getByLabel("Kontaktperson", {exact:true}).inputValue(), "Kontakt: Orchesterbüro");
          await nextContext.close();
        }
        for (const [,value] of fields.slice(1)) assert.ok(output.replace(/\u00ad/g,"").replace(/\s+/g," ").includes(value),output);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
        const [project] = await Promise.all([page.waitForEvent("download"),saveProject(page)]);
        assert.match(project.suggestedFilename(),/\.dossier$/);
        const fresh = await context.newPage();
        await fresh.goto("http://127.0.0.1:" + server.address().port + prefix + "index.html");
        await fresh.locator("#file").setInputFiles(await project.path());
        await fresh.locator("#blocks > li").nth(3).getByLabel("Kontaktperson",{exact:true}).waitFor();
        assert.equal(await fresh.getByLabel("Projektname", { exact:true }).inputValue(),"Schulkonzert");
        await context.close();
      }
      console.log("PASS simulated beginner flow: create, type, keyboard to PDF, PDF download and editable file reopen (390/820/1280)");
      return;
    }
    if (process.env.TEST_LONG_PDF) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath: process.env.BROWSER_PATH,
      });
      await require("./dossier-long.browser.cjs")({
        browser, temp, url: "http://127.0.0.1:" + server.address().port + prefix + "index.html",
      });
      return;
    }
    if (process.env.TEST_OFFLINE_PDF) {
      const restart = () => playwright.chromium.launchPersistentContext(join(temp, "chrome-profile"), {
        executablePath: process.env.BROWSER_PATH, acceptDownloads: true, viewport: desktopViewport,
      });
      offlineContext = await restart();
      let page = offlineContext.pages()[0];
      const origin = "http://127.0.0.1:" + server.address().port;
      await page.goto(origin + prefix + "index.html");
      await page.getByRole("button", { name: /^Kurzdossier/ }).click();
      await page.locator("#title").fill("Offline-Prüfung");
      await page.locator("#title").press("Tab");
      const titleCover = page.locator("#blocks li").first().getByLabel("Titel", { exact: true });
      await titleCover.fill("Offline-Prüfung");
      await titleCover.press("Tab");
      await page.getByText("Entwurf in diesem Browser gespeichert.").waitFor();
      assert.ok(!called.some((file) => /offline-worker/.test(file)), "Offline pack still requires opt-in");
      await page.getByText("Offline verwenden", { exact: true }).click();
      await page.locator("#offline-prepare").click();
      await page.locator("#offline-status").filter({ hasText: "Offline bereit." }).waitFor({ timeout: 30000 });
      const old = await page.evaluate(async () =>
        (await caches.keys()).find((key) => key.startsWith("dossier-editor:")));
      assert.ok(old);
      const initial = await page.evaluate(async (key) => (await (await caches.open(key)).keys()).map(({ url }) => url), old);
      assert.ok(initial.some(url => new URL(url).pathname.endsWith("/pdf-engine/runtime/compiler.wasm") && new URL(url).searchParams.has("v")));
      assert.equal(initial.some((url) => /Offline-Pr|\.dossier$/.test(url)), false);
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        window.rejectedPack = new Promise((ok, fail) => {
          const timer = setTimeout(() => fail(Error("Update did not finish.")), 30000);
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker.addEventListener("statechange", () => {
              if (worker.state === "redundant") { clearTimeout(timer); ok(true); }
              else if (worker.state === "installed") { clearTimeout(timer); fail(Error("Corrupt pack installed.")); }
            });
          }, { once: true });
        });
      });
      corruptUpdate = true;
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
      assert.equal(await page.evaluate(() => window.rejectedPack), true);
      assert.equal(await page.evaluate(async (key) => (await caches.keys()).includes(key), old), true);
      corruptUpdate = false;
      const updateNotice = page.locator("#offline-update");
      assert.equal(await updateNotice.isVisible(), false);
      validUpdate = true;
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
      await updateNotice.waitFor({ timeout: 30000 });
      assert.equal(await page.locator("#title").inputValue(), "Offline-Prüfung");
      assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), true);
      // Leave the app scope so the waiting pack can finish activation
      // before stopping Chrome. No network access during the restart.
      await page.goto(origin + "/studio/static/ui-colour-model.js");
      await page.waitForFunction(async scope => {
        const reg = await navigator.serviceWorker.getRegistration(scope);
        return !reg?.waiting && reg?.active?.state === "activated" &&
          (await caches.keys()).some(key => key.endsWith(":valid-update-test"));
      }, prefix);
      // Verify a controlled navigation through the updated pack before
      // shutting down. An activated event alone does not test that it serves.
      unavailable = true;
      const offlineUrl = origin + prefix + "index.html";
      const updated = await page.goto(offlineUrl);
      assert.ok(updated.fromServiceWorker() && updated.ok(), "Updated offline pack must serve the app");
      await page.getByText("Letzter Entwurf aus diesem Browser geöffnet.").waitFor();
      assert.equal(await page.locator("#title").inputValue(), "Offline-Prüfung");
      await offlineContext.close();
      offlineContext = await restart();
      await offlineContext.setOffline(true);
      page = offlineContext.pages()[0];
      const failures = [];
      page.on("pageerror", (error) => failures.push(error.message));
      page.on("requestfailed", (request) => failures.push(request.url() + " " + request.failure()?.errorText));
      const cold = await page.goto(offlineUrl);
      assert.ok(cold.fromServiceWorker() && cold.ok(), "Restart must use the installed offline pack, status " + cold.status());
      try {
        await page.getByText("Letzter Entwurf aus diesem Browser geöffnet.").waitFor({ timeout: 10000 });
      } catch (error) {
        throw Error(JSON.stringify({ failures, body: await page.locator("body").innerText(), called: called.slice(-10) }), { cause: error });
      }
      assert.equal(await page.locator("#title").inputValue(), "Offline-Prüfung");

      await showOutput(page);
      const pdfLink = page.locator("#pdf-download");
      page.on("console", (msg) => { if (msg.type() !== "log") failures.push(msg.text()); });
      try {
        await pdfLink.waitFor({ timeout: 15000 });
        await page.locator('#pdf-canvas[aria-label="Seite 1 von 1"][data-page="1"]').waitFor({ timeout: 15000 });
      } catch (error) {
        throw Error(JSON.stringify({ failures, pdf: await page.locator("#pdf-status").textContent(), viewer: await page.locator("#pdf-viewer-status").textContent(), called: called.slice(-10) }), { cause: error });
      }
      const [pdf] = await Promise.all([page.waitForEvent("download"), pdfLink.click()]);
      const pdfPath = join(temp, "offline.pdf");
      await pdf.saveAs(pdfPath);
      let extracted;
      try {
        extracted = execFileSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
      } catch (error) {
        if (error.code !== "ENOENT" || process.env.CI) throw error;
        // Local machines without Poppler can still read the downloaded PDF offline.
        extracted = await page.evaluate(async data => {
          const viewer = await import("./pdf-engine/runtime/viewer/pdf.mjs");
          const loading = viewer.getDocument({ data: new Uint8Array(data) });
          try {
            const pdf = await loading.promise;
            const first = await pdf.getPage(1);
            return (await first.getTextContent()).items.map(item => item.str).join("");
          } finally { await loading.destroy(); }
        }, [...await readFile(pdfPath)]);
        console.log("Offline text verified with PDF.js");
      }
      assert.match(extracted, /Offline-Prüfung/);
      const [project] = await Promise.all([page.waitForEvent("download"), saveProject(page)]);
      const projectPath = join(temp, "offline.dossier");
      await project.saveAs(projectPath);
      const { decodeDossier } = await import("./dossier-file.mjs");
      const reopened = await decodeDossier(new Blob([await readFile(projectPath)]));
      assert.equal(reopened.model.title, "Offline-Prüfung");
      await offlineContext.close();
      offlineContext = null;
      console.log("PASS opt-in offline install, corrupt update rejected, offline browser restart, IndexedDB, PDF viewer and editable download");
      return;
    }
    if (process.env.TEST_SWISS_PDF) {
      const reformed = Boolean(process.env.DOSSIER_REFORMED_PATTERNS_DIR);
      const model = readDossier({
        ...newDossier("blank"),
        title: "Schweizer Satzprobe",
        blocks: [{
          id: "swiss-table",
          type: "table",
          columns: ["A", "B", "C", "D", "E"],
          rows: ["Musikvermittlung", "Konzertveranstaltung", "Auswertungsgespräch", "Schifffahrt"]
            .map((word) => [word, "", "", "", ""]),
        }],
      });
      const file = join(temp, "schweizer-satz.dossier");
      await writeFile(file, new Uint8Array(await (await encodeDossier(model)).arrayBuffer()));
      browser = await playwright.chromium.launch({ executablePath: process.env.BROWSER_PATH });
      const page = await browser.newPage({ acceptDownloads: true, viewport: desktopViewport });
      const origin = "http://127.0.0.1:" + server.address().port;
      const assets = new Set(), external = [];
      page.on("request", (r) => {
        if (/dech\.wasm|hyph-de-ch\.dic|dehyph-reformed\.pat/.test(r.url())) assets.add(new URL(r.url()).pathname);
        if (!r.url().startsWith(origin + "/") && !r.url().startsWith("blob:")) external.push(r.url());
      });
      await page.goto(origin + prefix + "index.html");
      assert.equal(await page.locator("#open").isEnabled(), true);
      assert.equal(assets.size, 0, "dictionary not loaded before opening a project");
      await page.locator("#file").setInputFiles(file);
      await page.waitForFunction(() => document.querySelector("#title").value === "Schweizer Satzprobe");

      await showOutput(page);
      const output = page.locator("#pdf-download");
      const capture = async (name, message) => {
        try {
          await page.locator("#pdf-status").filter({ hasText: message }).waitFor({ timeout: 15000 });
        } catch (error) {
          throw Error("PDF status: " + await page.locator("#pdf-status").textContent() + "; " + [...assets], { cause: error });
        }
        await output.waitFor();
        assert.equal(await output.getAttribute("href"), await page.locator("#pdf-open").getAttribute("href"));
        const [download] = await Promise.all([page.waitForEvent("download"), output.click()]);
        const target = join(temp, name);
        await download.saveAs(target);
        return execFileSync("pdftotext", ["-layout", target, "-"], { encoding: "utf8" });
      };
      const mode = "Schweizer Silbentrennung aktiv.";
      const automatic = await capture("automatic.pdf", mode);
      assert.match(automatic.replace(/(?<=\p{L})\u00ad(?=\p{L})/gu, ""), /Musik(?:ver|vermitt)?[-‐\u00ad]+[^\S\n]*\n\s*(?:vermittlung|mittlung|lung)/);
      const physicalLines = automatic.replace(/(?<=\p{L})\u00ad(?=\p{L})/gu, "");
      assert.match(physicalLines, /Konzert(?:ver(?:an)?)?[-‐\u00ad]+[^\S\n]*\n\s*(?:veran|an|stal)/);
      assert.match(physicalLines, /Aus(?:wer(?:tungs)?)?[-‐\u00ad]+[^\S\n]*\n\s*(?:wer|tungs|ge)/);
      assert.match(physicalLines, /Schiff(?:fahrt|[-‐\u00ad]+[^\S\n]*\n\s*fahrt)/);
      assert.equal(assets.size, reformed ? 1 : 2);
      await page.locator("#document-settings").click();
      await page.getByLabel("Trennausnahmen", { exact: true }).fill("Musikvermittlung");
      await page.getByRole("button", { name: "Übernehmen", exact: true }).click();
      const guarded = await capture("exception.pdf", mode);
      assert.match(guarded, /Musikvermittlung/);
      assert.doesNotMatch(guarded, /Musik(?:ver|vermitt)?[-‐\u00ad]+/);
      assert.deepEqual(external, []);
      const degraded = await browser.newPage({ acceptDownloads: true, viewport: desktopViewport });
      // Serve a real failure, including requests initiated by the PDF worker.
      missingAsset = reformed ? "/dehyph-reformed.pat" : "/hyph-de-ch.dic";
      await degraded.goto(origin + prefix + "index.html");
      await degraded.locator("#file").setInputFiles(file);
      await degraded.waitForFunction(() => document.querySelector("#title").value === "Schweizer Satzprobe");

      await showOutput(degraded);
      await degraded.locator("#pdf-status").filter({ hasText: "Schweizer Trennmuster konnten nicht geladen werden." }).waitFor();
      await degraded.locator("#pdf-download").waitFor();
      console.log("PASS editor PDF with Swiss dictionary, no-break exception, lazy same-origin assets and missing dictionary fallback");
      return;
    }
    if (process.env.TEST_IMAGE_PPI) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath:process.env.BROWSER_PATH,
      });
      const context = await browser.newContext({ acceptDownloads:true, viewport: desktopViewport });
      const page = await context.newPage();
      await page.goto("http://127.0.0.1:" + server.address().port + prefix + "index.html");
      await page.getByRole("button", {name:/^Kurzdossier/}).click();
      async function png(name, w, h) {
        const buffer = Buffer.from(await page.evaluate(async ([width, height]) => {
          const canvas = new OffscreenCanvas(width, height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#26495e";
          ctx.fillRect(0, 0, width, height);
          return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
        }, [w, h]));
        return { name, mimeType:"image/png", buffer };
      }
      async function add(type) {
        await addTool(page, type);
        return page.locator("#blocks > li").last();
      }
      const low = await add("image");
      const lowId = (await low.getAttribute("id")).slice(6);
      await low.getByLabel("Bild auswählen").setInputFiles(await png("Small.png", 160, 90));
      const medium = await add("image");
      await medium.getByLabel("Bild auswählen").setInputFiles(await png("Medium.png", 900, 300));
      const large = await add("image");
      await large.getByLabel("Bild auswählen").setInputFiles(await png("Large.png", 1920, 960));
      const cropped = await add("image");
      await cropped.getByLabel("Bild aus diesem Dossier verwenden").selectOption({label:"Medium.png"});
      await cropped.getByLabel("Bildformat").selectOption("square");
      const partner = await add("partners");
      await partner.locator('input[type="file"]').setInputFiles(await png("Partner.png", 90, 30));
      const item = (block) => page.locator('[data-issue="' + block + ':image-ppi"]');
      const issues = page.locator('[data-issue$="-ppi"]');
      await checkDocument(page);
      const download = page.locator("#pdf-download");
      async function inspect(name, count) {
        await download.waitFor({timeout:15000});
        await page.waitForFunction((n) => document.querySelectorAll('[data-issue$="-ppi"]').length === n, count);
        const [saved] = await Promise.all([page.waitForEvent("download"), download.click()]);
        const path = join(temp, name + ".pdf");
        await saved.saveAs(path);
        return execFileSync("pdfimages", ["-list", path], {encoding:"utf8"})
          .split("\n").map((line) => line.trim().split(/\s+/)).filter((cols) => cols[2] === "image");
      }
      function agrees(rows, w, h, text) {
        const actual = rows.find((r) => Number(r[3]) === w && Number(r[4]) === h);
        assert.ok(actual, JSON.stringify(rows));
        const value = Number(text.match(/(\d+) ppi/)[1]);
        assert.ok(Math.abs(Math.min(+actual[12], +actual[13]) - value) <= 1, JSON.stringify({actual,value}));
      }
      const high = await inspect("high-ppi", 4);
      const messages = await issues.allTextContents();
      assert.match(messages[0], /Originalausschnitt.*ppi.*Original mit mehr Pixeln/);
      [[160,90],[900,300],[300,300],[90,30]].forEach(([w,h],i) => agrees(high,w,h,messages[i]));
      assert.ok(high.some((r) => r[3] === "1920"));
      await item(lowId).click();
      assert.equal(await page.evaluate(() => document.activeElement.id), lowId + "-picture-file");
      // Following an issue moves focus back to the image and closes output.
      await checkDocument(page);
      const old = await download.getAttribute("href");
      await page.locator("#pdf-profile").selectOption("mail");
      await page.waitForFunction((href) => {
        const link = document.querySelector("#pdf-download");
        return !link.hidden && link.getAttribute("href") && link.getAttribute("href") !== href;
      }, old);
      const mail = await inspect("mail-ppi", 3);
      const mailMessages = await issues.allTextContents();
      [[160,90],[300,300],[90,30]].forEach(([w,h],i) => agrees(mail,w,h,mailMessages[i]));
      assert.ok(mail.some((r) => r[3] === "1000" && r[4] === "500"));

      assert.equal(await issues.count(), 3, "Warnings remain for the selected PDF profile");
      console.log("PASS PDF effective PPI for actual profile, narrow crop and letterboxed logo; agrees with pdfimages");
      return;
    }
    if (process.env.TEST_PRINT_SETTINGS) {
      const { decodeDossier } = await import("./dossier-file.mjs");
      const fixture = join(temp, "Druckoptionen.dossier");
      let model = newDossier("short");
      model = readDossier({ ...model, title: "Farb- und Satzprobe" });
      const cover = model.blocks.find((b) => b.type === "cover");
      const summary = model.blocks.find((b) => b.type === "summary");
      model = changeBlock(model, { kind:"update", id:cover.id, patch:{title:"Konzertförderung"} });
      model = changeBlock(model, { kind:"update", id:summary.id, patch:{
        title:"Programm und Vermittlung",
        runs:[{text:"Programm lesen", href:"https://example.org/programm"}, {text:" mit dem Kammerorchester."}],
      }});
      model = changeBlock(model, {kind:"add", block:{type:"image", caption:"Bildlegende der Probe", credit:"Bildnachweis Testfotografie"}});
      await writeFile(fixture, new Uint8Array(await (await encodeDossier(model)).arrayBuffer()));
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath:process.env.BROWSER_PATH,
      });
      const context = await browser.newContext({ acceptDownloads:true, viewport: desktopViewport });
      const origin = "http://127.0.0.1:" + server.address().port;
      const page = await context.newPage();
      page.on("console", (message) => { if (message.type() === "warning") console.log(message.text()); });
      page.on("dialog", (dialog) => dialog.accept());
      await page.goto(origin + prefix + "index.html");
      await page.locator("#file").setInputFiles(fixture);
      const recipient = page.locator("#block-" + cover.id).getByLabel("Adressat", {exact:true});
      await recipient.fill("An die Musikförderung");
      await recipient.press("Tab");
      const picture = page.locator("#blocks > li").last().getByLabel("Bild auswählen");
      const png = Buffer.from(await page.evaluate(async () => {
        const surface = new OffscreenCanvas(160, 100);
        const ctx = surface.getContext("2d");
        ctx.fillStyle = "#495e55";
        ctx.fillRect(0, 0, surface.width, surface.height);
        return [...new Uint8Array(await (await surface.convertToBlob()).arrayBuffer())];
      }));
      await picture.setInputFiles({name:"Druckmotiv.png",mimeType:"image/png",buffer:png});
      await page.locator("#blocks > li").last().locator("img").waitFor();


      const download = page.locator("#pdf-download"), openPdf = page.locator("#pdf-open");
      async function getPDF(name) {
        await showOutput(page);
        await download.waitFor({timeout:15000});
        const href = await download.getAttribute("href");
        assert.equal(href, await openPdf.getAttribute("href"));
        const [saved] = await Promise.all([page.waitForEvent("download"), download.click()]);
        const path = join(temp, name + ".pdf");
        await saved.saveAs(path);
        assert.deepEqual(await readFile(path), Buffer.from(await page.evaluate(async (ref) =>
          [...new Uint8Array(await (await fetch(ref)).arrayBuffer())], href)));
        const getText = (n) => execFileSync("pdftotext", ["-f",String(n),"-l",String(n),"-layout",path,"-"], {encoding:"utf8"}).replaceAll("\u00ad", "");
        const ppm = execFileSync("pdftoppm", ["-f","2","-l","2","-scale-to","768",path], {maxBuffer:4*1024*1024});
        const header = /^P6\s+(\d+)\s+(\d+)\s+255\n/.exec(ppm.subarray(0,100).toString("ascii"));
        assert.ok(header);
        const pixels = ppm.subarray(header[0].length);
        const count = (hex) => {
          const [r,g,b] = hex.slice(1).match(/../g).map((x)=>parseInt(x,16));
          let num = 0;
          for (let n=0;n<pixels.length;n+=3)
            if (Math.abs(pixels[n]-r)<=1 && Math.abs(pixels[n+1]-g)<=1 && Math.abs(pixels[n+2]-b)<=1) num++;
          return num;
        };
        return {href, path, cover:getText(1), author:getText(2), count};
      }
      let standard = await getPDF("standard");
      assert.match(standard.cover, /An die Musikförderung/);
      assert.doesNotMatch(standard.cover, /^\s*1\s*$/m);
      assert.match(standard.author, /^\s*2\s*$/m);
      assert.match(standard.author, /Bildnachweis Testfotografie/);
      assert.match(standard.author, /Bildlegende der Probe/);
      assert.ok(standard.count("#a3d1ad") > 20 && standard.count("#ecf5ed") > 1000);

      await page.getByRole("button",{name:"Dokumenteinstellungen"}).click();
      const dialog = page.getByRole("dialog",{name:"Dokumenteinstellungen"});
      const color = dialog.getByLabel("Akzentfarbe (Hex)");
      await color.fill("#FDF3AB");
      await dialog.getByRole("button",{name:"Übernehmen"}).click();
      await dialog.getByText(/Diese Farbe ist zu hell/).waitFor();
      assert.equal(await openPdf.getAttribute("href"), standard.href);
      assert.equal(await color.getAttribute("aria-invalid"), "true");
      await dialog.getByLabel("Farbvorschlag").selectOption("#792e43");
      assert.equal(await color.inputValue(), "#792E43");
      await dialog.getByLabel("Seitenzahlen anzeigen").uncheck();
      await dialog.getByLabel("Bildnachweise anzeigen").uncheck();
      await dialog.getByRole("button",{name:"Übernehmen"}).click();
      let variant = await getPDF("angepasst");
      const { printPalette } = await import("./dossier-design.mjs");
      const burgundy = printPalette("#792e43").palette;
      assert.ok(variant.count(burgundy.accent)>20 && variant.count(burgundy.angle)>1000);
      assert.equal(variant.count("#28523a"),0);
      assert.doesNotMatch(variant.author, /Bildnachweis Testfotografie|^\s*2\s*$/m);
      assert.match(variant.author, /Bildlegende der Probe/);
      assert.match(execFileSync("pdfinfo",["-url",variant.path],{encoding:"utf8"}), /example\.org\/programm/);
      await checkDocument(page);
      const hint = page.getByRole("button",{name:/ausgeblendeten Bildnachweise/});
      await hint.click();
      assert.equal(await dialog.getByLabel("Bildnachweise anzeigen").evaluate((f)=>f===document.activeElement),true);
      await dialog.getByRole("button",{name:"Standardfarbe"}).click();
      assert.equal(await color.inputValue(),"#28523A");
      await dialog.getByRole("button",{name:"Abbrechen"}).click();

      const [saved] = await Promise.all([page.waitForEvent("download"), saveProject(page)]);
      const savedFile = await saved.path();
      const fromFile = await decodeDossier(new Blob([await readFile(savedFile)]));
      assert.deepEqual(fromFile.model.settings.print,{accent:"#792e43",pageNumbers:false,showCredits:false});
      assert.equal(fromFile.model.blocks.find((b)=>b.type==="image").credit,"Bildnachweis Testfotografie");
      assert.equal(fromFile.model.blocks[0].recipient,"An die Musikförderung");
      await page.locator("#undo").click();
      standard = await getPDF("rueckgaengig");
      assert.match(standard.author, /^\s*2\s*$/m);
      assert.match(standard.author, /Bildnachweis Testfotografie/);
      assert.ok(standard.count("#a3d1ad") > 20);
      await page.locator("#file").setInputFiles(savedFile);
      await page.waitForFunction((href) => {
        const current = document.querySelector("#pdf-open").getAttribute("href");
        return current && current !== href;
      }, standard.href);
      variant = await getPDF("wiederoeffnet");
      assert.doesNotMatch(variant.author, /Bildnachweis Testfotografie|^\s*2\s*$/m);
      assert.ok(variant.count(burgundy.accent)>20);
      console.log("PASS print settings, real PDF colour pixels, cover recipient, credits/folio toggles, contrast rejection, undo and reopen");
      return;
    }
    if (process.env.TEST_PAGINATION) {
      browser = await playwright[process.env.MKW_TEST_BROWSER || "chromium"].launch({
        executablePath: process.env.BROWSER_PATH,
      });
      const context = await browser.newContext({ acceptDownloads: true, viewport: desktopViewport });
      const origin = "http://127.0.0.1:" + server.address().port;
      const blocks = (values) => readDossier({ ...newDossier("blank"), blocks: values });
      const para = (id, text, flow) => ({ id, type: "paragraph", runs: [{ text }], ...(flow && { flow }) });
      async function open(values, name) {
        const path = join(temp, name + ".dossier");
        await writeFile(path, new Uint8Array(await (await encodeDossier(blocks(values))).arrayBuffer()));
        const page = await context.newPage();
        page.on("console", (msg) => { if (msg.type() === "warning") console.log(msg.text()); });
        await page.goto(origin + prefix + "index.html");
        page.on("dialog", (dialog) => dialog.accept());
        await page.locator("#file").setInputFiles(path);
        await page.locator("#block-" + values[0].id).waitFor();
        assert.equal(await page.locator("#blocks > li").first().getAttribute("data-block-type"), "cover");
        return page;
      }
      async function pdf(page, name) {
        await showOutput(page);
        const download = page.locator("#pdf-download");
        try {
          await download.waitFor({timeout:15000});
        } catch (error) {
          throw Error(await page.locator("#pdf-status").textContent(), {cause:error});
        }
        const [downloaded] = await Promise.all([page.waitForEvent("download"), download.click()]);
        const path = join(temp, name + ".pdf");
        await downloaded.saveAs(path);
        const data = await readFile(path);
        const href = await page.locator("#pdf-open").getAttribute("href");
        assert.deepEqual(data, Buffer.from(await page.evaluate(async (ref) => [
          ...new Uint8Array(await (await fetch(ref)).arrayBuffer()),
        ], href)));
        const count = Number(execFileSync("pdfinfo", [path], {encoding:"utf8"}).match(/^Pages:\s+(\d+)$/m)?.[1]);
        const body = execFileSync("pdftotext", ["-layout", path, "-"], {encoding:"utf8"}).replaceAll("\u00ad", "").split("\f").slice(0, count);
        assert.equal(body.length, count);
        return body;
      }
      const base = [
        para("first", "Erster Seiteninhalt"),
        { id: "break-a", type: "pageBreak" },
        { id: "break-b", type: "pageBreak" },
        para("last", "Zweiter Seiteninhalt"),
      ];
      const page = await open(base, "umbruch");
      const soft = await pdf(page, "weich");
      assert.equal(soft.length, 3);
      assert.doesNotMatch(soft[0], /Seiteninhalt/);
      assert.match(soft[1], /Erster Seiteninhalt/);
      assert.match(soft[2], /Zweiter Seiteninhalt/);
      const type = page.locator("#block-break-b").getByLabel("Art des Seitenumbruchs");
      assert.equal(await type.inputValue(), "soft");
      await page.locator("#block-break-a").getByLabel("Art des Seitenumbruchs").selectOption("hard");
      await type.selectOption("hard");
      const hard = await pdf(page, "hart");
      assert.equal(hard.length, 4);
      assert.doesNotMatch(hard[0], /Seiteninhalt/);
      assert.match(hard[1], /Erster Seiteninhalt/);
      assert.doesNotMatch(hard[2], /Seiteninhalt/);
      assert.match(hard[3], /Zweiter Seiteninhalt/);
      await checkDocument(page);
      const blankHint = page.getByRole("button", {name: /Zwei erzwungene Umbrüche/});
      await blankHint.click();
      assert.equal(await type.evaluate((input) => input === document.activeElement), true);
      const [saved] = await Promise.all([page.waitForEvent("download"), saveProject(page)]);
      const { decodeDossier } = await import("./dossier-file.mjs");
      const result = await decodeDossier(new Blob([await readFile(await saved.path())]));
      assert.deepEqual(result.model.blocks.map(({type}) => type), ["cover", "paragraph", "pageBreak", "pageBreak", "paragraph"]);
      assert.deepEqual(result.model.blocks.filter(({type}) => type === "pageBreak").map(({mode}) => mode), ["hard", "hard"]);
      await page.locator("#undo").click();
      assert.equal(await type.inputValue(), "soft");
      assert.equal((await pdf(page, "undo")).length, 3);
      await page.close();

      const lines = (prefix, total) => Array.from({length: total}, (_, i) => [
        ...(i ? [{break:"soft"}] : []), { text: prefix + String(i + 1).padStart(3, "0") },
      ]).flat();
      const tracking = await open([
        { id: "track", type: "paragraph", runs: lines("Klangspur", 140) },
        { id: "after-track", type: "summary", title:"Danach", runs:[{text:"Nächster Block."}] },
      ], "vorschau-folgt");
      const printed = await pdf(tracking, "tracking");
      const field = tracking.locator("#block-track").getByLabel("Text", { exact: true });
      const wantPage = printed.findIndex((sheet)=>sheet.includes("Klangspur118")) + 1;
      const firstTextPage = printed.findIndex((sheet)=>sheet.includes("Klangspur001")) + 1;
      assert.equal(firstTextPage, 2, "Page 1 is reserved for the cover");
      assert.ok(wantPage > firstTextPage + 1);
      const selectAt = async (word) => {
        await field.evaluate((element, marker) => {
          element.focus();
          const start = element.value.indexOf(marker);
          element.setSelectionRange(start + 2, start + 2);
          element.dispatchEvent(new Event("select", { bubbles: true }));
        }, word);
      };
      await selectAt("Klangspur118");
      await tracking.locator("#pdf-canvas[data-page='" + wantPage + "']").waitFor();
      assert.ok(await field.evaluate((element) => document.activeElement === element));
      await tracking.keyboard.type("Neu");
      await tracking.waitForFunction(() => document.querySelector("#track-runs").dataset.savedValue.includes("KlNeuangspur118"));
      await tracking.locator("#pdf-download").waitFor();
      await tracking.locator("#pdf-canvas[data-page='" + wantPage + "']").waitFor();
      await selectAt("Klangspur001");
      await tracking.locator("#pdf-canvas[data-page='" + firstTextPage + "']").waitFor();
      assert.ok(await field.evaluate((element) => document.activeElement === element));
      assert.equal(await tracking.getByText("PDF-Zeilen", { exact: true }).count(), 0);
      await tracking.close();

      const flow = await open([
        { id: "filler", type: "paragraph", runs: lines("Füllzeile", 53) },
        { id: "together", type: "paragraph", runs: lines("Gruppenzeile", 8), flow: {keepTogether: true} },
        { id: "forced", type: "pageBreak" },
        { id: "huge", type: "paragraph", runs: lines("Langezeile", 72), flow: {keepTogether: true} },
      ], "seitenfluss");
      const pages = await pdf(flow, "fluss");
      const p1 = pages.findIndex((p) => p.includes("Gruppenzeile001"));
      const p2 = pages.findIndex((p) => p.includes("Gruppenzeile008"));
      assert.ok(p1 > 1, JSON.stringify({p1,p2,head:pages.map(p=>p.slice(0,125))}));
      assert.equal(p1, p2, "A short group stays on one page");
      for (let i=1;i<=72;i++) assert.ok(pages.some((page) => page.includes("Langezeile" + String(i).padStart(3, "0"))));
      assert.notEqual(pages.findIndex((p) => p.includes("Langezeile001")), pages.findIndex((p) => p.includes("Langezeile072")));
      await checkDocument(flow);
      const warning = flow.getByRole("button", { name: /«Auf einer Seite halten» ist für diesen Abschnitt/ });
      await warning.click();
      const keep = flow.locator("#block-huge").getByLabel("Abschnitt auf einer Seite halten, wenn er passt");
      assert.equal(await keep.evaluate((field) => field === document.activeElement), true);
      await keep.uncheck();
      assert.equal((await pdf(flow, "ohne")).length, pages.length);
      await warning.waitFor({state:"hidden"});
      await flow.close();

      const probes = [];
      for (let n = 48; n <= 58; n++) {
        for (const keep of [false, true]) {
          const tag = n + (keep ? "A" : "B");
          if (probes.length) probes.push({id:"jump-" + tag, type:"pageBreak", mode:"soft"});
          probes.push(
            {id:"fill-" + tag, type:"paragraph", runs:lines("Probe" + tag, n)},
            {id:"head-" + tag, type:"heading", level:3, runs:[{text:"Titelprobe" + tag}], flow:{keepWithNext:keep}},
            {id:"mate-" + tag, type:"paragraph", runs:lines("Folgeprobe" + tag + "-", 5), flow:{keepTogether:true}},
          );
        }
      }
      const sticky = await open(probes, "sticky");
      const joined = await pdf(sticky, "follow");
      const where = (text) => joined.findIndex((page) => page.includes(text));
      for (let n = 48; n <= 58; n++) {
        assert.ok(where("Titelprobe" + n + "A") >= 0);
        assert.equal(where("Titelprobe" + n + "A"), where("Folgeprobe" + n + "A-001"));
      }
      assert.ok(Array.from({ length: 11 }, (_, i) => i + 48).some((n) =>
        where("Titelprobe" + n + "B") < where("Folgeprobe" + n + "B-001")),
        "The fixture includes a heading that would be orphaned without keep-with-next");
      console.log("PASS hard and soft page breaks, saved modes, one-page flow, keep-with-next, measured long-content fallback and linked warning");
      return;
    }
    // Keep the legacy format fixture independent of the current starter recipe.
    let model = readDossier({
      ...newDossier("blank"),
      blocks: ["cover", "summary", "project", "portrait", "budget", "request", "partners", "contact"]
        .map((type) => ({ id: "legacy-" + type, type })),
    });
    const edit = (type, patch) => {
      model = changeBlock(model, {
        kind: "update",
        id: model.blocks.find((b) => b.type === type).id,
        patch,
      });
    };
    model = readDossier({ ...model, title: "Satzlauf Konzert" });
    edit("cover", {
      title: "Konzertdossier",
      subtitle: "Zusammen Musik machen",
      date: "15. Dezember 2026",
    });
    edit("summary", {
      title: "Projektüberblick",
      runs: [
        { text: "Orchester und Publikum", bold: true },
        { break: "soft" },
        { text: "Nachklang", italic: true },
        { break: "paragraph" },
        {
          text: 'Ein neuer Absatz mit typst Syntax #read("safe.txt") als reinem Text. ',
        },
        { text: "Konzertprogramm", href: "https://example.org/konzert" },
      ],
    });
    edit("budget", {
      title: "Budgetübersicht",
      finance: undefined,
      columns: ["Pos.", "Betrag CHF"],
      rows: Array.from({ length: 64 }, (_, i) => [
        "Vermittlung " + String(i + 1).padStart(2, "0"),
        "1’200.00",
      ]),
    });
    model = changeBlock(model, {
      kind: "add",
      id: model.blocks.find((b) => b.type === "budget").id,
      block: { type: "pageBreak" },
    });
    edit("contact", {
      title: "Kontakt",
      runs: [{ text: "Kontakt beginnt auf einer neuen Seite." }],
    });
    const fixture = join(temp, "Konzert.dossier");
    await writeFile(
      fixture,
      new Uint8Array(await (await encodeDossier(model)).arrayBuffer()),
    );
    browser = await playwright[
      process.env.MKW_TEST_BROWSER || "chromium"
    ].launch({ executablePath: process.env.BROWSER_PATH });
    const context = await browser.newContext({ acceptDownloads: true, viewport: desktopViewport });
    const page = await context.newPage(),
      external = [],
      viewerAssets = [];
    const origin = "http://127.0.0.1:" + server.address().port;
    page.on("console", (msg) => {
      if (msg.type() === "warning") console.log(msg.text());
    });
    page.on("request", (request) => {
      const url = request.url();
      if (url.includes("/runtime/viewer/")) viewerAssets.push(url);
      if (!url.startsWith(origin + "/") && !url.startsWith("blob:"))
        external.push(url);
    });
    await page.goto(origin + prefix + "index.html");
    assert.equal(await page.locator("#open").isEnabled(), true);
    assert.equal(await page.locator("#pdf-open").getAttribute("href"), null);
    assert.deepEqual(viewerAssets, [], "no viewer asset is loaded on startup");
    await page.locator("#file").setInputFiles(fixture);
    await page.waitForFunction(
      () => document.querySelector("#title").value === "Satzlauf Konzert",
    );

    await showOutput(page);
    const download = page.getByRole("link", { name: "PDF herunterladen" });
    try {
      await download.waitFor({ timeout: 16000 });
    } catch (e) {
      throw new Error(
        "PDF status: " + (await page.locator("#pdf-status").textContent()),
        { cause: e },
      );
    }
    const url = await page.locator("#pdf-open").getAttribute("href");
    assert.equal(await download.getAttribute("href"), url);
    const [result] = await Promise.all([
      page.waitForEvent("download"),
      download.click(),
    ]);
    assert.equal(result.suggestedFilename(), "Satzlauf Konzert.pdf");
    await result.saveAs(
      process.env.DOSSIER_PDF_TEST_FILE ?? join(temp, "dossier.pdf"),
    );
    const file = process.env.DOSSIER_PDF_TEST_FILE ?? join(temp, "dossier.pdf");
    const bytes = await readFile(file);
    const previewBytes = await page.evaluate(
      async (ref) => [
        ...new Uint8Array(await (await fetch(ref)).arrayBuffer()),
      ],
      url,
    );
    assert.deepEqual(bytes, Buffer.from(previewBytes));
    const pdfinfo = execFileSync("pdfinfo", [file], { encoding: "utf8" });
    assert.match(pdfinfo, /Title:\s+Satzlauf Konzert/);
    assert.match(pdfinfo, /Page size:.*A4/);
    assert.equal(Number(pdfinfo.match(/^Pages:\s+(\d+)$/m)?.[1]), 5);
    const front = execFileSync("pdftotext", ["-f", "1", "-l", "1", file, "-"], { encoding: "utf8" });
    assert.match(front, /Konzertdossier/);
    assert.doesNotMatch(front, /Projektüberblick|Vermittlung/);
    const pictures = execFileSync("pdfimages", ["-list", file], { encoding: "utf8" });
    assert.doesNotMatch(pictures, /^\s*\d+\s+\d+\s+image/m, "page angle must not rasterize the sheet");
    const canvas = page.locator("#pdf-canvas");
    const viewer = page.locator("#pdf-viewer");
    await canvas.locator("xpath=self::*[@data-page='1']").waitFor();
    assert.equal(await page.locator("#pdf-pages option").count(), 5);
    assert.deepEqual(
      viewerAssets.map((url) => new URL(url).pathname.split("/").pop()).sort(),
      ["pdf.mjs", "pdf.worker.mjs"],
    );
    assert.equal(await page.locator("#pdf-prev").isDisabled(), true);
    const firstInk = await canvas.evaluate((c) => {
      const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      return pixels.some((v, i) => i % 4 !== 3 && v < 100);
    });
    assert.equal(firstInk, true, "canvas is drawn, not a blank placeholder");
    await page.getByRole("button", { name: "Nächste PDF-Seite" }).click();
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();
    assert.equal(await page.locator("#outline").getByRole("button", { name: /im PDF zeigen/ }).count(), 0);
    await page.locator("#block-legacy-contact").getByRole("button", { name: /im PDF zeigen/ }).click();
    try {
      await canvas.locator("xpath=self::*[@data-page='5']").waitFor({ timeout: 5000 });
    } catch (e) {
      throw new Error("Jump preview: " + await page.locator("#pdf-status").textContent() +
        " / " + await page.locator("#pdf-viewer-status").textContent(), {cause:e});
    }
    assert.equal(await page.locator("#pdf-pages").inputValue(), "5");
    assert.equal(await download.getAttribute("href"), url, "section navigation does not generate a new PDF");
    await page.locator("#block-legacy-summary").getByRole("button", { name: /im PDF zeigen/ }).click();
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();
    await page.getByRole("button", { name: "Nächste PDF-Seite" }).click();
    await canvas.locator("xpath=self::*[@data-page='3']").waitFor();

    await page.getByRole("combobox", { name: "PDF-Seitenübersicht" }).selectOption("5");
    await canvas.locator("xpath=self::*[@data-page='5']").waitFor();
    assert.equal(await page.locator("#pdf-next").isDisabled(), true);
    const fit = (await canvas.boundingBox()).width;
    await page.getByRole("combobox", { name: "Zoom der PDF-Vorschau" }).selectOption("1.5");
    await page.waitForFunction((before) => document.querySelector("#pdf-canvas").clientWidth > before * 1.5, fit);
    assert.equal(await viewer.isVisible(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#show-pdf").click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "zoom scrolls inside the PDF panel, not the page");
    await page.setViewportSize(desktopViewport);
    await page.locator('#workspace[data-layout="wide"]').waitFor();
    await showOutput(page);
    await page.getByRole("combobox", { name: "Zoom der PDF-Vorschau" }).selectOption("fit");
    await page.getByRole("combobox", { name: "PDF-Seitenübersicht" }).selectOption("2");
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();

    const fullText = execFileSync("pdftotext", ["-layout", file, "-"], {
      encoding: "utf8",
    }).replaceAll("\u00ad", "");
    assert.match(fullText, /Orchester und Publikum[^\n]*\n\s*Nachklang/);
    assert.match(fullText, /Nachklang[^\n]*\n\s*Ein neuer Absatz/);
    // Bounding-box tops differ between Replica Bold and Harriet Italic.
    // Compare the actual PDF text baselines across the font change instead.
    const [softGap, paragraphGap] = await page.evaluate(async ref => {
      const lib = await import("./pdf-engine/runtime/viewer/pdf.mjs");
      const task = lib.getDocument({ data: await (await fetch(ref)).arrayBuffer() });
      try {
        const doc = await task.promise;
        const { items } = await (await doc.getPage(2)).getTextContent();
        const lines = new Map();
        for (const {str, transform} of items) {
          if (!str) continue;
          const base = transform[5];
          lines.set(base, (lines.get(base) || "") + str.replaceAll("\u00ad", ""));
        }
        const y = word => [...lines].find(([, text]) => text.trimStart().startsWith(word))?.[0];
        return [y("Orchester") - y("Nachklang"), y("Nachklang") - y("Ein")];
      } finally { await task.destroy(); }
    }, url);
    assert.ok(
      Math.abs(softGap - 10.5 * 1.2) < 0.15 && paragraphGap > softGap + 1,
      "Body baselines are 1.2 em apart and paragraphs have additional spacing: " + JSON.stringify({ softGap, paragraphGap }),
    );
    const finalPage = fullText
      .split("\f")
      .map((p) => p.trim())
      .filter(Boolean)
      .at(-1);
    assert.match(finalPage, /^\s*Kontakt\b/im);
    assert.ok(
      !finalPage.includes("Vermittlung 64"),
      "Explicit page break separates the contact section",
    );
    assert.match(fullText, /#read\("safe\.txt"\)/);
    assert.match(fullText, /Vermittlung\s+64/);
    assert.ok((fullText.match(/Betrag CHF/g) ?? []).length >= 2);
    const uris = execFileSync("pdfinfo", ["-url", file], { encoding: "utf8" });
    assert.match(uris, /https:\/\/example\.org\/konzert/);
    await page.locator("#title").fill("Neuer Titel im PDF");
    await page.locator("#title").press("Tab");
    await page.waitForFunction((ref) => {
      const frame = document.querySelector("#pdf-open");
      return Boolean(
        frame.getAttribute("href") && frame.getAttribute("href") !== ref,
      );
    }, url);
    assert.equal(
      await download.getAttribute("download"),
      "Neuer Titel im PDF.pdf",
    );
    await canvas.locator("xpath=self::*[@data-page='2']").waitFor();
    const addImage = async (type) => {
      await addTool(page, type);
      return page.locator("#blocks > li").last();
    };
    const raster = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(1920, 960);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#217850";
      ctx.fillRect(0, 0, 960, 960);
      ctx.fillStyle = "#a34273";
      ctx.fillRect(960, 0, 960, 960);
      return [
        ...new Uint8Array(
          await (
            await canvas.convertToBlob({ type: "image/webp" })
          ).arrayBuffer(),
        ),
      ];
    });
    const source = {
      name: "Testmotiv.webp",
      mimeType: "image/webp",
      buffer: Buffer.from(raster),
    };
    const first = await addImage("image");
    await first.getByLabel("Bild auswählen").setInputFiles(source);
    await first.getByLabel("Bildformat").selectOption("square");
    await first.getByLabel("Horizontaler Ausschnitt").focus();
    await first.getByLabel("Horizontaler Ausschnitt").press("End");
    await first.getByLabel("Bildlegende").fill("Synthetisches Testmotiv");
    await first.getByLabel("Bildlegende").press("Tab");
    await first.getByLabel("Alternativtext").fill("Farbiges Rechteck");
    await first.getByLabel("Alternativtext").press("Tab");
    const second = await addImage("image");
    await second
      .getByLabel("Bild aus diesem Dossier verwenden")
      .selectOption({ label: "Testmotiv.webp" });
    await second.getByLabel("Bildformat").selectOption("wide");
    await download.waitFor({ timeout: 16000 });
    const imgURL = await page.locator("#pdf-open").getAttribute("href");
    assert.equal(await download.getAttribute("href"), imgURL);
    const [picturePdf] = await Promise.all([
      page.waitForEvent("download"),
      download.click(),
    ]);
    const picPath = join(temp, "images.pdf");
    await picturePdf.saveAs(picPath);
    const images = execFileSync("pdfimages", ["-list", picPath], {
      encoding: "utf8",
    });
    assert.match(images, /image\s+960\s+960/);
    assert.match(images, /image\s+1707\s+960/);
    assert.match(
      execFileSync("pdftotext", [picPath, "-"], { encoding: "utf8" }).replaceAll("\u00ad", ""),
      /Synthetisches Testmotiv/,
    );
    const stale = await page.locator("#pdf-profile").evaluate((select) => {
      select.value = "mail";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return {
        stillVisible: !document.querySelector("#pdf-open").hidden,
        previousLink: document.querySelector("#pdf-open").getAttribute("href"),
        downloadable: !document.querySelector("#pdf-download").hidden,
        downloadLink: document.querySelector("#pdf-download").getAttribute("href"),
        previewVisible: !document.querySelector("#pdf-viewer").hidden,
        status: document.querySelector("#pdf-status").textContent,
      };
    });
    assert.equal(stale.stillVisible, false);
    assert.equal(stale.previousLink, null);
    assert.equal(stale.downloadable, false);
    assert.equal(stale.downloadLink, null);
    assert.equal(stale.previewVisible, true);
    assert.match(stale.status, /vorherigen Stand/);
    try {
      await download.waitFor({ timeout: 18000 });
    } catch (error) {
      throw new Error(await page.locator("#pdf-status").textContent(), {
        cause: error,
      });
    }
    const mailURL = await page.locator("#pdf-open").getAttribute("href");
    assert.notEqual(mailURL, imgURL);
    assert.equal(await download.getAttribute("href"), mailURL);
    const [mail] = await Promise.all([
      page.waitForEvent("download"),
      download.click(),
    ]);
    assert.match(mail.suggestedFilename(), / – E-Mail\.pdf$/);
    const mailPath = join(temp, "mail.pdf");
    await mail.saveAs(mailPath);
    const print = await readFile(picPath),
      mailBytes = await readFile(mailPath);
    const mailPreview = await page.evaluate(
      async (ref) => [
        ...new Uint8Array(await (await fetch(ref)).arrayBuffer()),
      ],
      mailURL,
    );
    assert.deepEqual(mailBytes, Buffer.from(mailPreview));
    const mailImages = execFileSync("pdfimages", ["-list", mailPath], {
      encoding: "utf8",
    });
    assert.match(mailImages, /image\s+1000\s+563/);
    assert.match(mailImages, /jpeg/);
    assert.ok(
      mailBytes.length < print.length,
      "Mail-PDF smaller for the synthetic raster sample",
    );
    assert.equal(
      execFileSync("pdfinfo", [mailPath], { encoding: "utf8" }).match(
        /^Pages:\s+(\d+)$/m,
      )[1],
      execFileSync("pdfinfo", [picPath], { encoding: "utf8" }).match(
        /^Pages:\s+(\d+)$/m,
      )[1],
    );
    assert.equal(
      execFileSync("pdftotext", [mailPath, "-"], { encoding: "utf8" }),
      execFileSync("pdftotext", [picPath, "-"], { encoding: "utf8" }),
    );
    const transparent = await page.evaluate(async () => {
      const { pdfRaster } = await import("./dossier-media.mjs");
      const canvas = new OffscreenCanvas(48, 48);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "blue";
      ctx.fillRect(0, 0, 24, 24);
      const placement = { format: "auto", focus: { x: 0.5, y: 0.5 } };
      return (await pdfRaster(await canvas.convertToBlob(), placement, "mail"))
        .ext;
    });
    assert.equal(transparent, "png");
    console.log(
      "Verified PDFs: high quality",
      print.length,
      "bytes; email",
      mailBytes.length,
      "bytes; transparent PNG retained",
    );
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      saveProject(page),
    ]);
    const projectFile = join(temp, "media.dossier");
    await saved.saveAs(projectFile);
    const { decodeDossier } = await import("./dossier-file.mjs");
    const reopened = await decodeDossier(
      new Blob([await readFile(projectFile)]),
    );
    assert.equal(reopened.assets.size, 1);
    assert.equal(reopened.model.blocks.filter((b) => b.image).length, 2);
    assert.equal(
      reopened.model.blocks.find((b) => b.alt === "Farbiges Rechteck").image
        .focus.x,
      1,
    );
    assert.deepEqual(
      Buffer.from(await [...reopened.assets.values()][0].arrayBuffer()),
      Buffer.from(raster),
    );
    await page.locator("#file").setInputFiles(projectFile);
    await page.waitForFunction(
      () => document.querySelectorAll(".image-crop img").length === 2,
    );
    await addTool(page, "budget");
    const budget = page.locator("#blocks > li").last();
    for (const [name, text] of [
      ["Einnahmen", "Beiträge\t1’000"],
      ["Ausgaben", "Produktion\t1’800.50"],
    ]) {
      const group = budget.getByRole("group", { name, exact: true });
      await group.getByText("Aus Excel einfügen").click();
      await group
        .getByLabel("Position und Betrag aus zwei Spalten – " + name)
        .fill(text);
      await group
        .getByRole("button", { name: "Positionen übernehmen" })
        .click();
    }
    const firstHeader = budget.getByLabel("Erster Budget-Spaltentitel – Einnahmen", { exact: true });
    const secondHeader = budget.getByLabel("Zweiter Budget-Spaltentitel – Ausgaben", { exact: true });
    assert.equal(await firstHeader.inputValue(), "Position");
    assert.equal(await secondHeader.inputValue(), "Betrag CHF");
    await firstHeader.fill("Budgetposten"); await firstHeader.press("Tab");
    await secondHeader.fill("In Franken"); await secondHeader.press("Tab");
    assert.equal(await budget.getByLabel("Erster Budget-Spaltentitel – Ausgaben", { exact: true }).inputValue(), "Budgetposten");
    assert.equal(await budget.getByLabel("Zweiter Budget-Spaltentitel – Einnahmen", { exact: true }).inputValue(), "In Franken");
    const budgetText = budget.getByLabel("Position 1 – Ausgaben", { exact: true });
    await budgetText.fill("Produktion\nSaalmiete gesondert");
    await budgetText.press("Tab");
    const ask = budget.getByLabel("Beantragter Förderbetrag (CHF)");
    await ask.fill("750");
    await ask.press("Tab");
    try {
      await download.waitFor({ timeout: 16000 });
    } catch (error) {
      throw Error(await page.locator("#pdf-status").textContent(), {
        cause: error,
      });
    }
    const [financePdf] = await Promise.all([
      page.waitForEvent("download"),
      download.click(),
    ]);
    const financeFile = join(temp, "finances.pdf");
    await financePdf.saveAs(financeFile);
    const financeText = execFileSync("pdftotext", [financeFile, "-"], {
      encoding: "utf8",
    }).replaceAll("\u00ad", "");
    assert.equal((financeText.match(/Budgetposten/g) ?? []).length, 2);
    assert.match(financeText, /Produktion[^\n]*\n\s*Saalmiete gesondert/);
    assert.equal((financeText.match(/In Franken/g) ?? []).length, 2);
    assert.match(financeText, /Finanzierungsbedarf: CHF 800\.50/);
    assert.match(financeText, /Beantragter Förderbetrag: CHF 750\.00/);
    assert.match(financeText, /Vermittlung\s+64/);
    const currentFinanceUrl = await download.getAttribute("href");
    const amount = budget.getByLabel("Betrag CHF 1 – Ausgaben");
    await amount.fill("");
    await amount.press("Tab");
    const status = page.locator("#pdf-status");
    await status.filter({ hasText: "Ergänze im Budget" }).waitFor();
    assert.match(await status.textContent(), /vorherigen Stand/);
    for (const action of [page.locator("#pdf-download"), page.locator("#pdf-open")]) {
      assert.equal(await action.isVisible(), false);
      assert.equal(await action.getAttribute("href"), null);
    }
    assert.equal(await page.locator("#live-view").isVisible(), true);
    await amount.fill("1800.50");
    await amount.press("Tab");
    await download.waitFor();
    const restored = await download.getAttribute("href");
    assert.ok(restored && restored !== currentFinanceUrl);
    assert.equal(await page.locator("#pdf-open").getAttribute("href"), restored);

    const hyphenFixture = join(temp, "Trennung.dossier");
    const hyphenModel = readDossier({
      ...newDossier("blank"),
      title: "Trennung im Druck",
      blocks: [{
        id: "exception-table",
        type: "table",
        columns: ["A", "B", "C", "D", "E"],
        rows: [["Musikvermittlung", "Orchester", "", "", ""]],
      }],
    });
    await writeFile(hyphenFixture, new Uint8Array(await (await encodeDossier(hyphenModel)).arrayBuffer()));
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(hyphenFixture);
    await page.waitForFunction(() => document.querySelector("#title").value === "Trennung im Druck");
    await page.locator("#document-settings").click();
    const exceptions = page.getByLabel("Trennausnahmen", { exact: true });
    await exceptions.fill("Musik--vermittlung");
    await page.getByRole("button", { name: "Übernehmen", exact: true }).click();
    await page.locator("#hyphen-error").getByText("Zeile 1:", { exact: false }).waitFor();
    await exceptions.fill("Musik-vermittlung\nOrchester");
    await page.getByRole("button", { name: "Übernehmen", exact: true }).click();
    await page.locator("#document-dialog").waitFor({ state: "hidden" });
    await download.waitFor();
    const [hyphenPdf] = await Promise.all([page.waitForEvent("download"), download.click()]);
    const hyphenFile = join(temp, "hyphenation.pdf");
    await hyphenPdf.saveAs(hyphenFile);
    const hyphenText = execFileSync("pdftotext", ["-layout", hyphenFile, "-"], { encoding: "utf8" });
    assert.match(hyphenText, /Musik[-‐\u00ad]+\s+Orchester[ \t]*\n\s*vermittlung/);
    const [hyphenSaved] = await Promise.all([page.waitForEvent("download"), saveProject(page)]);
    const savedHyphenFile = join(temp, "saved-hyphenation.dossier");
    await hyphenSaved.saveAs(savedHyphenFile);
    const hyphenSavedModel = (await decodeDossier(new Blob([await readFile(savedHyphenFile)]))).model;
    assert.deepEqual(hyphenSavedModel.settings.hyphenation.exceptions, [
      { word: "Musikvermittlung", boundaries: [5] },
      { word: "Orchester", boundaries: [] },
    ]);
    assert.equal(hyphenSavedModel.blocks[0].type, "cover");
    assert.equal(hyphenSavedModel.blocks.find(({ id }) => id === "exception-table").rows[0][0], "Musikvermittlung");
    assert.deepEqual(external, []);
    const coverDraft = newDossier("short");
    const coverFixture = join(temp, "Titelbild.dossier");
    await writeFile(coverFixture, new Uint8Array(await (await encodeDossier(coverDraft)).arrayBuffer()));
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(coverFixture);
    await page.waitForFunction(() => document.querySelector("#title")?.value === "");
    const alpha = Buffer.from(await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(240, 120);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#0066ee";
      ctx.fillRect(12, 12, 92, 50);
      return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
    }));
    const coverBlock = page.locator("#blocks li").first();
    await coverBlock.locator("input[type=file]").setInputFiles({ name: "Testmotiv.png", mimeType: "image/png", buffer: alpha });
    await coverBlock.locator(".image-crop img").waitFor();
    assert.equal(await coverBlock.getByLabel("Bildformat").count(),0);
    // The crop slider is only available once the bitmap dimensions are known.
    const crop = coverBlock.getByLabel("Horizontaler Ausschnitt");
    await crop.waitFor({ state: "visible" });
    await crop.focus();
    await crop.press("End");
    assert.equal(await crop.inputValue(), "100");
    await addTool(page, "partners");
    const partners = page.getByRole("region", { name: "Partnerlogos" });
    await partners.getByLabel("Bild als Logo wiederverwenden").selectOption({ label: "Testmotiv.png" });
    const logoName = partners.getByLabel("Name des Partners im Alternativtext");
    await logoName.fill("Testpartner");
    await logoName.press("Tab");
    await download.waitFor();
    const [assetPdf] = await Promise.all([page.waitForEvent("download"), download.click()]);
    const assetPath = join(temp, "cover-and-logos.pdf");
    await assetPdf.saveAs(assetPath);
    const assetListing = execFileSync("pdfimages", ["-list", assetPath], { encoding: "utf8" });
    assert.match(assetListing, /^\s*1\s+\d+\s+image\s+85\s+120/m);
    assert.match(assetListing, /image\s+240\s+120/);
    assert.match(assetListing, /smask\s+240\s+120/);
    assert.match(execFileSync("pdftotext", [assetPath, "-"], { encoding: "utf8" }), /Partner/i);
    const [assetsProject] = await Promise.all([page.waitForEvent("download"), saveProject(page)]);
    const assetsFile = join(temp, "cover-and-logos.dossier");
    await assetsProject.saveAs(assetsFile);
    const assetModel = await decodeDossier(new Blob([await readFile(assetsFile)]));
    const cover = assetModel.model.blocks.find((b) => b.type === "cover");
    const logos = assetModel.model.blocks.find((b) => b.type === "partners").logos;
    assert.equal(assetModel.assets.size, 1);
    assert.equal(cover.image.format, "auto");
    assert.equal(cover.image.focus.x,1);
    assert.deepEqual(logos, [{ asset: cover.image.asset, alt: "Testpartner" }]);
    assert.deepEqual(Buffer.from(await assetModel.assets.get(cover.image.asset).arrayBuffer()), alpha);
    for (const name of ["Titelseite duplizieren", "Titelseite entfernen"])
      assert.equal(await coverBlock.getByRole("button", { name, exact: true }).count(), 0);
    assert.equal(assetModel.model.blocks.filter(({ type }) => type === "cover").length, 1);
    await partners.getByRole("button", { name: "Logo 1 entfernen", exact: true }).click();
    await logoName.waitFor({ state: "hidden" });
    await coverBlock.locator(".image-crop img").waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#file").setInputFiles(assetsFile);
    await logoName.waitFor();
    assert.equal(await logoName.inputValue(), "Testpartner");
    assert.equal(await coverBlock.getAttribute("data-block-id"), cover.id);
    await coverBlock.locator(".image-crop img").waitFor();
    assert.deepEqual(external, []);
    await page.getByRole("button", { name: "Abschnitte aus Zwischenablage" }).click();
    const pasted = page.getByRole("dialog", { name: "Abschnitte einfügen" });
    await pasted.getByLabel("Text aus der Zwischenablage").evaluate((input) => {
      const data = new DataTransfer();
      data.setData("text/html", '<h2>Programm aus der Zwischenablage</h2><p><b>Ensemble</b><br>Pause<br>Finale <a href="https://example.org/programm">Programm finden</a></p><ul><li>Erster Eintrag</li><li>Zweiter Eintrag</li></ul>');
      data.setData("text/plain", "Programm aus der Zwischenablage");
      input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await pasted.getByText(/1 × Überschrift.*1 × Absatz.*1 × Aufzählung/).waitFor();
    const beforeClip = await download.getAttribute("href");
    await pasted.getByRole("button", { name: "Ans Ende einfügen" }).click();
    await page.waitForFunction((previous) => {
      const next = document.querySelector("#pdf-open").getAttribute("href");
      return next && next !== previous;
    }, beforeClip);
    const [clipPdf] = await Promise.all([page.waitForEvent("download"), download.click()]);
    const clipPath = join(temp, "clipboard.pdf");
    await clipPdf.saveAs(clipPath);
    const pastedText = execFileSync("pdftotext", ["-layout", clipPath, "-"], { encoding: "utf8" }).replaceAll("\u00ad", "");
    assert.match(pastedText, /Programm aus der Zwischenablage/i);
    assert.match(pastedText, /Ensemble[^\n]*\n\s*Pause[^\n]*\n\s*Finale Programm finden/);
    assert.match(pastedText, /Erster Eintrag[^\n]*\n\s*.*Zweiter Eintrag/);
    assert.match(execFileSync("pdfinfo", ["-url", clipPath], { encoding: "utf8" }), /https:\/\/example\.org\/programm/);
    assert.deepEqual(external, []);
    const fallback = await browser.newPage({ acceptDownloads: true, viewport: desktopViewport });
    missingAsset = "/runtime/viewer/pdf.mjs";
    await fallback.goto(origin + prefix + "index.html");
    await fallback.locator("#file").setInputFiles(fixture);
    await fallback.waitForFunction(
      () => document.querySelector("#title").value === "Satzlauf Konzert",
    );

    await showOutput(fallback);
    await fallback.getByText("Die Vorschau ist nicht verfügbar.", { exact: false }).waitFor();
    await fallback.locator("#live-view").waitFor();
    const fallbackLink = fallback.locator("#pdf-download");
    await fallbackLink.waitFor();
    assert.equal(
      await fallbackLink.getAttribute("href"),
      await fallback.locator("#pdf-open").getAttribute("href"),
    );
    await fallback.close();
    console.log(
      "PASS real browser A4 PDF, preview/download parity, searchable type, soft/hard breaks, 64 budget rows, links, recompile, no external requests",
    );
  } finally {
    if (offlineContext) await offlineContext.close();
    if (browser) await browser.close();
    server.close();
    await rm(temp, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
