const assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  { launch, artifact } = require("./browser.cjs"),
  contract = require("./fixtures/signature-contract.json");
(async () => {
  const root = path.resolve(__dirname, "../../.."),
    types = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css",
      ".js": "text/javascript",
      ".mjs": "text/javascript",
      ".svg": "image/svg+xml",
      ".otf": "font/otf",
    },
    server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://localhost"),
          file = path.resolve(
            root,
            "." +
              decodeURIComponent(url.pathname) +
              (url.pathname.endsWith("/") ? "index.html" : ""),
          );
        assert(file.startsWith(root + path.sep));
        res.setHeader(
          "Content-Type",
          types[path.extname(file)] || "application/octet-stream",
        );
        res.end(await fs.readFile(file));
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await launch();
  try {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1050 },
      }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const requests = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.route("https://example.org/**", (route) =>
      route.fulfill({
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lT8AAAAASUVORK5CYII=",
          "base64",
        ),
      }),
    );
    const base = `http://127.0.0.1:${server.address().port}/mkw-studio/`;
    await page.goto(base);
    assert.equal(await page.locator('[data-tool="pdf-editor"]').count(), 0);
    assert.deepEqual(
      await page.locator(".tool-card").evaluateAll((cards) =>
        cards.map((card) => card.dataset.tool).sort(),
      ),
      ["daten-trennen", "dossier-editor", "signaturgenerator", "studio", "webp-konverter"],
    );
    assert(
      !requests.some((url) => url.includes("/signaturgenerator/")),
      "Hub does not load generator or embedded assets before navigation",
    );
    await page.locator('[data-tool="signaturgenerator"] a').click();
    const preview = page.frameLocator("#preview");
    await preview.locator("#signature > table").waitFor();
    assert.equal(
      await page.locator("#s1").inputValue(),
      "https://www.instagram.com/musikkollegiumwinterthur/",
    );
    assert.equal(
      await preview
        .getByRole("link", { name: "Instagram", exact: true })
        .getAttribute("href"),
      "https://www.instagram.com/musikkollegiumwinterthur/",
    );
    assert.equal(await page.locator("#personName").inputValue(), "");
    assert.equal(await page.locator("#signatureSize").textContent(), "480 px");
    assert.equal(await page.locator("#url").inputValue(), "");
    assert.equal(await preview.locator('img[width="480"]').count(), 0);
    async function html() {
      const event = page.waitForEvent("download");
      await page.locator("#save").click();
      const download = await event;
      assert.equal(download.suggestedFilename(), "MKW-Signatur.html");
      const stream = await download.createReadStream(),
        chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      return Buffer.concat(chunks);
    }
    async function checkContract(c) {
      await page.evaluate((values) => {
        for (const [id, value] of Object.entries(values)) {
          const e = document.getElementById(id);
          e.value = value;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }, c.values);
      const bytes = await html();
      const output = bytes.toString("utf8");
      const greetingStyles =
        output.match(/font-size:12pt;line-height:15pt;/g) || [];
      assert.equal(greetingStyles.length, c.values.greetingName.trim() ? 1 : 0);
      assert.equal(
        (output.match(/font-size:10pt;line-height:13pt;/g) || []).length,
        3,
      );
      assert.doesNotMatch(output, /font-size:12px;/);
      // The historical fixture fixes the exact layout, markup and all links.
      // Only the intended type units, display width and footer copy differ from the snapshot.
      assert.match(output, /<table[^>]+width="480"[^>]+style="width:480px;/);
      const classic = output
        .replaceAll(
          /font-size:(?:12pt;line-height:15pt|10pt;line-height:13pt);/g,
          "font-size:12px;line-height:15px;",
        )
        .replaceAll('width="480"', 'width="420"')
        .replaceAll("width:480px", "width:420px")
        .replace(" und<br>folgen Sie uns auf ", " und folgen Sie uns auf ")
        .replace(">Youtube</a>", ">YouTube</a>");
      assert.match(output, /Newsletter<\/a> und<br>folgen Sie uns auf /);
      assert.doesNotMatch(output, /MKW auf |meet-milena/);
      if (!c.values.hosted)
        assert.doesNotMatch(output, /Aktueller Konzerttipp/);
      assert.equal(
        crypto.createHash("sha256").update(classic).digest("hex"),
        c.htmlSha256,
        c.name +
          ": exact signature HTML except type units, width and footer copy",
      );
      assert.equal(
        await preview.locator("table").first().getAttribute("width"),
        "480",
      );
    }
    for (const c of contract.cases) await checkContract(c);
    await checkContract(contract.cases[0]);
    assert(
      await preview.locator("#signature table").evaluate((table) => {
        const pointSize = (el) =>
          (parseFloat(getComputedStyle(el).fontSize) * 3) / 4;
        const row = table.rows[0];
        const textAfterLogo = [...table.rows]
          .slice(2)
          .flatMap((r) => [...r.querySelectorAll("td, a, strong")]);
        return (
          pointSize(row.cells[0]) === 12 &&
          textAfterLogo.length > 0 &&
          textAfterLogo.every((el) => Math.abs(pointSize(el) - 10) < 0.01)
        );
      }),
      "The greeting renders at 12 pt and contact and footer text at 10 pt",
    );
    assert.deepEqual(
      await preview.locator("#signature tr").evaluateAll((rows) =>
        rows.map((row) => ({
          logo: Boolean(row.querySelector('img[width="160"]')),
          banner: Boolean(row.querySelector('img[width="480"]')),
          text: row.textContent.trim().replace(/\s+/g, " "),
        })),
      ),
      [
        { logo: false, banner: false, text: "Liebe GrüsseAlex" },
        { logo: true, banner: false, text: "" },
        {
          logo: false,
          banner: false,
          text: "Alex Beispiel | Marketing & Kommunikation (Saison 2026/27)Rychenbergstrasse 94 | CH-8400 WinterthurOffice +1 202 555 0101www.musikkollegium.ch",
        },
        {
          logo: false,
          banner: false,
          text: "Bleiben Sie informiert mit unserem Newsletter undfolgen Sie uns auf Facebook, Instagram, Youtube und Spotify.",
        },
      ],
    );
    assert(
      await preview.locator("#signature table").evaluate((table) => {
        const rect = table.getBoundingClientRect();
        const footer = table.rows[table.rows.length - 1].cells[0];
        const positions = [...footer.querySelectorAll("a")].map(
          (link) => link.getBoundingClientRect().top,
        );
        return (
          new Set(positions).size === 2 &&
          positions[0] < positions[1] &&
          positions.slice(1).every((top) => top === positions[1]) &&
          rect.width === 480 &&
          [...table.querySelectorAll("td")].every(
            (cell) => cell.scrollWidth <= rect.width + 1,
          ) &&
          [...footer.querySelectorAll("a")].every(
            (link) => link.getBoundingClientRect().right <= rect.right + 1,
          ) &&
          Math.abs(
            footer.getBoundingClientRect().height - ((2 * 13 * 4) / 3 + 4),
          ) < 1
        );
      }),
      "The newsletter and social links occupy exactly two lines at 480px",
    );
    await page.locator("#linkSettings > summary").click();
    const newsletter = page.locator("#s0");
    const oldNewsletter = await newsletter.inputValue();
    await newsletter.fill("mailto:info@musikkollegium.ch?subject=Newsletter");
    assert(await page.locator("#copy").isEnabled());
    assert.match(
      await preview
        .getByRole("link", { name: "Newsletter", exact: true })
        .getAttribute("href"),
      /^mailto:/,
    );
    await newsletter.fill(
      "mailto:info@musikkollegium.ch?subject=Test%0ABcc%3Afalse%40example.com",
    );
    assert(await page.locator("#copy").isDisabled());
    await newsletter.fill(oldNewsletter);
    await page.locator("#linkSettings > summary").click();

    await preview
      .locator("#signature > table")
      .screenshot({ path: artifact("signature-original-design.png") });
    await page.locator("#personSettings > summary").click();
    await page.locator("#personName").fill("Mia Muster");
    assert.match(await preview.locator("#signature").innerText(), /Mia Muster/);
    await page.reload();
    await preview.locator("#signature > table").waitFor();
    assert.equal(await page.locator("#personName").inputValue(), "Mia Muster");
    await page.locator("#personSettings > summary").click();
    await page.locator("#phoneCount").selectOption("2");
    await page.locator("#phone1").fill("+1 202 555 0106");
    await page.locator("#label1").fill("Mobile");
    assert.match(await preview.locator("#signature").innerText(), /Mobile/);
    await page.locator("#phoneCount").selectOption("1");
    assert(await page.locator("#phoneLabel0").isHidden());
    await page.locator("#url").fill("http://example.org/konzert");
    assert(await page.locator("#copy").isDisabled());
    assert.equal(
      await page.locator("#url").getAttribute("aria-invalid"),
      "true",
    );
    assert(await page.locator("#urlError").isVisible());
    await page.locator("#url").fill(contract.cases[0].values.url);
    assert(await page.locator("#copy").isEnabled());
    await page.locator("#personSettings > summary").click();
    for (const theme of ["light", "dark"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== theme)
        await page.locator("#themeToggle").click();
      const colour = await preview
        .locator("table")
        .first()
        .evaluate((e) => ({
          bg: getComputedStyle(e).backgroundColor,
          fg: getComputedStyle(e).color,
          font: getComputedStyle(e).fontFamily,
          width: e.getBoundingClientRect().width,
        }));
      assert.equal(colour.bg, "rgb(255, 255, 255)");
      assert.equal(colour.fg, "rgb(17, 17, 17)");
      assert.equal(colour.font, "Arial, Helvetica, sans-serif");
      assert.equal(colour.width, 480);
      await page.waitForFunction(
        () =>
          !document.documentElement.classList.contains("studio-theme-changing"),
      );
      await page.screenshot({
        path: artifact("signature-before-audit-" + theme + ".png"),
      });
      await page.evaluate(require("axe-core").source);
      const violations = await page.evaluate(async () =>
        (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      );
      assert.deepEqual(violations, []);
      await preview
        .locator("#signature > table")
        .screenshot({ path: artifact("signature-child-" + theme + ".png") });
      await page.screenshot({
        path: artifact("signature-" + theme + ".png"),
        fullPage: true,
      });
    }
    const beforePalette = await html();
    await page.evaluate(() => {
      localStorage.setItem(
        "mkw-studio-preferences",
        JSON.stringify({ primaryColour: "#a42966", colourMode: "triadic" }),
      );
      dispatchEvent(
        new StorageEvent("storage", { key: "mkw-studio-preferences" }),
      );
    });
    await page.waitForFunction(
      () =>
        !document.documentElement.classList.contains("studio-theme-changing"),
    );
    assert.equal(
      await page
        .locator("html")
        .evaluate((e) => e.style.getPropertyValue("--md-sys-color-primary")),
      await page.evaluate(
        () =>
          MKWUIColor.palette(
            "#a42966",
            document.documentElement.dataset.theme,
            "triadic",
          ).primary,
      ),
    );
    assert.deepEqual(
      await html(),
      beforePalette,
      "Studio colour mode leaves signature output byte-identical",
    );
    await page.locator("#openHelp").click();
    await page.locator("#helpDialog").waitFor();
    await page.keyboard.press("Escape");
    assert(await page.locator("#helpDialog").isHidden());
    assert(
      await page
        .locator("#openHelp")
        .evaluate((e) => e === document.activeElement),
    );
    const data = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 400;
      const x = c.getContext("2d");
      x.fillStyle = "#456789";
      x.fillRect(0, 0, 1200, 400);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.locator("#url").fill("");
    await page.locator("#file").setInputFiles({
      name: "concert.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await page
      .locator("#status")
      .filter({ hasText: "Bild übernommen" })
      .waitFor();
    assert.match(await page.locator("#info").textContent(), /840 × 280/);
    assert.equal(await page.locator("#url").inputValue(), "");
    assert(await page.locator("#copy").isDisabled());
    await page.locator("#url").fill("https://example.org/konzert-neu");
    const banner = preview.locator('img[width="480"]');
    await banner.evaluate((e) => e.decode());
    assert.equal(
      await banner.evaluate((e) => e.getBoundingClientRect().height),
      160,
    );
    const src = await banner.getAttribute("src");
    // The same decoded images, table and footer survive text edits; entering
    // a concert URL only changes the link, not the image data or image node.
    const beforeEdits = await html();
    const incremental = await page.evaluate(() => {
      const doc = document.getElementById("preview").contentDocument;
      const table = doc.querySelector("#signature table");
      const logo = table.querySelector('img[width="160"]');
      const banner = table.querySelector('img[width="480"]');
      const footer = table.rows[table.rows.length - 1];
      const fields = ["personName", "greetingName", "url"];
      const initial = Object.fromEntries(
        fields.map((id) => [id, document.getElementById(id).value]),
      );
      const set = (id, value) => {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      for (let i = 0; i < 30; i++) set("personName", "Vorschautest " + i);
      set("greetingName", "");
      const greetingRemoved = !table.textContent.includes("Liebe Grüsse");
      set("greetingName", "Testgruss");
      set("url", "https://example.org/anderes-konzert");
      const updated =
        table.textContent.includes("Vorschautest 29") &&
        table.rows[0].textContent.includes("Testgruss") &&
        banner.closest("a").getAttribute("href") ===
          "https://example.org/anderes-konzert";
      const sameNodes =
        doc.querySelector("#signature table") === table &&
        table.querySelector('img[width="160"]') === logo &&
        table.querySelector('img[width="480"]') === banner &&
        table.rows[table.rows.length - 1] === footer;
      for (const id of fields) set(id, initial[id]);
      return { greetingRemoved, updated, sameNodes };
    });
    assert.deepEqual(incremental, {
      greetingRemoved: true,
      updated: true,
      sameNodes: true,
    });
    assert.deepEqual(
      await html(),
      beforeEdits,
      "preview edits leave restored export byte-identical",
    );
    await page.locator("#file").setInputFiles({
      name: "invalid.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("invalid"),
    });
    await page.locator("#status").filter({ hasText: "Bitte PNG" }).waitFor();
    assert.equal(await banner.getAttribute("src"), src);
    assert.equal(
      await page.locator("#url").inputValue(),
      "https://example.org/konzert-neu",
    );
    assert.match(
      (await html()).toString(),
      /href="https:\/\/example.org\/konzert-neu"/,
    );
    await page.locator("#drop").evaluate((target, base64) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File(
          [Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0))],
          "drop-banner.png",
          { type: "image/png" },
        ),
      );
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer: transfer }),
      );
    }, data);
    await page.waitForFunction(() =>
      document.getElementById("info").textContent.includes("drop-banner.png"),
    );
    assert.equal(
      await page.locator("#url").inputValue(),
      "https://example.org/konzert-neu",
    );
    assert(await page.locator("#copy").isEnabled());
    await page.locator("#file").setInputFiles({
      name: "ersatz.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await page.waitForFunction(() =>
      document.getElementById("info").textContent.includes("ersatz.png"),
    );
    assert.equal(
      await page.locator("#url").inputValue(),
      "https://example.org/konzert-neu",
    );
    assert(await page.locator("#copy").isEnabled());
    await page.locator("#linkSettings > summary").click();
    // Latest local selection wins; a hosted URL or an updated designer transfer
    // can supersede an active decoder without losing the existing banner/link.
    await page.evaluate(() => {
      window.signatureOriginalBitmap = window.createImageBitmap;
      window.signatureDelayed = [];
      window.signatureInfoHistory = [];
      new MutationObserver(() => window.signatureInfoHistory.push(document.querySelector("#info").textContent))
        .observe(document.querySelector("#info"), {childList:true,subtree:true,characterData:true});
      window.createImageBitmap = file => {
        if (file.name?.startsWith("slow-") || file.name === "Konzertbanner.jpg")
          return new Promise(resolve => window.signatureDelayed.push(() => resolve(window.signatureOriginalBitmap(file))));
        return window.signatureOriginalBitmap(file);
      };
    });
    const uploadBanner = name => page.locator("#file").setInputFiles({name,mimeType:"image/png",buffer:Buffer.from(data,"base64")});
    await uploadBanner("slow-old.png");
    await page.waitForFunction(()=>window.signatureDelayed.length===1);
    await uploadBanner("newest.png");
    await page.evaluate(()=>window.signatureDelayed.shift()());
    await page.waitForFunction(()=>document.querySelector("#info").textContent.includes("newest.png"));
    assert(!(await page.evaluate(()=>window.signatureInfoHistory.some(text=>text.includes("slow-old.png")))));
    assert.equal(await page.locator("#url").inputValue(),"https://example.org/konzert-neu");
    const newestSrc=await banner.getAttribute("src");
    await uploadBanner("slow-hosted.png");
    await page.waitForFunction(()=>window.signatureDelayed.length===1);
    await page.evaluate(()=>{
      const field=document.querySelector("#hosted");field.value="https://example.org/new-hosted.png";field.dispatchEvent(new Event("input",{bubbles:true}));
      window.signatureDelayed.shift()();
    });
    assert.equal(await page.locator("#hosted").inputValue(),"https://example.org/new-hosted.png");
    assert.match((await html()).toString(),/https:\/\/example.org\/new-hosted.png/);
    assert.equal(await banner.getAttribute("src"),newestSrc);

    // Simulate a designer transfer using the real local BroadcastChannel.
    await page.evaluate(()=>{
      const originalOpen=window.open;
      window.open=(url)=>{window.signatureDesignerToken=url.split("#").at(-1);return null;};
      document.querySelector("#designBanner").click();window.open=originalOpen;
      const canvas=document.createElement("canvas");canvas.width=840;canvas.height=360;
      canvas.getContext("2d").fillRect(0,0,840,360);
      window.signatureDesignerResults=[];
      const channel=new BroadcastChannel("mkw-banner:"+window.signatureDesignerToken);
      window.signatureTestChannel=channel;channel.onmessage=event=>window.signatureDesignerResults.push(event.data);
      canvas.toBlob(blob=>channel.postMessage({kind:"banner",id:"race-test",blob}),"image/jpeg");
    });
    await page.waitForFunction(()=>window.signatureDelayed.length===1);
    await uploadBanner("manual-wins.png");
    await page.waitForFunction(()=>window.signatureDesignerResults.some(result=>result.id==="race-test"&&result.ok===false));
    await page.evaluate(()=>window.signatureDelayed.shift()());
    await page.waitForFunction(()=>document.querySelector("#info").textContent.includes("manual-wins.png"));
    assert.equal(await page.locator("#url").inputValue(),"https://example.org/konzert-neu");
    assert.equal(await page.locator("#hosted").inputValue(),"");
    for (const encoded of [
      "UklGRh4AAABXRUJQVlA4TBEAAAAvF8ACAAdQqKIUuf+BiOh/AAA=",
      "UklGRkQAAABXRUJQVlA4IDgAAADQAgCdASoYAAwAPm0skUWkIqGYBABABsSgB2AAEDYAAP7wG9///SbP+QZ/5Bn5+//+LaR0KTwAAA==",
    ]) {
      const name = encoded.length > 60 ? "lossy.webp" : "lossless.webp";
      await page.locator("#file").setInputFiles({name,mimeType:"image/webp",buffer:Buffer.from(encoded,"base64")});
      await page.waitForFunction(name=>document.querySelector("#info").textContent.includes(name),name);
      assert.match(await page.locator("#info").textContent(),/24 × 12/);
    }
    const lastGood=await banner.getAttribute("src");
    // Mutate only PNG header dimensions; no full bitmap allocation is necessary.
    const oversized=Buffer.from(data,"base64");oversized.writeUInt32BE(12000,16);oversized.writeUInt32BE(12000,20);
    await page.evaluate(()=>{
      window.signatureUnexpectedDecode=0;
      window.createImageBitmap=(...args)=>{window.signatureUnexpectedDecode++;return window.signatureOriginalBitmap(...args);};
    });
    await page.locator("#file").setInputFiles({name:"oversize.png",mimeType:"image/png",buffer:oversized});
    await page.locator("#status").filter({hasText:"zu gross"}).waitFor();
    assert.equal(await page.evaluate(()=>window.signatureUnexpectedDecode),0);
    assert.equal(await banner.getAttribute("src"),lastGood);
    await page.evaluate(()=>{window.createImageBitmap=window.signatureOriginalBitmap;window.signatureTestChannel.close();});
    await page.locator("#logoFile").setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await page
      .locator("#status")
      .filter({ hasText: "Bild übernommen" })
      .waitFor();
    assert.match(
      await preview.locator('img[width="160"]').getAttribute("src"),
      /^data:image\/png/,
    );
    await page.locator("#s1").fill("https://instagram.com");
    await page.locator("#linkSettings > summary").click();
    if ((process.env.MKW_TEST_BROWSER || "chromium") === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator("#copy").click();
      await page
        .locator("#status")
        .filter({ hasText: "Signatur kopiert" })
        .waitFor();
      assert.notEqual(
        await page.locator("#status").getAttribute("data-error"),
        "true",
      );
      const clipboard = await page.evaluate(async () => {
        const items = await navigator.clipboard.read();
        return await items[0].getType("text/html").then((b) => b.text());
      });
      assert.match(clipboard, /Mia Muster/);
      assert.match(clipboard, /width="480"/);
      assert.match(clipboard, /font-size:10pt;line-height:13pt;/);
      assert.match(clipboard, /Newsletter<\/a> und<br>folgen Sie uns auf /);
      assert(
        /href="https:\/\/instagram\.com\/?"/.test(clipboard),
        "Instagram link in actual HTML clipboard",
      );
      assert.match(
        await page.evaluate(() => navigator.clipboard.readText()),
        /Instagram: https:\/\/instagram\.com/,
      );
    }
    await page.locator("#manual").click();
    assert.match(
      await preview.locator("body").evaluate(() => getSelection().toString()),
      /Mia Muster/,
    );
    await page.evaluate(() => {
      window.signatureNativeCopy = null;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          write: async () => {
            throw Error("API denied");
          },
        },
      });
      window.addEventListener(
        "copy",
        (event) => {
          window.signatureNativeCopy = {
            trusted: event.isTrusted,
            html: event.clipboardData.getData("text/html"),
            text: event.clipboardData.getData("text/plain"),
          };
        },
        { once: true },
      );
    });
    await page.locator("#copy").click();
    await page.waitForFunction(() => window.signatureNativeCopy !== null);
    const nativeCopy = await page.evaluate(() => window.signatureNativeCopy);
    assert(nativeCopy.trusted, "The fallback uses a native copy event");
    assert(nativeCopy.html.includes('href="https://instagram.com"'));
    assert(nativeCopy.text.includes("Instagram: https://instagram.com"));
    // Clipboard denial keeps a visible, keyboard-copyable signature.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          write: async () => {
            throw Error("denied");
          },
        },
      });
      document.execCommand = () => false;
    });
    await page.locator("#copy").click();
    await page
      .locator("#status")
      .filter({ hasText: "Signatur markiert" })
      .waitFor();
    assert.match(
      await preview.locator("body").evaluate(() => getSelection().toString()),
      /Mia Muster/,
    );
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "No horizontal page overflow at " + width,
      );
      assert.equal(
        await preview.locator("table").first().getAttribute("width"),
        "480",
      );
      if (width === 320) {
        const track = page.getByRole("region", {
          name: "Signaturvorschau zum Scrollen",
        });
        await track.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        assert(await track.evaluate((el) => el === document.activeElement));
        assert(await track.evaluate((el) => el.scrollWidth > el.clientWidth));
        await track.evaluate((el) => (el.scrollLeft = 0));
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
        assert(
          await track.evaluate(
            (el) => getComputedStyle(el).outlineStyle === "solid",
          ),
        );
        await page.screenshot({
          path: artifact("signature-narrow.png"),
          fullPage: true,
        });
      }
    }
    const previousTheme = await page.locator("html").getAttribute("data-theme");
    await page.evaluate(() => {
      Storage.prototype.setItem = function () {
        throw new Error("Storage unavailable");
      };
    });
    await page.locator("#themeToggle").click();
    assert.notEqual(
      await page.locator("html").getAttribute("data-theme"),
      previousTheme,
    );
    assert.match(
      await page.locator("#hubStatus").textContent(),
      /nur für dieses Fenster/,
    );
    const noJS = await browser.newContext({ javaScriptEnabled: false });
    const fallback = await noJS.newPage();
    await fallback.goto(base);
    assert(
      await fallback
        .locator('noscript a[href="./signaturgenerator/"]')
        .isVisible(),
    );
    await noJS.close();
    await require("./signature-privacy-check.cjs")(browser, base);
    await require("./signature-banner-check.cjs")(browser, base);
    assert(
      !requests.some(
        (url) =>
          /^https?:/.test(url) && new URL(url).origin !== new URL(base).origin,
      ),
      "Signature page only requests same-origin resources",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS signature hub integration, exact classic HTML contracts, theme-isolated 480px preview, phones/privacy/deletion/CSP/XSS/Instagram, validation, image uploads/failure, HTML download, clipboard/manual fallback, help focus, axe and responsive layout",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
