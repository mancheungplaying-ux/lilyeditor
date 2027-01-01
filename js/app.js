// LilyEditor — giai đoạn 1: thư viện, soạn thảo, tách chương, lưu.
import * as S from './store.js';
import { isMemoryOnly } from './db.js';
import { splitChapters, checkSequence, countWords, paragraphs, detectLanguage, tidyLines, headingAbove, displayTitle } from './splitter.js';
import { overview, paragraphRange } from './checks.js';
import { h, esc, icon, LOGO, sheet, ask, prompt, menu, toast, fmtTime, fmtDate, download, pickFile, slug } from './ui.js';
import { GEMINI_DEFAULTS } from './gemini.js';
import { translateSheet, geminiSettingsSheet } from './gemini-ui.js';
import { newBatch, batchRunning, batchStoryId } from './batch-ui.js';
import { needsTranslation } from './gemini-batch.js';
import { GL_PRESETS } from './gl-presets.js';
import { CLOUD_DEFAULTS } from './cloud-queue.js';
import { cloudQueueSheet, cloudSettingsSheet } from './cloud-ui.js';
import { buildDocxBytes, buildEpubBytes } from './export-books.js';
import { KINDS, listNames, buildIndex, findNames, markNames } from './names.js';
import { notebookView, chapterNamesSheet, scanInto, scanMessage } from './names-ui.js';
import { makeEditor } from './editor.js';
import * as Sync from './sync.js';

export const APP_VERSION = '0.6.0';
document.documentElement.dataset.version = APP_VERSION;

// ---------- Cài đặt ----------
const DEFAULTS = {
  mode: 'dich', theme: 'light', fontSize: 18, lineHeight: 1.7, lastByMode: {},
  smartQuotes: true, smartDash: true, autoSplit: true, nameMarks: true, paraGap: 1, abbrev: 'lt = Lâm Tuyết\ngn = Giang Nguyệt',
  ...GEMINI_DEFAULTS,
  ...CLOUD_DEFAULTS,
};
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem('lily.settings') || '{}')); } catch { /* không có localStorage */ }
const saveSettings = () => { try { localStorage.setItem('lily.settings', JSON.stringify(settings)); } catch { /* bỏ qua */ } };

function applyTheme() {
  const r = document.documentElement;
  r.classList.toggle('th-soft', settings.theme === 'soft');
  r.classList.toggle('th-dark', settings.theme === 'dark');
  r.classList.toggle('mode-viet', settings.mode === 'viet');
  r.style.setProperty('--fs', settings.fontSize + 'px');
  r.style.setProperty('--lh', settings.lineHeight);
  r.style.setProperty('--gap', settings.paraGap + 'em');
  const bg = getComputedStyle(r).getPropertyValue('--s').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#FFF8F6');
}
function setMode(m) { if (settings.mode !== m) { settings.mode = m; saveSettings(); } applyTheme(); }
function cycleTheme() {
  settings.theme = { light: 'soft', soft: 'dark', dark: 'light' }[settings.theme] || 'light';
  saveSettings(); applyTheme();
  toast({ light: 'Giao diện sáng', soft: 'Giao diện dịu mắt', dark: 'Giao diện tối' }[settings.theme]);
}
const MODE_NAME = { dich: 'Dịch truyện', viet: 'Viết truyện' };

// ---------- Khung & điều hướng ----------
const app = document.getElementById('app');
let leaveGuard = null;
let cleanup = [];
let cleanupLater = []; // đăng ký trong lúc dựng trang, trước khi gọi shell()
let skipGuard = false;
let flushOpen = null; // ghi nháp của chương đang mở
let handoff = null; // vừa tách chương: chương mới nhận con trỏ và chữ gõ trong lúc chuyển
let currentHash = location.hash;

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

window.addEventListener('hashchange', async () => {
  if (skipGuard) { skipGuard = false; currentHash = location.hash; return; }
  if (leaveGuard) {
    const ok = await leaveGuard();
    if (!ok) { skipGuard = true; location.hash = currentHash; return; }
  }
  currentHash = location.hash;
  route();
});

function shell({ top, body, nav = 'lib', fab = null, editor = false }) {
  for (const f of cleanup) f();
  cleanup = cleanupLater;
  cleanupLater = [];
  leaveGuard = null;
  Sync.setOpenDoc(null);
  document.body.className = editor ? 'editor-view' : '';
  app.innerHTML = '';
  const topEl = h(`<header class="top">${top}</header>`);
  const main = h('<main></main>');
  if (typeof body === 'string') main.innerHTML = body; else if (body) main.appendChild(body);
  app.append(topEl, main);
  const navMode = settings.mode;
  const navEl = h(`<nav class="nav">
    <button data-n="lib">${icon('lib')}<span>Thư viện</span></button>
    <button data-n="ed">${icon('edit')}<span>${navMode === 'dich' ? 'Dịch' : 'Viết'}</span></button>
    <button data-n="nb">${icon('book')}<span>Sổ tay</span></button>
    <button data-n="io">${icon('send')}<span>Đăng và xuất</span></button></nav>`);
  navEl.querySelector(`[data-n="${nav}"]`)?.classList.add('on');
  navEl.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const n = b.dataset.n;
    if (n === 'lib') go('#/');
    if (n === 'nb') { const m = location.hash.match(/^#\/(?:story|notebook)\/([^/?]+)/); go('#/notebook' + (m ? '/' + m[1] : '')); }
    if (n === 'io') go('#/io');
    if (n === 'ed') {
      const id = settings.lastByMode[settings.mode];
      const c = id && await S.getChapter(id);
      if (c && !c.trashedAt) go('#/ch/' + c.id); else { toast('Chưa mở chương nào. Chọn một bộ truyện trước.'); go('#/'); }
    }
  };
  app.appendChild(navEl);
  if (fab) {
    const f = h(`<button class="fab" aria-label="Thêm">${icon('plus')}</button>`);
    f.onclick = fab;
    app.appendChild(f);
  }
  if (isMemoryOnly() && !editor) main.prepend(h('<div class="alert warn">⚠<div class="grow">Bản xem thử: trình duyệt này không cho lưu dữ liệu lâu dài, tải lại trang sẽ mất. Dùng bản cài đặt để lưu thật.</div></div>'));
  window.scrollTo(0, 0);
  return { top: topEl, main };
}

async function route() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  try {
    if (!parts.length) return await viewLibrary();
    if (parts[0] === 'story') return await viewStory(parts[1], parts[2] || 'chapters');
    if (parts[0] === 'ch') return await viewEditor(parts[1], params);
    if (parts[0] === 'import') return await viewImport(params);
    if (parts[0] === 'io') return await viewIO();
    if (parts[0] === 'notebook') return await viewNotebook(parts[1]);
    go('#/');
  } catch (err) {
    console.error(err);
    shell({ top: '<h1>Có lỗi</h1>', body: `<div class="empty"><h2>Không mở được trang này</h2><p>${esc(err.message)}</p><a href="#/">Về Thư viện</a></div>` });
  }
}

const themeBtn = `<button class="ib" data-act="theme" aria-label="Đổi giao diện">${icon('theme')}</button>`;
function bindTop(top, handlers) {
  top.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'theme') return cycleTheme();
    handlers[b.dataset.act]?.(b);
  });
}

// ---------- Thư viện ----------
async function viewLibrary() {
  applyTheme();
  const mode = settings.mode;
  const stories = (await S.listStories()).filter((s) => s.type === mode);
  const info = new Map();
  for (const s of stories) {
    const chs = await S.listChapters(s.id);
    info.set(s.id, {
      total: chs.length,
      done: chs.filter(S.isTranslated).length,
      words: chs.reduce((n, c) => n + S.chapterWords(s, c), 0),
    });
  }
  const lastId = settings.lastByMode[mode];
  const last = lastId && await S.getChapter(lastId);
  const lastStory = last && !last.trashedAt && stories.find((s) => s.id === last.storyId);
  const todayWords = mode === 'viet' ? await S.getTodayWords() : 0;
  const filters = ['Tất cả', ...S.STORY_STATUS[mode].slice(0, mode === 'dich' ? 4 : 3)];
  let filter = 'Tất cả', q = '';

  const body = h(`<div>
    <div class="seg" role="tablist"><button data-m="dich">Dịch truyện</button><button data-m="viet">Viết truyện</button></div>
    <div style="height:8px"></div>
    <label class="search">${icon('search')}<input type="search" placeholder="Tìm bộ truyện" aria-label="Tìm bộ truyện"></label>
    <div class="cont"></div>
    <div class="chips"></div>
    <div class="list"></div>
  </div>`);
  body.querySelector(`[data-m="${mode}"]`).classList.add('on');
  body.querySelector('.seg').onclick = (e) => {
    const m = e.target.closest('button')?.dataset.m;
    if (m && m !== mode) { setMode(m); viewLibrary(); }
  };
  const cont = body.querySelector('.cont');
  if (lastStory) {
    const b = h(`<button class="card press"><div class="cover">${icon('edit')}</div><div class="grow"><div class="small muted">${mode === 'dich' ? 'Tiếp tục dịch' : 'Tiếp tục viết'}</div><div class="t" style="font-weight:700">${esc(last.title)}</div><div class="small muted">${esc(lastStory.title)}${mode === 'viet' ? ` · hôm nay ${todayWords} chữ` : ''}</div></div>${icon('next')}</button>`);
    b.onclick = () => go('#/ch/' + last.id);
    cont.appendChild(b);
  }
  const chips = body.querySelector('.chips');
  const list = body.querySelector('.list');
  const renderList = () => {
    chips.innerHTML = filters.map((f) => `<button class="chip ${f === filter ? 'on' : ''}">${esc(f)}</button>`).join('');
    const shown = stories.filter((s) => (filter === 'Tất cả' || s.status === filter) && (!q || (s.title + ' ' + s.titleGoc + ' ' + s.author + ' ' + s.originalAuthor).toLowerCase().includes(q)));
    if (!stories.length) {
      list.innerHTML = `<div class="empty"><h2>Chưa có bộ truyện ${mode === 'dich' ? 'dịch' : 'viết'} nào</h2><p>Tạo bộ đầu tiên${mode === 'dich' ? ', nhập bản gốc từ tệp .txt, hoặc thử bộ mẫu.' : '.'}</p>
        <button class="btn pri" data-a="new">Tạo bộ truyện đầu tiên</button>
        ${mode === 'dich' ? '<button class="btn" data-a="import">Nhập từ .txt</button><button class="btn" data-a="beta">Nhập bản dịch có sẵn để beta</button><button class="btn tonal" data-a="sample">Thử bộ mẫu “Trăng trên sông”</button>' : '<button class="btn" data-a="import">Nhập chương từ .txt</button>'}</div>`;
      return;
    }
    if (!shown.length) { list.innerHTML = '<div class="empty">Không có bộ truyện nào khớp.</div>'; return; }
    list.innerHTML = shown.map((s) => {
      const i = info.get(s.id);
      const meta = mode === 'dich'
        ? `${i.done}/${i.total} chương đã dịch · ${esc(s.status)}`
        : `${i.total} chương · ${i.words.toLocaleString('vi-VN')} chữ · ${esc(s.status)}`;
      return `<button class="item" data-id="${s.id}"><div class="cover">${esc((s.title || '?').trim()[0] || '?')}</div><div class="grow"><div class="t">${esc(s.title)}</div><div class="m">${meta}</div><div class="m">Sửa ${fmtDate(s.updatedAt)}</div></div></button>`;
    }).join('');
  };
  chips.onclick = (e) => { const b = e.target.closest('.chip'); if (b) { filter = b.textContent; renderList(); } };
  body.querySelector('input').oninput = (e) => { q = e.target.value.trim().toLowerCase(); renderList(); };
  list.onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'new') return newStorySheet(mode);
    if (a === 'import') return go('#/import?side=' + (mode === 'dich' ? 'goc' : 'content'));
    if (a === 'beta') return go('#/import?side=dich&beta=1');
    if (a === 'sample') return loadSample();
    const it = e.target.closest('.item'); if (it) go('#/story/' + it.dataset.id);
  };
  renderList();

  const { top } = shell({
    top: `<div class="brand">${LOGO}<h1>LilyEditor</h1></div><span class="grow"></span><span class="modetag">${MODE_NAME[mode]}</span>${themeBtn}`,
    body, nav: 'lib',
    fab: async () => {
      const v = await menu('Thêm', mode === 'dich'
        ? [{ icon: 'plus', label: 'Truyện dịch mới', value: 'new' }, { icon: 'file', label: 'Nhập bản gốc từ .txt hoặc dán', value: 'import' }, { icon: 'edit', label: 'Nhập bản dịch có sẵn để beta', value: 'beta' }, { icon: 'book', label: 'Thêm bộ mẫu “Trăng trên sông”', value: 'sample' }]
        : [{ icon: 'plus', label: 'Truyện viết mới', value: 'new' }, { icon: 'file', label: 'Nhập chương từ .txt hoặc dán', value: 'import' }]);
      if (v === 'new') newStorySheet(mode);
      if (v === 'import') go('#/import?side=' + (mode === 'dich' ? 'goc' : 'content'));
      if (v === 'beta') go('#/import?side=dich&beta=1');
      if (v === 'sample') loadSample();
    },
  });
  bindTop(top, {});
}

