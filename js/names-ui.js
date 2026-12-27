// Giao diện sổ tên riêng: trang Sổ tay của một bộ truyện, bảng sửa một tên, bảng tên trong chương đang soạn.
import * as S from './store.js';
import { h, esc, icon, sheet, toast } from './ui.js';
import { KINDS, scanNames, listNames, getName, entryPatch, newNamesPatch, countNames, similarNames, cleanName, splitAliases } from './names.js';

export const textOf = (story) => (c) => (story.type === 'dich' ? c.dich : c.content);
const kindTag = (k) => `<mark class="nm-${k} nmtag">${KINDS[k]}</mark>`;
const TABS = { all: 'Tất cả', ...KINDS };

/** Quét các chương và thêm tên mới vào sổ. → số tên mới */
export async function scanInto(story, chapters) {
  const latest = await S.getStory(story.id);
  const patch = newNamesPatch(latest, scanNames(chapters.map(textOf(story))));
  const n = Object.keys(patch).length;
  if (n) await S.updateStory(story, patch);
  return n;
}
export const scanMessage = (n) => (n ? `Đã thêm ${n} tên mới vào sổ.` : 'Không có tên mới. Các tên quét được đều đã có trong sổ.');

/** Bỏ một mục khỏi sổ (có Hoàn tác). */
async function hideName(story, entry, changed) {
  await S.updateStory(story, entryPatch({ ...entry, hidden: true }));
  await changed();
  toast(`Đã bỏ “${entry.name}”.`, { label: 'Hoàn tác', run: async () => { await S.updateStory(story, entryPatch({ ...entry, hidden: false })); await changed(); } });
}

