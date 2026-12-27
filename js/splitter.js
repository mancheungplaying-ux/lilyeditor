// Bộ tách chương: nhận văn bản thô, trả về thông tin truyện + danh sách chương + cảnh báo.
// Không phụ thuộc trình duyệt, chạy được bằng Node để kiểm thử.

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNITS = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

export function chineseToNumber(s) {
  if (/^[0-9０-９]+$/.test(s)) return Number(s.replace(/[０-９]/g, (d) => d.charCodeAt(0) - 0xff10));
  let total = 0, section = 0, num = 0;
  for (const ch of s) {
    if (ch in CN_DIGITS) num = CN_DIGITS[ch];
    else if (ch in CN_UNITS) {
      const u = CN_UNITS[ch];
      if (u === 10000) { total += (section + num) * u; section = 0; }
      else section += (num || 1) * u;
      num = 0;
    } else return NaN;
  }
  return total + section + num;
}

export function romanToNumber(s) {
  const m = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  const up = s.toUpperCase();
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(up) || !up) return NaN;
  let n = 0;
  for (let i = 0; i < up.length; i++) {
    const a = m[up[i]], b = m[up[i + 1]] || 0;
    n += a < b ? -a : a;
  }
  return n;
}

const SEP = '[:：\\-–—.、]';
const LATIN_HEAD = new RegExp(
  `^(chương|chapter|chap\\.?|ch\\.|hồi|tiết)\\s+([0-9]+(?:[.,][0-9]+)?|[ivxlcdm]+)\\b\\s*(?:${SEP}\\s*(.*))?$`,
  'iu'
);
const LATIN_HEAD_LOOSE = /^(chương|chapter|hồi)\s+([0-9]+(?:[.,][0-9]+)?|[ivxlcdm]+)\s+(.+)$/iu;
const CN_HEAD = /^第\s*([0-9０-９零〇一二两三四五六七八九十百千万]+)\s*[章回节節话話]\s*[:：\-–—.、]?\s*(.*)$/u;
const EXTRA_HEAD = /^(phiên ngoại|ngoại truyện|番外)\s*([0-9]+|[ivxlcdm]+)?\s*(?:[:：\-–—.、]\s*(.*))?$/iu;
const META = /^(tên truyện|tên gốc|tác giả gốc|tác giả|người dịch|dịch giả|nguồn|thể loại|tình trạng|trạng thái)\s*[:：]\s*(.+)$/iu;
const SCENE_BREAK = /^\s*([*＊]\s*){3,}$|^\s*(\*\s*){3,}$|^\s*[~～]{3,}\s*$|^\s*[-–—]{3,}\s*$/u;
const NOTE = /^\s*[(（\[]\s*(ghi chú dịch giả|gcdg|tn|t\/n|editor|ghi chú|chú thích)\s*[:：]/iu;
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/u;

const META_KEYS = {
  'tên truyện': 'title', 'tên gốc': 'titleGoc', 'tác giả gốc': 'originalAuthor', 'tác giả': 'author',
  'người dịch': 'translator', 'dịch giả': 'translator', 'nguồn': 'source', 'thể loại': 'genres',
  'tình trạng': 'status', 'trạng thái': 'status',
};

/** Chuẩn hoá văn bản: bỏ BOM, CRLF→LF, ký tự vô hình, khoảng trắng cuối dòng. */
export function normalizeText(raw) {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B\u200C\u200D\u2060\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n');
}

/** Nhận diện một dòng có phải tiêu đề chương không. */
export function parseHeading(line) {
  const t = line.trim();
  if (!t || t.length > 120) return null;
  let m = t.match(CN_HEAD);
  if (m) {
    const n = chineseToNumber(m[1]);
    if (!Number.isNaN(n)) return { number: n, label: String(n), title: (m[2] || '').trim(), raw: t, kind: 'cn' };
  }
  m = t.match(LATIN_HEAD);
  if (m) {
    const num = parseNum(m[2]);
    if (num != null) return { number: num, label: m[2].replace(',', '.'), title: (m[3] || '').trim(), raw: t, kind: 'latin', roman: /^[ivxlcdm]+$/i.test(m[2]) };
  }
  // "Chương 12 Trở về" — không có dấu ngăn: chỉ nhận khi phần sau ngắn và không giống một câu văn.
  m = t.match(LATIN_HEAD_LOOSE);
  if (m) {
    const rest = m[3].trim();
    const looksLikeSentence = rest.length > 40 || /[,，.。!?！？…;；]/.test(rest) || /^[a-zà-ỹđ]/u.test(rest);
    const num = parseNum(m[2]);
    if (!looksLikeSentence && num != null) return { number: num, label: m[2], title: rest, raw: t, kind: 'latin' };
  }
  m = t.match(EXTRA_HEAD);
  if (m) {
    return { number: null, label: m[2] || '', title: (m[3] || '').trim(), raw: t, kind: 'extra', extraName: m[1] };
  }
  return null;
}

function parseNum(s) {
  if (/^[0-9]+([.,][0-9]+)?$/.test(s)) return Number(s.replace(',', '.'));
  const r = romanToNumber(s);
  return Number.isNaN(r) ? null : r;
}

/** Tiêu đề hiển thị chuẩn: "Chương 5: Tên" (giữ nguyên dòng gốc nếu là tiếng Trung). */
export function displayTitle(h) {
  if (h.kind === 'cn') return h.raw;
  if (h.kind === 'extra') return h.raw;
  const num = h.roman ? String(h.number) : h.label;
  return h.title ? `Chương ${num}: ${h.title}` : `Chương ${num}`;
}

/**
 * Vừa bấm Enter, con trỏ ở `pos`: dòng ngay trên có phải tiêu đề chương không?
 * @returns {{heading: object, before: string, rest: string}|null} chữ trước tiêu đề và chữ từ con trỏ trở xuống
 */
export function headingAbove(text, pos) {
  if (pos < 1 || text[pos - 1] !== '\n') return null;
  const start = text.lastIndexOf('\n', pos - 2) + 1;
  const heading = pos - 1 > start ? parseHeading(text.slice(start, pos - 1).normalize('NFC')) : null;
  return heading && { heading, before: text.slice(0, start).trimEnd(), rest: text.slice(pos).replace(/^\n+/, '') };
}

/** Bỏ các dòng trống: mỗi dòng là một đoạn. */
export const tidyLines = (text) => String(text || '').split(/\r?\n/).filter((l) => l.trim()).join('\n');

/** Tách đoạn: mỗi dòng không rỗng là một đoạn. */
export function paragraphs(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
}

export function countWords(text) {
  const s = String(text || '');
  const latin = s.replace(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[\p{L}\p{N}]+/gu);
  const cjk = s.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g);
  return (latin ? latin.length : 0) + (cjk ? cjk.length : 0);
}

/** Làm sạch thân chương: gộp dòng trống liên tiếp, chuẩn hoá ngắt cảnh, bỏ khoảng trắng thừa. */
export function cleanBody(lines) {
  const out = [];
  for (let l of lines) {
    l = l.replace(/[ \t]{2,}/g, ' ').trim();
    if (SCENE_BREAK.test(l)) l = '* * *';
    if (!l) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    out.push(l);
  }
  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

/**
 * Tách văn bản thành chương.
 * @returns {{meta: object, chapters: Array, warnings: Array, preface: string}}
 */
export function splitChapters(raw) {
  const text = normalizeText(raw);
  const lines = text.split('\n');
  const meta = {};
  const chapters = [];
  const prefaceLines = [];
  let cur = null;

  for (const line of lines) {
    const h = parseHeading(line);
    if (h) {
      cur = { heading: h, number: h.number, title: displayTitle(h), lines: [] };
      chapters.push(cur);
      continue;
    }
    if (!cur) {
      const mm = line.trim().match(META);
      if (mm) {
        const key = META_KEYS[mm[1].toLowerCase()];
        if (key && !meta[key]) meta[key] = mm[2].trim();
        continue;
      }
      prefaceLines.push(line);
    } else cur.lines.push(line);
  }

  const result = chapters.map((c, i) => {
    const body = cleanBody(c.lines);
    const paras = paragraphs(body);
    return {
      index: i,
      number: c.number,
      title: c.title,
      rawHeading: c.heading.raw,
      body,
      words: countWords(body),
      paragraphs: paras.length,
      firstLine: paras[0] || '',
      hasNote: paras.some((p) => NOTE.test(p)),
      warnings: [],
    };
  });

  const warnings = checkSequence(result);
  return { meta, chapters: result, warnings, preface: cleanBody(prefaceLines) };
}

/** Cảnh báo: số nhảy, số trùng, chương rỗng, tiêu đề đáng ngờ. Ghi vào từng chương và trả về danh sách chung. */
export function checkSequence(chapters) {
  const all = [];
  const add = (ch, level, code, text) => {
    const w = { level, code, text, index: ch.index };
    ch.warnings.push(w);
    all.push(w);
  };
  const seen = new Map();
  let prev = null;
  const cjkHeads = chapters.filter((c) => /^第/.test(c.rawHeading)).length;
  const mostlyCjk = cjkHeads > chapters.length / 2;

  for (const ch of chapters) {
    if (ch.number != null) {
      const key = String(ch.number);
      const isDup = seen.has(key);
      if (isDup) add(ch, 'warn', 'dup', `Trùng số chương ${key}.`);
      else seen.set(key, ch.index);
      if (prev != null && !isDup) {
        const expected = Math.floor(prev) + 1;
        if (Number.isInteger(ch.number) && ch.number > expected) {
          const missing = [];
          for (let k = expected; k < ch.number && missing.length < 5; k++) missing.push(k);
          add(ch, 'warn', 'jump', `Số chương nhảy từ ${prev} sang ${ch.number}: thiếu chương ${missing.join(', ')}${ch.number - expected > 5 ? '…' : ''}.`);
        } else if (ch.number < prev) {
          add(ch, 'warn', 'order', `Chương ${ch.number} đứng sau chương ${prev}.`);
        }
      }
      prev = ch.number;
    }
    if (!ch.body.trim()) add(ch, 'warn', 'empty', 'Chương rỗng, không có nội dung.');
    if (!mostlyCjk && CJK.test(ch.rawHeading)) add(ch, 'warn', 'cjk-title', 'Tiêu đề còn chữ gốc (chưa dịch).');
    if (ch.words > 0 && ch.words < 5) add(ch, 'info', 'short', 'Chương rất ngắn, kiểm tra lại xem có tách nhầm không.');
  }
  return all;
}

export const _internal = { NOTE, CJK, SCENE_BREAK };

const VI_MARK = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹáàãéèíìóòõúùý]/iu;
/**
 * Đoán ngôn ngữ văn bản: 'vi' (tiếng Việt), 'cjk' (Trung/Nhật/Hàn) hoặc 'other'.
 * Dựa trên tỉ lệ chữ Hán/Kana/Hangul và tỉ lệ từ có dấu tiếng Việt; bỏ qua dòng tiêu đề/thông tin đầu tệp.
 */
export function detectLanguage(raw) {
  const text = normalizeText(raw).slice(0, 20000);
  const chars = text.replace(/\s/g, '');
  if (!chars.length) return 'other';
  const cjk = (chars.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/gu) || []).length;
  if (cjk / chars.length > 0.3) return 'cjk';
  const words = text.match(/\p{L}+/gu) || [];
  const latin = words.filter((w) => /^[\p{Script=Latin}]+$/u.test(w));
  if (!latin.length) return 'other';
  const vi = latin.filter((w) => VI_MARK.test(w)).length;
  return vi / latin.length > 0.15 ? 'vi' : 'other';
}
