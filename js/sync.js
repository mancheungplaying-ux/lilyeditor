// Đồng bộ hai chiều với Supabase. Dữ liệu trên máy luôn là bản làm việc; mất mạng vẫn soạn được, có mạng thì gửi sau.
import * as db from './db.js';
import { uid } from './store.js';
import { mergeRecord, fieldHashes } from './sync-merge.js';
import { SUPABASE_URL, SUPABASE_KEY } from './sync-config.js';

const PULL_LIMIT = 100;
const PUSH_ITEMS = 40;
const PUSH_CHARS = 1_500_000;
const PUSH_DELAY = 6000;
const PULL_EVERY = 45000;
const SESSION = 'lily.sync';

const listeners = new Set();
export const state = { configured: !!(SUPABASE_URL && SUPABASE_KEY), email: null, status: 'off', error: '', lastAt: null, waiting: 0 };
export const onSync = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (event) => { for (const fn of listeners) fn(event); };
const set = (patch) => { Object.assign(state, patch); emit({ type: 'state' }); };

/**
 * Chương đang mở trong trình soạn thảo: {id, get(), apply(record)}.
 * get() trả đối tượng đang soạn, hoặc null khi đang có chữ chưa ghi; apply() cập nhật màn hình ngay lập tức.
 */
let open = null;
export const setOpenDoc = (doc) => { open = doc; };
export const getOpenDoc = () => open;

// ---------- Phiên đăng nhập ----------
const readSession = () => { try { return JSON.parse(localStorage.getItem(SESSION)); } catch { return null; } };
const writeSession = (s) => { if (s) localStorage.setItem(SESSION, JSON.stringify(s)); else localStorage.removeItem(SESSION); };
const fail = (code, message) => Object.assign(new Error(message || code), { code });

async function request(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(SUPABASE_URL + path, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { apikey: SUPABASE_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch { throw fail('offline'); }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* không phải JSON */ }
  if (!res.ok) {
    const e = fail(data?.error_code || data?.code || `http-${res.status}`, data?.msg || data?.message || data?.error_description || `HTTP ${res.status}`);
    e.http = res.status;
    throw e;
  }
  return data;
}
const toSession = (r) => ({ access: r.access_token, refresh: r.refresh_token, exp: Date.now() + r.expires_in * 1000, userId: r.user.id, email: r.user.email });

async function accessToken() {
  const s = readSession();
  if (!s) throw fail('signed-out');
  if (s.exp - Date.now() > 60000) return s.access;
  try {
    const next = toSession(await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } }));
    writeSession(next);
    return next.access;
  } catch (err) {
    if ([400, 401, 403].includes(err.http)) { writeSession(null); throw fail('signed-out'); }
    throw err;
  }
}

