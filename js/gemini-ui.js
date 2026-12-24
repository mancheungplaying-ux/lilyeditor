// Bảng "Dịch bằng Gemini" trong trình soạn thảo và bảng cài đặt.
import { esc, sheet, ask, toast } from './ui.js';
import { countWords } from './splitter.js';
import {
  GEMINI_DEFAULTS, GUIDE_URL, cleanSkill, formatLike, buildPrompt,
  callExtension, pingExtension, runJob, steadyWait, errorText, extOutdated, MIN_EXT,
} from './gemini.js';

export function geminiSettingsSheet(settings, save, onClose) {
  const s = sheet(`<h3>Cài đặt Gemini</h3>
    <div class="alert g-ext"><div class="grow">Đang tìm tiện ích…</div></div>
    <div class="field"><label>Tên kỹ năng (Skill) dịch truyện trong Gemini</label><input class="inp" name="geminiSkill" placeholder="ví dụ: dich-truyen" value="${esc(settings.geminiSkill)}" autocapitalize="off" spellcheck="false"></div>
    <p class="small muted">Gõ đúng tên hiện ra khi bạn gõ / (hoặc @) trong ô chat Gemini. Google đã thay Gem bằng Skill từ 17/12/2026; Gem cũ được tự chuyển thành kỹ năng, xem ở mục Skills của Gemini.</p>
    <label class="row small" style="margin-bottom:10px"><input type="checkbox" name="geminiAuto" ${settings.geminiAuto ? 'checked' : ''}> Dán hoặc nhập bản gốc vào chương chưa dịch thì tự gửi sang Gemini</label>
    <label class="row small" style="margin-bottom:10px"><input type="checkbox" name="geminiQuiet" ${settings.geminiQuiet ? 'checked' : ''}> Chạy Gemini ngầm (cửa sổ thu nhỏ, chỉ hiện lên khi cần)</label>
    <div class="field"><label>Lời nhắc gửi kèm</label><textarea class="inp" name="geminiPrompt" rows="4">${esc(settings.geminiPrompt)}</textarea></div>
    <div class="field"><label>Địa chỉ mở Gemini (nhiều tài khoản: dùng dạng gemini.google.com/u/1/app)</label><input class="inp" type="url" name="geminiUrl" value="${esc(settings.geminiUrl)}"></div>
    <button class="btn pri block" data-a="ok">Xong</button>`, { onClose });
  s.el.addEventListener('input', (e) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox') settings[name] = checked;
    else if (name === 'geminiSkill') settings[name] = cleanSkill(value);
    else if (name === 'geminiUrl') settings[name] = value.trim().replace(/^(?=gemini\.google\.com)/, 'https://') || GEMINI_DEFAULTS.geminiUrl;
    else settings[name] = value.trim();
    save();
  });
  s.el.querySelector('[data-a=ok]').onclick = s.close;
  pingExtension().then((r) => { s.el.querySelector('.g-ext').innerHTML = `<div class="grow">${extStatus(r)}</div>`; });
}

export const NO_SKILL = (name) => `Không chọn được “${name}” trong bảng chọn của Gemini, nên đã gọi tên kỹ năng bằng chữ. Hãy kiểm tra giọng dịch.`;
const guide = `<a href="${GUIDE_URL}" target="_blank" rel="noopener">Hướng dẫn cài</a>`;
export const extStatus = (r) => (r.ok && extOutdated(r.version) ? `Tiện ích đang là bản cũ (${esc(r.version)}), cần bản ${MIN_EXT}. Chép đè tệp mới, bấm ⟳ ở chrome://extensions rồi tải lại trang này. ${guide}`
  : r.ok ? `✓ Đã nối với tiện ích (bản ${esc(r.version)}).`
  : `${esc(errorText(r))} ${r.code === 'no-ext' ? `Tiện ích chỉ cài được trên Chrome hoặc Edge của máy tính. ${guide}` : ''}`);

