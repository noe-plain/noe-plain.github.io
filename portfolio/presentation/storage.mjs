export function openStorage() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('noe-presentation-v1',1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('project');
      request.result.createObjectStore('photos');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Speicher blockiert.'));
  });
}
export class DraftConflict extends Error {}

export function readDraft(db, normalize, photoIds) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['project','photos'],'readonly');
    const photos = new Map();
    let project, revision, failure;
    tx.oncomplete = () => resolve({project,revision,photos});
    tx.onabort = () => reject(failure ?? tx.error);
    const request = tx.objectStore('project').get('active');
    request.onsuccess = () => {
      try {
        project = normalize(request.result);
        revision = request.result?.storageRevision ?? null;
        const store = tx.objectStore('photos');
        for (const id of photoIds(project)) {
          const photo = store.get(id);
          photo.onsuccess = () => {
            if (photo.result?.blob instanceof Blob) photos.set(id,photo.result);
          };
        }
      } catch (error) { failure = error; tx.abort(); }
    };
  });
}

export function save(db,project,{revision,add = [],remove = []}) {
  return new Promise((resolve,reject) => {
    const nextRevision = crypto.randomUUID();
    const tx = db.transaction(['project','photos'],'readwrite');
    const projects = tx.objectStore('project');
    let failure;
    tx.oncomplete = () => resolve(nextRevision);
    tx.onabort = () => reject(failure ?? tx.error);
    const request = projects.get('active');
    request.onsuccess = () => {
      if ((request.result?.storageRevision ?? null) !== revision) {
        failure = new DraftConflict();
        tx.abort();
        return;
      }
      try {
        const photos = tx.objectStore('photos');
        for (const [id,record] of add) photos.put(record,id);
        for (const id of remove) photos.delete(id);
        projects.put({...project,storageRevision:nextRevision},'active');
      } catch (error) { failure = error; tx.abort(); }
    };
  });
}