export async function signIn(email, password) {
  const s = toSession(await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
  // Tài khoản mới trên máy này: gửi lên mọi thứ đang có và tải lại từ đầu.
  if ((await db.get('syncmeta', '@user'))?.value !== s.userId) {
    await db.markAll();
    await db.put('syncmeta', { key: '@user', value: s.userId });
  }
  writeSession(s);
  set({ email: s.email, status: 'idle', error: '' });
  return syncNow();
}
export async function signOut() {
  const s = readSession();
  writeSession(null);
  set({ email: null, status: 'off', error: '' });
  if (s) request('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {});
}

// ---------- Nhận ----------
/** Ghi một dòng từ máy chủ vào máy này. Trả 'busy' nếu chương đang được gõ, để làm lại sau. */
async function applyRow(row, report) {
  const key = `${row.kind}:${row.id}`;
  const isOpen = () => row.kind === 'chapters' && open?.id === row.id;
  return db.syncTx([row.kind, 'versions', 'outbox', 'syncmeta'], async (s, w) => {
    const meta = await w(s('syncmeta').get(key));
    if (meta && meta.rev >= row.rev) return 'old';
    const pending = await w(s('outbox').get(key));
    let local = await w(s(row.kind).get(row.id));
    // Từ đây tới hết là một mạch, không chờ: chữ gõ thêm không thể chen vào giữa.
    if (isOpen()) { local = open.get(); if (!local) return 'busy'; local = structuredClone(local); }
    const note = (base) => s('syncmeta').put({ key, rev: row.rev, base });

    if (row.deleted) {
      note(null);
      if (pending && !pending.deleted) return 'kept'; // máy này vừa sửa: giữ lại và gửi lên
      s('outbox').delete(key);
      if (!local) return 'old';
      s(row.kind).delete(row.id);
      if (row.kind === 'chapters') {
        s('versions').index('chapterId').getAllKeys(row.id).onsuccess = (e) => { for (const id of e.target.result) s('versions').delete(id); };
      }
      report.changed.add(key);
      return 'applied';
    }
    note(fieldHashes(row.data));
    let next = row.data;
    if (pending && !pending.deleted && local) {
      const m = mergeRecord(local, row.data, meta?.base);
      next = m.merged;
      if (m.same) s('outbox').delete(key);
      if (m.loser && row.kind === 'chapters') {
        const { title, content, outline, titleGoc, goc, dich } = m.loser;
        s('versions').put({ id: uid(), chapterId: row.id, at: Date.now(), conflict: true, snapshot: { title, content, outline, titleGoc, goc, dich } });
        report.conflicts.push(next.title);
      }
    } else s('outbox').delete(key);
    s(row.kind).put(next);
    report.changed.add(key);
    if (isOpen()) open.apply(structuredClone(next));
    return 'applied';
  });
}

async function pull(report) {
  for (;;) {
    const cursor = (await db.get('syncmeta', '@cursor'))?.value || 0;
    const rows = await request(`/rest/v1/sync_items?select=kind,id,data,deleted,rev&rev=gt.${cursor}&order=rev.asc&limit=${PULL_LIMIT}`, { token: await accessToken() });
    for (const row of rows) {
      if (await applyRow(row, report) === 'busy') return false; // đang gõ: lần sau nhận tiếp từ đúng chỗ này
      await db.put('syncmeta', { key: '@cursor', value: row.rev });
    }
    if (rows.length < PULL_LIMIT) return true;
  }
}

// ---------- Gửi ----------
async function push(report) {
  let clean = true;
  const queue = await db.all('outbox');
  while (queue.length) {
    const batch = [];
    let size = 0;
    while (queue.length && batch.length < PUSH_ITEMS && size < PUSH_CHARS) {
      const o = queue.shift();
      const i = o.key.indexOf(':');
      const kind = o.key.slice(0, i), id = o.key.slice(i + 1);
      const data = o.deleted ? null : await db.get(kind, id);
      const meta = await db.get('syncmeta', o.key);
      batch.push({ o, item: { kind, id, data: data ?? null, deleted: !data, base: meta?.rev || 0 } });
      size += data ? JSON.stringify(data).length : 50;
    }
    const res = await request('/rest/v1/rpc/sync_push', { method: 'POST', token: await accessToken(), body: { items: batch.map((b) => b.item) } });
    for (const [n, r] of res.entries()) {
      if (!r.ok) { clean = false; await applyRow(r.row, report); continue; }
      const { o, item } = batch[n];
      await db.syncTx(['outbox', 'syncmeta'], async (s, w) => {
        const cur = await w(s('outbox').get(o.key));
        s('syncmeta').put({ key: o.key, rev: r.rev, base: item.data && fieldHashes(item.data) });
        if (cur?.seq === o.seq) s('outbox').delete(o.key); // sửa thêm trong lúc gửi thì vẫn để chờ gửi
      });
    }
  }
  return clean;
}

// ---------- Điều phối ----------
let running = null, again = false, timer = null;
export function syncNow() {
  if (!state.configured || db.isMemoryOnly() || !readSession()) return Promise.resolve();
  if (running) { again = true; return running; }
  clearTimeout(timer); timer = null;
  running = (async () => {
    set({ status: 'syncing' });
    const report = { changed: new Set(), conflicts: [] };
    const job = async () => { for (let i = 0; i < 4; i++) { await pull(report); if (await push(report)) break; } };
    try {
      // Nhiều tab cùng mở: chỉ một tab đồng bộ tại một thời điểm.
      if (navigator.locks) await navigator.locks.request('lily-sync', job); else await job();
      set({ status: 'idle', error: '', lastAt: Date.now() });
    } catch (err) {
      if (err.code === 'signed-out') { set({ status: 'off', email: null, error: 'signed-out' }); emit({ type: 'signed-out' }); }
      else { set({ status: 'error', error: err.code }); if (err.code !== 'offline') console.error('Đồng bộ:', err); }
    }
    set({ waiting: (await db.all('outbox')).length });
    if (report.changed.size) { tabs?.postMessage([...report.changed]); emit({ type: 'changed', keys: report.changed, conflicts: report.conflicts }); }
  })().finally(() => { running = null; if (again) { again = false; schedule(); } });
  return running;
}
function schedule(ms = PUSH_DELAY) { if (!timer) timer = setTimeout(() => { timer = null; syncNow(); }, ms); }

const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('lily-sync');

export async function startSync() {
  await db.openDB();
  if (!state.configured || db.isMemoryOnly()) return;
  db.onLocalChange(() => { if (readSession()) schedule(); });
  if (tabs) {
    tabs.onmessage = async ({ data }) => {
      if (open && data.includes(`chapters:${open.id}`)) { const r = await db.get('chapters', open.id); if (r && open?.id === r.id && open.get()) open.apply(r); }
      emit({ type: 'changed', keys: new Set(data), conflicts: [] });
    };
  }
  window.addEventListener('online', () => syncNow());
  // Khi rời app, chờ một nhịp để trình soạn thảo kịp ghi nháp rồi mới gửi.
  document.addEventListener('visibilitychange', () => setTimeout(syncNow, document.hidden ? 150 : 0));
  window.addEventListener('storage', (e) => { if (e.key === SESSION) set({ email: readSession()?.email || null, status: readSession() ? 'idle' : 'off' }); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, PULL_EVERY);
  const s = readSession();
  if (s) { set({ email: s.email, status: 'idle' }); syncNow(); }
}

export function syncErrorText(code) {
  return {
    offline: 'Không có mạng hoặc máy chủ không phản hồi. App sẽ tự thử lại. Nếu đã lâu không dùng, dự án Supabase có thể đang tạm dừng: vào supabase.com bấm khôi phục.',
    'signed-out': 'Phiên đăng nhập đã hết. Đăng nhập lại để đồng bộ tiếp.',
    invalid_credentials: 'Sai email hoặc mật khẩu.',
    email_not_confirmed: 'Tài khoản chưa được xác nhận trong Supabase.',
    over_request_rate_limit: 'Thử quá nhiều lần. Đợi vài phút rồi thử lại.',
  }[code] || `Đồng bộ lỗi (${code}).`;
}
