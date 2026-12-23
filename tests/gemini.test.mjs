import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLike, buildPrompt, looksWrong, cleanSkill, runJob, errorText, extOutdated } from '../js/gemini.js';

const TIMES = { poll: 1000, open: 5000, openQuiet: 5000, idle: 20000, stable: 2, stableUnsure: 4 };
const para = (n) => '林'.repeat(n - 1) + '。';
const settings = { geminiSkill: '/dich-truyen', geminiPrompt: 'Dịch.', geminiUrl: 'https://gemini.google.com/app' };

/** Gemini giả: trả lời xong sau vài lần hỏi. */
function fake({ answer = 'Bản dịch đầy đủ', done = true, override = {} } = {}) {
  const log = [];
  let polls = 0;
  const call = async (cmd, data = {}) => {
    log.push({ cmd, ...data });
    const r = override[cmd]?.(data);
    if (r) return r;
    if (cmd === 'poll') {
      polls++;
      return { ok: true, generating: polls < 3, done: done && polls >= 3, text: polls < 2 ? '' : polls < 3 ? answer.slice(0, 5) : answer };
    }
    return { ok: true };
  };
  return { call, log };
}
const run = (f, goc = '一\n二', more = {}) => runJob({ call: f.call, goc, settings, sleep: async () => {}, times: TIMES, ...more });

test('kết quả theo kiểu cách dòng của bản gốc', () => {
  assert.equal(formatLike('一\n二', 'a\n\nb'), 'a\nb');
  assert.equal(formatLike('一\n\n二', 'a\nb'), 'a\n\nb');
});

test('lời nhắc: nguyên bản gốc, tên kỹ năng bằng chữ khi cần', () => {
  assert.equal(buildPrompt({ prompt: 'Dịch.' }, '一\n二'), 'Dịch.\n\n一\n\n二');
  assert.match(buildPrompt({ prompt: 'Dịch.', skill: 'dich-truyen', byText: true }, '一'), /^Dùng kỹ năng "dich-truyen"\. Dịch\.\n\n一$/);
  assert.equal(cleanSkill(' /dich-truyen '), 'dich-truyen');
});

test('nhận ra câu trả lời không phải bản dịch', () => {
  assert.equal(looksWrong(para(500), 'Bạn đã dùng hết lượt.'), true);
  assert.equal(looksWrong('你好。', 'Xin chào.'), false);
});

test('chương dài vẫn gửi đúng một lần, đủ chữ, đợi xong mới nhận', async () => {
  const goc = Array.from({ length: 80 }, () => para(100)).join('\n');
  const answer = 'chữ '.repeat(9000).trim();
  const f = fake({ answer });
  assert.equal(await run(f, goc), answer);
  const sub = f.log.filter((l) => l.cmd === 'submit');
  assert.equal(sub.length, 1);
  assert.equal(sub[0].skill, 'dich-truyen');
  assert.equal(sub[0].text.match(/林/g).length, 80 * 99);
});

test('chương vượt mức ô chat Gemini thì báo rõ', async () => {
  const f = () => fake({ override: { submit: () => ({ ok: false, code: 'insert-failed' }) } });
  await assert.rejects(run(f(), para(33000)), { code: 'too-long' });
  await assert.rejects(run(f(), para(3000)), { code: 'insert-failed' });
});

test('không chọn được kỹ năng trong bảng chọn thì vẫn dịch và báo cho người dùng', async () => {
  const seen = [];
  const f = fake({ override: { submit: () => ({ ok: true, picked: false }) } });
  await run(f, '一\n二', { onProgress: (p) => seen.push(p) });
  assert.equal(seen.at(-1).noSkill, true);
});

test('không thấy dấu hiệu xong thì vẫn nhận khi chữ đứng yên đủ lâu', async () => {
  assert.equal(await run(fake({ done: false })), 'Bản dịch đầy đủ');
});

test('dừng: bấm nút dừng của Gemini và không nhận chữ dở', async () => {
  const ctl = new AbortController();
  const f = fake({ override: { poll: () => { ctl.abort(); } } });
  await assert.rejects(run(f, undefined, { signal: ctl.signal }), { code: 'stopped' });
  assert.equal(f.log.at(-1).cmd, 'stop');
});

test('câu trả lời quá ngắn thì báo lỗi, không coi là bản dịch', async () => {
  await assert.rejects(run(fake({ answer: 'Hết lượt dùng.' }), para(500)), { code: 'short', answer: 'Hết lượt dùng.' });
});

test('chờ trang tải, báo đăng nhập, báo treo', async () => {
  let n = 0;
  await run(fake({ override: { ready: () => n++ < 2 && { ok: false, code: 'loading' } } }));
  await assert.rejects(run(fake({ override: { ready: () => ({ ok: false, code: 'login' }) } })), { code: 'login' });
  await assert.rejects(run(fake({ override: { poll: () => ({ ok: true, generating: true, text: '' }) } })), { code: 'no-response' });
});

test('thông báo lỗi nói rõ phần giao diện bị thiếu', () => {
  assert.match(errorText({ code: 'ui-changed', detail: 'nút gửi' }), /nút gửi.*gemini-selectors\.js/);
});

test('nhận ra tiện ích bản cũ', () => {
  assert.equal(extOutdated('0.1.5'), true);
  assert.equal(extOutdated('0.1.6'), false);
  assert.equal(extOutdated('0.1.10'), false);
});

test('chạy ngầm: chỉ hiện cửa sổ khi không chọn được kỹ năng lúc ẩn', async () => {
  const quiet = { settings: { ...settings, geminiQuiet: true } };
  const a = fake();
  await run(a, '一\n二', quiet);
  assert.equal(a.log.some((l) => l.cmd === 'show'), false);
  const b = fake({ override: { submit: (d) => (d.needSkill ? { ok: false, code: 'need-show' } : { ok: true, picked: true }) } });
  await run(b, '一\n二', quiet);
  const order = b.log.map((l) => l.cmd).filter((c) => c === 'submit' || c === 'show');
  assert.deepEqual(order, ['submit', 'show', 'submit']);
});

test('chạy ngầm: câu trả lời thiếu đoạn thì hiện cửa sổ và đọc lại', async () => {
  let shown = false;
  const f = fake({ override: {
    show: () => { shown = true; return { ok: true }; },
    poll: () => ({ ok: true, generating: false, done: true, hidden: !shown, text: shown ? 'a\nb\nc' : 'a' }),
  } });
  assert.equal(await run(f, '一\n二\n三', { settings: { ...settings, geminiQuiet: true } }), 'a\nb\nc');
});

test('lượt sau đợi trang Gemini của lượt trước tải lại xong rồi mới gửi', async () => {
  const session = {};
  await run(fake(), '一\n二', { session });
  const old = session.ref.job;
  let left = 3;
  const f = fake({ override: { poll: (d) => (d.job !== old ? null : left-- > 0 ? { ok: true, text: '' } : { ok: false, code: 'lost' }) } });
  await run(f, '一\n二', { session });
  const cmds = f.log.map((l) => l.cmd);
  assert.deepEqual(cmds.slice(0, cmds.indexOf('ready')), ['open', 'poll', 'poll', 'poll', 'poll']);
  assert.notEqual(session.ref.job, old);
});
