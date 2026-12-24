// Bảng "Dịch các chương chưa dịch". Mỗi lúc chỉ có một lượt; đóng bảng thì lượt vẫn chạy và còn một nút nhỏ để mở lại.
import { esc, h, sheet, toast } from './ui.js';
import { runBatch } from './gemini-batch.js';
import { callExtension, cleanSkill, extOutdated, errorText, formatLike, pingExtension, runJob, steadyWait } from './gemini.js';
import { NO_SKILL, STAGES, copyLog, extStatus, geminiSession, geminiSettingsSheet, logBtn } from './gemini-ui.js';

const REST = 5000; // nghỉ giữa hai chương

let batch = null; // lượt đang có: {story, total, done, skipped, left, title, prog, ctl, error, chapter, allowNoSkill, io}
let view = null; // bảng đang mở: {render, close}
let pill = null;

export const batchRunning = () => !!batch?.ctl;
export const batchStoryId = () => batch?.story.id;

window.addEventListener('beforeunload', (e) => { if (batchRunning()) e.preventDefault(); });

function refresh() {
  view?.render();
  pill?.remove();
  pill = null;
  if (!batch || view) return;
  const n = batch.done.length;
  const text = batchRunning() ? `Đang dịch ${Math.min(n + batch.skipped.length + 1, batch.total)}/${batch.total}`
    : batch.left.length ? `Đã dừng dịch, còn ${batch.left.length} chương` : `Đã dịch xong ${n} chương`;
  pill = h(`<button class="batchpill" type="button">${esc(text)} · <b>Xem</b></button>`);
  pill.onclick = () => openBatch(batch);
  document.body.appendChild(pill);
}

async function start(b) {
  if (batchRunning()) return;
  batch = b;
  b.ctl = new AbortController();
  b.error = null;
  b.prog = { stage: 'open' };
  refresh();
  const before = { done: b.done, skipped: b.skipped };
  const r = await runBatch({
    ids: b.left, signal: b.ctl.signal, allowNoSkill: b.allowNoSkill,
    load: b.io.load, save: b.io.save, rest: () => steadyWait(REST),
    translate: async (c) => {
      let noSkill = false;
      const answer = await runJob({
        call: callExtension, goc: c.goc, settings: b.io.settings, byText: b.byText, signal: b.ctl.signal, sleep: steadyWait, session: geminiSession,
        onProgress: (p) => { b.prog = p; noSkill = !!p.noSkill; view?.render(); },
      });
      return { text: formatLike(c.goc, answer), noSkill };
    },
    onProgress: ({ current, done, skipped, left }) => {
      const saved = before.done.length + done.length > b.done.length;
      Object.assign(b, { chapter: current, done: [...before.done, ...done], skipped: [...before.skipped, ...skipped], left: [...left] });
      if (saved) b.io.changed();
      refresh();
    },
  });
  Object.assign(b, { ctl: null, done: [...before.done, ...r.done], skipped: [...before.skipped, ...r.skipped], left: r.left });
  if (r.error) {
    b.error = r.error;
    b.chapter = r.current;
    if (r.error.code !== 'stopped') console.error('Dịch hàng loạt:', r.error.code || r.error, r.error.detail || '');
  }
  b.io.changed();
  refresh();
  if (!view) toast(r.left.length ? 'Đã dừng dịch hàng loạt. Bấm nút góc dưới để xem lý do.' : `Đã dịch xong ${b.done.length} chương.`);
}