function storyForm(s, type, full = true) {
  const st = S.STORY_STATUS[type].map((x) => `<option ${s.status === x ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const glOpts = GL_PRESETS.map((p) => `<option value="${esc(p.id)}" ${(s.glStyle || 'gl_hien_dai') === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const f = (k, label, ph = '') => `<div class="field"><label>${label}</label><input class="inp" name="${k}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}"></div>`;
  return `${f('title', 'Tên truyện', type === 'dich' ? 'Tên dịch' : '')}
    ${type === 'dich' ? f('titleGoc', 'Tên gốc') + f('originalAuthor', 'Tác giả gốc') + (full ? f('translator', 'Người dịch', 'LilyTeam') : '') + f('source', 'Link nguồn', 'https://') : f('author', 'Tác giả')}
    ${type === 'dich' ? `<div class="field"><label>Bối cảnh Bách hợp (Trung → Việt)</label><select class="inp" name="glStyle">${glOpts}</select></div>` : ''}
    ${full ? f('genres', 'Thể loại', 'Bách Hợp, Học đường…') : ''}
    <div class="field"><label>Trạng thái</label><select class="inp" name="status">${st}</select></div>
    ${full && type === 'dich' ? `<div class="field"><label>Ghi chú bộ truyện (Story Notes — tự gửi kèm khi dịch nền)</label><textarea class="inp" name="storyNotes" rows="4" placeholder="1. Ngôi kể & giọng văn&#10;2. Nhân vật & xưng hô từng cặp&#10;3. Diễn biến gần nhất...">${esc(s.storyNotes || '')}</textarea></div>` : ''}
    ${full ? `<div class="field"><label>Tóm tắt</label><textarea class="inp" name="summary" rows="3">${esc(s.summary || '')}</textarea></div>` : ''}`;
}
const readForm = (el) => Object.fromEntries([...el.querySelectorAll('[name]')].map((i) => [i.name, i.value.trim()]));

function newStorySheet(type) {
  const s = sheet(`<h3>${type === 'dich' ? 'Truyện dịch mới' : 'Truyện viết mới'}</h3><form>${storyForm({}, type, false)}<button class="btn pri block">Tạo bộ truyện</button><p class="small muted">Người dịch, thể loại, tóm tắt thêm sau ở tab Thông tin.</p></form>`);
  s.el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const data = readForm(s.el);
    if (!data.title) { s.el.querySelector('[name=title]').focus(); return toast('Cần nhập tên truyện.'); }
    const story = await S.createStory({ ...data, type });
    s.close();
    go('#/story/' + story.id);
  };
}

async function loadSample() {
  const [goc, dich] = await Promise.all(['samples/ban-goc.txt', 'samples/ban-dich.txt'].map((u) => fetch(u).then((r) => r.text())));
  const pd = splitChapters(dich);
  const story = await S.createStory({ type: 'dich', title: pd.meta.title || 'Trăng trên sông', titleGoc: '江上月', originalAuthor: pd.meta.originalAuthor || '', translator: pd.meta.translator || '', genres: 'Bách Hợp, Học đường', summary: 'Bộ truyện mẫu 10 chương để thử chế độ Dịch truyện (có lỗi cài sẵn).' });
  await S.importChapters(story, splitChapters(goc).chapters, 'goc', 'Chưa dịch');
  await S.importChapters(story, pd.chapters, 'dich', 'Đã dịch');
  toast('Đã thêm bộ mẫu “Trăng trên sông”.');
  setMode('dich');
  go('#/story/' + story.id);
}

// ---------- Trang bộ truyện ----------
async function viewStory(id, tab) {
  const story = await S.getStory(id);
  if (!story || story.trashedAt) { toast('Không tìm thấy bộ truyện.'); return go('#/'); }
  setMode(story.type);
  const isDich = story.type === 'dich';
  const chapters = await S.listChapters(id);
  const body = h(`<div>
    <div class="row" style="flex-wrap:nowrap;gap:10px;margin-bottom:6px"><div class="cover">${esc(story.title.trim()[0] || '?')}</div>
      <div class="grow"><div class="small muted">${esc(isDich ? [story.titleGoc, story.originalAuthor].filter(Boolean).join(' · ') : story.author)}</div>
      <div class="small"><span class="status" data-s="${esc(story.status)}">${esc(story.status)}</span> <span class="muted">${chapters.length} chương${isDich ? ` · ${chapters.filter(S.isTranslated).length} đã dịch` : ''}</span></div></div></div>
    <div class="tabs"><button data-t="chapters">Chương</button><button data-t="notebook">Sổ tay</button><button data-t="info">Thông tin</button></div>
    <div class="tabbody"></div></div>`);
  body.querySelector(`[data-t="${tab}"]`)?.classList.add('on');
  body.querySelector('.tabs').onclick = (e) => { const t = e.target.closest('button')?.dataset.t; if (t === 'notebook') return go('#/notebook/' + id); if (t) { skipGuard = true; location.hash = `#/story/${id}${t === 'info' ? '/info' : ''}`; viewStory(id, t); } };
  const tb = body.querySelector('.tabbody');

  if (tab === 'info') {
    tb.innerHTML = `<form>${storyForm(story, story.type)}<div class="row"><button class="btn pri" type="submit">Lưu thông tin</button><span class="grow"></span><button class="btn danger" type="button" data-a="del">${icon('trash')} Xoá bộ truyện</button></div></form>`;
    tb.querySelector('form').onsubmit = async (e) => { e.preventDefault(); await S.updateStory(story, readForm(tb)); toast('Đã lưu thông tin.'); viewStory(id, 'info'); };
    tb.querySelector('[data-a="del"]').onclick = async () => {
      const ok = await ask(`Chuyển “${story.title}” vào thùng rác? Có thể khôi phục trong 30 ngày.`, [{ label: 'Huỷ', value: false }, { label: 'Xoá', value: true, kind: 'pri' }]);
      if (!ok) return;
      await S.trashStory(story);
      go('#/');
      toast('Đã chuyển vào thùng rác.', { label: 'Hoàn tác', run: async () => { await S.restoreStory(story); go('#/story/' + id); } });
    };
  } else {
    const seq = S.sequenceWarnings(chapters);
    const ov = new Map(isDich ? chapters.map((c) => [c.id, overview(c.goc, c.dich)]) : []);
    const withAlerts = isDich ? chapters.filter((c) => ov.get(c.id).alerts.some((a) => a.level === 'warn')).length : 0;
    let html = '';
    for (const w of seq) html += `<div class="alert warn">⚠<div class="grow">${esc(w.text)}</div></div>`;
    if (withAlerts) html += `<div class="alert warn">⚠<div class="grow">${withAlerts}/${chapters.length} chương còn lưu ý cần xem (tô vàng).</div></div>`;
    if (!chapters.length) {
      html += `<div class="empty"><h2>Chưa có chương nào</h2><button class="btn pri" data-a="new">Chương mới</button><button class="btn" data-a="import">${isDich ? 'Nhập bản gốc' : 'Nhập từ .txt'}</button></div>`;
    }
    const todo = isDich ? chapters.filter(needsTranslation) : [];
    if (batchRunning() && batchStoryId() === id) html += '<button class="btn block" data-a="batch">Đang dịch hàng loạt · Xem</button>';
    else if (todo.length) html += `<div class="row" style="margin-bottom:8px"><button class="btn grow" data-a="batch">Dịch ${todo.length} chương (Tiện ích)</button><button class="btn pri grow" data-a="cloud">Dịch nền Cloud / Antigravity</button></div>`;
    else if (isDich && story.cloudNovelId) html += '<button class="btn block" data-a="cloud" style="margin-bottom:8px">Đồng bộ kết quả dịch nền Cloud</button>';
    html += '<div class="list">' + chapters.map((c) => {
      let meta, warn = false;
      if (isDich) {
        const p = S.chapterProgress(c);
        const o = ov.get(c.id);
        const n = o.alerts.filter((a) => a.level === 'warn').length;
        warn = n > 0;
        meta = `${p.goc ? `${p.dich}/${p.goc} đoạn dịch` : p.dich ? `${p.dich} đoạn, không có bản gốc` : 'Chưa có chữ'}${n ? ` · ${n} lưu ý` : ''}`;
      } else {
        meta = `${countWords(c.content).toLocaleString('vi-VN')} chữ${c.outline ? ' · ' + esc(c.outline.split('\n')[0]) : ''}`;
      }
      return `<div class="item ${warn ? 'warn' : ''}" data-id="${c.id}" role="button" tabindex="0"><div class="num">${c.number ?? '·'}</div><div class="grow"><div class="t">${esc(c.title || 'Chưa đặt tên')}</div><div class="m">${meta}${c.dirty ? ' · chưa bấm Lưu' : ''}</div></div><span class="status" data-s="${esc(c.status)}">${esc(c.status)}</span><button class="ib" data-more="${c.id}" aria-label="Tuỳ chọn chương">${icon('more')}</button></div>`;
    }).join('') + '</div>';
    tb.innerHTML = html;
    tb.onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'new') return newChapter(story);
      if (a === 'batch') return batchSheet(story, todo);
      if (a === 'cloud') return cloudQueueSheet({
        story, chapters: todo, allChapters: chapters, settings, saveSettings,
        updateStory: S.updateStory, saveResult: saveBatchResult,
        changed: async () => {
          if (location.hash !== '#/story/' + story.id) return;
          const y = window.scrollY;
          await viewStory(story.id, 'chapters');
          window.scrollTo(0, y);
        },
      });
      if (a === 'import') return go(`#/import?story=${id}&side=${isDich ? 'goc' : 'content'}`);
      const more = e.target.closest('[data-more]');
      if (more) return chapterMenu(story, chapters.find((c) => c.id === more.dataset.more), () => viewStory(id, 'chapters'));
      const it = e.target.closest('.item'); if (it) go('#/ch/' + it.dataset.id);
    };
  }

  const { top } = shell({
    top: `<button class="ib" data-act="back" aria-label="Quay lại">${icon('back')}</button><h1>${esc(story.title)}</h1>${themeBtn}<button class="ib" data-act="more" aria-label="Tuỳ chọn">${icon('more')}</button>`,
    body, nav: 'lib',
    fab: async () => {
      const v = await menu('Thêm vào bộ truyện', isDich
        ? [{ icon: 'plus', label: 'Chương mới', value: 'new' }, { icon: 'file', label: 'Nhập bản gốc (.txt hoặc dán)', value: 'goc' }, { icon: 'file', label: 'Nhập bản dịch (.txt hoặc dán)', value: 'dich' }]
        : [{ icon: 'plus', label: 'Chương mới', value: 'new' }, { icon: 'file', label: 'Nhập chương (.txt hoặc dán)', value: 'content' }]);
      if (v === 'new') newChapter(story);
      else if (v) go(`#/import?story=${id}&side=${v}`);
    },
  });
  bindTop(top, {
    back: () => go('#/'),
    more: async () => {
      const v = await menu(story.title, [
        { icon: 'list', label: 'Sắp xếp lại theo số chương', value: 'sort' },
        { icon: 'send', label: 'Xuất bộ truyện', value: 'export' },
        { icon: 'tag', label: 'Thông tin bộ truyện', value: 'info' },
      ]);
      if (v === 'sort') {
        const sorted = [...chapters].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9));
        for (let i = 0; i < sorted.length; i++) await S.updateChapter(sorted[i], { order: i + 1 });
        toast('Đã sắp xếp theo số chương.'); viewStory(id, 'chapters');
      }
      if (v === 'export') exportSheet(story);
      if (v === 'info') { skipGuard = true; location.hash = `#/story/${id}/info`; viewStory(id, 'info'); }
    },
  });
}

