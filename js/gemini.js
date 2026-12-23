// Dịch qua trang Gemini của người dùng: soạn lời nhắc, điều khiển tiện ích, chuẩn hoá kết quả. Không đụng giao diện.
import { countWords, paragraphs } from './splitter.js';

export const GEMINI_DEFAULTS = {
  geminiSkill: '',
  geminiPrompt: 'Dịch đoạn truyện dưới đây sang tiếng Việt. Chỉ trả về bản dịch, không thêm lời dẫn hay nhận xét. Giữ nguyên số đoạn, mỗi đoạn cách nhau một dòng trống.',
  geminiUrl: 'https://gemini.google.com/app',
  geminiAuto: true,
  geminiQuiet: true,
};
/** Bản tiện ích thấp nhất chạy đúng với app này. */
export const MIN_EXT = '0.1.6';
export const extOutdated = (v) => String(v || '0').localeCompare(MIN_EXT, 'en', { numeric: true }) < 0;
export const GUIDE_URL = 'https://github.com/mancheungplaying-ux/lilyeditor/blob/main/extension/README.md';

/** Tên kỹ năng: bỏ dấu "/" hoặc "@" người dùng gõ kèm. */
export const cleanSkill = (s) => String(s || '').trim().replace(/^[/@]+/, '').trim();

// ---------- Lời nhắc và kết quả ----------
export function buildPrompt({ prompt, skill = '', byText = false }, goc) {
  const head = [];
  if (skill && byText) head.push(`Dùng kỹ năng "${skill}".`);
  if (prompt) head.push(prompt.trim());
  return (head.length ? head.join(' ') + '\n\n' : '') + paragraphs(goc).join('\n\n');
}

