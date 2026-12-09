const assert = require("node:assert/strict");
const { launch } = require("./browser.cjs");
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const setupRequests = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname.endsWith("/MKW-Studio.mkwsetup"))
        setupRequests.push(r.url());
    });
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startTemplates:not(:disabled)").waitFor();
    const get = () =>
      page.evaluate(async () => {
        const link = await MKWSetupStore.link(),
          state = await MKWSetupSession.capture();
        const group = state.groups.find((g) => g.name === "Hauptpartnerin");
        const [zkb] = group.logos;
        return {
          mark: link.standard,
          name: link.name,
          colour: studioPreferences.primaryColour,
          mode: studioPreferences.colourMode,
          density: studioPreferences.density,
          curvature: studioPreferences.curvature,
          grid: studioPreferences.designerGrid,
          fonts: state.fonts.length,
          focus: state.backgrounds[0]?.focus,
          logoCount: group.logos.length,
          logoName: zkb.name,
          mono: state.logos.find((asset) => asset.id === zkb.id).monochrome,
        };
      });
    assert.deepEqual(await get(), {
      mark: true,
      name: "MKW-Studio.mkwsetup",
      colour: "#315bcc",
      mode: "normal",
      density: "compact",
      curvature: true,
      grid: { columns: 6, rows: 6, gap: 25 },
      fonts: 0,
      focus: { x: 54, y: 34 },
      logoCount: 1,
      logoName: "ZKB-Schwarzweiss.png",
      mono: true,
    });
    await page.locator("#startSettings").click();
    await page.locator("#settings-tab-export").click();
    assert.equal(
      await page.locator("#setupFileName").textContent(),
      "MKW-Studio.mkwsetup",
    );
    assert(await page.locator("#setupStandardDownload").isVisible());
    assert(await page.locator("#setupRefresh").isDisabled());
    await page.reload();
    await page.locator("#startTemplates:not(:disabled)").waitFor();
    assert.equal(setupRequests.length, 1);
    const custom = await page.evaluate(async () => {
      const r = await fetch(MKWSetupSession.standardURL),
        data = await MKWProjectFile.decode(await r.blob());
      data.preferences.primaryColour = "#447755";
      data.backgrounds[0].focus = { x: 18, y: 76 };
      const blob = await MKWProjectFile.encodeDocument(data, {
        assetCollections: ["fonts", "logos", "backgrounds"],
      });
      await MKWSetupSession.importFile(new File([blob], "Eigenes.mkwsetup"));
      return await MKWSetupStore.link();
    });
    assert.equal(custom.name, "Eigenes.mkwsetup");
    assert(!custom.standard);
    await page.reload();
    await page.locator("#startTemplates:not(:disabled)").waitFor();
    const own = await get();
    assert.equal(own.name, "Eigenes.mkwsetup");
    assert.equal(own.colour, "#447755");
    assert.deepEqual(own.focus, { x: 18, y: 76 });
    assert.equal(
      setupRequests.length,
      2,
      "only the explicit fetch added one request",
    );
    const disconnected = await browser.newPage();
    await disconnected.route("**/MKW-Studio.mkwsetup?*", (route) =>
      route.abort("failed"),
    );
    await disconnected.goto(process.env.STUDIO_URL);
    await disconnected.locator("#startTemplates:not(:disabled)").waitFor();
    assert.equal(
      await disconnected.evaluate(() => studioPreferences.primaryColour),
      "#315bcc",
    );
    await disconnected.close();
    console.log(
      "PASS standard setup fallback, original colour, no extra fonts, exact focal point, one monochrome ZKB asset, download, own-setup precedence and offline startup",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
