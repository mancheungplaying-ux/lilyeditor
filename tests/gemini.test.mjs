import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { chunk, parseReply, remaining, assemble, doneCount } from '../js/gemini-prompt.js';
import { createBridge } from '../tools/gemini-bridge.mjs';

const FAKE = fileURLToPath(new URL('./fake-agy.mjs', import.meta.url));
const ORIGIN = 'http://localhost:8123';

test('chia phần giữ đủ và đúng thứ tự', () => {
  assert.deepEqual(chunk(['aaa', 'bbb', 'c', 'dddddddd'], 6), [['aaa', 'bbb'], ['c'], ['dddddddd']]);
});
test('đọc kết quả: đủ, thiếu, trùng, xuống dòng trong đoạn', () => {
  assert.deepEqual(parseReply('Đây:\n[[1]] Một\ntiếp\n\n[[2]] Hai', 2), ['Một tiếp', 'Hai']);
  assert.throws(() => parseReply('[[1]] Một', 2), /thiếu đoạn 2/);
  assert.throws(() => parseReply('[[1]] a\n[[1]] b', 1), /trùng/);
  assert.throws(() => parseReply('[[1]] a\n[[2]] b', 1), /thừa/);
});
test('dừng giữa chừng rồi dịch tiếp cho cùng kết quả', () => {
  const goc = 'a\nb\n* * *\nc\nd\n* * *';
  const full = assemble(remaining(goc), ['A', 'B', 'C', 'D']);
  assert.equal(full, 'A\n\nB\n\n* * *\n\nC\n\nD\n\n* * *');
  for (let k = 1; k < 4; k++) {
    const part = assemble(remaining(goc), ['A', 'B', 'C', 'D'].slice(0, k));
    assert.equal(doneCount(part), k);
    assert.equal(assemble(remaining(goc, k), ['A', 'B', 'C', 'D'].slice(k), part), full);
  }
  assert.equal(assemble(remaining(goc, 2), ['C', 'D'], 'A\n\nB\n\n* * *'), full);
});

async function withBridge(mode, fn, opt = {}) {
  process.env.FAKE_AGY = mode;
  const srv = createBridge({ agy: process.execPath, preArgs: [FAKE], ...opt });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const post = (body, o = {}) => fetch(url + '/translate', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...o.headers }, body: JSON.stringify(body), signal: o.signal });
  try { await fn(post, url, srv); } finally { srv.closeAllConnections(); srv.close(); }
}
test('cầu nối dịch và giữ thứ tự, kể cả ký tự đặc biệt', () => withBridge('ok', async (post) => {
  const r = await post({ items: ['林雪 "&|%PATH%', '第二'], notes: 'x' });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).items, ['VI:林雪 "&|%PATH%', 'VI:第二']);
}));
test('cầu nối chặn trang lạ và Host lạ', () => withBridge('ok', async (post, url, srv) => {
  assert.equal((await post({ items: ['a'] }, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(url + '/health')).status, 403);
  const status = await new Promise((r) => http.get({ port: srv.address().port, host: '127.0.0.1', path: '/health', headers: { Host: 'evil.example:1', Origin: ORIGIN } }, (x) => { x.resume(); r(x.statusCode); }));
  assert.equal(status, 403);
  assert.equal((await post({ items: [] })).status, 400);
}));
for (const [mode, status, re] of [['auth', 502, /Chưa đăng nhập/], ['quota', 502, /hết lượt/], ['missing', 502, /thiếu đoạn/], ['partial', 502, /báo lỗi/]]) {
  test(`báo lỗi rõ: ${mode}`, () => withBridge(mode, async (post) => {
    const r = await post({ items: ['a', 'b'] });
    assert.equal(r.status, status);
    assert.match((await r.json()).error, re);
  }));
}
test('chưa cài agy, và agy bị treo', async () => {
  await withBridge('ok', async (post) => assert.equal((await post({ items: ['a'] })).status, 503), { agy: 'khong-co-lenh-nay', preArgs: [] });
  await withBridge('hang', async (post) => assert.equal((await post({ items: ['a'] })).status, 504), { timeoutMs: 300 });
});
test('dừng từ trình duyệt thì tắt agy và nhận việc mới được', () => withBridge('hang', async (post) => {
  const ac = new AbortController();
  const p = post({ items: ['a'] }, { signal: ac.signal });
  setTimeout(() => ac.abort(), 200);
  await assert.rejects(p);
  await new Promise((r) => setTimeout(r, 200));
  process.env.FAKE_AGY = 'ok';
  assert.equal((await post({ items: ['a'] })).status, 200);
}));
