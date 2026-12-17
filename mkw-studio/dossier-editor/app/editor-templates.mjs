// The template store is deliberately independent of the current autosaved draft.
// getAllKeys avoids decoding images until the user actually opens a template.
function store(mode, action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("mkw-dossier-templates", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("files", mode);
      tx.onabort = () => reject(tx.error);
      try {
        const operation = action(tx.objectStore("files"));
        tx.oncomplete = () => resolve(operation.result);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export function bindTemplates({ status, snapshot, current, canArrange, open }) {
  const get = id => document.getElementById(id);
  const dialog = get("template-dialog"), input = get("template-name"), list = get("template-list");
  const failure = () => status("Vorlage konnte lokal nicht gespeichert oder geöffnet werden. Dein Entwurf bleibt erhalten. Prüfe den Browserspeicher.", true);
  let saving = false;
  async function refresh() {
    const names = await store("readonly", files => files.getAllKeys());
    list.replaceChildren();
    get("templates").hidden = !names.length;
    for (const name of names) {
      const row = document.createElement("div"), start = document.createElement("button"), remove = document.createElement("button");
      start.textContent = name;
      start.setAttribute("aria-label", "Mit Vorlage «" + name + "» beginnen");
      remove.textContent = "Löschen";
      remove.setAttribute("aria-label", "Vorlage «" + name + "» löschen");
      start.onclick = async () => {
        try { await open(await store("readonly", files => files.get(name))); }
        catch { failure(); }
      };
      remove.onclick = async () => {
        if (!confirm("Vorlage «" + name + "» aus diesem Browser löschen?")) return;
        try {
          await store("readwrite", files => files.delete(name));
          await refresh();
          (list.querySelector("button") ?? get("start-open")).focus();
        } catch { failure(); }
      };
      row.append(start, remove);
      list.append(row);
    }
  }
  get("template-save").onclick = () => {
    if (!canArrange() || saving) return;
    input.value = current().title.slice(0, 100);
    input.setCustomValidity("");
    dialog.returnValue = "";
    dialog.showModal();
    input.select();
  };
  input.oninput = () => input.setCustomValidity("");
  dialog.querySelector("form").onsubmit = event => {
    if (event.submitter?.value !== "cancel" && !input.value.trim()) {
      event.preventDefault();
      input.setCustomValidity("Gib der Vorlage einen Namen.");
      input.reportValidity();
    }
  };
  dialog.onclose = async () => {
    if (dialog.returnValue !== "save" || !canArrange()) return;
    saving = true;
    const name = input.value.trim();
    try {
      const file = await snapshot();
      const exists = await store("readonly", files => files.getKey(name));
      if (exists && !confirm("Vorlage «" + name + "» ersetzen?")) return;
      await store("readwrite", files => exists ? files.put(file, name) : files.add(file, name));
      await refresh();
      status("Vorlage «" + name + "» lokal gespeichert.");
    } catch { failure(); }
    finally { saving = false; }
  };
  refresh().catch(() => status("Lokale Vorlagen sind in diesem Browser nicht verfügbar.", true));
}
