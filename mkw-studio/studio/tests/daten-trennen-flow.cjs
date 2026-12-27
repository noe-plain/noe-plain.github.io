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
    assert.deepEqual(errors,[]);
    console.log("PASS list-bound tokens, download, mixed/wrong list blocked, legacy confirmation");
  } finally {if(browser) await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
