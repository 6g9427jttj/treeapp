export const loadTree = () => JSON.parse(localStorage.getItem('tree') || 'null');
export const saveTree = (t) => localStorage.setItem('tree', JSON.stringify(t));

const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('treestake', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('photos'); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function run(name, mode, fn) {
  const tx = (await db()).transaction(name, mode);
  const req = fn(tx.objectStore(name));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => no(tx.error); });
}
export const put = (store, key, value) => run(store, 'readwrite', (s) => s.put(value, key));
export const get = (store, key) => run(store, 'readonly', (s) => s.get(key));
export const remove = (store, key) => run(store, 'readwrite', (s) => s.delete(key));
export const keys = (store) => run(store, 'readonly', (s) => s.getAllKeys());