/** Mở lại bảng của lượt đang có. */
export function openBatch(b = batch) {
  if (view || !b) return;
  let ext = null;
  const s = sheet(`<h3>Dịch các chương chưa dịch</h3><p class="small muted">${esc(b.story.title)}</p><div class="b-main"></div>`, {
    onClose: () => {
      view = null;
      if (!batchRunning() && batch === b && !b.left.length) batch = null; // xong hết và đã xem
      refresh();
    },
  });
  const main = s.el.querySelector('.b-main');
  const skill = () => cleanSkill(b.io.settings.geminiSkill);
  const name = (c) => esc(c?.title || 'Chưa đặt tên');

  const render = () => {
    const n = b.done.length;
    const count = `<p><b>Đã dịch ${n}/${b.total} chương</b>${b.skipped.length ? ` · bỏ qua ${b.skipped.length}` : ''}</p><div class="progress"><i style="width:${((n + b.skipped.length) / b.total) * 100}%"></i></div>`;
    if (b.ctl) {
      const words = b.prog.text ? ` ${b.prog.text.length.toLocaleString('vi-VN')} ký tự` : '';
      main.innerHTML = `${count}<p role="status">${b.chapter ? `<b>${name(b.chapter)}</b><br>` : ''}${STAGES[b.prog.stage]}${words}${b.prog.step ? `<br><span class="small muted">${esc(b.prog.step)}</span>` : ''}</p>
        <p class="small muted">Bạn đóng bảng này và làm việc khác trong LilyEditor cũng được. Đừng tải lại trang hay đóng cửa sổ Gemini.</p>
        <div class="row"><button class="btn danger" data-a="stop">Dừng</button><button class="btn" data-a="show">Hiện Gemini</button>${logBtn}</div>`;
      return;
    }
    if (b.started && !b.left.length) {
      main.innerHTML = `${count}<p>Đã xong. Các chương này đang ở trạng thái Đang dịch, bạn đọc lại rồi bấm Lưu ở từng chương.</p><button class="btn pri block" data-a="close">Xong</button>`;
      return;
    }
    const ready = ext?.ok && !extOutdated(ext.version);
    const need = !ext ? '<div class="alert"><div class="grow">Đang tìm tiện ích…</div></div>'
      : !ready ? `<div class="alert warn">⚠<div class="grow">${extStatus(ext)}</div></div>`
        : !skill() ? '<div class="alert warn">⚠<div class="grow">Chưa đặt tên kỹ năng dịch truyện.</div></div>' : '';
    const can = ready && skill() ? '' : 'disabled';
    if (b.started) {
      const code = b.error?.code;
      const why = code === 'stopped' ? 'Bạn đã bấm Dừng.' : code === 'no-skill' ? NO_SKILL(skill()) : errorText(b.error);
      main.innerHTML = `${count}<div class="alert warn">⚠<div class="grow">${b.chapter ? `<b>${name(b.chapter)}</b>: ` : ''}${esc(why)}${b.error?.answer ? `<br><i>“${esc(b.error.answer.slice(0, 300))}”</i>` : ''}</div></div>${need}
        <div class="row"><button class="btn pri" data-a="resume" ${can}>Dịch tiếp ${b.left.length} chương</button>
        ${code !== 'stopped' && code !== 'no-skill' && b.left.length > 1 ? `<button class="btn" data-a="skip" ${can}>Bỏ qua chương này</button>` : ''}
        <button class="btn" data-a="end">Kết thúc</button>${logBtn}<button class="btn" data-a="settings">Cài đặt</button></div>`;
      return;
    }
    const from = Math.max(0, b.pool.findIndex((c) => c.id === b.from));
    const max = b.pool.length - from;
    main.innerHTML = `${need}<div class="field"><label>Bắt đầu từ</label><select class="inp" name="from">${b.pool.map((c, i) => `<option value="${c.id}" ${i === from ? 'selected' : ''}>${c.number != null ? `#${c.number} · ` : ''}${name(c)}</option>`).join('')}</select></div>
      <div class="field"><label>Số chương sẽ dịch (tối đa ${max})</label><input class="inp" type="number" name="count" min="1" max="${max}" value="${Math.min(b.count, max)}"></div>
      <p class="small muted">Kỹ năng: <b>${esc(skill() || 'chưa đặt')}</b>. Mỗi chương là một lượt hỏi, tính vào hạn mức Gemini của bạn. Dịch xong chương nào lưu chương đó; gặp lỗi thì dừng lại.</p>
      <div class="row"><button class="btn pri" data-a="run" ${can}>Bắt đầu dịch</button><button class="btn" data-a="settings">Cài đặt</button></div>`;
  };

  s.el.addEventListener('change', (e) => {
    if (e.target.name === 'from') { b.from = e.target.value; b.count = b.pool.length; render(); }
    if (e.target.name === 'count') b.count = Math.max(1, Math.floor(Number(e.target.value)) || 1);
  });
  s.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'run') {
      const from = Math.max(0, b.pool.findIndex((c) => c.id === b.from));
      b.left = b.pool.slice(from, from + b.count).map((c) => c.id);
      b.total = b.left.length;
      b.started = true;
      start(b);
    }
    if (a === 'resume') { if (b.error?.code === 'no-skill') b.allowNoSkill = true; start(b); }
    if (a === 'skip') { b.skipped = [...b.skipped, b.left[0]]; b.left = b.left.slice(1); start(b); }
    if (a === 'stop') { e.target.disabled = true; b.ctl?.abort(); }
    if (a === 'show') callExtension('show');
    if (a === 'end') { batch = null; s.close(); }
    if (a === 'close') s.close();
    if (a === 'settings') geminiSettingsSheet(b.io.settings, b.io.saveSettings, render);
    if (a === 'log') copyLog({ version: ext?.version, skill: skill(), length: b.chapter?.goc.length || 0, stage: b.ctl && b.prog.stage, error: b.error });
  });
  view = { render, close: s.close };
  refresh();
  pingExtension().then((r) => { ext = r; if (view) render(); });
}

/**
 * Chuẩn bị một lượt mới cho bộ truyện.
 * @param o {story, chapters, settings, saveSettings, load(id), save(id, text), changed()}
 *   chapters: các chương chưa dịch, theo thứ tự
 */
export function newBatch({ story, chapters, ...io }) {
  // Đang chạy thì chỉ xem được lượt đó; lượt dở của chính truyện này thì làm tiếp.
  if (batch && (batchRunning() || batch.story.id === story.id)) return openBatch(batch);
  openBatch({ story, pool: chapters, from: chapters[0].id, count: chapters.length, total: chapters.length, done: [], skipped: [], left: [], started: false, ctl: null, error: null, chapter: null, io });
}
