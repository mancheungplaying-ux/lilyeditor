// Tên riêng: quét tên trong bản dịch, tìm vị trí để tô màu, đọc và ghi mục trong sổ. Hàm thuần, không đụng giao diện.

export const KINDS = { nguoi: 'Nhân vật', noi: 'Địa danh', khac: 'Khác' };

const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu;
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/u;
const NEW_SENTENCE = /[.!?…:;“”"„‘’«»()[\]{}—–*~|/\\=<>【】「」『』]|(^|\s)-(\s|$)/u;
const JOINER = /^(?:[ \u00a0]|[-‐‑·])$/u;
const words = (s) => new Set(s.trim().split(/[\s,]+/u));

// Từ hay đứng đầu câu: viết hoa vì ở đầu câu, không phải vì là tên.
const COMMON = words(`
  tôi ta tớ mình cậu bạn anh chị em cô chú bác ông bà cụ hắn nàng y gã ả nó họ chàng thiếp thần trẫm ngươi người ai chúng bọn đám các những mấy mọi mỗi từng cả
  và nhưng mà hay hoặc thì là vì do bởi nên nếu dù tuy khi lúc hễ rồi sau trước trong ngoài trên dưới giữa bên cạnh từ đến tới tại ở về với cùng cho của để bằng theo như qua lại
  không chẳng chưa đừng chớ đã đang sẽ sắp vừa mới còn vẫn cũng đều chỉ rất quá thật thế vậy này kia đó đây ấy nọ đâu nào gì sao bao hôm ngày đêm sáng trưa chiều tối nay mai năm tháng tuần giờ phút giây
  có được bị phải cần muốn nghĩ biết thấy nhìn nghe nói hỏi đáp trả cười khóc đi đứng ngồi nằm chạy bước quay mở đóng cầm nắm đưa lấy đặt gặp gọi kêu bảo khiến làm xem đợi chờ nhớ quên yêu ghét
  một hai ba bốn sáu bảy tám chín mười trăm nghìn vạn thứ lần chuyện việc điều cái con chiếc cuốn quyển bức tấm câu lời tiếng giọng ánh mắt tay chân đầu mặt lòng tim trời đất mưa gió nước lửa cửa phòng nhà
  ừ ừm ờ à ồ ôi a ái này nè ơ hả hử hừ hứ dạ vâng nhé nha chà trời ha hì hu suỵt thôi được đúng sai phải tốt xin cảm cám mời hãy cứ
  chương phần hồi tập ghi chú dịch giả tác lại thậm nhất cuối bỗng chợt đột đương tất dường hình có lẽ hóa hoá bấy ngay ngoại tuyệt hơn càng suốt khắp gần xa toàn hoàn kể nhờ trái thực quả hiện hồi xưa
  mẹ bố cha ba má con cháu dì cậu mợ thím vợ chồng lão tiểu cuộc trận buổi màn bầu bóng dáng hơi mùi nụ đôi khuôn bàn sân đường lớp trường đoạn vòng tan rốt vốn dẫu miễn trừ thay tùy tuỳ dần liền bèn lập lát chốc`);
const IGNORE = new Set(['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Giáng Sinh', 'Tết', 'Trời', 'Phật', 'Chúa']);

const SURNAMES = words(`
  an âu bạch bành bùi cao cát châu chu chung chương cố cổ cơ cung dạ diệp doãn du dư dương đàm đặng đào điền đinh đỗ đoàn đổng đông đường giản giang hà hạ hàn hồ hoa hoắc hoàng hồng hứa huỳnh khang khổng khương khúc kiều kim kỷ la lạc lam lâm lăng lê lệ liễu lộ lỗ lục lư lương lưu lý mã mạc mai mạnh minh mộ mộc mộ-dung nam nghiêm ngô ngụy nguỵ nguyễn ngũ nhạc nhậm nhan nhiếp ninh ôn phạm phan phó phong phù phương phùng quách quan quản quý sầm sở sư tạ tần tăng tào tề thẩm thạch thái thang thành thi thiệu thịnh thôi thương thượng tiền tiêu tiết tô tôn tống trác trần triển triệu trình trịnh trương từ tưởng ứng văn vân vi viên võ vu vũ vương xa`);
const PLACES = new Set(['Bắc Kinh', 'Thượng Hải', 'Trung Quốc', 'Hồng Kông', 'Đài Loan', 'Đài Bắc', 'Nhật Bản', 'Hàn Quốc', 'Mỹ', 'Anh', 'Pháp', 'Đức', 'Nga', 'Việt Nam', 'Quảng Châu', 'Thâm Quyến', 'Nam Kinh', 'Hàng Châu', 'Tô Châu', 'Thành Đô', 'Trùng Khánh', 'Tây An', 'Vũ Hán', 'Hà Nội', 'Seoul', 'Tokyo', 'New York', 'Paris', 'London', 'Châu Âu', 'Châu Á', 'Phương Bắc', 'Phương Nam', 'Phương Đông', 'Phương Tây']);
const PLACE_BEFORE = /(?:^|[^\p{L}\p{M}])(?:thành phố|thành|núi|sông|hồ|đảo|trấn|tỉnh|huyện|quận|nước|phố|đường|làng|thôn|chùa|ga|sân bay|đại học|trường|cung|điện|thị trấn|khu)\s*$/u;
const DIRECTION = /(?:^|[^\p{L}\p{M}])(?:phương|phía|hướng|miền)\s*$/iu;
const PERSON_BEFORE = /(?:^|[^\p{L}\p{M}])(?:cô|anh|chị|em|ông|bà|chú|bác|dì|cậu|bạn|thầy|bạn học|tiểu thư|sư tỷ|sư muội|sư phụ|công chúa|quận chúa|chủ tịch|giám đốc|bác sĩ|tổng|tên là|gọi là)\s*$/u;
const PERSON_AFTER = /^\s*(?:nói|hỏi|đáp|cười|mỉm|gật|lắc|nhìn|quay|ngẩng|cúi|im lặng|thở|đứng|ngồi|bước|nghĩ|bật|khẽ|sững|nhíu|chớp)(?![\p{L}\p{M}])/u;

const isCap = (w) => /^\p{Lu}/u.test(w);
const isShout = (w) => w.length > 1 && w === w.toUpperCase();
const isCommon = (w) => COMMON.has(w.toLowerCase());

/** Các cụm viết hoa liền nhau: {parts, start: có đứng đầu câu không, before, after}. */
function* capitalRuns(paragraph) {
  let run = null, end = 0;
  const finish = () => { const r = run; run = null; return { ...r, after: paragraph.slice(end, end + 12) }; };
  for (const m of paragraph.matchAll(TOKEN)) {
    const w = m[0], gap = paragraph.slice(end, m.index);
    const cap = isCap(w);
    if (run && !(cap && JOINER.test(gap))) yield finish();
    if (cap) {
      if (run) { run.parts.push(w); run.seps.push(gap); }
      else run = { parts: [w], seps: [], start: !paragraph.slice(0, m.index).match(WORD_CHAR) || NEW_SENTENCE.test(gap), before: paragraph.slice(Math.max(0, m.index - 16), m.index) };
    }
    end = m.index + w.length;
  }
  if (run) yield finish();
}
const join = (r, from = 0) => r.parts.slice(from).reduce((s, p, i) => (i ? s + r.seps[from + i - 1].replace('\u00a0', ' ') + p : p), '');

/**
 * Quét tên riêng trong các văn bản tiếng Việt. Chữ hoa giữa câu là dấu hiệu chắc;
 * chữ hoa đầu câu chỉ được tính khi có từ hai chữ hoa liền nhau hoặc khi tên đó đã gặp ở giữa câu.
 * @param {string[]} texts
 * @returns {Array<{name:string, kind:'nguoi'|'noi'|'khac', count:number}>} nhiều lần nhất đứng trước
 */
export function scanNames(texts) {
  const runs = [], strong = new Set();
  for (const text of texts) {
    for (const p of String(text || '').normalize('NFC').split('\n')) {
      for (const r of capitalRuns(p)) {
        if (r.parts.every(isShout) || (r.parts.length === 1 && DIRECTION.test(r.before))) continue;
        runs.push(r);
        if (!r.start && !(r.parts.length === 1 && isCommon(r.parts[0]))) strong.add(join(r));
      }
    }
  }
  const found = new Map();
  for (const r of runs) {
    let name = join(r), stripped = false;
    if (r.start && !strong.has(name)) {
      const rest = r.parts.length > 1 ? join(r, 1) : '';
      if (!rest) continue;
      const surname = SURNAMES.has(r.parts[0].toLowerCase());
      if (isCommon(r.parts[0]) ? !surname || strong.has(rest) : !surname && strong.has(rest)) { name = rest; stripped = true; }
    }
    if (IGNORE.has(name) || (!/[ \-‐‑·]/u.test(name) && isCommon(name)) || !/\p{L}{2}/u.test(name)) continue;
    const e = found.get(name) || { name, count: 0, nguoi: 0, noi: 0 };
    e.count++;
    if (!stripped && PLACE_BEFORE.test(r.before)) e.noi++;
    if ((!stripped && PERSON_BEFORE.test(r.before)) || PERSON_AFTER.test(r.after)) e.nguoi++;
    found.set(name, e);
  }
  return [...found.values()].map(({ name, count, nguoi, noi }) => {
    const parts = name.split(' ');
    if (parts.length > 1 && parts.length < 5 && SURNAMES.has(parts[0].toLowerCase())) nguoi += 0.5;
    const kind = PLACES.has(name) || noi > nguoi ? 'noi' : nguoi ? 'nguoi' : 'khac';
    return { name, kind, count };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'));
}

// ---------- Tìm và tô màu ----------
/** Chuẩn bị danh sách mục để tìm nhanh. field 'name' (bản dịch, gồm cả tên gọi khác) hoặc 'goc' (tên gốc). */
export function buildIndex(entries, field = 'name') {
  const byFirst = new Map(), cjk = [];
  for (const e of entries) {
    const forms = field === 'goc' ? splitAliases(e.goc) : [e.name, ...splitAliases(e.aliases)];
    for (const f of new Set(forms.flatMap((x) => [x.normalize('NFC'), x.normalize('NFD')]))) {
      if (!f) continue;
      if (CJK.test(f)) { cjk.push([f, e]); continue; }
      const first = f.match(TOKEN)?.[0];
      if (!first || !f.startsWith(first)) continue;
      if (!byFirst.has(first)) byFirst.set(first, []);
      byFirst.get(first).push([f, e]);
    }
  }
  const longest = (a, b) => b[0].length - a[0].length;
  for (const l of byFirst.values()) l.sort(longest);
  cjk.sort(longest);
  return { byFirst, cjk };
}

/** Mọi chỗ có tên trong văn bản, không chồng nhau, tên dài được ưu tiên. → [{start, end, entry}] */
export function findNames(text, { byFirst, cjk }) {
  const out = [];
  if (byFirst.size) {
    let from = 0;
    for (const m of text.matchAll(TOKEN)) {
      if (m.index < from) continue;
      const hit = byFirst.get(m[0])?.find(([f]) => text.startsWith(f, m.index) && !WORD_CHAR.test(text[m.index + f.length] || ''));
      if (!hit) continue;
      from = m.index + hit[0].length;
      out.push({ start: m.index, end: from, entry: hit[1] });
    }
  }
  if (cjk.length) {
    // Chữ Hán không có khoảng trắng nên phải dò từng vị trí.
    const byChar = new Map();
    for (const x of cjk) { if (!byChar.has(x[0][0])) byChar.set(x[0][0], []); byChar.get(x[0][0]).push(x); }
    for (let i = 0; i < text.length; i++) {
      const hit = byChar.get(text[i])?.find(([f]) => text.startsWith(f, i));
      if (hit) { out.push({ start: i, end: i + hit[0].length, entry: hit[1] }); i += hit[0].length - 1; }
    }
    out.sort((a, b) => a.start - b.start);
  }
  return out;
}

const escHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
/** HTML của văn bản với các tên được bọc trong <mark class="nm-…">. */
export function markNames(text, index) {
  let html = '', pos = 0;
  for (const { start, end, entry } of findNames(text, index)) {
    if (start < pos) continue;
    html += `${escHtml(text.slice(pos, start))}<mark class="nm-${KINDS[entry.kind] ? entry.kind : 'khac'}">${escHtml(text.slice(start, end))}</mark>`;
    pos = end;
  }
  return html + escHtml(text.slice(pos));
}

// ---------- Mục trong sổ ----------
// Mỗi mục là một trường riêng của bộ truyện ("nb:" + tên). Nhờ vậy khi điện thoại và máy tính cùng sửa sổ,
// phần đồng bộ gộp theo từng mục, và hai máy cùng quét ra một tên thì không bị trùng.
// Mục bị bỏ vẫn được giữ với hidden: true để lần quét sau không thêm lại.
const PREFIX = 'nb:';
export const splitAliases = (s) => String(s || '').split(/[,;，、]/u).map((x) => x.trim()).filter(Boolean);
export const cleanName = (s) => String(s || '').normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');

export function listNames(story, { hidden = false } = {}) {
  return Object.entries(story).filter(([k, v]) => k.startsWith(PREFIX) && v && !!v.hidden === hidden).map(([k, v]) => ({ ...v, name: k.slice(PREFIX.length) }));
}
export const getName = (story, name) => { const v = story[PREFIX + name]; return v ? { ...v, name } : null; };

/** Các trường cần ghi vào bộ truyện để thêm hoặc sửa một mục. Đổi tên thì mục cũ được ẩn đi. */
export function entryPatch({ name, kind = 'khac', goc = '', aliases = '', note = '', hidden = false }, oldName = name) {
  const patch = { [PREFIX + name]: { kind, goc, aliases, note, ...(hidden ? { hidden } : {}) } };
  if (oldName !== name) patch[PREFIX + oldName] = { kind, goc: '', aliases: '', note: '', hidden: true };
  return patch;
}

/** Các trường cần ghi để thêm những tên mới quét được. Tên đã có, đã bỏ hoặc là tên gọi khác thì để nguyên. */
export function newNamesPatch(story, found) {
  const known = new Set([...listNames(story), ...listNames(story, { hidden: true })].flatMap((e) => [e.name, ...splitAliases(e.aliases)]));
  return Object.assign({}, ...found.filter((f) => !known.has(f.name)).map((f) => entryPatch(f)));
}

/** Đếm số lần mỗi mục xuất hiện. → Map(tên → {total, chapters: [{chapter, count}]}) */
export function countNames(entries, chapters, textOf) {
  const index = buildIndex(entries), out = new Map(entries.map((e) => [e.name, { total: 0, chapters: [] }]));
  for (const chapter of chapters) {
    const here = new Map();
    for (const { entry } of findNames(textOf(chapter) || '', index)) here.set(entry.name, (here.get(entry.name) || 0) + 1);
    for (const [name, count] of here) { const o = out.get(name); o.total += count; o.chapters.push({ chapter, count }); }
  }
  return out;
}

/** Hai từ khác nhau đúng một ký tự (thay, thêm hoặc bớt). */
function oneOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j === 1;
}
/** Tên hiếm gặp chỉ khác một ký tự so với một tên hay gặp: có thể gõ nhầm. → Map(tên hiếm → tên hay gặp) */
export function similarNames(totals) {
  const out = new Map(), multi = [...totals].filter(([n]) => n.includes(' ')).map(([n, t]) => ({ n, t, p: n.split(' ') }));
  for (const a of multi) {
    if (!a.t) continue;
    const hit = multi.filter((b) => b.p.length === a.p.length && b.t >= a.t * 5).sort((x, y) => y.t - x.t).find((b) => {
      const diff = a.p.flatMap((w, i) => (w === b.p[i] ? [] : [[w, b.p[i]]]));
      return diff.length === 1 && oneOff(...diff[0]);
    });
    if (hit) out.set(a.n, hit.n);
  }
  return out;
}