const appVersion = () => document.documentElement.dataset.version || '';
export const STAGES = { open: 'Đang mở Gemini…', send: 'Đang chọn kỹ năng và gửi…', wait: 'Gemini đang dịch…' };
/** Dùng chung cho mọi lượt dịch vì chỉ có một cửa sổ Gemini. */
export const geminiSession = {};

/** Sao chép nhật ký để người dùng gửi khi báo lỗi. Không có nội dung truyện. */
export async function copyLog({ version, skill, length, stage, error }) {
  const r = await callExtension('trace', {}, 3000);
  const steps = r.ok ? r.steps.map((s) => `${new Date(s.t).toLocaleTimeString('vi-VN')} ${s.text}`) : [`không đọc được trang Gemini: ${r.code}`];
  const text = [`LilyEditor ${appVersion()}, tiện ích ${version || 'chưa thấy'}`, `kỹ năng: ${skill}; bản gốc ${length} ký tự`,
    stage ? `đang ở bước: ${stage}` : `lỗi: ${error?.code || 'không'} ${error?.detail || ''}`, ...steps].join('\n');
  try { await navigator.clipboard.writeText(text); toast('Đã sao chép nhật ký.'); } catch { toast('Trình duyệt không cho sao chép.'); }
}

export const logBtn = '<button class="btn" data-a="log">Sao chép nhật ký</button>';

/**
 * @param o {goc, hasDich, settings, save, onResult(text, note), auto}
 * auto: mở do vừa dán bản gốc, đủ điều kiện thì chạy luôn.
 * @returns {{close: Function}}
 */