// ----- Dịch lần lượt các chương chưa dịch -----
/** Ghi bản dịch vừa nhận. Trả về false nếu chương đã có bản dịch (người dùng hoặc máy khác vừa thêm). */
async function saveBatchResult(id, text) {
  // Chương có thể đang mở trong trình soạn thảo: đợi nó ghi nháp xong rồi cập nhật cả màn hình.
  const doc = () => { const d = Sync.getOpenDoc(); return d?.id === id ? d : null; };
  while (doc() && !doc().get()) await new Promise((r) => setTimeout(r, 200));
  const c = await S.getChapter(id);
  if (!needsTranslation(c)) return false;
  await S.saveDraft(c, { dich: text, ...(c.status === 'Chưa dịch' ? { status: 'Đang dịch' } : {}) });
  doc()?.apply(structuredClone(c));
  return true;
}
function batchSheet(story, chapters) {
  newBatch({
    story, chapters, settings, saveSettings, load: S.getChapter, save: saveBatchResult,
    changed: async () => {
      // Đang xem danh sách chương thì cập nhật tại chỗ, giữ nguyên vị trí cuộn.
      if (location.hash !== '#/story/' + story.id) return;
      const y = window.scrollY;
      await viewStory(story.id, 'chapters');
      window.scrollTo(0, y);
    },
  });
}

async function newChapter(story) {
  const c = await S.createChapter(story);
  go('#/ch/' + c.id);
}

async function chapterMenu(story, c, refresh) {
  const v = await menu(c.title || 'Chương', [
    { icon: 'tag', label: 'Đổi trạng thái', value: 'status' },
    { icon: 'edit', label: 'Đổi tên chương', value: 'rename' },
    { icon: 'list', label: 'Đổi số chương', value: 'number' },
    { icon: 'up', label: 'Chuyển lên trên', value: 'up' },
    { icon: 'down', label: 'Chuyển xuống dưới', value: 'down' },
    { icon: 'trash', label: 'Xoá chương', value: 'del', danger: true },
  ]);
  if (!v) return;
  if (v === 'status') {
    const s = await menu('Trạng thái chương', S.CHAPTER_STATUS[story.type].map((x) => ({ label: x, value: x, on: x === c.status })));
    if (s) await S.updateChapter(c, { status: s });
  }
  if (v === 'rename') { const t = await prompt('Tên chương', c.title); if (t) await S.updateChapter(c, { title: t }); }
  if (v === 'number') {
    const t = await prompt('Số chương', c.number ?? '', 'Ví dụ 12 hoặc 8.5');
    if (t !== null) { const n = t === '' ? null : Number(t.replace(',', '.')); if (t !== '' && Number.isNaN(n)) return toast('Số chương không hợp lệ.'); await S.updateChapter(c, { number: n }); }
  }
  if (v === 'up') await S.moveChapter(c, -1);
  if (v === 'down') await S.moveChapter(c, 1);
  if (v === 'del') {
    await S.trashChapter(c);
    toast('Đã xoá chương.', { label: 'Hoàn tác', run: async () => { await S.restoreChapter(c); refresh(); } });
  }
  refresh();
}

