const DB_NAME = 'noe-diashow';
let connection;
let channel;
const listeners = new Set();
export class RevisionConflict extends Error {
  constructor(current) { super('Ein anderer Tab hat einen neueren Stand gespeichert.'); this.name = 'RevisionConflict'; this.current = current; }
}
function database() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records');
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); connection = null; }; resolve(db); };
    request.onerror = () => { connection = null; reject(request.error); };
  });
  return connection;
}
export async function readRecord(key) {
  const db = await database();
  return new Promise((resolve, reject) => { const request = db.transaction('records').objectStore('records').get(key); request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error); });
}
export async function writeRecord(key, data, revision = 0) {
  const db = await database();
  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite'), store = tx.objectStore('records'); let next, conflict;
    const request = store.get(key);
    request.onsuccess = () => {
      const current = request.result || null;
      if ((current?.revision || 0) !== revision) { conflict = new RevisionConflict(current); tx.abort(); return; }
      next = { revision: revision + 1, data, updatedAt: Date.now() }; store.put(next, key);
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = tx.onerror = () => reject(conflict || tx.error || new Error('Speichern fehlgeschlagen.'));
  });
  try { channel?.postMessage(key); localStorage.setItem('noe.diashow.changed', `${key}:${result.revision}:${Date.now()}`); } catch {}
  return result;
}
export function subscribeRecords(callback) {
  if (!listeners.size) {
    try { channel ||= new BroadcastChannel('noe.diashow.changes'); channel.onmessage = event => listeners.forEach(fn => fn(event.data)); } catch {}
  }
  listeners.add(callback);
  return () => listeners.delete(callback);
}
if (typeof window !== 'undefined') window.addEventListener('storage', event => { if (event.key === 'noe.diashow.changed' && event.newValue) { const key = event.newValue.split(':')[0]; listeners.forEach(fn => fn(key)); } });
