// Dịch qua trang Gemini của người dùng: chia đoạn, điều khiển tiện ích, ghép kết quả. Không đụng giao diện.
import { countWords, paragraphs } from './splitter.js';

export const GEMINI_DEFAULTS = {
  geminiSkill: '',
  geminiPrompt: 'Dịch đoạn truyện dưới đây sang tiếng Việt. Chỉ trả về bản dịch, không thêm lời dẫn hay nhận xét. Giữ nguyên số đoạn, mỗi đoạn cách nhau một dòng trống.',
  geminiChunk: 2500,
  geminiUrl: 'https://gemini.google.com/app',
  geminiAuto: true,
};
export const GUIDE_URL = 'https://github.com/mancheungplaying-ux/lilyeditor/blob/main/extension/README.md';

/** Tên kỹ năng: bỏ dấu "/" hoặc "@" người dùng gõ kèm. */
export const cleanSkill = (s) => String(s || '').trim().replace(/^[/@]+/, '').trim();

// ---------- Chia đoạn ----------
/** Cắt một đoạn quá dài theo câu; câu vẫn quá dài thì cắt theo số ký tự. */
function splitLong(p, limit) {
  const sentences = p.match(/[^。！？!?.…]+[。！？!?.…]*[”’」』"')）]*\s*|[。！？!?.…]+\s*/gu) || [p];
  const out = [];
  let cur = '';
  const flush = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const s of sentences) {
    if (cur && countWords(cur + s) > limit) flush();
    if (countWords(s) > limit) {
      const size = Math.max(1, Math.floor(s.length * limit / countWords(s)));
      for (let i = 0; i < s.length; i += size) { cur = s.slice(i, i + size); flush(); }
    } else cur += s;
  }
  flush();
  return out;
}

/**
 * Chia văn bản thành các phần không quá `limit` chữ, cắt ở ranh giới đoạn văn, độ dài các phần đều nhau.
 * @returns {Array<{text:string, glue:boolean}>} glue: phần này nối tiếp giữa chừng đoạn văn của phần trước.
 */
export function splitForGemini(text, limit = GEMINI_DEFAULTS.geminiChunk) {
  const pieces = [];
  for (const p of paragraphs(text)) {
    if (countWords(p) <= limit) pieces.push({ text: p, glue: false });
    else splitLong(p, limit).forEach((t, i) => pieces.push({ text: t, glue: i > 0 }));
  }
  const total = pieces.reduce((n, p) => n + countWords(p.text), 0);
  const target = total / Math.max(1, Math.ceil(total / limit));
  const chunks = [];
  let cur = null, size = 0;
  for (const p of pieces) {
    const w = countWords(p.text);
    if (!cur || p.glue || size >= target || size + w > limit) { cur = { text: p.text, glue: p.glue }; chunks.push(cur); size = w; }
    else { cur.text += '\n\n' + p.text; size += w; }
  }
  return chunks;
}

/** Ghép các phần đã dịch, giữ kiểu cách dòng của bản gốc. */
export function joinResults(chunks, results, goc = '') {
  const gap = /\S[ \t]*\n[ \t]*\n/.test(goc) ? '\n\n' : '\n';
  let out = '';
  chunks.forEach((c, i) => {
    const t = paragraphs(results[i]).join(gap);
    if (!t) return;
    out += (out ? (c.glue ? ' ' : gap) : '') + t;
  });
  return out;
}

export function buildPrompt({ prompt, skill = '', byText = false }, chunk, i, n) {
  const head = [];
  if (skill && byText) head.push(`Dùng kỹ năng "${skill}".`);
  if (prompt) head.push(prompt.trim());
  if (n > 1) head.push(`Đây là phần ${i + 1}/${n} của cùng một chương; giữ tên và xưng hô thống nhất giữa các phần.`);
  return (head.length ? head.join(' ') + '\n\n' : '') + chunk.text;
}

/** Câu trả lời ngắn bất thường so với bản gốc: thường là lời từ chối hoặc báo hết lượt, không phải bản dịch. */
export function looksWrong(source, answer) {
  const s = countWords(source), a = countWords(answer);
  return s >= 40 && a < s * 0.3;
}

// ---------- Báo lỗi ----------
const ERRORS = {
  'no-ext': 'Chưa thấy tiện ích Gemini trong trình duyệt này.',
  'reload-app': 'Tiện ích vừa được cập nhật. Tải lại trang LilyEditor rồi thử lại.',
  'bad-url': 'Địa chỉ Gemini trong cài đặt không đúng. Địa chỉ phải bắt đầu bằng https://gemini.google.com/.',
  login: 'Cửa sổ Gemini chưa đăng nhập. Đăng nhập ở cửa sổ đó rồi bấm Dịch tiếp.',
  loading: 'Không thấy ô nhập của Gemini. Có thể trang tải quá lâu, hoặc Google đã đổi giao diện.',
  closed: 'Cửa sổ Gemini đã bị đóng.',
  lost: 'Cửa sổ Gemini đã tải lại hoặc đang làm việc khác, nên mất câu trả lời đang chờ.',
  busy: 'Gemini đang trả lời một câu khác. Đợi xong rồi bấm Dịch tiếp.',
  draft: 'Ô nhập của Gemini đang có sẵn chữ. Xoá chữ đó rồi bấm Dịch tiếp.',
  'insert-failed': 'Không điền được đoạn truyện vào ô nhập của Gemini. Có thể Google đã đổi giao diện.',
  'not-sent': 'Đã bấm gửi nhưng Gemini không nhận. Xem cửa sổ Gemini để biết lý do.',
  'no-response': 'Gemini không trả lời, hoặc dừng giữa chừng quá lâu.',
  timeout: 'Tiện ích không phản hồi.',
  short: 'Câu trả lời ngắn bất thường, có thể là lời từ chối hoặc báo hết lượt chứ không phải bản dịch.',
};
export function errorText(err) {
  if (err.code === 'ui-changed') return `Google có thể đã đổi giao diện Gemini: không tìm thấy ${err.detail}. Cần sửa tệp gemini-selectors.js của tiện ích.`;
  if (err.code === 'skill-not-found') return `Không thấy kỹ năng “${err.detail}” khi gõ / hoặc @ trong Gemini. Kiểm tra tên và xem kỹ năng đã bật chưa.`;
  if (err.code === 'skill-not-applied') return `Thấy kỹ năng “${err.detail}” nhưng không chọn được. Có thể Google đã đổi giao diện.`;
  return ERRORS[err.code] || `Có lỗi ngoài dự kiến: ${err.detail || err.message || err.code}`;
}
export const jobError = (code, detail) => Object.assign(new Error(detail || code), { code, detail });

// ---------- Nói chuyện với tiện ích ----------
let seq = 0;
export function callExtension(cmd, data = {}, timeout = 45000) {
  return new Promise((resolve) => {
    const id = `${Date.now()}-${++seq}`;
    const done = (r) => { clearTimeout(t); window.removeEventListener('message', on); resolve(r); };
    const on = (e) => {
      if (e.source === window && e.data?.lily === 'from-ext' && e.data.id === id) done(e.data.reply);
    };
    const t = setTimeout(() => done({ ok: false, code: cmd === 'ping' ? 'no-ext' : 'timeout' }), timeout);
    window.addEventListener('message', on);
    window.postMessage({ lily: 'to-ext', id, cmd, data }, location.origin);
  });
}
export const pingExtension = () => callExtension('ping', {}, 1500);

// ---------- Chạy một lượt dịch ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const TIMES = { poll: 1000, open: 45000, idle: 180000, stable: 3, stableUnsure: 10 };

/**
 * Dịch lần lượt các phần chưa có kết quả. Ghi thẳng vào `results`, nên khi lỗi hay dừng vẫn giữ được phần đã xong.
 * @param o.call   (cmd, data) => Promise<{ok, code?, detail?, ...}>
 * @param o.signal AbortSignal để dừng
 * @param o.onProgress ({part, stage:'open'|'send'|'wait', text, hidden})
 */
export async function runJob({ call, chunks, results, settings, byText = false, signal, onProgress = () => {}, sleep = wait, times = TIMES }) {
  const job = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const skill = cleanSkill(settings.geminiSkill);
  const check = () => { if (signal?.aborted) throw jobError('stopped'); };
  const must = async (cmd, data) => {
    const r = await call(cmd, data);
    if (!r?.ok) throw jobError(r?.code || 'internal', r?.detail);
    return r;
  };
  const first = chunks.findIndex((_, i) => !results[i]);
  if (first < 0) return results;
  let sent = false;
  try {
    onProgress({ part: first, stage: 'open' });
    check();
    await must('open', { url: settings.geminiUrl || GEMINI_DEFAULTS.geminiUrl });
    for (let waited = 0; ; waited += times.poll) {
      await sleep(times.poll);
      check();
      const r = await call('ready');
      if (r?.ok) break;
      if (r?.code !== 'loading' || waited >= times.open) throw jobError(r?.code || 'internal', r?.detail);
    }

    for (let i = first; i < chunks.length; i++) {
      if (results[i]) continue;
      check();
      onProgress({ part: i, stage: 'send' });
      // Cửa sổ bị che thì Chrome không vẽ bảng chọn kỹ năng, nên đưa lên trước khi điền.
      if ((await must('ready')).hidden) { await must('show'); await sleep(times.poll / 2); }
      check();
      sent = true;
      await must('submit', {
        job, part: i, skill: byText ? '' : skill,
        text: buildPrompt({ prompt: settings.geminiPrompt, skill, byText }, chunks[i], i, chunks.length),
      });
      let last = '', same = 0, idle = 0;
      for (;;) {
        check();
        await sleep(times.poll);
        check();
        const r = await must('poll', { job, part: i });
        if (r.text !== last) { last = r.text; same = 0; idle = 0; } else { same++; idle += times.poll; }
        onProgress({ part: i, stage: 'wait', text: r.text, hidden: r.hidden });
        // Không thấy dấu hiệu "đã xong" của Gemini thì chờ chữ đứng yên lâu hơn cho chắc.
        if (!r.generating && r.text && same >= (r.done ? times.stable : times.stableUnsure)) break;
        if (idle >= times.idle) throw jobError('no-response');
      }
      sent = false;
      if (looksWrong(chunks[i].text, last)) throw Object.assign(jobError('short'), { answer: last, part: i });
      results[i] = last;
    }
    return results;
  } catch (err) {
    if (err.code === 'stopped' && sent) await call('stop');
    throw err;
  }
}
