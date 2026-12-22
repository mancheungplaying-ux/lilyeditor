import test from 'node:test';
import assert from 'node:assert/strict';
import { splitForGemini, joinResults, buildPrompt, looksWrong, cleanSkill, runJob, errorText } from '../js/gemini.js';
import { countWords, paragraphs } from '../js/splitter.js';

const TIMES = { poll: 1000, open: 5000, idle: 20000, stable: 2, stableUnsure: 4 };
const para = (n) => '林'.repeat(n - 1) + '。';
const settings = { geminiSkill: '/dich-truyen', geminiPrompt: 'Dịch.', geminiUrl: 'https://gemini.google.com/app' };

/** Gemini giả: mỗi phần trả lời sau vài lần hỏi. */
function fake({ answer = (p) => `Bản dịch phần ${p + 1}`, done = true, override = {} } = {}) {
  const log = [];
  let polls = 0;
  const call = async (cmd, data = {}) => {
    log.push({ cmd, ...data });
    if (override[cmd]) { const r = override[cmd](data, log); if (r) return r; }
    if (cmd === 'submit') polls = 0;
    if (cmd === 'poll') {
      polls++;
      const full = answer(data.part);
      return { ok: true, generating: polls < 3, done: done && polls >= 3, text: polls < 2 ? '' : polls < 3 ? full.slice(0, 5) : full };
    }
    return { ok: true };
  };
  return { call, log };
}
const run = (f, chunks, more = {}) => {
  const results = more.results || [];
  return runJob({ call: f.call, chunks, results, settings, sleep: async () => {}, times: TIMES, ...more }).then(() => results);
};
const small = [{ text: '一', glue: false }, { text: '二', glue: false }];

test('chia đoạn: không vượt giới hạn, không mất chữ, chia đều', () => {
  const text = Array.from({ length: 25 }, () => para(100)).join('\n');
  const cs = splitForGemini(text, 1000);
  assert.equal(cs.length, 3);
  assert.ok(cs.every((c) => countWords(c.text) <= 1000));
  assert.deepEqual(cs.flatMap((c) => paragraphs(c.text)), paragraphs(text));
  assert.ok(countWords(cs.at(-1).text) > 500);
});

test('chia đoạn: một đoạn quá dài được cắt theo câu và ghép lại thành một đoạn', () => {
  const text = para(60) + para(60) + para(60);
  const cs = splitForGemini(text, 100);
  assert.equal(cs.length, 3);
  assert.deepEqual(cs.map((c) => c.glue), [false, true, true]);
  assert.equal(cs.map((c) => c.text).join(''), text);
  assert.equal(joinResults(cs, ['a', 'b', 'c']), 'a b c');
});

test('chia đoạn: chuỗi không có dấu câu và văn bản rỗng', () => {
  const cs = splitForGemini('林'.repeat(250), 100);
  assert.equal(cs.map((c) => c.text).join(''), '林'.repeat(250));
  assert.deepEqual(splitForGemini(' \n '), []);
});

test('ghép: theo kiểu cách dòng của bản gốc', () => {
  assert.equal(joinResults(small, ['a\n\nb', 'c'], '一\n二'), 'a\nb\nc');
  assert.equal(joinResults(small, ['a\nb', 'c'], '一\n\n二'), 'a\n\nb\n\nc');
});

test('lời nhắc: số phần, tên kỹ năng bằng chữ', () => {
  assert.equal(buildPrompt({ prompt: 'Dịch.' }, small[0], 0, 1), 'Dịch.\n\n一');
  const p = buildPrompt({ prompt: 'Dịch.', skill: 'dich-truyen', byText: true }, small[1], 1, 2);
  assert.match(p, /^Dùng kỹ năng "dich-truyen"\. Dịch\. .*phần 2\/2/);
  assert.equal(cleanSkill(' /dich-truyen '), 'dich-truyen');
});

test('nhận ra câu trả lời không phải bản dịch', () => {
  assert.equal(looksWrong(para(500), 'Bạn đã dùng hết lượt.'), true);
  assert.equal(looksWrong('你好。', 'Xin chào.'), false);
});

test('chạy đủ các phần, đợi trả lời xong mới nhận, gọi kỹ năng ở mỗi phần', async () => {
  const f = fake();
  assert.deepEqual(await run(f, small), ['Bản dịch phần 1', 'Bản dịch phần 2']);
  const sub = f.log.filter((l) => l.cmd === 'submit');
  assert.deepEqual(sub.map((s) => [s.part, s.skill]), [[0, 'dich-truyen'], [1, 'dich-truyen']]);
});

test('không thấy dấu hiệu xong thì vẫn nhận khi chữ đứng yên đủ lâu', async () => {
  assert.deepEqual(await run(fake({ done: false }), small), ['Bản dịch phần 1', 'Bản dịch phần 2']);
});

test('lỗi giữa chừng giữ phần đã xong, chạy lại chỉ làm phần còn thiếu', async () => {
  const results = [];
  const bad = fake({ override: { submit: (d) => d.part === 1 && { ok: false, code: 'closed' } } });
  await assert.rejects(run(bad, small, { results }), { code: 'closed' });
  assert.deepEqual(results, ['Bản dịch phần 1']);
  const f = fake();
  await run(f, small, { results });
  assert.deepEqual(f.log.filter((l) => l.cmd === 'submit').map((l) => l.part), [1]);
  assert.equal(results.length, 2);
});

test('dừng: bấm nút dừng của Gemini và không nhận chữ dở', async () => {
  const ctl = new AbortController();
  const f = fake({ override: { poll: () => { ctl.abort(); } } });
  const results = [];
  await assert.rejects(run(f, small, { results, signal: ctl.signal }), { code: 'stopped' });
  assert.equal(f.log.at(-1).cmd, 'stop');
  assert.deepEqual(results, []);
});

test('câu trả lời quá ngắn thì báo lỗi, không coi là bản dịch', async () => {
  const chunks = [{ text: para(500), glue: false }];
  const results = [];
  await assert.rejects(run(fake({ answer: () => 'Hết lượt dùng.' }), chunks, { results }), { code: 'short', answer: 'Hết lượt dùng.' });
  assert.deepEqual(results, []);
});

test('chờ trang tải, báo đăng nhập, báo treo', async () => {
  let n = 0;
  await run(fake({ override: { ready: () => n++ < 2 && { ok: false, code: 'loading' } } }), small);
  await assert.rejects(run(fake({ override: { ready: () => ({ ok: false, code: 'login' }) } }), small), { code: 'login' });
  await assert.rejects(run(fake({ override: { poll: () => ({ ok: true, generating: true, text: '' }) } }), small), { code: 'no-response' });
});

test('thông báo lỗi nói rõ phần giao diện bị thiếu', () => {
  assert.match(errorText({ code: 'ui-changed', detail: 'nút gửi' }), /nút gửi.*gemini-selectors\.js/);
});