// ---------- Trình soạn thảo ----------
async function viewEditor(id, params) {
  let c = await S.getChapter(id);
  if (!c || c.trashedAt) { toast('Không tìm thấy chương.'); return go('#/'); }
  const story = await S.getStory(c.storyId);
  setMode(story.type);
  settings.lastByMode[story.type] = c.id; saveSettings();
  const isDich = story.type === 'dich';
  const siblings = await S.listChapters(story.id);
  const idx = siblings.findIndex((x) => x.id === c.id);
  let tab = params.get('tab') || (isDich ? (c.dich || !c.goc ? 'dich' : 'overview') : 'content');
  let ta = null; // vùng chữ đang soạn
  let taField = null; // trường của vùng chữ đó (tab có thể đã đổi khi ghi nháp)
  let pending = false, timer = null, lastWords = countWords(c.content);

  const body = h(`<div>${isDich ? '<div class="ed-tabs"><div class="seg"><button data-t="overview">Tổng quát</button><button data-t="dich">Bản dịch</button><button data-t="goc">Bản gốc</button></div></div>' : ''}<div class="ed-wrap"></div></div>`);
  const wrap = body.querySelector('.ed-wrap');

  const { top } = shell({
    top: `<button class="ib" data-act="back" aria-label="Về danh sách chương">${icon('back')}</button>
      <div class="grow" style="min-width:0"><h1 class="chtitle"></h1><div class="savelbl"></div></div>
      <button class="savebtn" data-act="save">Lưu</button>${themeBtn}<button class="ib" data-act="more" aria-label="Tuỳ chọn">${icon('more')}</button>`,
    body, nav: 'ed', editor: true,
  });
  const lbl = top.querySelector('.savelbl');
  const saveBtn = top.querySelector('.savebtn');
  const updateLabel = (txt) => {
    top.querySelector('.chtitle').textContent = c.title || 'Chưa đặt tên';
    lbl.textContent = txt || (c.dirty ? 'Tự lưu nháp · chưa bấm Lưu' : c.savedAt ? `Đã lưu lúc ${fmtTime(c.savedAt)}` : 'Chưa có thay đổi');
    saveBtn.classList.toggle('saved', !c.dirty);
    saveBtn.textContent = c.dirty ? 'Lưu' : 'Đã lưu';
  };
  updateLabel();

  const fieldFor = () => (tab === 'dich' ? 'dich' : tab === 'gocedit' ? 'goc' : 'content');
  let saving = 0; // đang ghi xuống máy: đồng bộ không được chen vào
  const guard = async (fn) => { saving++; try { return await fn(); } finally { saving--; } };
  const flush = () => guard(async () => {
    if (!pending) return;
    pending = false; clearTimeout(timer);
    const patch = {};
    if (ta) patch[taField] = ta.value;
    const ti = wrap.querySelector('.ed-title');
    if (ti) patch[taField === 'goc' ? 'titleGoc' : 'title'] = ti.value;
    await S.saveDraft(c, patch);
    if (!isDich) { const w = countWords(c.content); await S.addTodayWords(w - lastWords); lastWords = w; }
    updateLabel();
  });
  flushOpen = flush;
  const schedule = () => { pending = true; lbl.textContent = 'Đang lưu nháp…'; clearTimeout(timer); timer = setTimeout(flush, 700); };
  const commit = async () => { await flush(); await guard(() => S.commitChapter(c)); updateLabel(); toast('Đã lưu một phiên bản chính thức.'); };

  // Bản sửa từ máy khác tới khi chương đang mở.
  Sync.setOpenDoc({
    id: c.id,
    get: () => (pending || saving ? null : c),
    apply: (rec) => {
      const before = taField && c[taField], title = taField === 'goc' ? 'titleGoc' : 'title';
      Object.assign(c, rec);
      if (!isDich) lastWords = countWords(c.content);
      updateLabel();
      if (!ta) return renderTab();
      if (c[taField] !== before) {
        const pos = ta.selectionStart, y = window.scrollY;
        ta.value = shown();
        ta.setSelectionRange(pos, pos);
        refresh(); window.scrollTo(0, y);
        toast('Chương này vừa được cập nhật từ máy khác.');
      }
      const ti = wrap.querySelector('.ed-title');
      if (ti && ti.value !== c[title]) ti.value = c[title];
    },
  });

  leaveGuard = async () => {
    await flush();
    if (!c.dirty) return true;
    const v = await ask('Chương này chưa bấm Lưu. Bản nháp vẫn được giữ trên máy.', [
      { label: 'Ở lại', value: 'stay' }, { label: 'Rời đi', value: 'leave' }, { label: 'Lưu rồi rời', value: 'save', kind: 'pri' }]);
    if (v === 'save') { await commit(); return true; }
    return v === 'leave';
  };
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); commit(); } };
  document.addEventListener('keydown', onKey);
  cleanup.push(() => { flush(); flushOpen = null; document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); document.removeEventListener('keydown', onKey); });

  // Ẩn thanh trên khi cuộn xuống
  let lastY = 0;
  const onScroll = () => { const y = window.scrollY; document.body.classList.toggle('hidebars', y > lastY && y > 80); lastY = y; };
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanup.push(() => window.removeEventListener('scroll', onScroll));
  // Thanh công cụ bám trên bàn phím
  const vv = window.visualViewport;
  const onVV = () => { if (vv) document.body.style.setProperty('--kb', Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px'); };
  vv?.addEventListener('resize', onVV); vv?.addEventListener('scroll', onVV);
  cleanup.push(() => { vv?.removeEventListener('resize', onVV); vv?.removeEventListener('scroll', onVV); document.body.style.removeProperty('--kb'); });

  // ----- Chèn chữ (giữ được Hoàn tác) -----
  let replacing = false;
  const insert = (text, sel) => {
    if (!ta) return;
    replacing = true;
    ta.insertText(text);
    replacing = false;
    if (sel) ta.setSelectionRange(ta.selectionEnd - sel, ta.selectionEnd - sel);
  };
  const wrapSel = (a, b) => {
    const s = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    insert(a + s + b, s ? 0 : b.length);
  };
  /** Chữ đưa vào ô soạn: bỏ dòng trống, khoảng cách đoạn do giao diện lo. Bản gốc thì để nguyên như lúc dán. */
  const shown = () => (taField === 'goc' ? c.goc || '' : tidyLines(c[taField]));
  const lineStart = () => ta.selectionStart === 0 || ta.value[ta.selectionStart - 1] === '\n';
  const abbrevMap = () => new Map(settings.abbrev.split('\n').map((l) => l.split('=').map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && p[1]));

  // ----- Gõ dòng "Chương 12" rồi Enter: tự tách chương -----
  const splitHere = async (cut) => {
    // Ô tạm giữ con trỏ (và bàn phím điện thoại), nhận chữ gõ tiếp cho tới khi chương mới mở xong.
    const bridge = h('<textarea class="bridge" aria-hidden="true" tabindex="-1"></textarea>');
    document.body.appendChild(bridge); bridge.focus({ preventScroll: true });
    try {
      await flush();
      const { chapter, undo } = await guard(() => S.splitChapter(story, c, taField, cut));
      handoff = { id: chapter.id, bridge, undo, focusMode: document.body.classList.contains('focus') };
      leaveGuard = null; // bản nháp đã ghi, không cần hỏi "chưa bấm Lưu"
      go('#/ch/' + chapter.id + (isDich ? '?tab=dich' : ''));
    } catch (err) {
      console.error(err);
      bridge.remove(); ta?.focus({ preventScroll: true });
      toast('Chưa tách được chương. Chữ của bạn vẫn còn nguyên.');
    }
  };
  /** Tiêu đề ở ngay đầu một chương chưa đặt tên: lấy làm tên chương thay vì tạo thêm chương. */
  const adoptHeading = ({ heading }, pos) => {
    if (c.title.trim() && !/^chương\s+[\d.,]+$/iu.test(c.title.trim())) return;
    const old = { title: c.title, number: c.number };
    const setHead = (p) => { Object.assign(c, p); wrap.querySelector('.ed-title').value = c.title; schedule(); updateLabel('Đang lưu nháp…'); };
    ta.setSelectionRange(0, pos); insert('');
    setHead({ title: displayTitle(heading), number: heading.number ?? c.number });
    toast(`Đã đặt tên chương: ${c.title}`, { label: 'Hoàn tác', run: () => {
      if (!ta?.isConnected || tab === 'gocedit') return;
      ta.setSelectionRange(0, 0); insert(heading.raw + '\n'); setHead(old);
    } });
  };

  const onTextInput = (e) => {
    refresh();
    schedule();
    if (!replacing && settings.autoSplit && tab !== 'gocedit' && (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak')) {
      const pos = ta.selectionStart, cut = headingAbove(ta.value, pos);
      if (cut) return cut.before ? splitHere(cut) : adoptHeading(cut, pos);
    }
    if (replacing || e.inputType !== 'insertText' || !e.data) return;
    const pos = ta.selectionStart, v = ta.value;
    if (settings.smartQuotes && e.data === '"') {
      const prev = v[pos - 2];
      ta.setSelectionRange(pos - 1, pos);
      insert(!prev || /[\s(\[—–-]/.test(prev) ? '“' : '”');
      return;
    }
    if (settings.smartDash && e.data === ' ' && v[pos - 2] === '-' && (pos === 2 || v[pos - 3] === '\n')) {
      ta.setSelectionRange(pos - 2, pos);
      insert('— ');
      return;
    }
    if (/^[\s,.!?;:…”)]$/.test(e.data)) {
      const m = v.slice(0, pos - 1).match(/(^|[^\p{L}\p{N}])([\p{L}\p{N}]+)$/u);
      const map = abbrevMap();
      if (m && map.has(m[2])) {
        const start = pos - 1 - m[2].length;
        ta.setSelectionRange(start, pos - 1);
        insert(map.get(m[2]));
        ta.setSelectionRange(ta.selectionStart + 1, ta.selectionStart + 1);
      }
    }
  };
  // ----- Tô màu tên riêng: trình duyệt tô thẳng lên chữ, không đụng vào nội dung đang gõ -----
  let nameIndex, gocIndex;
  const loadNames = () => { const l = listNames(story); nameIndex = buildIndex(l); gocIndex = buildIndex(l, 'goc'); };
  loadNames();
  const clearMarks = () => { for (const k of Object.keys(KINDS)) globalThis.CSS?.highlights?.delete('nm-' + k); };
  cleanup.push(clearMarks);
  const paintNames = () => {
    clearMarks();
    if (!ta || !settings.nameMarks || !globalThis.CSS?.highlights) return;
    const by = Object.fromEntries(Object.keys(KINDS).map((k) => [k, new Highlight()]));
    for (const f of findNames(ta.value, tab === 'gocedit' ? gocIndex : nameIndex)) (by[f.entry.kind] || by.khac).add(ta.rangeOf(f.start, f.end));
    for (const [k, v] of Object.entries(by)) CSS.highlights.set('nm-' + k, v);
  };
  const namesChanged = () => { loadNames(); if (ta) refresh(); else renderTab(); };
  const jumpToName = (name, from = ta.selectionEnd) => {
    const all = findNames(ta.value, nameIndex).filter((f) => f.entry.name === name);
    const f = all.find((x) => x.start >= from) || all[0];
    if (f) selectRange(f.start, f.end); else toast(`Không thấy “${name}” trong chương này.`);
  };
  const openNames = async () => {
    if (isDich && tab !== 'dich') { tab = 'dich'; renderTab(); }
    await flush();
    chapterNamesSheet({
      story, found: findNames(ta.value, nameIndex), selected: ta.value.slice(ta.selectionStart, ta.selectionEnd), marks: settings.nameMarks,
      setMarks: (on) => { settings.nameMarks = on; saveSettings(); refresh(); },
      jump: (entry) => jumpToName(entry.name),
      scan: async () => { const n = await scanInto(story, [c]); namesChanged(); toast(scanMessage(n)); },
      changed: namesChanged,
    });
  };
  const refresh = () => { if (ta) { paintNames(); updateFoot(); } };
  const updateFoot = () => {
    const f = wrap.querySelector('.edfoot'); if (!f || !ta) return;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    const w = countWords(ta.value);
    f.textContent = `${w.toLocaleString('vi-VN')} chữ${sel ? ` · đang chọn ${countWords(sel)} chữ` : ''}`;
    const g = wrap.querySelector('.goalbar');
    if (g && c.wordGoal) { g.querySelector('i').style.width = Math.min(100, (w / c.wordGoal) * 100) + '%'; g.querySelector('.gtxt').textContent = `${w.toLocaleString('vi-VN')}/${c.wordGoal.toLocaleString('vi-VN')} chữ`; }
  };
  const selectRange = (a, b) => {
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(a, b);
    const y = ta.rangeOf(a, b).getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: Math.max(0, y - window.innerHeight / 3), behavior: 'smooth' });
  };

  // ----- Bản gốc tương ứng khi soạn bản dịch -----
  let gocStrip = null;
  const dichIndexAtCaret = () => {
    const before = ta.value.slice(0, ta.selectionStart).split('\n');
    let k = 0;
    before.forEach((l, i) => { const t = l.trim(); if ((t || i === before.length - 1) && t !== '* * *' && !/^\s*[(（\[]\s*ghi chú/i.test(t)) k++; });
    return Math.max(1, k);
  };
  const updateStrip = () => {
    if (!gocStrip || !ta) return;
    const pg = paragraphs(c.goc).filter((p) => p !== '* * *');
    const n = dichIndexAtCaret();
    gocStrip.querySelector('span').textContent = pg[n - 1] ? `Gốc §${n}: ${pg[n - 1]}` : `Gốc §${n}: (không có đoạn tương ứng)`;
  };

  // ----- Thanh công cụ -----
  const tools = h('<div class="tools" role="toolbar" aria-label="Công cụ soạn thảo"></div>');
  const T = (key, label, title) => `<button data-k="${key}" title="${esc(title)}" aria-label="${esc(title)}">${label}</button>`;
  const prevNext = `${T('prev', icon('back'), 'Chương trước')}${T('next', icon('next'), 'Chương sau')}<span class="sep"></span>`;
  const common = `${T('undo', icon('undo'), 'Hoàn tác')}${T('redo', icon('redo'), 'Làm lại')}<span class="sep"></span>${T('scene', '✱✱✱', 'Ngắt cảnh * * *')}${T('b', '<b>B</b>', 'In đậm')}${T('i', '<i>I</i>', 'In nghiêng')}`;
  const renderTools = () => {
    if (isDich) {
      tools.innerHTML = prevNext + T('gemini', 'Gemini', 'Dịch bằng Gemini') + T('names', 'Tên riêng', 'Tên riêng trong chương') + (ta ? `${common}${T('note', icon('note'), 'Ghi chú dịch giả')}${tab === 'dich' ? T('gocline', 'Gốc', 'Hiện đoạn gốc tương ứng') : ''}${T('find', icon('search'), 'Tìm và thay')}` : '');
    } else {
      tools.innerHTML = `${T('focus', icon('focus'), 'Tập trung')}${common}${T('dash', '—', 'Gạch thoại')}${T('quote', '“ ”', 'Ngoặc kép')}${T('outline', icon('list'), 'Dàn ý')}${T('names', 'Tên riêng', 'Tên riêng trong chương')}${T('find', icon('search'), 'Tìm và thay')}<span class="sep"></span>${prevNext}`;
    }
  };
  tools.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  tools.onclick = async (e) => {
    const k = e.target.closest('button')?.dataset.k; if (!k) return;
    if (k === 'prev' || k === 'next') {
      const t = siblings[idx + (k === 'prev' ? -1 : 1)];
      if (!t) return toast(k === 'prev' ? 'Đây là chương đầu.' : 'Đây là chương cuối.');
      return go('#/ch/' + t.id + (isDich ? '?tab=' + (tab === 'gocedit' ? 'goc' : tab) : ''));
    }
    if (k === 'focus') return enterFocus();
    if (k === 'outline') return outlineSheet();
    if (k === 'find') return findSheet();
    if (k === 'gemini') return openGemini();
    if (k === 'names') return openNames();
    if (!ta) return;
    if (k === 'undo') { ta.focus(); document.execCommand('undo'); return; }
    if (k === 'redo') { ta.focus(); document.execCommand('redo'); return; }
    if (k === 'scene') return insert((lineStart() ? '' : '\n') + '* * *\n');
    if (k === 'b') return wrapSel('**', '**');
    if (k === 'i') return wrapSel('*', '*');
    if (k === 'dash') return insert(lineStart() ? '— ' : '\n— ');
    if (k === 'quote') return wrapSel('“', '”');
    if (k === 'note') return wrapSel((lineStart() ? '' : '\n') + '(Ghi chú dịch giả: ', ')');
    if (k === 'gocline') {
      if (gocStrip) { gocStrip.remove(); gocStrip = null; return; }
      gocStrip = h('<div class="alert" style="position:sticky;top:calc(var(--top) + 52px);z-index:14;box-shadow:0 1px 4px rgba(0,0,0,.15)"><span class="grow small"></span></div>');
      wrap.prepend(gocStrip); updateStrip();
    }
  };
  app.appendChild(tools);

  // ----- Dịch bằng Gemini -----
  let geminiSheet = null;
  cleanup.push(() => geminiSheet?.close());
  const openGemini = async (auto = false) => {
    await flush();
    if (batchRunning()) return toast('Đang dịch hàng loạt. Đợi xong hoặc bấm Dừng rồi dịch chương này.');
    if (!paragraphs(c.goc).length) {
      toast('Dán bản gốc vào đây trước.');
      tab = 'gocedit'; renderTab(); ta.focus();
      return;
    }
    geminiSheet?.close();
    geminiSheet = translateSheet({
      goc: c.goc, hasDich: !!c.dich.trim(), settings, save: saveSettings, auto,
      onResult: async (text, note) => {
        await flush();
        const old = !!c.dich.trim();
        if (old) await guard(() => S.commitChapter(c)); // giữ bản dịch cũ trong Lịch sử phiên bản
        await guard(() => S.saveDraft(c, { dich: text, ...(c.status === 'Chưa dịch' ? { status: 'Đang dịch' } : {}) }));
        tab = 'dich'; renderTab(); updateLabel(); window.scrollTo(0, 0);
// Chương dài có thể bị Gemini dịch thiếu đoạn hoặc ngắt giữa chừng.
        const short = overview(c.goc, c.dich).alerts.find((a) => a.code === 'para-count');
        toast(short ? `Đã đưa vào, nhưng số đoạn bị lệch. ${short.text}` : note || `Đã dán bản dịch từ Gemini.${old ? ' Bản cũ nằm trong Lịch sử phiên bản.' : ' Bấm Lưu để chốt.'}`,
          short && { label: 'Xem', run: () => { tab = 'overview'; renderTab(); } });
      },
    });
  };

  const enterFocus = () => {
    document.body.classList.add('focus');
    const x = h(`<button class="ib exitfocus" aria-label="Thoát tập trung">${icon('x')}</button>`);
    x.onclick = () => { document.body.classList.remove('focus'); x.remove(); };
    document.body.appendChild(x);
    cleanup.push(() => { document.body.classList.remove('focus'); x.remove(); });
    ta?.focus();
  };
  const outlineSheet = () => {
    const s = sheet(`<h3>Dàn ý chương</h3><textarea class="inp" rows="8" placeholder="Ý chính của chương này…">${esc(c.outline)}</textarea><p class="small muted">Tự lưu khi gõ.</p>`);
    const o = s.el.querySelector('textarea');
    o.oninput = () => { c.outline = o.value; pending = true; clearTimeout(timer); timer = setTimeout(flush, 700); };
  };
  const findSheet = () => {
    if (!ta) return;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    const s = sheet(`<h3>Tìm và thay trong chương</h3><div class="field"><input class="inp" name="f" placeholder="Tìm" value="${esc(sel)}"></div><div class="field"><input class="inp" name="r" placeholder="Thay bằng"></div><div class="small muted cnt" style="margin-bottom:8px"></div><div class="row"><button class="btn" data-a="next">Tìm tiếp</button><button class="btn pri" data-a="all">Thay tất cả</button></div>`);
    const f = s.el.querySelector('[name=f]'), r = s.el.querySelector('[name=r]'), cnt = s.el.querySelector('.cnt');
    const count = () => { const q = f.value; cnt.textContent = q ? `${ta.value.split(q).length - 1} chỗ` : ''; };
    f.oninput = count; count();
    s.el.querySelector('[data-a=next]').onclick = () => {
      const q = f.value; if (!q) return;
      let i = ta.value.indexOf(q, ta.selectionEnd); if (i < 0) i = ta.value.indexOf(q);
      if (i < 0) return toast('Không tìm thấy.');
      s.close(); selectRange(i, i + q.length);
    };
    s.el.querySelector('[data-a=all]').onclick = () => {
      const q = f.value; if (!q) return;
      const n = ta.value.split(q).length - 1; if (!n) return toast('Không tìm thấy.');
      const nv = ta.value.split(q).join(r.value);
      s.close(); ta.focus(); ta.select(); insert(nv);
      toast(`Đã thay ${n} chỗ.`);
    };
  };

  // ----- Nội dung theo tab -----
  const renderTab = () => {
    if (pending) flush();
    ta = null; taField = null;
    clearMarks();
    if (gocStrip) { gocStrip.remove(); gocStrip = null; }
    body.querySelectorAll('.ed-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab || (tab === 'gocedit' && b.dataset.t === 'goc')));
    if (isDich) {
      const n = overview(c.goc, c.dich).alerts.filter((a) => a.level === 'warn').length;
      body.querySelector('[data-t="overview"]').innerHTML = `Tổng quát${n ? `<span class="badge">${n}</span>` : ''}`;
    }
    wrap.innerHTML = '';
    if (tab === 'overview') {
      const o = overview(c.goc, c.dich);
      wrap.innerHTML = `<div class="stat3"><div><b>${o.stats.goc}</b><span>đoạn gốc</span></div><div><b>${o.stats.dich}</b><span>đoạn dịch</span></div><div><b>${o.stats.words.toLocaleString('vi-VN')}</b><span>chữ bản dịch</span></div></div>
        ${o.alerts.length ? '' : '<div class="alert">✓<div class="grow">Không có lưu ý nào. Kiểm tra theo sổ tay (tên, xưng hô, thuật ngữ, con số) sẽ có ở giai đoạn sau.</div></div>'}
        ${o.alerts.map((a) => `<div class="alert ${a.level}">${a.level === 'warn' ? '⚠' : 'ℹ'}<div class="grow">${esc(a.text)}</div>${a.para ? `<button class="btn sm" data-p="${a.para}">Xem đoạn ${a.para}</button>` : ''}</div>`).join('')}
        <div class="row" style="margin-top:10px"><button class="btn" data-a="rescan">Quét lại chương này</button></div>
        <p class="small muted">Trạng thái: <span class="status" data-s="${esc(c.status)}">${esc(c.status)}</span></p>`;
      wrap.onclick = (e) => {
        const p = e.target.closest('[data-p]');
        if (p) { tab = 'dich'; renderTab(); const [a, b] = paragraphRange(ta.value, Number(p.dataset.p)); selectRange(a, b); }
        if (e.target.closest('[data-a=rescan]')) { renderTab(); toast('Đã quét lại.'); }
      };
    } else if (tab === 'goc') {
      wrap.onclick = null;
      const ps = paragraphs(c.goc);
      wrap.innerHTML = `<div class="ed-title" style="color:var(--onv)">${esc(c.titleGoc || '(chưa có tiêu đề gốc)')}</div>
        ${ps.length ? `<div class="paras">${ps.map((p, i) => `<p><small>${i + 1}</small><span>${settings.nameMarks ? markNames(p, gocIndex) : esc(p)}</span></p>`).join('')}</div>` : '<div class="empty">Chương này chưa có bản gốc. <button class="btn sm" data-a="editgoc">Thêm bản gốc</button></div>'}
        <p class="small muted">Bản gốc chỉ đọc. Muốn sửa, chọn “Sửa bản gốc” trong menu ⋯.</p>`;
      wrap.onclick = (e) => { if (e.target.closest('[data-a=editgoc]')) { tab = 'gocedit'; renderTab(); } };
    } else {
      wrap.onclick = null;
      const field = taField = fieldFor();
      const titleVal = tab === 'gocedit' ? c.titleGoc : c.title;
      wrap.innerHTML = `${!isDich ? `<div class="goalbar"><span class="gtxt">${c.wordGoal ? '' : 'Chưa đặt mục tiêu số chữ'}</span><div class="progress"><i style="width:0"></i></div><button class="btn sm" data-a="goal">Mục tiêu</button></div>` : ''}
        ${tab === 'gocedit' ? '<div class="alert warn">Đang sửa bản gốc.<button class="btn sm" data-a="donegoc">Xong</button></div>' : ''}
        <input class="ed-title" placeholder="Tên chương" value="${esc(titleVal)}" aria-label="Tên chương">
        <div class="page" role="textbox" aria-multiline="true" spellcheck="true" lang="${tab === 'gocedit' ? 'zh' : 'vi'}" data-ph="${isDich ? (tab === 'gocedit' ? 'Dán bản gốc…' : 'Bắt đầu dịch…') : 'Bắt đầu viết…'}" aria-label="Nội dung chương"></div>
        <div class="edfoot"></div>`;
      ta = makeEditor(wrap.querySelector('.page'));
      ta.value = shown();
      ta.addEventListener('input', onTextInput);
      if (tab === 'gocedit') {
        // Dán bản gốc vào chương chưa dịch: chuyển luôn sang Gemini.
        ta.addEventListener('paste', () => setTimeout(() => {
          if (settings.geminiAuto && !c.dich.trim() && ta?.value.trim()) openGemini(true);
        }));
      }
      if (isDich && tab === 'dich') {
        // Chương mới mở sẵn ở tab Bản dịch. Dán nhầm bản gốc vào đây thì chuyển sang ô Bản gốc rồi gửi Gemini.
        ta.addEventListener('paste', () => {
          if (!settings.geminiAuto || c.goc.trim() || ta.value.trim()) return;
          setTimeout(async () => {
            const text = ta?.value || '';
            const lang = detectLanguage(text);
            if (tab !== 'dich' || !(lang === 'cjk' || (lang === 'other' && countWords(text) >= 20))) return;
            ta.value = ''; pending = true; await flush();
            await guard(() => S.saveDraft(c, { goc: text, dich: '' }));
            tab = 'gocedit'; renderTab(); updateLabel();
            toast('Đã nhận là bản gốc, chuyển sang ô Bản gốc.');
            openGemini(true);
          });
        }, true); // chạy trước khi ô soạn thảo chèn chữ dán vào
      }
      ta.addEventListener('focus', () => document.body.classList.add('typing'));
      ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) document.body.classList.remove('typing'); }, 150));
      const onSel = () => { updateFoot(); updateStrip(); };
      ta.addEventListener('select', onSel);
      wrap.querySelector('.ed-title').oninput = (e) => { c[tab === 'gocedit' ? 'titleGoc' : 'title'] = e.target.value; schedule(); updateLabel('Đang lưu nháp…'); };
      wrap.onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'goal') {
          const v = await prompt('Mục tiêu số chữ cho chương', c.wordGoal || 2000);
          if (v !== null) { c.wordGoal = Math.max(0, parseInt(v, 10) || 0); pending = true; await flush(); renderTab(); }
        }
        if (a === 'donegoc') { tab = 'goc'; renderTab(); }
      };
      refresh();
    }
    renderTools();
  };
  body.querySelector('.ed-tabs')?.addEventListener('click', (e) => {
    const t = e.target.closest('button')?.dataset.t; if (!t || t === tab) return;
    tab = t; renderTab(); window.scrollTo(0, 0);
  });
  renderTab();
  if (handoff?.id === c.id && ta) {
    const { bridge, undo, focusMode } = handoff;
    if (focusMode) enterFocus();
    ta.setSelectionRange(0, 0); ta.focus({ preventScroll: true });
    if (bridge.value) insert(bridge.value);
    toast(`Đã tách thành chương mới: ${c.title}`, { label: 'Hoàn tác', run: async () => {
      await flushOpen?.();
      if (!await S.undoSplit(undo)) return toast('Không hoàn tác được, một trong hai chương đã bị xoá.');
      leaveGuard = null; go('#/ch/' + undo.from + (isDich ? '?tab=dich' : ''));
    } });
  }
  handoff?.bridge.remove(); handoff = null;
  const find = params.get('find');
  if (find && ta) requestAnimationFrame(() => ta && jumpToName(find, 0));

  if (params.get('gemini') && isDich) {
    // Tải lại trang thì không gửi thêm lần nữa.
    currentHash = `#/ch/${c.id}?tab=goc`;
    history.replaceState(null, '', currentHash);
    openGemini(true);
  }

  bindTop(top, {
    back: () => go('#/story/' + story.id),
    save: commit,
    more: async () => {
      await flush();
      const items = [
        { icon: 'history', label: 'Lịch sử phiên bản', value: 'history' },
        { icon: 'tag', label: `Trạng thái: ${c.status}`, value: 'status' },
        ...(isDich ? [{ icon: 'edit', label: 'Sửa bản gốc', value: 'gocedit' }] : [{ icon: 'focus', label: 'Chế độ tập trung', value: 'focus' }]),
        { icon: 'theme', label: 'Cỡ chữ và khoảng cách', value: 'font' },
        { icon: 'send', label: 'Xuất chương (.txt)', value: 'export' },
        { icon: 'trash', label: 'Xoá chương', value: 'del', danger: true },
      ];
      const v = await menu(c.title, items);
      if (v === 'history') historySheet();
      if (v === 'status') {
        const s = await menu('Trạng thái chương', S.CHAPTER_STATUS[story.type].map((x) => ({ label: x, value: x, on: x === c.status })));
        if (s) { await S.updateChapter(c, { status: s }); renderTab(); }
      }
      if (v === 'gocedit') { tab = 'gocedit'; renderTab(); }
      if (v === 'focus') enterFocus();
      if (v === 'font') fontSheet();
      if (v === 'export') { const t = await S.exportStoryText(story, 'txt', [c.id]); download(`${slug(story.title)}-${slug(c.title)}.txt`, t); }
      if (v === 'del') {
        await S.trashChapter(c); leaveGuard = null; go('#/story/' + story.id);
        toast('Đã xoá chương.', { label: 'Hoàn tác', run: async () => { await S.restoreChapter(c); go('#/ch/' + c.id); } });
      }
    },
  });

  const historySheet = async () => {
    const vs = await S.listVersions(c.id);
    const s = sheet(`<h3>Lịch sử phiên bản</h3>${vs.length ? '' : '<p class="muted">Chưa có phiên bản nào. Bấm “Lưu” để tạo phiên bản chính thức.</p>'}<div class="list">${vs.map((v) => {
      const txt = isDich ? v.snapshot.dich : v.snapshot.content;
      return `<button class="item" data-v="${v.id}"><div class="grow"><div class="t">${fmtDate(v.at)}${v.conflict ? ' · bản bị trùng khi đồng bộ' : ''}</div><div class="m">${countWords(txt).toLocaleString('vi-VN')} chữ · ${esc(paragraphs(txt)[0] || '(trống)')}</div></div></button>`;
    }).join('')}</div>`);
    s.el.querySelector('.list').onclick = async (e) => {
      const it = e.target.closest('[data-v]'); if (!it) return;
      const v = vs.find((x) => x.id === it.dataset.v);
      const ok = await ask(`Khôi phục bản lưu lúc ${fmtDate(v.at)}? Bản hiện tại sẽ được lưu thành một phiên bản trước khi thay.`, [{ label: 'Huỷ', value: false }, { label: 'Khôi phục', value: true, kind: 'pri' }]);
      if (!ok) return;
      if (c.dirty) await guard(() => S.commitChapter(c));
      await guard(() => S.restoreVersion(c, v));
      s.close(); updateLabel(); renderTab(); toast('Đã khôi phục. Bấm Lưu để chốt.');
    };
  };
}

