const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const {
  launch,
  artifact,
  waitForProjectReady,
  openLatestProject,
} = require("./browser.cjs");
(async () => {
  const browser = await launch();
  const hubRoot = path.resolve(__dirname, "../.."),
    types = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".svg": "image/svg+xml",
      ".otf": "font/otf",
      ".wasm": "application/wasm",
    },
    server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url, "http://localhost"),
          prefix = "/mkw-studio/";
        assert(url.pathname.startsWith(prefix));
        const file = path.resolve(
          hubRoot,
          "." +
            decodeURIComponent(url.pathname.slice(prefix.length - 1)) +
            (url.pathname.endsWith("/") ? "index.html" : ""),
        );
        assert(file.startsWith(hubRoot + path.sep));
        response.setHeader(
          "Content-Type",
          types[path.extname(file)] || "application/octet-stream",
        );
        response.end(await fs.readFile(file));
      } catch {
        response.writeHead(404);
        response.end("Not found");
      }
    });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1480, height: 1000 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const audit = async (page, selector) => {
    await page.waitForFunction(
      () =>
        !document.documentElement.classList.contains("studio-theme-changing"),
    );
    await page.evaluate(async () => {
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) =>
            Number.isFinite(animation.effect?.getComputedTiming().iterations),
          )
          .map((animation) => animation.finished),
      );
    });
    await page.evaluate(require("axe-core").source);
    const issues = await page.evaluate(
      async (selector) =>
        (
          await axe.run(
            { include: [[selector]] },
            {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
              },
            },
          )
        ).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      selector,
    );
    assert.deepEqual(issues, []);
  };
  try {
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startCampaignPreview:not([disabled])").waitFor();
    assert.equal(await page.locator("#startContinue").count(), 0);
    for (const name of [
      "#startCampaignPreview",
      "#startDesigner",
      "#startTemplates",
      "#startOpen",
      "#startHelp",
      "#startSettings",
    ])
      assert(await page.locator(name).isVisible());
    assert(
      !requests.some((url) =>
        /\/hilfe\/|face\.tflite|person\.tflite/.test(url),
      ),
      "Start does not eagerly load handbook or recognition",
    );
    await audit(page, "#startDialog");
    await page.screenshot({ path: artifact("entry-start-light.png") });
    await page
      .getByRole("button", { name: /Social-Media-Posts gestalten/ })
      .click();
    assert.equal(
      await page
        .locator('[data-project-mode="carousel"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#cancelSetup").click();
    await page
      .getByRole("button", { name: /Bilder für Future Demand/ })
      .click();
    assert.equal(
      await page
        .locator('[data-project-mode="preview"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#setupName").fill("Persona Kampagne");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    assert(await page.evaluate(() => !!p.campaign));
    await require("./browser.cjs").openLegacyFD(page, "Persona Kampagne");
    await page.evaluate(async () => {
      MKWSubject.detect = async () => [];
      const c = makeCanvas(640, 800),
        ctx = c.getContext("2d");
      ctx.fillStyle = "#7d9cad";
      ctx.fillRect(0, 0, 640, 800);
      const blob = await new Promise((resolve) =>
        c.toBlob(resolve, "image/png"),
      );
      await importFiles([
        new File([blob], "Konzert-1.png", { type: "image/png" }),
        new File([blob], "Konzert-2.png", { type: "image/png" }),
      ]);
      selected = p.boards[0].id;
      chooseStep("text");
    });
    await require("./browser.cjs").fillCanvasText(page, "Unser Konzert");
    assert.match(
      await page.locator("#toolsSidebar .inspector-scope").textContent(),
      /Textvorlage/,
    );
    assert.equal(
      await page.evaluate(
        () =>
          p.boards.find((b) => b.imageId === p.images[1].id).elements.title
            .text,
      ),
      "Unser Konzert",
    );
    await page.evaluate(() => {
      window.personaBefore = JSON.stringify(p);
    });
    const viewBefore = await page
      .locator("#workspace")
      .evaluate((el) => [el.scrollLeft, el.scrollTop]);
    const jump = page.locator('#toolsSidebar [data-inspector-jump="style"]');
    await jump.focus();
    await page.keyboard.press("Enter");
    assert(
      await jump.evaluate((button) => {
        const target = document.getElementById(
          button.getAttribute("aria-controls"),
        );
        return (
          target?.dataset.inspectorAnchor === "style" &&
          document.activeElement === target
        );
      }),
      "Keyboard navigation focuses the explicit style anchor, not the artwork",
    );
    assert.deepEqual(
      await page
        .locator("#workspace")
        .evaluate((el) => [el.scrollLeft, el.scrollTop]),
      viewBefore,
    );
    assert(
      await page.evaluate(() => JSON.stringify(p) === window.personaBefore),
      "Inspector navigation cannot change document content",
    );
    await page.evaluate(() => {
      selected = p.boards.find((b) => b.imageId === p.images[1].id).id;
      chooseStep("text");
    });
    assert.match(
      await page.locator("#toolsSidebar .inspector-scope").textContent(),
      /verknüpft/,
    );
    await require("./browser.cjs").fillCanvasText(page, "Nur dieses Bild");
    assert.match(
      await page.locator("#toolsSidebar .inspector-scope").textContent(),
      /Eigene/,
    );
    await audit(page, "#toolsSidebar");
    await page.screenshot({ path: artifact("entry-fd-inspector.png") });
    await page.evaluate(async () => {
      await autosave();
    });
    const projectId = await page.evaluate(() => p.projectId);
    await page.reload();
    await openLatestProject(page);
    assert(
      await page.evaluate(
        (source) => p.campaign && p.projectId !== source,
        projectId,
      ),
    );
    assert.equal(await page.evaluate(() => p.images.length), 2);
    assert(
      await page.evaluate(
        async (source) =>
          !(await MKWProjectStore.open(source)).project.campaign,
        projectId,
      ),
    );
    console.log(
      "PASS novice start choice, template scope, keyboard property navigation, browser reopening and document isolation",
    );

    const design = await browser.newPage({
      viewport: { width: 1480, height: 1000 },
    });
    design.on("pageerror", (e) => errors.push(e.message));
    await design.goto(process.env.STUDIO_URL);
    await design
      .getByRole("button", { name: /Social-Media-Posts gestalten/ })
      .click();
    await design.locator("#setupName").fill("Persona Designer");
    await design.locator("#createProject").click();
    await waitForProjectReady(design);
    await design.evaluate(async () => {
      const c = makeCanvas(300, 300),
        ctx = c.getContext("2d");
      ctx.fillStyle = "#7f9360";
      ctx.fillRect(0, 0, 300, 300);
      const data = c.toDataURL(),
        im = {
          id: uid(),
          width: 300,
          height: 300,
          name: "Bild.png",
          data,
          original: data,
        };
      p.images.push(im);
      const o = carouselObject("image", {
        x: 100,
        y: 350,
        w: 500,
        h: 600,
        imageId: im.id,
      });
      carouselSelect([o.id]);
      await carouselWaitForPaint();
      window.inspectorPixels = $("#carouselCanvas").toDataURL();
      window.inspectorDocument = JSON.stringify(p);
    });
    const viewport = await design
      .locator("#carouselViewport")
      .evaluate((el) => [el.scrollLeft, el.scrollTop]);
    await design
      .locator('#carouselSidebar [data-inspector-jump="layout"]')
      .click();
    assert.deepEqual(
      await design
        .locator("#carouselViewport")
        .evaluate((el) => [el.scrollLeft, el.scrollTop]),
      viewport,
    );
    await design.evaluate(async () => {
      await carouselWaitForPaint();
    });
    assert(
      await design.evaluate(
        () => $("#carouselCanvas").toDataURL() === window.inspectorPixels,
      ),
    );
    assert(
      await design.evaluate(
        () => JSON.stringify(p) === window.inspectorDocument,
      ),
    );
    await design.locator("#carouselContentEdit").click();
    assert.equal(
      await design.locator("#carouselContentEdit").getAttribute("aria-pressed"),
      "true",
    );
    assert.match(
      await design
        .locator("#carouselSidebar .inspector-subtitle")
        .textContent(),
      /Bildinhalt/,
    );
    await design.locator("#carouselContentEdit").click();
    assert.equal(
      await design.locator("#carouselContentEdit").getAttribute("aria-pressed"),
      "false",
    );
    assert(
      await design
        .locator("#carouselSidebar .inspector-navigation")
        .evaluate((nav) =>
          [...nav.children].every((button) => {
            const b = button.getBoundingClientRect(),
              n = nav.getBoundingClientRect();
            return (
              b.width >= 44 && b.left >= n.left - 1 && b.right <= n.right + 1
            );
          }),
        ),
      "Every inspector navigation action stays visible and targetable",
    );
    await audit(design, "#carouselSidebar");
    await design.screenshot({ path: artifact("entry-designer-inspector.png") });
    for (const theme of ["light", "dark"]) {
      await design.evaluate((theme) => studioSetTheme(theme), theme);
      await audit(design, "#carouselSidebar");
    }
    console.log(
      "PASS shared Designer inspector, direct frame/content action, native keyboard targets, unchanged artwork pixels and themes",
    );

    const hub = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    hub.on("pageerror", (e) => errors.push(e.message));
    const hubURL = `http://127.0.0.1:${server.address().port}/mkw-studio/`;
    await hub.goto(hubURL);
    async function assertHubCards() {
      assert.deepEqual(
        await hub.locator(".tool-card").evaluateAll((cards) =>
          cards.map((card) => card.dataset.tool).sort(),
        ),
        ["daten-trennen", "dossier-editor", "signaturgenerator", "studio", "webp-konverter"],
      );
    }
    await assertHubCards();
    assert.equal(
      await hub.locator('[data-tool="dossier-editor"] a').getAttribute("href"),
      "./dossier-editor/app/",
    );
    assert.equal(await hub.locator('[data-tool="pdf-editor"]').count(), 0);
    assert.equal(await hub.locator('[data-tool="daten-trennen"] a').getAttribute("href"), "./daten-trennen/");
    assert.equal(
      await hub
        .locator('[data-tool="signaturgenerator"] a')
        .getAttribute("href"),
      "./signaturgenerator/",
    );
    assert.match(
      await hub.locator("#toolAvailability").textContent(),
      /5 verfügbar/,
    );
    assert.match(
      await hub.locator('[data-tool="webp-konverter"]').textContent(),
      /Verfügbar/,
    );
    assert.equal(
      await hub.locator('[data-tool="webp-konverter"] a').getAttribute("href"),
      "./webp-konverter/",
    );
    for (const theme of ["light", "dark"]) {
      const actual = await hub.locator("html").getAttribute("data-theme");
      if (actual !== theme) await hub.locator("#themeToggle").click();
      await audit(hub, "body");
      await hub.screenshot({ path: artifact(`entry-hub-${theme}.png`) });
    }
    await hub.setViewportSize({ width: 320, height: 740 });
    assert(
      await hub.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await hub.screenshot({ path: artifact("entry-hub-narrow.png") });
    const webp = hub.getByRole("link", { name: "WebP-Konverter öffnen" });
    await webp.focus();
    await hub.keyboard.press("Enter");
    await hub.waitForURL(hubURL + "webp-konverter/");
    await hub.locator("#chooseMain").waitFor();
    await hub.goBack();
    const signatureAction = hub.getByRole("link", {
      name: "Signatur erstellen",
      exact: true,
    });
    assert.equal(
      (await signatureAction.textContent()).trim(),
      "Signatur erstellen",
    );
    await signatureAction.press("Enter");
    await hub.waitForURL(hubURL + "signaturgenerator/");
    await hub.locator("#signatureTitle").waitFor();
    await hub.getByRole("link", { name: "Toolübersicht", exact: true }).click();
    await hub.waitForURL(hubURL);
    await hub.locator('[data-tool="studio"] a').click();
    await hub.locator("#startCampaignPreview:not([disabled])").waitFor();
    assert.equal(await hub.locator("html").getAttribute("data-theme"), "dark");
    const logo = hub.getByRole("link", {
      name: "MKW Studio – zur Tool-Übersicht",
    });
    assert.equal(await logo.evaluate((link) => link.href), hubURL);
    assert(
      await hub
        .locator("#startDialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "The start screen fits a narrow Tools Hub journey",
    );
    await logo.focus();
    await hub.keyboard.press("Enter");
    await hub.waitForURL(hubURL);
    await hub.locator("#toolsGrid .tool-card").first().waitFor();
    await assertHubCards();
    assert.equal(await hub.locator("html").getAttribute("data-theme"), "dark");
    assert.deepEqual(errors, []);
    console.log(
      "PASS available/planned hub, shared theme, 320px layout, real Pages subpath and no runtime errors",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})();
