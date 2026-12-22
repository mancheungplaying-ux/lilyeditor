import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecord, fieldHashes } from '../js/sync-merge.js';

const rec = (o) => ({ id: 'c1', title: 'Chương 1', goc: '一', dich: 'Một', status: 'Đang dịch', updatedAt: 10, ...o });
const base = fieldHashes(rec());

test('mỗi máy sửa một trường: giữ cả hai, không tính là trùng', () => {
  const r = mergeRecord(rec({ dich: 'Một sửa', updatedAt: 20 }), rec({ status: 'Đã dịch', updatedAt: 30 }), base);
  assert.equal(r.merged.dich, 'Một sửa');
  assert.equal(r.merged.status, 'Đã dịch');
  assert.equal(r.merged.updatedAt, 30);
  assert.equal(r.conflict, false);
  assert.equal(r.same, false);
});

test('cả hai máy sửa cùng bản dịch: lấy bản mới hơn, trả lại bản kia', () => {
  const a = rec({ dich: 'A', updatedAt: 20 }), b = rec({ dich: 'B', updatedAt: 30 });
  const r = mergeRecord(a, b, base);
  assert.equal(r.merged.dich, 'B');
  assert.equal(r.loser, a);
  assert.equal(mergeRecord(b, a, base).merged.dich, 'B');
});

test('chưa từng đồng bộ: giống nhau thì thôi, một bên trống thì giữ bên có chữ', () => {
  assert.equal(mergeRecord(rec(), rec(), null).same, true);
  const r = mergeRecord(rec({ dich: 'Có chữ', updatedAt: 5 }), rec({ dich: '', updatedAt: 30 }), null);
  assert.equal(r.merged.dich, 'Có chữ');
  assert.equal(r.conflict, false);
});

test('xoá sạch chữ có chủ ý ở một máy vẫn được giữ', () => {
  assert.equal(mergeRecord(rec({ dich: '', updatedAt: 20 }), rec({ status: 'Đã dịch', updatedAt: 30 }), base).merged.dich, '');
});

test('trạng thái đổi ở cả hai máy: lấy bản mới, không tính là trùng', () => {
  const r = mergeRecord(rec({ status: 'Đã duyệt', updatedAt: 40 }), rec({ status: 'Đã dịch', updatedAt: 30 }), base);
  assert.equal(r.merged.status, 'Đã duyệt');
  assert.equal(r.conflict, false);
});