function fontSheet() {
  const s = sheet(`<h3>Cỡ chữ và khoảng cách</h3>
    <div class="field"><label>Cỡ chữ: <b class="fsv">${settings.fontSize}</b> px</label><input type="range" min="14" max="28" value="${settings.fontSize}" name="fs"></div>
    <div class="field"><label>Giãn dòng: <b class="lhv">${settings.lineHeight}</b></label><input type="range" min="1.3" max="2.2" step="0.1" value="${settings.lineHeight}" name="lh"></div>
    <div class="field"><label>Khoảng cách đoạn: <b class="pgv">${settings.paraGap}</b></label><input type="range" min="0" max="2" step="0.1" value="${settings.paraGap}" name="pg"></div>`);
  s.el.querySelector('[name=fs]').oninput = (e) => { settings.fontSize = +e.target.value; s.el.querySelector('.fsv').textContent = settings.fontSize; saveSettings(); applyTheme(); };
  s.el.querySelector('[name=pg]').oninput = (e) => { settings.paraGap = +e.target.value; s.el.querySelector('.pgv').textContent = settings.paraGap; saveSettings(); applyTheme(); };
  s.el.querySelector('[name=lh]').oninput = (e) => { settings.lineHeight = +e.target.value; s.el.querySelector('.lhv').textContent = settings.lineHeight; saveSettings(); applyTheme(); };
}

