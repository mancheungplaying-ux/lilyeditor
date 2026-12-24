import test from 'node:test';
import assert from 'node:assert/strict';
import { needsTranslation, runBatch } from '../js/gemini-batch.js';

/** Kho chương giả: c1..cN có bản gốc, chưa có bản dịch. */
function setup(n, more = {}) {
  const db = new Map(Array.from({ length: n }, (_, i) => [`c${i + 1}`, { id: `c${i + 1}`, goc: `gốc ${i + 1}`, dich: '' }]));
  let rests = 0;
  const o = {
    ids: [...db.keys()],
    load: async (id) => db.get(id),
    translate: async (c) => ({ text: `dịch ${c.id}` }),
    save: async (id, text) => { db.get(id).dich = text; return true; },
    rest: async () => { rests++; },
    ...more,
  };
  return { db, o, rests: () => rests };
}

test('chỉ nhận chương có bản gốc và chưa có bản dịch', () => {
  assert.equal(needsTranslation({ goc: 'a', dich: ' ' }), true);
  assert.equal(needsTranslation({ goc: 'a', dich: 'b' }), false);
  assert.equal(needsTranslation({ goc: '', dich: '' }), false);
  assert.equal(needsTranslation({ goc: 'a', dich: '', trashedAt: 1 }), false);
  assert.equal(needsTranslation(undefined), false);
});

test('dịch lần lượt, lưu đủ, chỉ nghỉ giữa các chương', async () => {
  const { db, o, rests } = setup(3);
  const r = await runBatch(o);
  assert.deepEqual([r.done, r.left, r.error], [['c1', 'c2', 'c3'], [], undefined]);
  assert.deepEqual([...db.values()].map((c) => c.dich), ['dịch c1', 'dịch c2', 'dịch c3']);
  assert.equal(rests(), 2);
});

test('gặp lỗi thì dừng, giữ chương đã xong, dịch tiếp được từ chương lỗi', async () => {
  let broken = true;
  const { db, o } = setup(3, { translate: async (c) => {
    if (c.id === 'c2' && broken) throw Object.assign(new Error(), { code: 'short' });
    return { text: 'ok' };
  } });
  const r = await runBatch(o);
  assert.deepEqual([r.done, r.left, r.error.code, r.current.id], [['c1'], ['c2', 'c3'], 'short', 'c2']);
  assert.equal(db.get('c3').dich, '');
  broken = false;
  assert.deepEqual((await runBatch({ ...o, ids: r.left })).done, ['c2', 'c3']);
});

test('bỏ qua chương vừa được dịch bằng cách khác, không ghi đè', async () => {
  const { db, o } = setup(3, { save: async (id) => id !== 'c3' });
  db.get('c2').dich = 'tự dịch';
  const r = await runBatch(o);
  assert.deepEqual([r.done, r.skipped], [['c1'], ['c2', 'c3']]);
  assert.equal(db.get('c2').dich, 'tự dịch');
});

test('bấm Dừng lúc nghỉ thì không gửi chương sau', async () => {
  const ctl = new AbortController();
  const { o } = setup(3, { signal: ctl.signal, rest: async () => ctl.abort() });
  const r = await runBatch(o);
  assert.deepEqual([r.done, r.left, r.error.code], [['c1'], ['c2', 'c3'], 'stopped']);
});

test('không chọn được kỹ năng thì dừng hỏi sau chương đầu, đồng ý rồi thì chạy hết', async () => {
  const { o } = setup(3, { translate: async () => ({ text: 'ok', noSkill: true }) });
  const r = await runBatch(o);
  assert.deepEqual([r.done, r.left, r.error.code], [['c1'], ['c2', 'c3'], 'no-skill']);
  assert.deepEqual((await runBatch({ ...o, ids: r.left, allowNoSkill: true })).done, ['c2', 'c3']);
});
