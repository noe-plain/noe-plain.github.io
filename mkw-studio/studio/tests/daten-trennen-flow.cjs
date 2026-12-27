const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const {launch} = require("./browser.cjs");
(async () => {
  const root = path.resolve(__dirname, "../../..");
  const types = {".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml"};
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url,"http://localhost");
      const file = path.resolve(root, "."+decodeURIComponent(url.pathname)+(url.pathname.endsWith("/")?"index.html":""));
      assert(file.startsWith(root+path.sep));
      res.setHeader("Content-Type",types[path.extname(file)] || "application/octet-stream");
      res.end(await fs.readFile(file));
    } catch {res.writeHead(404);res.end("Not found");}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser=await launch();
    const page=await browser.newPage({viewport:{width:1440,height:1050}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto("http://127.0.0.1:"+server.address().port+"/mkw-studio/daten-trennen/");
    await page.locator("#type option").first().waitFor({state:"attached"});
    const fixture=async name=>{
      await page.locator("#input").fill("Frau "+name+".");
      await page.locator("#choices input[type=checkbox]").first().waitFor();
      await page.locator("#run").click();
      await page.locator("#output").waitFor();
      const content=await page.locator("#result").inputValue();
      const id=await page.evaluate(name=>Object.keys(localStorage).filter(k=>k.startsWith("mkw-private-list:")).map(k=>JSON.parse(localStorage.getItem(k))).find(x=>x.entries.some(e=>e[1]===name)).id,name);
      assert(!content.includes(name));
      assert(content.includes(id.replaceAll("-","").toUpperCase()));
      const download=page.waitForEvent("download");
      await page.locator("#txt").click();
      const file=await download;
      const bytes=await fs.readFile(await file.path(),"utf8");
      assert.equal(bytes,content);
      return {id,content};
    };
    const a=await fixture("Anna Nord");
    await page.locator("#clear").click();
    const b=await fixture("Berta West");
    await page.locator("#continue").click();
    await page.locator("#input").fill(a.content);
    await page.locator("#maps").selectOption(b.id);
    await page.locator("#run").click();
    assert.equal(await page.locator("#output").isVisible(),false);
    assert.equal(await page.locator("#result").inputValue(),"");
    assert.match(await page.locator("#notice").textContent(),/passende Zuordnung/);
    await page.locator("#maps").selectOption(a.id);
    await page.locator("#run").click();
    assert.equal(await page.locator("#result").inputValue(),"Frau Anna Nord.");
    await page.locator("#input").fill(a.content+" "+b.content);
    await page.locator("#run").click();
    assert.equal(await page.locator("#output").isVisible(),false);
    const old={format:"MKW-Privat-1",id:"9fb63008-e497-4190-b59d-840ebbf65a11",created:1,entries:[["[PERSON_001]","Demo Alt"]]};
    await page.locator("#mapFile").setInputFiles({name:"old.mkw-liste",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(old))});
    await page.waitForFunction(id=>document.getElementById("maps").value===id,old.id);
    await page.locator("#input").fill("[PERSON_001]");
    page.once("dialog",d=>d.dismiss());
    await page.locator("#run").click();
    assert.equal(await page.locator("#output").isVisible(),false);
    page.once("dialog",d=>d.accept());
    await page.locator("#run").click();
    assert.equal(await page.locator("#result").inputValue(),"Demo Alt");
    // Actual import, list binding, restore and Office download/reopen.
    const csv = '\uFEFF"Name; intern",Notiz,Text\r\nAnna,"Zeile 1\r\nZeile 2, ""Zitat""",=1+1\r\nBerta,"",007\r\n';
    await page.locator("#out").click();
    await page.locator("#file").setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
    await page.waitForFunction(()=>document.getElementById("format").textContent.includes("3 Spalten"));
    assert.equal(await page.locator("#delimiter").inputValue(),",");
    assert.equal(await page.locator("#originalGrid tbody tr").count(),2);
    assert.equal(await page.locator("#originalGrid tbody tr").first().locator("td").nth(1).textContent(),'Zeile 1\r\nZeile 2, "Zitat"');
    await page.locator("#run").click();
    const masked=await page.locator("#result").inputValue();
    assert(!masked.includes("Anna"));
    assert(masked.includes("=1+1"));
    const maskedDownload=page.waitForEvent("download");
    await page.locator("#txt").click();
    const maskedFile=await maskedDownload;
    const maskedBytes=await fs.readFile(await maskedFile.path());
    assert(maskedBytes.toString().includes('Zeile 1\r\nZeile 2'));
    await page.locator("#continue").click();
    await page.locator("#file").setInputFiles({name:maskedFile.suggestedFilename(),mimeType:"text/plain",buffer:maskedBytes});
    await page.waitForFunction(()=>document.getElementById("format").textContent.includes("3 Spalten"));
    await page.locator("#run").click();
    assert.equal(await page.locator("#outputGrid tbody tr").first().locator("td").nth(0).textContent(),"Anna");
    assert.equal(await page.locator("#outputGrid tbody tr").first().locator("td").nth(1).textContent(),'Zeile 1\r\nZeile 2, "Zitat"');
    const officeDownload=page.waitForEvent("download");
    await page.locator("#download").click();
    const xlsx=await officeDownload;
    await page.locator("#out").click();
    await page.locator("#file").setInputFiles({name:"test.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:await fs.readFile(await xlsx.path())});
    await page.waitForFunction(()=>document.getElementById("importNote").textContent.includes("sichtbare Zellwerte"));
    const cells=await page.locator("#originalGrid tbody tr").first().locator("td").allTextContents();
    assert.deepEqual(cells,["Anna",'Zeile 1\r\nZeile 2, "Zitat"',"=1+1"]);
    assert.equal(await page.locator("#originalGrid tbody tr").nth(1).locator("td").nth(2).textContent(),"007");
    console.log("PASS CSV with BOM, quoted separators, CRLF, exact TXT and XLSX round trip");
    // Worker operations remain cancellable: once the document is cleared,
    // neither a stale download nor a stale spreadsheet may appear.
    await page.evaluate(()=>{
      const post=Worker.prototype.postMessage, stop=Worker.prototype.terminate;
      window.officeWorkerEvents=[];
      const operations=new WeakMap();
      Worker.prototype.postMessage=function(message,...rest){
        operations.set(this,message.operation);
        window.officeWorkerEvents.push("start:"+message.operation);
        if (message.operation===window.holdOfficeOperation) return;
        return post.call(this,message,...rest);
      };
      Worker.prototype.terminate=function(){
        window.officeWorkerEvents.push("stop:"+operations.get(this));
        return stop.call(this);
      };
    });
    await page.locator("#run").click();
    await page.locator("#output").waitFor();
    await page.evaluate(()=>{window.holdOfficeOperation="export";});
    let staleDownloads=0;
    page.on("download",()=>staleDownloads++);
    await page.locator("#download").click();
    assert(await page.locator("#download").isDisabled());
    await page.locator("#clear").click();
    assert(await page.evaluate(()=>window.officeWorkerEvents.includes("stop:export")));
    assert.equal(await page.locator("#output").isVisible(),false);
    await page.evaluate(()=>{window.holdOfficeOperation="unpack";});
    await page.locator("#file").setInputFiles({name:"held.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:await fs.readFile(await xlsx.path())});
    await page.waitForFunction(()=>window.officeWorkerEvents.includes("start:unpack"));
    assert(await page.locator("#run").isDisabled());
    await page.locator("#input").fill("Frau Neue Person.");
    await page.locator("#choices input[type=checkbox]").first().waitFor();
    assert(await page.evaluate(()=>window.officeWorkerEvents.includes("stop:unpack")));
    assert.equal(await page.locator("#run").isDisabled(),false);
    assert.equal(await page.locator("#input").inputValue(),"Frau Neue Person.");
    assert.equal(staleDownloads,0);
    await page.evaluate(()=>{window.holdOfficeOperation=null;});
    // Both ordinary worker round trips and bad archive failure remain local.
    const doc=await page.evaluate(async()=>{
      const {officeFile,openOffice}=await import("./office.mjs?v=20261227-office");
      const text="Frau Beispiel.\nÄ & < >\n";
      const file=await officeFile([[text]],false);
      const result=await openOffice(new File([file],"test.docx"));
      return result.text;
    });
    assert.equal(doc,"Frau Beispiel.\nÄ & < >\n");
    await page.locator("#file").setInputFiles({name:"kaputt.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:Buffer.from("keine ZIP-Datei")});
    await page.waitForFunction(()=>document.getElementById("notice").textContent.includes("Datei konnte nicht gelesen werden"));
    assert.equal(await page.locator("#input").inputValue(),"Frau Neue Person.");
    assert.equal(await page.locator("#run").isDisabled(),false);
    console.log("PASS Office worker cancellation, no stale downloads, DOCX round trip, invalid archive recovery");
    assert.deepEqual(errors,[]);
    console.log("PASS list-bound tokens, download, mixed/wrong list blocked, legacy confirmation");
  } finally {if(browser) await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
