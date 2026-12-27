import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitChapters } from '../js/splitter.js';
import { scanNames, buildIndex, findNames, markNames, listNames, entryPatch, newNamesPatch, countNames, similarNames, cleanName } from '../js/names.js';
import { mergeRecord, fieldHashes } from '../js/sync-merge.js';

const names = (...t) => scanNames(t).map((x) => x.name);
const sample = splitChapters(readFileSync(new URL('../samples/ban-dich.txt', import.meta.url), 'utf8')).chapters.map((c) => c.body);

test('bộ mẫu: ra đúng các tên, không lẫn từ đầu câu', () => {
  const r = scanNames(sample);
  assert.deepEqual(r.map((x) => [x.name, x.count]), [['Lâm Tuyết', 17], ['Giang Nguyệt', 15], ['Giang Nguyện', 1], ['Phương Bắc', 1]]);
  assert.equal(r[0].kind, 'nguoi');
});

test('chữ hoa đầu câu: bỏ từ thường, giữ tên', () => {
  assert.deepEqual(names('Nhưng Lâm Tuyết không đáp. Khi trời tối, cô về. “Ừ.” Thế rồi thôi.'), ['Lâm Tuyết']);
  assert.deepEqual(names('Nghe vậy, cô quay sang Tuyết. Tuyết cười. Dắt Tuyết đi. Mưa rơi.'), ['Tuyết']);
  assert.deepEqual(names('Lâm Tuyết đứng dậy. Cô gọi Tuyết.'), ['Lâm Tuyết', 'Tuyết']);
  assert.deepEqual(names('KHÔNG! Cô hét lên. — Đi thôi! Xem Chương 5.'), []);
});

test('tên nước ngoài, dấu nối, địa danh, dấu phẩy ngăn hai tên', () => {
  const r = scanNames(['Cô gặp Mary-Jane, Alice Smith và O’Brien ở thành phố Vân Hải. Họ đến Bắc Kinh.']);
  assert.deepEqual(new Set(r.map((x) => x.name)), new Set(['Mary-Jane', 'Alice Smith', 'O’Brien', 'Vân Hải', 'Bắc Kinh']));
  for (const n of ['Vân Hải', 'Bắc Kinh']) assert.equal(r.find((x) => x.name === n).kind, 'noi');
});

test('tìm tên: đúng ranh giới từ, tên dài trước, cả tên gọi khác và chữ tách dấu', () => {
  const idx = buildIndex([{ name: 'Tuyết', kind: 'khac' }, { name: 'Lâm Tuyết', kind: 'nguoi', aliases: 'Tiểu Tuyết, A Tuyết' }]);
  const text = 'Lâm Tuyết, Tuyết, Tuyếtt, tuyết, Tiểu Tuyết.';
  assert.deepEqual(findNames(text, idx).map((f) => [text.slice(f.start, f.end), f.entry.name]), [['Lâm Tuyết', 'Lâm Tuyết'], ['Tuyết', 'Tuyết'], ['Tiểu Tuyết', 'Lâm Tuyết']]);
  const nfd = 'Gặp Lâm Tuyết.'.normalize('NFD');
  assert.equal(findNames(nfd, idx).length, 1);
  assert.equal(markNames('<b> Tuyết & co', idx), '&lt;b&gt; <mark class="nm-khac">Tuyết</mark> &amp; co');
});

test('tên gốc chữ Hán', () => {
  const t = '林雪站在江月旁边';
  assert.deepEqual(findNames(t, buildIndex([{ name: 'Lâm Tuyết', goc: '林雪' }, { name: 'Giang Nguyệt', goc: '江月' }], 'goc')).map((f) => [f.start, f.end]), [[0, 2], [4, 6]]);
});

test('sổ: quét lại không thêm trùng, không đưa lại tên đã bỏ', () => {
  const story = { id: 's', title: 'T', ...entryPatch({ name: 'Lâm Tuyết', kind: 'nguoi', aliases: 'Tiểu Tuyết', note: 'nữ chính' }), ...entryPatch({ name: 'Ký Túc', hidden: true }) };
  const patch = newNamesPatch(story, ['Lâm Tuyết', 'Tiểu Tuyết', 'Ký Túc', 'Giang Nguyệt'].map((name) => ({ name, kind: 'nguoi' })));
  assert.deepEqual(Object.keys(patch), ['nb:Giang Nguyệt']);
  assert.deepEqual(listNames({ ...story, ...patch }).map((e) => e.name), ['Lâm Tuyết', 'Giang Nguyệt']);
  const renamed = { ...story, ...entryPatch({ name: 'Lâm Tuyền', kind: 'nguoi' }, 'Lâm Tuyết') };
  assert.deepEqual(listNames(renamed).map((e) => e.name), ['Lâm Tuyền']);
  assert.equal(cleanName(' “Lâm  Tuyết”, '), 'Lâm Tuyết');
});

test('hai máy cùng sửa sổ: gộp theo từng mục', () => {
  const s = { id: 's', updatedAt: 1, ...entryPatch({ name: 'A Lan' }) }, base = fieldHashes(s);
  const m = mergeRecord({ ...s, updatedAt: 2, ...entryPatch({ name: 'B Lan' }) }, { ...s, updatedAt: 3, ...entryPatch({ name: 'A Lan', note: 'x' }) }, base).merged;
  assert.deepEqual(listNames(m).map((e) => [e.name, e.note]).sort(), [['A Lan', 'x'], ['B Lan', '']]);
});

test('đếm theo chương và báo tên gần giống', () => {
  const entries = ['Lâm Tuyết', 'Giang Nguyệt', 'Giang Nguyện'].map((name) => ({ name }));
  const n = countNames(entries, sample, (x) => x);
  assert.equal(n.get('Giang Nguyện').total, 1);
  assert.ok(n.get('Lâm Tuyết').chapters.length >= 9);
  assert.deepEqual([...similarNames(new Map([...n].map(([k, v]) => [k, v.total])))], [['Giang Nguyện', 'Giang Nguyệt']]);
});
