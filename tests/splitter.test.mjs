import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitChapters, parseHeading, headingAbove, chineseToNumber, tidyLines, paragraphs } from '../js/splitter.js';

const SAMPLES = process.env.SAMPLES || '/mnt/project-files/LilyEditor/samples';

test('mau-tach-chuong.txt: đủ các trường hợp mục 9', () => {
  const r = splitChapters(readFileSync(`${SAMPLES}/mau-tach-chuong.txt`, 'utf8'));
  assert.equal(r.meta.title, 'Mẫu thử tách chương');
  assert.equal(r.meta.author, 'Tác Giả Giả');
  assert.equal(r.meta.translator, 'LilyTeam');
  const nums = r.chapters.map((c) => c.number);
  assert.deepEqual(nums, [1, 2, 3, 5, 6, 6, 7, 8.5, 9, 10]);
  assert.equal(r.chapters[1].title, 'Chương 2: Cơn mưa');
  assert.match(r.chapters[1].body, /Chương trình học/);
  assert.match(r.chapters[1].body, /Chương này chỉ là một câu/);
  assert.match(r.chapters[3].body, /Chương 4 bị bỏ qua/);
  assert.equal(r.chapters[2].title, 'Chương 3');
  assert.ok(!/ $/m.test(r.chapters[2].body), 'không còn khoảng trắng cuối dòng');
  assert.equal(r.chapters[6].title, 'Chương 7: Số La Mã');
  assert.ok(r.chapters[0].hasNote);
  assert.match(r.chapters[0].body, /\* \* \*/);
  assert.ok(!/\n\n\n/.test(r.chapters[9].body), 'gộp dòng trống');
  const codes = r.warnings.map((w) => w.code);
  assert.ok(codes.includes('jump'));
  assert.ok(codes.includes('dup'));
  assert.ok(codes.includes('cjk-title'));
  assert.ok(!r.warnings.some((w) => w.code === 'jump' && w.index === 8), '8.5 → 9 không phải nhảy số');
});

test('bản gốc tiếng Trung: 10 chương 第N章', () => {
  const r = splitChapters(readFileSync(`${SAMPLES}/truyen-mau-trang-tren-song/ban-goc.txt`, 'utf8'));
  assert.equal(r.chapters.length, 10);
  assert.deepEqual(r.chapters.map((c) => c.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(r.warnings.filter((w) => w.level === 'warn').length, 0);
  assert.equal(r.meta.title, '江上月');
});

test('bản dịch: 10 chương', () => {
  const r = splitChapters(readFileSync(`${SAMPLES}/truyen-mau-trang-tren-song/ban-dich.txt`, 'utf8'));
  assert.equal(r.chapters.length, 10);
  assert.equal(r.meta.originalAuthor, '[Tác giả giả]');
});

test('không tách nhầm', () => {
  for (const l of ['Chương trình học', 'Chương này rất dài', 'Chương 4 bị bỏ qua, số nhảy từ 3 sang 5.', 'Hôm nay học chương 3.', 'Chương 12 kể về một ngày mưa, rất buồn.'])
    assert.equal(parseHeading(l), null, l);
  for (const l of ['Chương 12 Trở Về', 'CHƯƠNG 2 - Cơn mưa', 'Chapter 6: X', '第一百二十三章 回家', 'Chương VII: Y', 'Phiên ngoại 1: Z', 'Chương 8.5'])
    assert.ok(parseHeading(l), l);
  assert.equal(chineseToNumber('一百二十三'), 123);
  assert.equal(chineseToNumber('十五'), 15);
});

import { detectLanguage } from '../js/splitter.js';
test('nhận diện ngôn ngữ', () => {
  assert.equal(detectLanguage(readFileSync(`${SAMPLES}/truyen-mau-trang-tren-song/ban-dich.txt`, 'utf8')), 'vi');
  assert.equal(detectLanguage(readFileSync(`${SAMPLES}/truyen-mau-trang-tren-song/ban-goc.txt`, 'utf8')), 'cjk');
  assert.equal(detectLanguage(readFileSync(`${SAMPLES}/mau-tach-chuong.txt`, 'utf8')), 'vi');
  assert.equal(detectLanguage('Chapter 1\nShe stood at the gate, holding her bag tightly. Nobody was there.'), 'other');
});

test('bỏ dòng trống, không đổi số đoạn', () => {
  const t = 'A\nB\r\n\n\n  \n* * *\n\nC\n';
  assert.equal(tidyLines(t), 'A\nB\n* * *\nC');
  assert.deepEqual(paragraphs(tidyLines(t)), paragraphs(t));
  assert.equal(tidyLines(undefined), '');
});

test('gõ tiêu đề rồi Enter: nhận dòng ngay trên con trỏ', () => {
  const t = 'Đoạn cuối.\nchương 12: Trở về\nĐoạn mới.';
  const pos = t.indexOf('Đoạn mới');
  const r = headingAbove(t, pos);
  assert.equal(r.heading.number, 12);
  assert.equal(r.before, 'Đoạn cuối.');
  assert.equal(r.rest, 'Đoạn mới.');
  assert.equal(headingAbove('Chương 3\n', 9).before, '');
  assert.equal(headingAbove(t, pos + 3), null, 'con trỏ ở giữa dòng');
  assert.equal(headingAbove('\nChương 3', 1), null, 'Enter ở trước tiêu đề');
  assert.equal(headingAbove('Chương trình hôm nay\n', 21), null);
  assert.equal(headingAbove('Anh đọc chương 5\n', 17), null);
});
