// Lớp lưu trữ IndexedDB tối giản (dữ liệu nằm trên máy, dùng được khi không có mạng).

const DB_NAME = 'lilyeditor';
const DB_VERSION = 1;
export const STORES = ['stories', 'chapters', 'versions', 'kv'];

let dbp = null;
// Dự phòng khi trình duyệt không cho dùng IndexedDB (ví dụ khung xem thử): lưu tạm trong bộ nhớ.
let mem = null;
export const isMemoryOnly = () => !!mem;
function memStore(store) { return mem[store]; }

export function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') throw new Error('no idb');
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('stories')) db.createObjectStore('stories', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('chapters')) {
        const s = db.createObjectStore('chapters', { keyPath: 'id' });
        s.createIndex('storyId', 'storyId');
      }
      if (!db.objectStoreNames.contains('versions')) {
        const s = db.createObjectStore('versions', { keyPath: 'id' });
        s.createIndex('chapterId', 'chapterId');
      }
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(() => { mem = Object.fromEntries(STORES.map((n) => [n, new Map()])); return null; });
  return dbp;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(store, mode).objectStore(store);
}

const clone = (o) => (o === undefined ? undefined : structuredClone(o));
const KEY = { kv: 'key' };
export async function get(store, id) { await openDB(); if (mem) return clone(memStore(store).get(id)); return wrap((await tx(store)).get(id)); }
export async function all(store) { await openDB(); if (mem) return [...memStore(store).values()].map(clone); return wrap((await tx(store)).getAll()); }
export async function byIndex(store, index, value) { await openDB(); if (mem) return [...memStore(store).values()].filter((o) => o[index] === value).map(clone); return wrap((await tx(store)).index(index).getAll(value)); }
export async function put(store, obj) { await openDB(); if (mem) { memStore(store).set(obj[KEY[store] || 'id'], clone(obj)); return; } return wrap((await tx(store, 'readwrite')).put(obj)); }
export async function del(store, id) { await openDB(); if (mem) { memStore(store).delete(id); return; } return wrap((await tx(store, 'readwrite')).delete(id)); }

export async function putMany(store, list) {
  const db = await openDB();
  if (mem) { for (const o of list) await put(store, o); return; }
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const s = t.objectStore(store);
    for (const o of list) s.put(o);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function clearAll() {
  const db = await openDB();
  if (mem) { for (const n of STORES) mem[n].clear(); return; }
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORES, 'readwrite');
    for (const n of STORES) t.objectStore(n).clear();
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function kvGet(key, fallback = null) {
  const r = await get('kv', key);
  return r ? r.value : fallback;
}
export async function kvSet(key, value) { return put('kv', { key, value }); }
