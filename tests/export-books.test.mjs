import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDocxBytes, buildEpubBytes } from '../js/export-books.js';

const story = {
  id: 'st-1',
  type: 'dich',
  title: 'Trăng trên sông',
  originalAuthor: 'Tác giả A',
  translator: 'LilyTeam',
};
const chapters = [
  { number: 1, title: 'Chương 1: Gặp gỡ', dich: 'Đoạn một.\n\nĐoạn hai có dấu & < >.' },
];

test('buildDocxBytes tạo tệp ZIP/DOCX hợp lệ có chữ ký PK', () => {
  const bytes = buildDocxBytes(story, chapters);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /word\/document\.xml/);
  assert.match(text, /Trăng trên sông/);
  assert.match(text, /Đoạn hai có dấu &amp; &lt; &gt;\./);
});

test('buildEpubBytes tạo tệp EPUB 3 hợp lệ có mimetype và content.opf', () => {
  const bytes = buildEpubBytes(story, chapters);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /application\/epub\+zip/);
  assert.match(text, /OEBPS\/content\.opf/);
  assert.match(text, /Chương 1: Gặp gỡ/);
});
