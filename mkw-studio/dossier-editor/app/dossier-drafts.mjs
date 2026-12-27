import {
  checkedAsset,
  decodeDossier,
  prepareDossierMetadata,
} from "./dossier-file.mjs";
import { readDossier } from "./dossier-model.mjs";
const dbName = "mkw-dossier-editor";
const storeName = "drafts";
const mediaStore = "media";
const schema = 2;
const checkedBlobs = new WeakMap();

// Blob bytes are immutable. Only identical Blob objects with identical
// declared content metadata may reuse an earlier verification.
function assetKey(meta) {
  return JSON.stringify([
    meta.hash,
    meta.bytes,
    meta.mime,
    meta.width,
    meta.height,
  ]);
}
async function verifyMedia(model, assets) {
  const { data } = prepareDossierMetadata(model, assets);
  const checked = new Map();
  for (const meta of data.assets) {
    const input = assets.get(meta.hash),
      key = assetKey(meta);
    let saved = checkedBlobs.get(input);
    if (saved?.key !== key) {
      const { blob } = await checkedAsset(input, meta);
      saved = { key, blob };
      checkedBlobs.set(input, saved);
      checkedBlobs.set(blob, saved);
    }
    checked.set(meta.hash, saved.blob);
  }
  return { model: data, assets: checked };
}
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
    const req = indexedDB.open(dbName, schema);
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(Error("Schliesse andere Dossier-Tabs, um den Entwurf zu öffnen."));
    };
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(storeName))
        req.result.createObjectStore(storeName);
      if (!req.result.objectStoreNames.contains(mediaStore))
        req.result.createObjectStore(mediaStore);
    };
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
      const tx = db.transaction([storeName, mediaStore], mode);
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
        operation(
          tx.objectStore(storeName),
          tx.objectStore(mediaStore),
          result,
          fail,
        );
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
  return transaction("readwrite", (store, media, result, fail) => {
    const req = store.get(defaultSlot);
    req.onsuccess = () => {
      if ((req.result?.revision ?? null) !== expected) {
        fail(new DraftConflict());
        return;
      }
      try {
        operation(store, media, req.result, result, fail);
      } catch (e) {
        fail(e);
      }
    };
  });
}
export async function loadDraft() {
  const snapshot = await transaction(
    "readonly",
    (store, media, result, fail) => {
      const req = store.get(defaultSlot);
      req.onsuccess = () => {
        const record = req.result;
        if (!record || record.schema !== schema) {
          result(record ? { record } : null);
          return;
        }
        try {
          const model = readDossier(record.model);
          const assets = new Map();
          // Read the manifest and every referenced Blob in the same snapshot.
          for (const { hash } of model.assets) {
            const item = media.get(hash);
            item.onsuccess = () => assets.set(hash, item.result);
          }
          result({ record, model, assets });
        } catch (error) {
          fail(error);
        }
      };
    },
  );
  if (!snapshot) return null;
  const { record } = snapshot;
  // A v1 package remains readable and intact until the first successful v2 save.
  const { model, assets } = snapshot.model
    ? await verifyMedia(snapshot.model, snapshot.assets)
    : await decodeDossier(record.package);
  return {
    model,
    assets,
    revision: record.revision,
    changedAt: record.changedAt,
  };
}

export async function saveDraft(expected, model, assets) {
  const checked = await verifyMedia(model, assets);
  const revision = crypto.randomUUID(),
    changedAt = Date.now();
  return rewrite(expected, (store, media, previous, result, fail) => {
    const oldRefs = new Set(
      previous?.schema === schema
        ? previous.model.assets.map(({ hash }) => hash)
        : [],
    );
    const newRefs = checked.assets;
    // One active draft: remove obsolete media atomically with its manifest.
    if (previous?.schema !== schema) media.clear();
    else for (const hash of oldRefs) if (!newRefs.has(hash)) media.delete(hash);
    for (const [hash, blob] of newRefs) {
      if (!oldRefs.has(hash)) {
        media.put(blob, hash);
        continue;
      }
      // Retain the existing asset; repair a missing record from verified bytes.
      const key = media.getKey(hash);
      key.onsuccess = () => {
        try {
          if (key.result === undefined) media.put(blob, hash);
        } catch (error) {
          fail(error);
        }
      };
    }
    store.put(
      { schema, revision, changedAt, model: checked.model },
      defaultSlot,
    );
    result({ revision, changedAt });
  });
}
export function deleteDraft(expected) {
  return rewrite(expected, (store, media) => {
    store.delete(defaultSlot);
    media.clear();
  });
}