// ---------- Nhập bản thảo & xem trước tách chương ----------
async function viewImport(params) {
  const fixedStory = params.get('story') ? await S.getStory(params.get('story')) : null;
  const type = fixedStory ? fixedStory.type : settings.mode;
  let side = params.get('side') || (type === 'dich' ? 'goc' : 'content');
  const beta = type === 'dich' && params.has('beta'); // nhập bản dịch có sẵn để biên tập
  let parsed = null, rawText = '', sideManual = beta, detected = null;

  const body = h('<div></div>');
  const { top } = shell({
    top: `<button class="ib" data-act="back" aria-label="Quay lại">${icon('back')}</button><h1>${fixedStory ? 'Nhập vào: ' + esc(fixedStory.title) : beta ? 'Nhập bản dịch để beta' : 'Nhập bản thảo'}</h1>${themeBtn}`,
    body, nav: 'io',
  });
  bindTop(top, { back: () => (parsed ? (parsed = null, step1()) : history.length > 1 ? history.back() : go('#/')) });

  const step1 = () => {
    body.innerHTML = `${type === 'dich' ? `<div class="field"><label>Nhập làm</label><div class="seg"><button data-s="goc">Bản gốc</button><button data-s="dich">Bản dịch</button></div></div>` : ''}
      <div class="tabs"><button class="on" data-t="paste">Gõ / Dán</button><button data-t="file">Chọn tệp .txt</button></div>
      <textarea class="inp" rows="12" placeholder="Dán nhiều chương vào đây. Mỗi chương bắt đầu bằng một dòng tiêu đề như “Chương 1: …”, “Chapter 2”, “第三章 …”.">${esc(rawText)}</textarea>
      <p class="small muted">Có thể thử với <a href="#" data-a="sample1">tệp mẫu tách chương</a>${type === 'dich' ? `, <a href="#" data-a="sample2">bản gốc</a> hoặc <a href="#" data-a="sample3">bản dịch</a> của bộ “Trăng trên sông”` : ''}.</p>
      <button class="btn pri block" data-a="split">Tách chương và xem trước</button>`;
    body.querySelector(`[data-s="${side}"]`)?.classList.add('on');
    const tx = body.querySelector('textarea');
    const autoSide = () => {
      if (type !== 'dich' || sideManual || !tx.value.trim()) return;
      const lang = detectLanguage(tx.value);
      side = lang === 'vi' ? 'dich' : 'goc';
      body.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === side));
      toast(lang === 'vi' ? 'Tự nhận: tiếng Việt, nhập làm bản dịch.' : 'Tự nhận: nhập làm bản gốc.');
    };
    body.onclick = async (e) => {
      const s = e.target.closest('[data-s]')?.dataset.s;
      if (s) { side = s; sideManual = true; body.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === s)); }
      if (e.target.closest('[data-t="file"]')) {
        const f = await pickFile('.txt,text/plain');
        if (f) { rawText = f.text; tx.value = f.text; sideManual = beta; autoSide(); }
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a && a.startsWith('sample')) {
        e.preventDefault();
        const url = { sample1: 'samples/mau-tach-chuong.txt', sample2: 'samples/ban-goc.txt', sample3: 'samples/ban-dich.txt' }[a];
        tx.value = rawText = await (await fetch(url)).text();
        sideManual = beta; autoSide();
      }
      if (a === 'split') {
        rawText = tx.value;
        if (!rawText.trim()) return toast('Chưa có nội dung để tách.');
        parsed = splitChapters(rawText);
        detected = type === 'dich' ? detectLanguage(rawText) : null;
        if (detected && !sideManual) side = detected === 'vi' ? 'dich' : 'goc';
        if (!parsed.chapters.length) {
          parsed.chapters = [{ index: 0, number: 1, title: 'Chương 1', rawHeading: '', body: parsed.preface, words: countWords(parsed.preface), paragraphs: paragraphs(parsed.preface).length, firstLine: paragraphs(parsed.preface)[0] || '', warnings: [] }];
          toast('Không nhận ra tiêu đề chương nào. Toàn bộ nội dung thành 1 chương.');
        }
        step2();
      }
    };
  };

  const recheck = () => {
    parsed.chapters.forEach((c, i) => { c.index = i; c.warnings = []; c.words = countWords(c.body); const ps = paragraphs(c.body); c.paragraphs = ps.length; c.firstLine = ps[0] || ''; });
    parsed.warnings = checkSequence(parsed.chapters);
  };

  const step2 = async () => {
    const stories = fixedStory ? [fixedStory] : (await S.listStories()).filter((s) => s.type === type);
    const existing = fixedStory ? await S.listChapters(fixedStory.id) : [];
    const byNum = new Set(existing.filter((c) => c.number != null && !c[side]).map((c) => String(c.number)));
    const nWarn = parsed.warnings.filter((w) => w.level === 'warn').length;
    const statuses = S.CHAPTER_STATUS[type];
    const defStatus = type === 'dich' ? (side === 'goc' ? 'Chưa dịch' : beta ? 'Đang beta' : 'Đã dịch') : 'Nháp';
    const m = parsed.meta;
    body.innerHTML = `<div class="card"><b>Nhận diện ${parsed.chapters.length} chương</b>${nWarn ? ` · <span style="color:var(--wf)">${nWarn} cảnh báo</span>` : ''}
        ${m.title || m.author || m.originalAuthor ? `<div class="small muted">${esc([m.title, m.author || m.originalAuthor, m.translator].filter(Boolean).join(' · '))}</div>` : ''}
        <div class="small muted">Cảnh báo chỉ để xem lại, không chặn việc nhập. Sửa tiêu đề ngay trong danh sách.</div></div>
      <div class="field"><label>Lưu vào</label><select class="inp" name="target">${fixedStory ? `<option value="${fixedStory.id}">${esc(fixedStory.title)}</option>` : `<option value="new">Bộ truyện mới: ${esc(m.title || 'Chưa đặt tên')}</option>${stories.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}`}</select></div>
      <div class="row"><div class="field grow"><label>Trạng thái ban đầu</label><select class="inp" name="status">${statuses.map((x) => `<option ${x === defStatus ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
</div>
      ${type === 'dich' ? `<div class="field"><label>Nhập làm${detected ? ` · tự nhận: ${detected === 'vi' ? 'tiếng Việt → bản dịch' : detected === 'cjk' ? 'tiếng Trung/Nhật/Hàn → bản gốc' : 'không phải tiếng Việt → bản gốc'}` : ''}</label><div class="seg" data-side><button data-sd="goc" class="${side === 'goc' ? 'on' : ''}">Bản gốc</button><button data-sd="dich" class="${side === 'dich' ? 'on' : ''}">Bản dịch</button></div></div>` : ''}
      <div class="pvlist">${parsed.chapters.map((c, i) => `<div class="pv ${c.warnings.some((w) => w.level === 'warn') ? 'warn' : ''}" data-i="${i}">
        <div class="row" style="flex-wrap:nowrap"><input value="${esc(c.title)}" aria-label="Tiêu đề chương"><button class="ib" data-a="merge" title="Gộp vào chương trên" aria-label="Gộp vào chương trên" ${i ? '' : 'disabled'}>${icon('merge')}</button><button class="ib" data-a="drop" title="Bỏ chương này" aria-label="Bỏ chương này">${icon('x')}</button></div>
        <div class="m">#${c.number ?? '–'} · ${c.words} chữ · ${c.paragraphs} đoạn${c.hasNote ? ' · có ghi chú dịch giả' : ''}${byNum.has(String(c.number)) ? ' · ghép vào chương có sẵn' : ''}</div>
        <div class="m" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.firstLine)}</div>
        ${c.warnings.map((w) => `<div class="w">⚠ ${esc(w.text)}</div>`).join('')}</div>`).join('')}</div>
      <div class="stick-bottom"><button class="btn pri block" data-a="go">Nhập ${parsed.chapters.length} chương</button></div>`;
    body.querySelector('.pvlist').oninput = (e) => { const pv = e.target.closest('.pv'); if (pv) parsed.chapters[+pv.dataset.i].title = e.target.value; };
    body.onclick = async (e) => {
      const sd = e.target.closest('[data-sd]')?.dataset.sd;
      if (sd && sd !== side) { side = sd; sideManual = true; return step2(); }
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      const i = +e.target.closest('.pv')?.dataset.i;
      if (a === 'merge' && i > 0) {
        const prev = parsed.chapters[i - 1], cur = parsed.chapters[i];
        prev.body = [prev.body, cur.rawHeading, cur.body].filter(Boolean).join('\n');
        parsed.chapters.splice(i, 1); recheck(); step2();
      }
      if (a === 'drop') { parsed.chapters.splice(i, 1); recheck(); step2(); }
      if (a === 'go') {
        if (!parsed.chapters.length) return toast('Không còn chương nào để nhập.');
        const tid = body.querySelector('[name=target]').value;
        const status = body.querySelector('[name=status]').value;
        let story = tid === 'new' ? null : await S.getStory(tid);
        if (!story) {
          story = await S.createStory({
            type, title: m.title || 'Bộ truyện mới', author: m.author || '', originalAuthor: m.originalAuthor || (type === 'dich' ? m.author || '' : ''),
            translator: m.translator || '', genres: m.genres || '', source: m.source || '',
            titleGoc: type === 'dich' && side === 'goc' ? m.title || '' : '',
            ...(beta && side === 'dich' ? { status: 'Đang beta' } : {}),
          });
        }
        const r = await S.importChapters(story, parsed.chapters, side, status);
        const names = beta && side === 'dich' ? await scanInto(story, r.chapters) : 0;
        toast(`Đã nhập ${r.created} chương mới${r.merged ? `, ghép ${r.merged} chương có sẵn` : ''}.${names ? ` Sổ tay có thêm ${names} tên riêng.` : ''}`,
          names && { label: 'Xem sổ', run: () => go('#/notebook/' + story.id) });
        // Nhập một chương gốc chưa dịch: mở luôn chương đó và gửi sang Gemini.
        const only = r.chapters.length === 1 && side === 'goc' && !r.chapters[0].dich?.trim() && settings.geminiAuto;
        go(only ? `#/ch/${r.chapters[0].id}?tab=goc&gemini=1` : '#/story/' + story.id);
      }
    };
  };
  step1();
}

