const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const playwright = require("playwright");
const root = resolve(__dirname, "../..");
const prefix = "/dossier-editor/app/";
(async () => {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/probe")
        return res
          .writeHead(200, { "Content-Type": "text/html" })
          .end("<!doctype html><title>Draft probe</title>");
      if (
        !/^\/(dossier-editor\/app|studio\/static\/mkw-zip)\/[a-z0-9-]+\.mjs$/.test(
          path,
        )
      )
        return res.writeHead(404).end();
      const bytes = await readFile(resolve(root, "." + path));
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  let browser;
  try {
    browser = await playwright[
      process.env.MKW_TEST_BROWSER || "chromium"
    ].launch({ executablePath: process.env.BROWSER_PATH });
    const origin = "http://127.0.0.1:" + server.address().port;
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    await page.goto(origin + "/probe");
    const created = await page.evaluate(async (prefix) => {
      const m = await import(prefix + "dossier-model.mjs"),
        f = await import(prefix + "dossier-file.mjs"),
        d = await import(prefix + "dossier-drafts.mjs");
      const initial = m.newDossier("short");
      if (await d.loadDraft()) throw Error("Unexpected initial draft");
      const model = { ...initial, title: "Konzertdossier – Entwurf" };
      const revision = await d.saveDraft(null, model, new Map());
      const url = URL.createObjectURL(await f.encodeDossier(model));
      const a = document.createElement("a");
      a.id = "save";
      a.download = "Konzertdossier.dossier";
      a.href = url;
      a.textContent = "Datei laden";
      document.body.append(a);
      return { id: model.id, revision: revision.revision };
    }, prefix);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#save").click(),
    ]);
    assert.equal(download.suggestedFilename(), "Konzertdossier.dossier");
    const bytes = await readFile(await download.path());
    await page.close();
    const restore = await context.newPage();
    const second = await context.newPage();
    await Promise.all([
      restore.goto(origin + "/probe"),
      second.goto(origin + "/probe"),
    ]);
    const saved = await restore.evaluate(
      async ({ prefix, data }) => {
        const f = await import(prefix + "dossier-file.mjs"),
          d = await import(prefix + "dossier-drafts.mjs");
        const reopened = await f.decodeDossier(
          new Blob([new Uint8Array(data)]),
        );
        const draft = await d.loadDraft();
        if (
          draft.model.title !== "Konzertdossier – Entwurf" ||
          reopened.model.id !== draft.model.id
        )
          throw Error("Reopened document does not match draft");
        return d.saveDraft(
          draft.revision,
          { ...draft.model, title: "Neuer Stand" },
          draft.assets,
        );
      },
      { prefix, data: [...bytes] },
    );
    assert.notEqual(saved.revision, created.revision);
    const conflict = await second.evaluate(
      async ({ prefix, created }) => {
        const d = await import(prefix + "dossier-drafts.mjs");
        const current = await d.loadDraft();
        try {
          await d.saveDraft(
            created.revision,
            { ...current.model, title: "Veralteter Stand" },
            current.assets,
          );
          return false;
        } catch (e) {
          return e.name === "DraftConflict";
        }
      },
      { prefix, created },
    );
    assert.equal(conflict, true);
    assert.equal(
      await second.evaluate(async (prefix) => {
        const d = await import(prefix + "dossier-drafts.mjs");
        const current = await d.loadDraft();
        const title = current.model.title;
        await d.deleteDraft(current.revision);
        if (await d.loadDraft()) throw Error("Draft remained after deletion");
        return title;
      }, prefix),
      "Neuer Stand",
    );
    console.log(
      "PASS Browser download, reopening, draft restoration, and concurrent-write protection",
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