export function translateSheet({ goc, hasDich, settings, save, onResult, auto = false }) {
  let ext = null, ctl = null, error = null, prog = null, closed = false, replaceOk = false;

  const s = sheet(`<h3>Dịch bằng Gemini</h3><div class="g-main"></div>
    <details class="g-hand"><summary>Làm tay: sao chép và dán</summary>
      <p class="small muted">Bấm Sao chép, dán vào Gemini (gõ / hoặc @ để chọn kỹ năng trước), rồi dán bản dịch vào ô dưới. Cách này dùng được cả trên điện thoại.</p>
      <button class="btn sm" data-a="copy">Sao chép bản gốc</button>
      <div class="field" style="margin-top:8px"><textarea class="inp" name="hand" rows="5" aria-label="Bản dịch từ Gemini" placeholder="Dán bản dịch từ Gemini vào đây"></textarea></div>
      <button class="btn pri" data-a="hand">Đưa vào bản dịch</button></details>`, {
    onClose: () => { closed = true; if (ctl) { ctl.abort(); toast('Đã dừng dịch.'); } },
  });
  const main = s.el.querySelector('.g-main');

  const render = () => {
    if (closed) return;
    const skill = cleanSkill(settings.geminiSkill);
    const info = `<p class="small muted">${countWords(goc).toLocaleString('vi-VN')} chữ, gửi trong một lần · kỹ năng: <b>${esc(skill || 'chưa đặt')}</b></p>`;
    if (ctl) {
      const stage = STAGES[prog.stage];
      main.innerHTML = `${info}<p role="status"><b>${stage}</b>${prog.text ? ` đã nhận ${countWords(prog.text).toLocaleString('vi-VN')} chữ` : prog.step ? `<br><span class="small muted">${esc(prog.step)}</span>` : ''}</p>
        ${prog.text ? `<p class="small muted g-peek">${esc(prog.text.slice(-160))}</p>` : ''}
        ${prog.noSkill ? `<p class="small muted">${esc(NO_SKILL(skill))}</p>` : ''}
        ${prog.hidden && !settings.geminiQuiet ? '<p class="small muted">Cửa sổ Gemini đang bị che. Nếu thấy đứng yên lâu, bấm “Hiện Gemini”.</p>' : ''}
        <div class="row"><button class="btn danger" data-a="stop">Dừng</button><button class="btn" data-a="show">Hiện Gemini</button>${logBtn}</div>`;
      return;
    }
    const need = !ext ? '<div class="alert"><div class="grow">Đang tìm tiện ích…</div></div>'
      : !ext.ok || extOutdated(ext.version) ? `<div class="alert warn">⚠<div class="grow">${extStatus(ext)}</div></div>`
        : !skill ? '<div class="alert warn">⚠<div class="grow">Chưa đặt tên kỹ năng dịch truyện.</div><button class="btn sm" data-a="settings">Đặt tên</button></div>' : '';
    const err = error ? `<div class="alert warn">⚠<div class="grow">${esc(errorText(error))}${error.answer ? `<br><i>“${esc(error.answer.slice(0, 300))}”</i>` : ''}</div></div>` : '';
    main.innerHTML = `${info}${need}${err}<div class="row">
      <button class="btn pri" data-a="run" ${ext?.ok && skill ? '' : 'disabled'}>${error ? 'Gửi lại' : 'Gửi sang Gemini'}</button>
      ${error?.answer ? '<button class="btn" data-a="accept">Vẫn dùng câu trả lời này</button>' : ''}
      ${error?.code?.startsWith('skill-') ? '<button class="btn" data-a="bytext">Gửi kèm tên kỹ năng bằng chữ</button>' : ''}
      ${error ? logBtn : ''}<button class="btn" data-a="settings">Cài đặt</button></div>`;
    if (error) s.el.querySelector('details').open = true;
  };

  const finish = async (answer, note = '') => {
    const text = formatLike(goc, answer);
    if (!text) return toast('Chưa có bản dịch để đưa vào.');
    s.close();
    await onResult(text, note);
  };

  const run = async (byText = false) => {
    if (ctl) return;
    if (hasDich && !replaceOk) {
      replaceOk = await ask('Chương này đã có bản dịch. Thay bằng bản từ Gemini? Bản cũ được giữ trong Lịch sử phiên bản.', [{ label: 'Huỷ', value: false }, { label: 'Thay', value: true, kind: 'pri' }]);
      if (!replaceOk || closed || ctl) return;
    }
    ctl = new AbortController();
    error = null;
    prog = { stage: 'open' };
    render();
    let answer = null;
    try {
      answer = await runJob({
        call: callExtension, goc, settings, byText, signal: ctl.signal, sleep: steadyWait, session: geminiSession,
        onProgress: (p) => { prog = p; render(); },
      });
    } catch (err) {
      if (err.code !== 'stopped') { error = err; console.error('Gemini:', err.code, err.detail || ''); }
    }
    ctl = null;
    if (closed) return;
    if (answer) return finish(answer, prog.noSkill ? NO_SKILL(cleanSkill(settings.geminiSkill)) : '');
    render();
  };

  s.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'run') run();
    if (a === 'bytext') run(true);
    if (a === 'stop' && ctl) { b.disabled = true; ctl.abort(); }
    if (a === 'log') copyLog({ version: ext?.version, skill: cleanSkill(settings.geminiSkill), length: goc.length, stage: ctl && prog.stage, error });
    if (a === 'show') callExtension('show');
    if (a === 'accept') finish(error.answer);
    if (a === 'hand') finish(s.el.querySelector('[name=hand]').value);
    if (a === 'settings') geminiSettingsSheet(settings, save, () => { if (!ctl) render(); });
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(buildPrompt({ prompt: settings.geminiPrompt }, goc)); toast('Đã sao chép bản gốc.'); } catch { toast('Trình duyệt không cho sao chép.'); }
    }
  });

  render();
  pingExtension().then((r) => {
    if (closed) return;
    ext = r;
    if (!r.ok) s.el.querySelector('details').open = true;
    render();
    if (auto && r.ok && !extOutdated(r.version) && cleanSkill(settings.geminiSkill) && !hasDich) run();
  });
  return { close: s.close };
}
