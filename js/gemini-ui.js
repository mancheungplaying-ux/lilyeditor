// Bảng "Dịch bằng Gemini" trong trình soạn thảo và bảng cài đặt.
import { esc, sheet, ask, toast } from './ui.js';
import { countWords } from './splitter.js';
import {
  GEMINI_DEFAULTS, GUIDE_URL, cleanSkill, splitForGemini, joinResults, buildPrompt,
  callExtension, pingExtension, runJob, errorText,
} from './gemini.js';

// Phần đã dịch của từng chương, để đóng bảng rồi mở lại vẫn dịch tiếp được (mất khi tải lại trang).
const kept = new Map(); // chapterId -> { key, results }

export function geminiSettingsSheet(settings, save, onClose) {
  const s = sheet(`<h3>Cài đặt Gemini</h3>
    <div class="alert g-ext"><div class="grow">Đang tìm tiện ích…</div></div>
    <div class="field"><label>Tên kỹ năng (Skill) dịch truyện trong Gemini</label><input class="inp" name="geminiSkill" placeholder="ví dụ: dich-truyen" value="${esc(settings.geminiSkill)}" autocapitalize="off" spellcheck="false"></div>
    <p class="small muted">Gõ đúng tên hiện ra khi bạn gõ / (hoặc @) trong ô chat Gemini. Google đã thay Gem bằng Skill từ 17/12/2026; Gem cũ được tự chuyển thành kỹ năng, xem ở mục Skills của Gemini.</p>
    <label class="row small" style="margin-bottom:10px"><input type="checkbox" name="geminiAuto" ${settings.geminiAuto ? 'checked' : ''}> Dán bản gốc vào chương chưa dịch thì tự gửi sang Gemini</label>
    <div class="field"><label>Lời nhắc gửi kèm mỗi phần</label><textarea class="inp" name="geminiPrompt" rows="4">${esc(settings.geminiPrompt)}</textarea></div>
    <div class="field"><label>Độ dài tối đa mỗi phần (chữ)</label><input class="inp" type="number" min="300" max="20000" step="100" name="geminiChunk" value="${settings.geminiChunk}"></div>
    <div class="field"><label>Địa chỉ mở Gemini (nhiều tài khoản: dùng dạng gemini.google.com/u/1/app)</label><input class="inp" type="url" name="geminiUrl" value="${esc(settings.geminiUrl)}"></div>
    <button class="btn pri block" data-a="ok">Xong</button>`, { onClose });
  s.el.addEventListener('input', (e) => {
    const { name, value, type, checked } = e.target;
    if (type === 'checkbox') settings[name] = checked;
    else if (name === 'geminiSkill') settings[name] = cleanSkill(value);
    else if (name === 'geminiChunk') settings[name] = Math.min(20000, Math.max(300, parseInt(value, 10) || GEMINI_DEFAULTS.geminiChunk));
    else if (name === 'geminiUrl') settings[name] = value.trim().replace(/^(?=gemini\.google\.com)/, 'https://') || GEMINI_DEFAULTS.geminiUrl;
    else settings[name] = value.trim();
    save();
  });
  s.el.querySelector('[data-a=ok]').onclick = s.close;
  pingExtension().then((r) => { s.el.querySelector('.g-ext').innerHTML = `<div class="grow">${extStatus(r)}</div>`; });
}

const guide = `<a href="${GUIDE_URL}" target="_blank" rel="noopener">Hướng dẫn cài</a>`;
const extStatus = (r) => (r.ok ? `✓ Đã nối với tiện ích (bản ${esc(r.version)}).`
  : `${esc(errorText(r))} ${r.code === 'no-ext' ? `Tiện ích chỉ cài được trên Chrome hoặc Edge của máy tính. ${guide}` : ''}`);

/**
 * @param o {chapterId, goc, hasDich, settings, save, onResult(text), auto}
 * auto: mở do vừa dán bản gốc, đủ điều kiện thì chạy luôn.
 * @returns {{close: Function}}
 */