/** Đưa bản dịch về cùng kiểu cách dòng với bản gốc. */
export function formatLike(goc, text) {
  return paragraphs(text).join(/\S[ \t]*\n[ \t]*\n/.test(goc) ? '\n\n' : '\n');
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
  login: 'Cửa sổ Gemini chưa đăng nhập. Đăng nhập ở cửa sổ đó rồi gửi lại.',
  loading: 'Không thấy ô nhập của Gemini. Có thể trang tải quá lâu, hoặc Google đã đổi giao diện.',
  closed: 'Cửa sổ Gemini đã bị đóng.',
  lost: 'Cửa sổ Gemini đã tải lại hoặc đang làm việc khác, nên mất câu trả lời đang chờ.',
  busy: 'Gemini đang trả lời một câu khác. Đợi xong rồi gửi lại.',
  draft: 'Ô nhập của Gemini đang có sẵn chữ. Xoá chữ đó rồi gửi lại.',
  'insert-failed': 'Không điền được đoạn truyện vào ô nhập của Gemini. Có thể Google đã đổi giao diện.',
  'too-long': 'Chương này dài hơn mức ô chat Gemini nhận trong một lần (khoảng 32.000 ký tự). Tách chương thành hai rồi dịch từng chương.',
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
/** Đợi mà không bị trình duyệt làm chậm khi trang bị cửa sổ Gemini che. */
export async function steadyWait(ms) {
  if (!document.hidden) return wait(ms);
  let ok = false;
  await Promise.race([wait(ms).then(() => { ok = true; }), callExtension('sleep', { ms }, ms + 5000).then((r) => { ok = r.ok; })]);
  if (!ok) await wait(ms);
}
export const TIMES = { poll: 1000, open: 45000, idle: 300000, openQuiet: 15000, idleQuiet: 90000, stable: 3, stableUnsure: 10 };

/**
 * Gửi nguyên bản gốc trong một lần và đợi bản dịch.
 * @param o.call   (cmd, data) => Promise<{ok, code?, detail?, ...}>
 * @param o.signal AbortSignal để dừng
 * @param o.onProgress ({stage:'open'|'send'|'wait', text, hidden, noSkill})
 *   noSkill: không chọn được kỹ năng trong bảng chọn, tiện ích đã gọi tên kỹ năng bằng chữ
 * @param o.session đối tượng dùng chung giữa các lượt, để nhận ra trang Gemini của lượt trước chưa tải lại xong
 * @returns {Promise<string>}
 */
export async function runJob({ call, goc, settings, byText = false, signal, onProgress = () => {}, sleep = wait, times = TIMES, session = {} }) {
  // Tiện ích nhận ra câu trả lời theo cặp job + part; mỗi lượt dịch chỉ có một phần.
  const ref = { job: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), part: 0 };
  const skill = cleanSkill(settings.geminiSkill);
  const check = () => { if (signal?.aborted) throw jobError('stopped'); };
  const must = async (cmd, data) => {
    const r = await call(cmd, data);
    if (!r?.ok) throw jobError(r?.code || 'internal', r?.detail);
    return r;
  };
  // Trong lúc tiện ích điền và gửi, hỏi xem đang tới bước nào để hiện cho người dùng.
  const watchSteps = async (job) => {
    let busy = true;
    const settled = job.finally(() => { busy = false; });
    (async () => {
      while (busy) {
        await sleep(times.poll);
        const r = busy && await call('trace');
        if (busy && r?.steps) onProgress({ stage: 'send', step: r.steps.at(-1)?.text });
      }
    })();
    return settled;
  };
  // Chạy ngầm: cửa sổ Gemini thu nhỏ, chỉ hiện lên khi có bước không chạy được lúc ẩn.
  let quiet = !!settings.geminiQuiet;
  const reveal = async () => { quiet = false; await must('show'); await sleep(times.poll); };
  let sent = false;
  try {
    onProgress({ stage: 'open' });
    check();
    await must('open', { url: settings.geminiUrl || GEMINI_DEFAULTS.geminiUrl, quiet });
    for (let waited = 0; ; waited += times.poll) {
      await sleep(times.poll);
      check();
      // Trang của lượt trước còn đó nghĩa là Gemini chưa chuyển sang cuộc trò chuyện mới; gửi lúc này sẽ mất.
      const stale = session.ref && waited < times.openQuiet && (await call('poll', session.ref))?.ok;
      const r = stale ? { ok: false, code: 'loading' } : await call('ready');
      if (r?.ok) break;
      onProgress({ stage: 'open', step: `Đợi trang Gemini (${Math.round((waited + times.poll) / 1000)} giây)` });
      // Chưa đăng nhập thì cần người dùng thao tác trên cửa sổ đó.
      if (quiet && (r?.code === 'login' || waited >= times.openQuiet)) await reveal();
      if (r?.code !== 'loading' || waited >= times.open) throw jobError(r?.code || 'internal', r?.detail);
    }

    onProgress({ stage: 'send' });
    // Cửa sổ bị che thì Chrome không vẽ bảng chọn kỹ năng, nên đưa lên trước khi điền.
    if (!quiet && (await must('ready')).hidden) { await must('show'); await sleep(times.poll / 2); }
    check();
    sent = true;
    session.ref = ref;
    const message = { ...ref, skill: byText ? '' : skill, text: buildPrompt({ prompt: settings.geminiPrompt, skill, byText }, goc) };
    const { picked } = await watchSteps(must('submit', { ...message, needSkill: quiet }).catch(async (err) => {
      if (err.code !== 'need-show') throw err;
      await reveal();
      check();
      return must('submit', message);
    }));
    let last = '', same = 0, idle = 0;
    for (;;) {
      check();
      await sleep(times.poll);
      check();
      const r = await must('poll', ref);
      if (r.text !== last) { last = r.text; same = 0; idle = 0; } else { same++; idle += times.poll; }
      onProgress({ stage: 'wait', text: r.text, hidden: r.hidden, noSkill: picked === false && !byText && !!skill });
      // Không thấy dấu hiệu "đã xong" của Gemini thì chờ chữ đứng yên lâu hơn cho chắc.
      if (r.text && same >= (r.done && !r.generating ? times.stable : times.stableUnsure) && (r.done || !r.generating)) {
        // Lúc ẩn, trang có thể chưa vẽ hết câu trả lời: thấy thiếu thì hiện cửa sổ lên và đọc lại.
        const whole = r.done && paragraphs(r.text).length >= paragraphs(goc).length * 0.9;
        if (!quiet || !r.hidden || whole) break;
        await reveal();
        same = 0;
      }
      if (quiet && r.hidden && idle >= times.idleQuiet) await reveal();
      if (idle >= times.idle) throw jobError('no-response');
    }
    sent = false;
    if (looksWrong(goc, last)) throw Object.assign(jobError('short'), { answer: last });
    return last;
  } catch (err) {
    if (err.code === 'stopped' && sent) await call('stop');
    // Ô chat Gemini tự cắt phần vượt quá khoảng 32.000 ký tự (đo ngày 22/12/2026), nên tiện ích thấy điền thiếu.
    if (err.code === 'insert-failed' && goc.length > 30000) throw jobError('too-long');
    throw err;
  }
}
