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
    // An independent context represents a browser with a v1 draft.
    const migrationContext = await browser.newContext();
    const legacy = await migrationContext.newPage();
    await legacy.goto(origin + "/probe");
    await legacy.evaluate(async (prefix) => {
      const m = await import(prefix + "dossier-model.mjs");
      const f = await import(prefix + "dossier-file.mjs");
      const d = await import(prefix + "dossier-drafts.mjs");
      const { sha256 } = await import("/studio/static/mkw-zip/zip-reader.mjs");
      const ensure = (ok, message) => {
        if (!ok) throw Error(message);
      };
      async function photo(colour) {
        const canvas = document.createElement("canvas");
        canvas.width = 240;
        canvas.height = 180;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, 240, 180);
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        const hash = await sha256(new Uint8Array(await blob.arrayBuffer()));
        return {
          blob,
          meta: {
            hash,
            bytes: blob.size,
            mime: "image/png",
            width: 240,
            height: 180,
            name: colour + ".png",
          },
        };
      }
      const a = await photo("red"),
        b = await photo("blue");
      const images = new Map([[a.meta.hash, a.blob]]);
      let model = { ...m.newDossier("short"), assets: [a.meta] };
      model = m.changeBlock(model, {
        kind: "add",
        block: { type: "image", image: { asset: a.meta.hash } },
      });
      const id = model.blocks.findLast((block) => block.type === "image").id;
      model = m.changeBlock(model, { kind: "duplicate", id });
      const originalPackage = await f.encodeDossier(model, images);
      const dbName = "mkw-dossier-editor";
      const dbRequest = (version, upgrade) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open(dbName, version);
          request.onupgradeneeded = () => upgrade(request.result);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const db = await dbRequest(1, (db) => db.createObjectStore("drafts"));
      await new Promise((resolve, reject) => {
        const tx = db.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put(
          { revision: "legacy", changedAt: 1, package: originalPackage },
          "active",
        );
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
      const read = await d.loadDraft();
      ensure(
        read.revision === "legacy" && read.assets.size === 1,
        "v1 draft not recovered",
      );
      async function backing(readonly, action) {
        const db = await dbRequest(2, () => {});
        try {
          return await new Promise((resolve, reject) => {
            const tx = db.transaction(
              ["drafts", "media"],
              readonly ? "readonly" : "readwrite",
            );
            const draft = tx.objectStore("drafts"),
              media = tx.objectStore("media");
            const queries = action(draft, media);
            tx.oncomplete = () => resolve(queries.map((req) => req.result));
            tx.onabort = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      }
      // A failed first migration must keep the legacy package and leave no media.
      const nativePut = IDBObjectStore.prototype.put;
      async function failedSave(expected, candidate, media) {
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === "drafts")
            throw new DOMException("Quota test", "QuotaExceededError");
          return nativePut.apply(this, args);
        };
        let failed = false;
        try {
          await d.saveDraft(expected, candidate, media);
        } catch (error) {
          failed = error.name === "QuotaExceededError";
        } finally {
          IDBObjectStore.prototype.put = nativePut;
        }
        ensure(failed, "quota failure not propagated");
      }
      await failedSave(read.revision, read.model, read.assets);
      const [old, empty] = await backing(true, (draft, media) => [
        draft.get("active"),
        media.getAllKeys(),
      ]);
      ensure(
        old.revision === "legacy" &&
          old.package.size === originalPackage.size &&
          empty.length === 0,
        "legacy migration was not atomic",
      );
      let saved = await d.saveDraft(read.revision, read.model, read.assets);
      const [manifest, keys] = await backing(true, (draft, media) => [
        draft.get("active"),
        media.getAllKeys(),
      ]);
      ensure(
        manifest.schema === 2 && !manifest.package && keys.length === 1,
        "migration did not deduplicate media",
      );
      const nativeRead = Blob.prototype.arrayBuffer;
      let reads = 0,
        mediaPuts = 0;
      Blob.prototype.arrayBuffer = function () {
        reads++;
        return nativeRead.call(this);
      };
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "media") mediaPuts++;
        return nativePut.apply(this, args);
      };
      try {
        for (let i = 0; i < 3; i++)
          saved = await d.saveDraft(
            saved.revision,
            { ...read.model, title: "Text " + i },
            read.assets,
          );
      } finally {
        Blob.prototype.arrayBuffer = nativeRead;
        IDBObjectStore.prototype.put = nativePut;
      }
      ensure(
        reads === 0 && mediaPuts === 0,
        "text edit reprocessed original media",
      );
      const latest = await d.loadDraft();
      ensure(
        latest.model.title === "Text 2" && latest.assets.size === 1,
        "text edits not restored",
      );
      // Different Blob, identical byte length, incorrect hash must still fail.
      const changed = new Uint8Array(await a.blob.arrayBuffer());
      changed[changed.length - 1] ^= 1;
      let invalid = false;
      try {
        await d.saveDraft(
          latest.revision,
          latest.model,
          new Map([[a.meta.hash, new Blob([changed])]]),
        );
      } catch {
        invalid = true;
      }
      ensure(invalid, "different corrupted Blob reused verification");
      let replacement = { ...m.newDossier("short"), assets: [b.meta] };
      replacement = m.changeBlock(replacement, {
        kind: "add",
        block: { type: "image", image: { asset: b.meta.hash } },
      });
      await failedSave(
        latest.revision,
        replacement,
        new Map([[b.meta.hash, b.blob]]),
      );
      const [rollback, retained] = await backing(true, (draft, media) => [
        draft.get("active"),
        media.getAllKeys(),
      ]);
      ensure(
        rollback.revision === latest.revision &&
          retained.join() === a.meta.hash,
        "failed replacement removed prior image",
      );
      const replaced = await d.saveDraft(
        latest.revision,
        replacement,
        new Map([[b.meta.hash, b.blob]]),
      );
      const [newKeys] = await backing(true, (_, media) => [media.getAllKeys()]);
      ensure(newKeys.join() === b.meta.hash, "obsolete image was not removed");
      await backing(false, (_, media) => [media.delete(b.meta.hash)]);
      let missing = false;
      try {
        await d.loadDraft();
      } catch {
        missing = true;
      }
      ensure(missing, "missing stored image was not rejected");
      const repaired = await d.saveDraft(
        replaced.revision,
        replacement,
        new Map([[b.meta.hash, b.blob]]),
      );
      const restored = await d.loadDraft();
      ensure(
        restored.revision === repaired.revision &&
          restored.assets.has(b.meta.hash),
        "missing media not repaired",
      );
      await d.deleteDraft(repaired.revision);
      const [finalDraft, finalKeys] = await backing(true, (draft, media) => [
        draft.get("active"),
        media.getAllKeys(),
      ]);
      ensure(
        !finalDraft && finalKeys.length === 0,
        "deletion left media orphaned",
      );
    }, prefix);
    await migrationContext.close();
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