export function translateSheet({ chapterId, goc, hasDich, settings, save, onResult, auto = false }) {
  let chunks, results, ext = null, ctl = null, error = null, prog = null, closed = false, replaceOk = false;
  const load = () => {
    chunks = splitForGemini(goc, settings.geminiChunk);
    const key = settings.geminiChunk + '|' + goc;
    if (kept.get(chapterId)?.key !== key) kept.set(chapterId, { key, results: [] });
    results = kept.get(chapterId).results;
  };
  load();

  const s = sheet('<h3>Dịch bằng Gemini</h3><div class="g-main"></div><details class="g-hand"><summary>Làm tay: sao chép và dán từng phần</summary><div class="g-parts"></div></details>', {
    onClose: () => {
      closed = true;
      if (ctl) { ctl.abort(); toast('Đã dừng dịch. Phần đã xong vẫn được giữ, mở lại để dịch tiếp.'); }
    },
  });
  const main = s.el.querySelector('.g-main');
  const parts = s.el.querySelector('.g-parts');
  const doneCount = () => chunks.filter((_, i) => results[i]).length;

  const render = () => {
    if (closed) return;
    const n = chunks.length, d = doneCount();
    const skill = cleanSkill(settings.geminiSkill);
    const info = `<p class="small muted">${countWords(goc).toLocaleString('vi-VN')} chữ, chia thành ${n} phần${d ? ` · đã xong ${d}/${n}` : ''} · kỹ năng: <b>${esc(skill || 'chưa đặt')}</b></p>`;
    if (ctl) {
      const stage = { open: 'Đang mở Gemini…', send: 'Đang chọn kỹ năng và gửi…', wait: 'Gemini đang dịch…' }[prog.stage];
      main.innerHTML = `${info}<div class="progress"><i style="width:${((d + (prog.text ? 0.5 : 0)) / n) * 100}%"></i></div>
        <p role="status"><b>Phần ${prog.part + 1}/${n}:</b> ${stage}</p>
        ${prog.text ? `<p class="small muted g-peek">${esc(prog.text.slice(-160))}</p>` : ''}
        ${prog.hidden ? '<p class="small muted">Cửa sổ Gemini đang bị che. Nếu thấy đứng yên lâu, bấm “Hiện Gemini”.</p>' : ''}
        <div class="row"><button class="btn danger" data-a="stop">Dừng</button><button class="btn" data-a="show">Hiện Gemini</button></div>`;
      return;
    }
    const need = !ext ? '<div class="alert"><div class="grow">Đang tìm tiện ích…</div></div>'
      : !ext.ok ? `<div class="alert warn">⚠<div class="grow">${extStatus(ext)}</div></div>`
        : !skill ? '<div class="alert warn">⚠<div class="grow">Chưa đặt tên kỹ năng dịch truyện.</div><button class="btn sm" data-a="settings">Đặt tên</button></div>' : '';
    const err = error ? `<div class="alert warn">⚠<div class="grow">${esc(errorText(error))}${error.answer ? `<br><i>“${esc(error.answer.slice(0, 300))}”</i>` : ''}</div></div>` : '';
    main.innerHTML = `${info}${need}${err}<div class="row">
      <button class="btn pri" data-a="run" ${ext?.ok && skill ? '' : 'disabled'}>${d ? 'Dịch tiếp' : 'Gửi sang Gemini'}</button>
      ${error?.answer ? '<button class="btn" data-a="accept">Vẫn dùng câu trả lời này</button>' : ''}
      ${error?.code?.startsWith('skill-') ? '<button class="btn" data-a="bytext">Gửi kèm tên kỹ năng bằng chữ</button>' : ''}
      ${d && d < n ? `<button class="btn" data-a="partial">Dán ${d} phần đã xong</button>` : ''}
      <button class="btn" data-a="settings">Cài đặt</button></div>`;
    if (error) s.el.querySelector('details').open = true;
  };

  const renderParts = () => {
    parts.innerHTML = `<p class="small muted">Bấm Sao chép, dán vào Gemini (gõ / hoặc @ để chọn kỹ năng trước), rồi dán bản dịch vào ô tương ứng. Cách này dùng được cả trên điện thoại.</p>
      ${chunks.map((c, i) => `<div class="field" data-i="${i}"><div class="row"><b class="grow">Phần ${i + 1}</b><button class="btn sm" data-a="copy">Sao chép</button></div>
        <textarea class="inp" rows="3" aria-label="Bản dịch phần ${i + 1}" placeholder="${esc(c.text.slice(0, 60))}…">${esc(results[i] || '')}</textarea></div>`).join('')}
      <button class="btn pri" data-a="hand">Dán vào bản dịch</button>`;
  };

  const finish = async () => {
    const text = joinResults(chunks, results, goc);
    if (!text) return toast('Chưa có phần nào được dịch.');
    if (doneCount() === chunks.length) kept.delete(chapterId);
    s.close();
    await onResult(text, { done: doneCount(), total: chunks.length });
  };

  const run = async (byText = false) => {
    if (ctl) return;
    if (hasDich && !replaceOk) {
      replaceOk = await ask('Chương này đã có bản dịch. Thay bằng bản từ Gemini? Bản cũ được giữ trong Lịch sử phiên bản.', [{ label: 'Huỷ', value: false }, { label: 'Thay', value: true, kind: 'pri' }]);
      if (!replaceOk || closed || ctl) return;
    }
    ctl = new AbortController();
    const signal = ctl.signal;
    error = null;
    prog = { part: 0, stage: 'open' };
    render();
    let ok = false;
    try {
      await runJob({
        call: callExtension, chunks, results, settings, byText, signal,
        onProgress: (p) => { if (p.stage === 'send') renderParts(); prog = p; render(); },
      });
      ok = true;
    } catch (err) {
      if (err.code !== 'stopped') { error = err; console.error('Gemini:', err.code, err.detail || ''); }
    }
    ctl = null;
    if (closed) return;
    if (ok) return finish();
    renderParts(); render();
  };

  s.el.addEventListener('input', (e) => {
    const i = e.target.closest('[data-i]')?.dataset.i;
    if (i != null) { results[+i] = e.target.value.trim(); if (!ctl) render(); }
  });
  s.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'run') run();
    if (a === 'bytext') run(true);
    if (a === 'stop' && ctl) { b.disabled = true; ctl.abort(); }
    if (a === 'show') callExtension('show');
    if (a === 'accept') { results[error.part] = error.answer; error = null; renderParts(); if (doneCount() === chunks.length) finish(); else run(); }
    if (a === 'partial' || a === 'hand') finish();
    if (a === 'settings') geminiSettingsSheet(settings, save, () => { if (!ctl && !closed) { load(); renderParts(); render(); } });
    if (a === 'copy') {
      const i = +b.closest('[data-i]').dataset.i;
      const text = buildPrompt({ prompt: settings.geminiPrompt }, chunks[i], i, chunks.length);
      try { await navigator.clipboard.writeText(text); toast(`Đã sao chép phần ${i + 1}.`); } catch { toast('Trình duyệt không cho sao chép.'); }
    }
  });

  renderParts();
  render();
  pingExtension().then(async (r) => {
    if (closed) return;
    ext = r;
    if (!r.ok) s.el.querySelector('details').open = true;
    render();
    if (auto && r.ok && cleanSkill(settings.geminiSkill) && !hasDich) run();
  });
  return { close: s.close };
}
