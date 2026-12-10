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
export function read(db,store,key) {
  return new Promise((resolve,reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export function save(db,project,{add = [],remove = []} = {}) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['project','photos'],'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error);
    const photos = tx.objectStore('photos');
    for (const [id,record] of add) photos.put(record,id);
    for (const id of remove) photos.delete(id);
    tx.objectStore('project').put(project,'active');
  });
}
