// Lớp lưu trữ IndexedDB tối giản (dữ liệu nằm trên máy, dùng được khi không có mạng).

const DB_NAME = 'lilyeditor';
const DB_VERSION = 2;
export const STORES = ['stories', 'chapters', 'versions', 'kv'];
// Kho được đồng bộ. Mỗi lần ghi, mục đó được đánh dấu "chờ gửi" (outbox) trong cùng giao dịch.
export const SYNCED = ['stories', 'chapters'];
let localChange = () => {};
export const onLocalChange = (fn) => { localChange = fn; };
let seq = 0;
const mark = (store, id, deleted = false) => ({ key: `${store}:${id}`, deleted, seq: `${Date.now()}-${++seq}-${Math.random().toString(36).slice(2, 7)}` });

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
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('syncmeta')) db.createObjectStore('syncmeta', { keyPath: 'key' });
    };
    req.onblocked = () => { document.getElementById('app').textContent = 'LilyEditor vừa được cập nhật. Đóng các tab LilyEditor khác để mở bản mới.'; };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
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
export async function put(store, obj) { await openDB(); if (mem) { memStore(store).set(obj[KEY[store] || 'id'], clone(obj)); return; } return write(store, [obj]); }
export async function del(store, id) { await openDB(); if (mem) { memStore(store).delete(id); return; } return write(store, [], [id]); }

async function write(store, puts, dels = []) {
  const db = await openDB();
  const synced = SYNCED.includes(store);
  await new Promise((resolve, reject) => {
    const t = db.transaction(synced ? [store, 'outbox'] : store, 'readwrite');
    const s = t.objectStore(store), o = synced && t.objectStore('outbox');
    for (const x of puts) { s.put(x); o && o.put(mark(store, x.id)); }
    for (const id of dels) { s.delete(id); o && o.put(mark(store, id, true)); }
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  });
  if (synced) localChange();
}

export async function putMany(store, list) {
  await openDB();
  if (mem) { for (const o of list) await put(store, o); return; }
  return write(store, list);
}

export async function clearAll() {
  const db = await openDB();
  if (mem) { for (const n of STORES) mem[n].clear(); return; }
  return new Promise((resolve, reject) => {
    const t = db.transaction([...STORES, 'outbox'], 'readwrite');
    // Các mục bị xoá cũng phải được báo cho máy chủ, nếu không chúng vẫn còn ở máy kia.
    for (const n of SYNCED) {
      t.objectStore(n).getAllKeys().onsuccess = (e) => { for (const id of e.target.result) t.objectStore('outbox').put(mark(n, id, true)); };
    }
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

/**
 * Giao dịch dành cho phần đồng bộ, KHÔNG đánh dấu "chờ gửi".
 * fn(kho, get) phải gọi các lệnh IndexedDB ngay, không chờ việc khác ở giữa.
 */
export async function syncTx(stores, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, 'readwrite');
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = t.onabort = () => reject(t.error);
    Promise.resolve(fn((n) => t.objectStore(n), wrap)).then((r) => { result = r; }, (err) => { reject(err); try { t.abort(); } catch { /* đã xong */ } });
  });
}
/** Đánh dấu toàn bộ dữ liệu trên máy là chờ gửi (lần đăng nhập đầu tiên). */
export const markAll = () => syncTx([...SYNCED, 'outbox', 'syncmeta'], async (s, w) => {
  s('syncmeta').clear();
  for (const n of SYNCED) for (const id of await w(s(n).getAllKeys())) s('outbox').put(mark(n, id));
});
