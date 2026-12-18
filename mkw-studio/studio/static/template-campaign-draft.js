"use strict";
// A local FD draft is not a project. Large File/Blob values are stored once
// per photo; text and crop updates only write the small manifest.
const MKWTemplateCampaignDraft = (() => {
  let connection;
  // Optional cache entries are separate from originals and compatible with
  // earlier drafts/clients. A missing preview always falls back to the file.
  const previewKey = (id) => "preview:" + id;
  const isPreview = (value) =>
    value instanceof Blob && value.size > 0 && value.size <= 512 * 1024;
  function open() {
    return (connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("mkw-studio-fd-draft", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("draft");
        request.result.createObjectStore("photos");
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        connection = null;
        reject(request.error);
      };
    }));
  }
  async function transaction(mode, perform) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["draft", "photos"], mode),
        draft = tx.objectStore("draft"),
        photos = tx.objectStore("photos");
      let value, error;
      const fail = (reason) => {
        error = reason;
        tx.abort();
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(error || tx.error || Error("Speicherung unterbrochen."));
      const request = draft.get("current");
      request.onsuccess = () => {
        try {
          perform(
            request.result,
            draft,
            photos,
            (data) => (value = data),
            fail,
          );
        } catch (reason) {
          fail(reason);
        }
      };
    });
  }
  function load() {
    return transaction("readonly", (current, _, store, result, fail) => {
      if (!current) return result(null);
      if (current.schema !== 1 || !Array.isArray(current.photos))
        return fail(Error("Der Entwurf kann nicht gelesen werden."));
      const photos = [];
      result({ ...current, photos });
      current.photos.forEach((entry, index) => {
        const photo = { ...entry };
        photos[index] = photo;
        const r = store.get(entry.id);
        r.onsuccess = () => {
          try {
            if (!(r.result instanceof Blob))
              throw Error("Ein Bild des Entwurfs fehlt.");
            photo.file = new File([r.result], entry.name, {
              type: entry.type,
              lastModified: entry.lastModified,
            });
          } catch (reason) {
            fail(reason);
          }
        };
        const cached = store.get(previewKey(entry.id));
        cached.onsuccess = () => {
          if (isPreview(cached.result)) photo.preview = cached.result;
        };
      });
    });
  }
  async function save(expected, snapshot) {
    try {
      return await saveDraft(expected, snapshot, true);
    } catch (error) {
      if (
        error?.name !== "QuotaExceededError" ||
        !snapshot?.photos.some(({ preview }) => isPreview(preview))
      )
        throw error;
      return saveDraft(expected, snapshot, false);
    }
  }
  function saveDraft(expected, snapshot, cachePreviews) {
    return transaction("readwrite", (current, draft, store, result, fail) => {
      if ((current?.revision ?? null) !== expected)
        return fail(
          Error(
            "Der Entwurf wurde in einem anderen Tab geändert. Öffne die Vorlage erneut.",
          ),
        );
      if (!snapshot) {
        draft.delete("current");
        store.clear();
        return result(null);
      }
      const previous = new Set(current?.photos.map(({ id }) => id)),
        revision = crypto.randomUUID(),
        photos = snapshot.photos.map(({ file, preview, ...entry }) => {
          if (!previous.delete(entry.id)) {
            store.put(file, entry.id);
            if (cachePreviews && isPreview(preview))
              store.put(preview, previewKey(entry.id));
          }
          return {
            ...entry,
            name: file.name,
            type: file.type,
            lastModified: file.lastModified,
          };
        });
      previous.forEach((id) => {
        store.delete(id);
        store.delete(previewKey(id));
      });
      draft.put(
        {
          schema: 1,
          revision,
          fields: snapshot.fields,
          active: snapshot.active,
          photos,
        },
        "current",
      );
      result(revision);
    });
  }
  return Object.freeze({ load, save });
})();