/** Bảng thêm hoặc sửa một tên. where: [{chapter, count}] các chương có tên này; open(chapter, name) mở tới chỗ đó. */
export function nameSheet({ story, entry = null, name = '', where = [], open, changed }) {
  const e = entry || { name, kind: 'nguoi', goc: '', aliases: '', note: '' };
  const f = (k, label, ph = '') => `<div class="field"><label>${label}<input class="inp" name="${k}" value="${esc(e[k] || '')}" placeholder="${esc(ph)}"></label></div>`;
  const s = sheet(`<h3>${entry ? 'Sửa tên riêng' : 'Thêm tên riêng'}</h3><form>
    ${f('name', 'Tên trong truyện')}
    <div class="field"><label>Loại</label><div class="seg">${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-k="${k}" class="${k === e.kind ? 'on' : ''}">${v}</button>`).join('')}</div></div>
    ${story.type === 'dich' ? f('goc', 'Tên gốc', '林雪') : ''}
    ${f('aliases', 'Tên gọi khác (cách nhau bằng dấu phẩy)', 'Tiểu Tuyết, A Tuyết')}
    <div class="field"><label>Ghi chú<textarea class="inp" name="note" rows="3" placeholder="Vai trò, xưng hô, điều cần nhớ khi beta…">${esc(e.note || '')}</textarea></label></div>
    <div class="row"><button class="btn pri">Lưu vào sổ</button><span class="grow"></span>${entry ? '<button class="btn danger" type="button" data-a="hide">Bỏ khỏi sổ</button>' : ''}</div></form>
    ${where.length ? `<div class="section">Có trong ${where.length} chương</div><div class="list">${where.map((w, i) => `<button class="item" data-w="${i}"><div class="grow"><div class="t">${esc(w.chapter.title || 'Chưa đặt tên')}</div></div><span class="small muted">${w.count} lần</span>${icon('next')}</button>`).join('')}</div>` : ''}`);
  let kind = e.kind;
  s.el.addEventListener('click', async (ev) => {
    const k = ev.target.closest('[data-k]')?.dataset.k;
    if (k) { kind = k; s.el.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); }
    if (ev.target.closest('[data-a=hide]')) { s.close(); await hideName(story, entry, changed); }
    const w = ev.target.closest('[data-w]')?.dataset.w;
    if (w) { s.close(); open(where[+w].chapter, entry.name); }
  });
  s.el.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const v = (n) => s.el.querySelector(`[name=${n}]`)?.value.trim() || '';
    const nm = cleanName(v('name'));
    if (!nm) return toast('Cần nhập tên.');
    const old = getName(await S.getStory(story.id), nm);
    if (old && !old.hidden && nm !== entry?.name) return toast(`“${nm}” đã có trong sổ.`);
    await S.updateStory(story, entryPatch({ name: nm, kind, goc: v('goc') || (story.type === 'dich' ? '' : e.goc), aliases: splitAliases(v('aliases')).join(', '), note: v('note') }, entry?.name));
    s.close();
    await changed();
    toast(`Đã lưu “${nm}”.`);
  };
}

let view = { story: null, tab: 'all', q: '' }; // giữ lựa chọn khi trang được vẽ lại

/** Nội dung trang Sổ tay của một bộ truyện. */
export function notebookView({ story, chapters, open }) {
  if (view.story !== story.id) view = { story: story.id, tab: 'all', q: '' };
  const text = textOf(story), written = chapters.filter((c) => text(c)?.trim());
  const el = h(`<div>
    <div class="row"><button class="btn pri" data-a="scan">${icon('search')} Quét tên riêng</button><button class="btn" data-a="add">${icon('plus')} Thêm tên</button></div>
    <div class="nbbody"></div></div>`);
  const box = el.querySelector('.nbbody');
  let entries, counts, similar;

  const list = () => {
    const q = view.q.toLowerCase();
    const shown = entries.filter((e) => (view.tab === 'all' || e.kind === view.tab) && (!q || [e.name, e.goc, e.aliases, e.note].join(' ').toLowerCase().includes(q)));
    box.querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', b.dataset.tab === view.tab));
    box.querySelector('.list').innerHTML = shown.map((e) => {
      const n = counts.get(e.name), like = similar.get(e.name);
      return `<div class="item ${like ? 'warn' : ''}" data-n="${esc(e.name)}" role="button" tabindex="0"><div class="grow"><div class="t">${esc(e.name)}${e.goc ? ` <span class="muted small">${esc(e.goc)}</span>` : ''}</div>
        <div class="m">${n.total ? `${n.total} lần · ${n.chapters.length} chương` : 'Chưa thấy trong truyện'}${e.aliases ? ` · ${esc(e.aliases)}` : ''}${e.note ? ` · ${esc(e.note)}` : ''}</div>
        ${like ? `<div class="m" style="white-space:normal">⚠ Gần giống “${esc(like)}”, có thể gõ nhầm</div>` : ''}</div>${kindTag(KINDS[e.kind] ? e.kind : 'khac')}<button class="ib" data-x aria-label="Bỏ ${esc(e.name)} khỏi sổ">${icon('x')}</button></div>`;
    }).join('') || '<div class="empty">Không có tên nào khớp.</div>';
  };
  const render = () => {
    entries = listNames(story);
    const hidden = listNames(story, { hidden: true });
    counts = countNames(entries, written, text);
    similar = similarNames(new Map([...counts].map(([k, v]) => [k, v.total])));
    entries.sort((a, b) => counts.get(b.name).total - counts.get(a.name).total || a.name.localeCompare(b.name, 'vi'));
    const of = (t) => (t === 'all' ? entries.length : entries.filter((e) => e.kind === t).length);
    box.innerHTML = `${entries.length ? `<div style="height:8px"></div><label class="search">${icon('search')}<input type="search" placeholder="Tìm trong sổ" aria-label="Tìm trong sổ" value="${esc(view.q)}"></label>
        <div class="chips">${Object.entries(TABS).map(([k, v]) => `<button class="chip" data-tab="${k}">${v} ${of(k)}</button>`).join('')}</div><div class="list"></div>`
      : `<div class="empty"><h2>Sổ chưa có tên nào</h2><p>${written.length ? `Bấm “Quét tên riêng” để tìm trong ${written.length} chương đã có chữ.` : 'Bộ truyện này chưa có chương nào có chữ để quét.'}</p></div>`}
      ${hidden.length ? `<details class="nbhidden"><summary>Đã bỏ (${hidden.length})</summary><p class="small muted">Lần quét sau không thêm lại các tên này.</p><div class="row">${hidden.map((e) => `<button class="btn sm" data-back="${esc(e.name)}">${esc(e.name)} · Khôi phục</button>`).join('')}</div></details>` : ''}`;
    if (entries.length) {
      box.querySelector('input').oninput = (ev) => { view.q = ev.target.value.trim(); list(); };
      list();
    }
  };
  const changed = async () => { Object.assign(story, await S.getStory(story.id)); if (el.isConnected) render(); };

  el.onclick = async (ev) => {
    const a = ev.target.closest('[data-a]');
    if (a?.dataset.a === 'scan') {
      if (!written.length) return toast('Chưa có chương nào có chữ để quét.');
      a.disabled = true;
      // Nhường một nhịp để nút kịp đổi trạng thái: bộ dài có thể quét mất vài giây.
      await new Promise((r) => setTimeout(r, 30));
      try { const n = await scanInto(story, written); await changed(); toast(scanMessage(n)); } finally { a.disabled = false; }
      return;
    }
    if (a?.dataset.a === 'add') return nameSheet({ story, changed });
    const t = ev.target.closest('[data-tab]')?.dataset.tab;
    if (t) { view.tab = t; return list(); }
    const back = ev.target.closest('[data-back]')?.dataset.back;
    if (back) { await S.updateStory(story, entryPatch({ ...getName(story, back), hidden: false })); return changed(); }
    const it = ev.target.closest('[data-n]'); if (!it) return;
    const entry = entries.find((e) => e.name === it.dataset.n);
    if (ev.target.closest('[data-x]')) return hideName(story, entry, changed);
    nameSheet({ story, entry, where: counts.get(entry.name).chapters, open, changed });
  };
  el.onkeydown = (ev) => { if (ev.key === 'Enter' && ev.target.matches('.item')) ev.target.click(); };
  render();
  return el;
}

/**
 * Bảng "Tên riêng" trong trình soạn thảo.
 * found: kết quả findNames của chữ đang soạn; selected: chữ đang bôi đen; jump(entry): tới chỗ kế tiếp có tên đó.
 */
export function chapterNamesSheet({ story, found, selected, marks, setMarks, jump, scan, changed }) {
  const count = new Map();
  for (const f of found) count.set(f.entry, (count.get(f.entry) || 0) + 1);
  const rows = [...count].sort((a, b) => b[1] - a[1]);
  const pick = selected.length <= 60 && !selected.includes('\n') ? cleanName(selected) : '';
  const s = sheet(`<h3>Tên riêng trong chương</h3>
    <label class="row small" style="min-height:36px"><input type="checkbox" ${marks ? 'checked' : ''}> Tô màu tên riêng ${Object.keys(KINDS).map(kindTag).join(' ')}</label>
    <div class="row" style="margin:6px 0"><button class="btn pri" data-a="scan">Quét chương này</button><button class="btn" data-a="add">${pick ? `Thêm “${esc(pick)}”` : 'Thêm tên'}</button></div>
    ${rows.length ? `<p class="small muted">Chạm một tên để tới chỗ kế tiếp có tên đó.</p><div class="list">${rows.map(([e, n], i) => `<div class="item" data-i="${i}" role="button" tabindex="0"><div class="grow"><div class="t">${esc(e.name)}</div><div class="m">${n} lần${e.goc ? ` · ${esc(e.goc)}` : ''}${e.note ? ` · ${esc(e.note)}` : ''}</div></div>${kindTag(KINDS[e.kind] ? e.kind : 'khac')}<button class="ib" data-edit aria-label="Sửa ${esc(e.name)}">${icon('edit')}</button></div>`).join('')}</div>`
      : '<p class="muted">Chương này chưa có tên nào trong sổ.</p>'}
    <a class="btn block" style="margin-top:10px;color:inherit;text-decoration:none" href="#/notebook/${story.id}">Mở sổ tay của bộ truyện</a>`);
  s.el.querySelector('input').onchange = (ev) => setMarks(ev.target.checked);
  s.el.addEventListener('click', async (ev) => {
    if (ev.target.closest('a')) return s.close();
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (a) s.close();
    if (a === 'scan') return scan();
    if (a === 'add') return nameSheet({ story, name: pick, changed });
    const i = ev.target.closest('[data-i]')?.dataset.i; if (i == null) return;
    s.close();
    const entry = rows[+i][0];
    if (ev.target.closest('[data-edit]')) nameSheet({ story, entry, changed }); else jump(entry);
  });
  return s;
}
