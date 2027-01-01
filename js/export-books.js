// Xuất tệp .docx (Word) và .epub (Sách điện tử) 100% offline, không cần thư viện ngoài.
import { paragraphs } from './splitter.js';

// ---------- Pure-JS ZIP (STORE + CRC32) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();

export function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = enc.encode(name);
    const bodyBytes = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data);
    const crc = crc32(bodyBytes);
    const size = bodyBytes.length;

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);      // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, bodyBytes);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

const xmlEsc = (s) => String(s || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

export function buildDocxBytes(story, chapters) {
  const isDich = story.type === 'dich';
  const pXml = (text, bold = false, size = 24) => {
    const rPr = `<w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr>`;
    return `<w:p><w:r>${rPr}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:p>`;
  };
  const parts = [pXml(story.title || 'Truyện', true, 36)];
  const meta = isDich
    ? [story.originalAuthor && `Tác giả: ${story.originalAuthor}`, story.translator && `Người dịch: ${story.translator}`].filter(Boolean).join(' · ')
    : story.author ? `Tác giả: ${story.author}` : '';
  if (meta) parts.push(pXml(meta, false, 22));
  parts.push(pXml(''));

  for (const c of chapters) {
    const body = isDich ? c.dich : c.content;
    if (!body?.trim()) continue;
    parts.push(pXml(c.title || `Chương ${c.number ?? ''}`, true, 28));
    for (const line of paragraphs(body)) parts.push(pXml(line, false, 24));
    parts.push(pXml(''));
  }

  return buildZip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/document.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${parts.join('')}<w:sectPr/></w:body>
</w:document>`,
    },
  ]);
}

export function buildEpubBytes(story, chapters) {
  const isDich = story.type === 'dich';
  const valid = chapters.filter((c) => (isDich ? c.dich : c.content)?.trim());
  const entries = [
    { name: 'mimetype', data: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
    },
  ];

  const manifest = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'];
  const spine = [];
  const toc = [];

  valid.forEach((c, idx) => {
    const id = `ch${idx + 1}`;
    const href = `${id}.xhtml`;
    const title = c.title || `Chương ${c.number ?? idx + 1}`;
    const body = isDich ? c.dich : c.content;
    const ps = paragraphs(body).map((p) => `<p>${xmlEsc(p)}</p>`).join('\n');
    manifest.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="${id}"/>`);
    toc.push(`<li><a href="${href}">${xmlEsc(title)}</a></li>`);
    entries.push({
      name: `OEBPS/${href}`,
      data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="vi">
<head><meta charset="utf-8"/><title>${xmlEsc(title)}</title>
<style>body{font-family:serif;line-height:1.7;padding:1em;}h1{font-size:1.3em;margin-bottom:1em;}p{text-indent:1.2em;margin:0.6em 0;}</style>
</head>
<body><h1>${xmlEsc(title)}</h1>${ps}</body>
</html>`,
    });
  });

  entries.push({
    name: 'OEBPS/nav.xhtml',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi">
<head><meta charset="utf-8"/><title>Mục lục</title></head>
<body><nav epub:type="toc"><h1>${xmlEsc(story.title)}</h1><ol>${toc.join('\n')}</ol></nav></body>
</html>`,
  });

  const author = isDich ? (story.originalAuthor || story.translator || 'LilyEditor') : (story.author || 'LilyEditor');
  entries.push({
    name: 'OEBPS/content.opf',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:${xmlEsc(story.id || 'lilyeditor')}</dc:identifier>
    <dc:title>${xmlEsc(story.title || 'Truyện')}</dc:title>
    <dc:creator>${xmlEsc(author)}</dc:creator>
    <dc:language>vi</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifest.join('\n')}</manifest>
  <spine>${spine.join('\n')}</spine>
</package>`,
  });

  return buildZip(entries);
}