// ---------- Sổ tay ----------
async function viewNotebook(id) {
  let story = id && await S.getStory(id);
  if (story?.trashedAt) story = null;
  if (story) setMode(story.type); else applyTheme();
  const stories = (await S.listStories()).filter((s) => s.type === settings.mode);
  if (!story) {
    const last = settings.lastByMode[settings.mode] && await S.getChapter(settings.lastByMode[settings.mode]);
    story = stories.find((s) => s.id === last?.storyId) || stories[0];
  }
  const body = h('<div></div>');
  if (story) {
    body.append(
      h(`<div class="field"><select class="inp" aria-label="Bộ truyện">${stories.map((s) => `<option value="${s.id}" ${s.id === story.id ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select></div>`),
      notebookView({ story, chapters: await S.listChapters(story.id), open: (c, name) => go(`#/ch/${c.id}?${story.type === 'dich' ? 'tab=dich&' : ''}find=${encodeURIComponent(name)}`) }),
    );
    body.querySelector('select').onchange = (e) => go('#/notebook/' + e.target.value);
  } else {
    body.innerHTML = '<div class="empty"><h2>Chưa có bộ truyện nào</h2><p>Sổ tay ghi tên riêng của từng bộ truyện. Thêm một bộ truyện ở Thư viện trước.</p><a href="#/">Về Thư viện</a></div>';
  }
  const { top } = shell({ top: `<h1>Sổ tay</h1><span class="modetag">${MODE_NAME[settings.mode]}</span>${themeBtn}`, body, nav: 'nb' });
  bindTop(top, {});
}

// ---------- Đăng và xuất ----------
function exportSheet(story) {
  const s = sheet(`<h3>Xuất “${esc(story.title)}”</h3>
    <div class="field"><label>Định dạng</label><div class="seg"><button class="on" data-f="txt">.txt</button><button data-f="md">.md</button><button data-f="docx">.docx</button><button data-f="epub">.epub</button></div></div>
    <p class="small muted">${story.type === 'dich' ? 'Chỉ xuất bản dịch. Bản gốc ở lại trong ứng dụng.' : 'Xuất toàn bộ chương theo thứ tự.'} Hỗ trợ xuất ngoại tuyến .txt, .md, .docx (Word) và .epub (Sách điện tử).</p>
    <button class="btn pri block" data-a="go">Xuất tệp</button>`);
  let fmt = 'txt';
  s.el.onclick = async (e) => {
    const f = e.target.closest('[data-f]')?.dataset.f;
    if (f) { fmt = f; s.el.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === f)); }
    if (e.target.closest('[data-a=go]')) {
      if (fmt === 'docx' || fmt === 'epub') {
        const chs = await S.listChapters(story.id);
        const bytes = fmt === 'docx' ? buildDocxBytes(story, chs) : buildEpubBytes(story, chs);
        const mime = fmt === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/epub+zip';
        download(`${slug(story.title)}.${fmt}`, bytes, mime);
      } else {
        const t = await S.exportStoryText(story, fmt);
        download(`${slug(story.title)}.${fmt}`, t, fmt === 'md' ? 'text/markdown' : 'text/plain');
      }
      s.close();
    }
  };
}

