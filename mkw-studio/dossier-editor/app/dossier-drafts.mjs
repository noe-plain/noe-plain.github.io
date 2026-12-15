import { decodeDossier, encodeDossier } from "./dossier-file.mjs";
const dbName = "mkw-dossier-editor";
const storeName = "drafts";
const defaultSlot = "active";

export class DraftConflict extends Error {
  constructor() {
    super(
      "Ein anderer Tab hat diesen Entwurf geändert. Speichere deine Version als Datei.",
    );
    this.name = "DraftConflict";
  }
}

function openDB() {
  if (!globalThis.indexedDB)
    return Promise.reject(Error("Browser-Speicher ist nicht verfügbar."));
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(Error("Schliesse andere Dossier-Tabs, um den Entwurf zu öffnen."));
    };
    req.onupgradeneeded = () => req.result.createObjectStore(storeName);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      if (blocked) {
        req.result.close();
        return;
      }
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}
async function transaction(mode, operation) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let value, cause;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(
          cause ??
            tx.error ??
            Error("Entwurf konnte nicht gespeichert werden."),
        );
      const result = (v) => {
        value = v;
      };
      const fail = (e) => {
        cause = e;
        tx.abort();
      };
      try {
        operation(tx.objectStore(storeName), result, fail);
      } catch (e) {
        fail(e);
      }
    });
  } finally {
    db.close();
  }
}
function rewrite(expected, operation) {
  if (expected !== null && typeof expected !== "string")
    return Promise.reject(Error("Entwurf zuerst öffnen."));
  return transaction("readwrite", (store, result, fail) => {
    const req = store.get(defaultSlot);
    req.onsuccess = () => {
      if ((req.result?.revision ?? null) !== expected) {
        fail(new DraftConflict());
        return;
      }
      try {
        operation(store, result);
      } catch (e) {
        fail(e);
      }
    };
  });
}
export async function loadDraft() {
  const record = await transaction("readonly", (store, result) => {
    const req = store.get(defaultSlot);
    req.onsuccess = () => result(req.result ?? null);
  });
  if (!record) return null;
  const { model, assets } = await decodeDossier(record.package);
  return {
    model,
    assets,
    revision: record.revision,
    changedAt: record.changedAt,
  };
}
export async function saveDraft(expected, model, assets) {
  const file = await encodeDossier(model, assets);
  const revision = crypto.randomUUID(),
    changedAt = Date.now();
  return rewrite(expected, (store, result) => {
    store.put({ revision, changedAt, package: file }, defaultSlot);
    result({ revision, changedAt });
  });
}
export function deleteDraft(expected) {
  return rewrite(expected, (store) => {
    store.delete(defaultSlot);
  });
}