// Khung đăng nhập và trạng thái đồng bộ.
function syncLine() {
  const st = Sync.state;
  if (st.status === 'syncing') return 'Đang đồng bộ…';
  if (st.status === 'error') return `⚠ ${Sync.syncErrorText(st.error)}`;
  const at = st.lastAt ? `Đã đồng bộ lúc ${fmtTime(st.lastAt)}` : 'Chưa đồng bộ lần nào từ khi mở app';
  return at + (st.waiting ? ` · còn ${st.waiting} mục chờ gửi` : '');
}
function bindSyncBox(box) {
  let shown = null;
  const render = () => {
    const st = Sync.state;
    const view = !st.configured ? 'none' : st.email ? 'in' : 'out';
    if (view === shown) { const l = box.querySelector('.syncline'); if (l && view === 'in') l.textContent = syncLine(); return; }
    shown = view;
    box.innerHTML = view === 'none' ? '<div class="card small muted">Đồng bộ giữa máy tính và điện thoại chưa được thiết lập.</div>'
      : view === 'in' ? `<div class="card small"><b>${esc(st.email)}</b><div class="syncline muted" role="status">${esc(syncLine())}</div>
          <div class="muted">Lịch sử phiên bản và cài đặt lưu riêng ở từng máy.</div></div>
          <div class="row"><button class="btn pri" type="button" data-s="now">Đồng bộ ngay</button><button class="btn" type="button" data-s="out">Đăng xuất</button></div>`
        : `<form class="card"><p class="small" style="margin:0 0 8px">${st.error ? esc(Sync.syncErrorText(st.error)) : 'Đăng nhập cùng một tài khoản trên máy tính và điện thoại để đồng bộ truyện.'}</p>
          <div class="field"><label>Email<input class="inp" name="email" type="email" autocomplete="username" required></label></div>
          <div class="field"><label>Mật khẩu<input class="inp" name="password" type="password" autocomplete="current-password" required></label></div>
          <button class="btn pri">Đăng nhập và đồng bộ</button></form>`;
  };
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, b = f.querySelector('button');
    b.disabled = true;
    try { await Sync.signIn(f.email.value.trim(), f.password.value); toast('Đã bật đồng bộ.'); } catch (err) { b.disabled = false; f.querySelector('p').textContent = Sync.syncErrorText(err.code); }
  });
  box.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-s]')?.dataset.s;
    if (a === 'now') Sync.syncNow();
    if (a === 'out' && await ask('Đăng xuất? Dữ liệu vẫn ở lại trên máy này, nhưng sẽ không đồng bộ nữa.', [{ label: 'Huỷ', value: false }, { label: 'Đăng xuất', value: true, kind: 'pri' }])) Sync.signOut();
  });
  render();
  cleanupLater.push(Sync.onSync(render));
}

async function viewIO() {
  applyTheme();
  const stories = await S.listStories();
  const trash = await S.listTrash();
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  const storyName = new Map((await S.listStories({ trashed: false })).concat(trash.stories).map((s) => [s.id, s.title]));
  const body = h(`<div>
    <div class="section">Xuất tệp</div>
    ${stories.length ? `<div class="list">${stories.map((s) => `<button class="item" data-exp="${s.id}"><div class="cover">${esc(s.title.trim()[0] || '?')}</div><div class="grow"><div class="t">${esc(s.title)}</div><div class="m">${MODE_NAME[s.type]}</div></div>${icon('send')}</button>`).join('')}</div>` : '<p class="muted">Chưa có bộ truyện.</p>'}
    <div class="row" style="margin-top:8px"><button class="btn" data-a="import">${icon('file')} Nhập bản thảo .txt</button></div>

    <div class="section">Đăng lên lilyholic.top</div>
    <div class="card small muted">Sẽ có ở giai đoạn 4: chọn chương, bấm “Gửi lên website”; chương vào hàng chờ Xác nhận trên website, chưa công khai.</div>

    <div class="section">Đồng bộ và sao lưu</div>
    <div class="syncbox"></div>
    <div class="card small">Dữ liệu ${Sync.state.email ? 'có một bản trên máy này' : 'chỉ đang lưu trên máy này'}${persisted ? ' (trình duyệt đã cho phép lưu lâu dài)' : ''}${est ? ` · đang dùng ${(est.usage / 1048576).toFixed(1)} MB` : ''}. Nên thỉnh thoảng tải bản sao lưu để phòng mất dữ liệu.</div>
    <div class="row"><button class="btn pri" data-a="backup">Tải bản sao lưu (.json)</button><button class="btn" data-a="restore">Khôi phục từ bản sao lưu</button></div>

    <div class="section">Thùng rác (giữ 30 ngày)</div>
    ${trash.stories.length + trash.chapters.length ? `<div class="list">${trash.stories.map((s) => `<div class="item"><div class="grow"><div class="t">${esc(s.title)}</div><div class="m">Bộ truyện · xoá ${fmtDate(s.trashedAt)}</div></div><button class="btn sm" data-rs="${s.id}">Khôi phục</button><button class="ib" data-ps="${s.id}" aria-label="Xoá hẳn">${icon('trash')}</button></div>`).join('')}${trash.chapters.map((c) => `<div class="item"><div class="grow"><div class="t">${esc(c.title)}</div><div class="m">${esc(storyName.get(c.storyId) || '')} · xoá ${fmtDate(c.trashedAt)}</div></div><button class="btn sm" data-rc="${c.id}">Khôi phục</button><button class="ib" data-pc="${c.id}" aria-label="Xoá hẳn">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="muted small">Trống.</p>'}

    <div class="section">Dịch tự động (Gemini & Cloud / Antigravity)</div>
    <div class="card small muted">Hỗ trợ 2 cách dịch Bách hợp Trung → Việt: qua tiện ích Chrome/Edge trên máy tính, hoặc <b>Dịch nền Cloud / Antigravity</b> (đẩy chương lên Cloudflare Workers để PC Worker chạy model Gemini 4 Neon dịch tự động ngay cả khi tắt điện thoại).</div>
    <div class="row"><button class="btn" data-a="gemini">Cài đặt Gemini (Tiện ích)</button><button class="btn pri" data-a="cloudcfg">Cài đặt Cloud / Antigravity</button></div>

    <div class="section">Cài đặt</div>
    <div class="field"><label>Giao diện</label><div class="seg" data-g="theme"><button data-v="light">Sáng</button><button data-v="soft">Dịu mắt</button><button data-v="dark">Tối</button></div></div>
    <div class="row"><button class="btn" data-a="font">Cỡ chữ và khoảng cách</button></div>
    <div class="field" style="margin-top:10px"><label>Gõ tắt (mỗi dòng: viết tắt = cụm đầy đủ). Gõ viết tắt rồi dấu cách để thay.</label><textarea class="inp" name="abbrev" rows="4">${esc(settings.abbrev)}</textarea></div>
    <label class="row small"><input type="checkbox" name="smartQuotes" ${settings.smartQuotes ? 'checked' : ''}> Tự đổi " thành “ ”</label>
    <label class="row small"><input type="checkbox" name="smartDash" ${settings.smartDash ? 'checked' : ''}> Đầu dòng gõ "- " thành gạch thoại "— "</label>
    <label class="row small"><input type="checkbox" name="autoSplit" ${settings.autoSplit ? 'checked' : ''}> Gõ dòng "Chương 12" rồi Enter thì tự tách chương</label>
    <p class="small muted">LilyEditor ${APP_VERSION} · giai đoạn 1</p>
  </div>`);
  body.querySelector(`[data-g=theme] [data-v="${settings.theme}"]`)?.classList.add('on');
  body.onclick = async (e) => {
    const t = e.target.closest('[data-g=theme] [data-v]');
    if (t) { settings.theme = t.dataset.v; saveSettings(); applyTheme(); body.querySelectorAll('[data-g=theme] button').forEach((b) => b.classList.toggle('on', b === t)); }
    const ex = e.target.closest('[data-exp]'); if (ex) return exportSheet(stories.find((s) => s.id === ex.dataset.exp));
    const d = e.target.closest('[data-rs],[data-ps],[data-rc],[data-pc]');
    if (d) {
      if (d.dataset.rs) await S.restoreStory(await S.getStory(d.dataset.rs));
      if (d.dataset.rc) await S.restoreChapter(await S.getChapter(d.dataset.rc));
      if (d.dataset.ps || d.dataset.pc) {
        const ok = await ask('Xoá hẳn? Không khôi phục lại được.', [{ label: 'Huỷ', value: false }, { label: 'Xoá hẳn', value: true, kind: 'pri' }]);
        if (!ok) return;
        if (d.dataset.ps) await S.purgeStory(d.dataset.ps); else await S.purgeChapter(d.dataset.pc);
      }
      return viewIO();
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'import') go('#/import');
    if (a === 'font') fontSheet();
    if (a === 'gemini') geminiSettingsSheet(settings, saveSettings);
    if (a === 'cloudcfg') cloudSettingsSheet(settings, saveSettings);
    if (a === 'backup') {
      const data = await S.exportBackup();
      download(`lilyeditor-saoluu-${new Date().toLocaleDateString('sv')}.json`, JSON.stringify({ ...data, settings }), 'application/json');
    }
    if (a === 'restore') {
      const f = await pickFile('.json,application/json'); if (!f) return;
      let data;
      try { data = JSON.parse(f.text); } catch { return toast('Tệp không đọc được.'); }
      const mode = await ask(`Gộp bản sao lưu vào dữ liệu đang có, hay thay toàn bộ?${Sync.state.email ? ' Đang bật đồng bộ: thay toàn bộ sẽ thay luôn dữ liệu ở các máy khác.' : ''}`, [{ label: 'Huỷ', value: null }, { label: 'Thay toàn bộ', value: 'replace' }, { label: 'Gộp', value: 'merge', kind: 'pri' }]);
      if (!mode) return;
      try { await S.importBackup(data, { replace: mode === 'replace' }); } catch (err) { return toast(err.message); }
      toast('Đã khôi phục bản sao lưu.'); viewIO();
    }
  };
  bindSyncBox(body.querySelector('.syncbox'));
  body.querySelector('[name=abbrev]').oninput = (e) => { settings.abbrev = e.target.value; saveSettings(); };
  body.querySelectorAll('input[type=checkbox]').forEach((i) => { i.onchange = () => { settings[i.name] = i.checked; saveSettings(); }; });
  const { top } = shell({ top: `<h1>Đăng và xuất</h1>${themeBtn}`, body, nav: 'io' });
  bindTop(top, {});
}

// ---------- Khởi động ----------
Sync.onSync((e) => {
  if (e.type === 'signed-out') toast(Sync.syncErrorText('signed-out'), { label: 'Đăng nhập', run: () => go('#/io') });
  if (e.type !== 'changed') return;
  if (e.conflicts.length) toast(`“${e.conflicts[0]}” được sửa ở cả hai máy${e.conflicts.length > 1 ? ` (và ${e.conflicts.length - 1} chương khác)` : ''}. Đã giữ bản mới hơn, bản kia nằm trong Lịch sử phiên bản.`);
  // Vẽ lại danh sách, trừ khi đang soạn, đang nhập liệu hoặc đang mở bảng.
  if (/^(#\/?|#\/story\/[^/]+|#\/notebook(\/[^/]+)?)?$/.test(location.hash) && !document.querySelector('.scrim') && !document.activeElement?.matches('input,textarea,select')) { const y = window.scrollY; route().then(() => window.scrollTo(0, y)); }
});
Sync.startSync().catch((err) => console.error(err));
applyTheme();
S.purgeOldTrash().catch(() => {});
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !/[?&]nosw/.test(location.search)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
route();
