// Tiện ích giao diện: tạo phần tử, biểu tượng, bảng trượt, hộp thoại, thông báo.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const P = {
  lib: 'M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.5l3.8 1-4 15.4-3.8-1z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  book: 'M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h10',
  send: 'M4 12l16-8-6 16-3-7z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  more: 'M12 6h.01M12 12h.01M12 18h.01',
  plus: 'M12 5v14M5 12h14',
  theme: 'M12 3a9 9 0 100 18 6 6 0 010-18z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  history: 'M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4M12 8v4l3 2',
  tag: 'M3 12V4h8l9 9-8 8z M7.5 7.5h.01',
  x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-11',
  merge: 'M7 4v6a5 5 0 005 5h0a5 5 0 005-5V4M12 15v5',
  note: 'M5 4h14v12l-4 4H5zM15 20v-4h4',
  replace: 'M4 7h12l-3-3M20 17H8l3 3',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || ''}"/></svg>`;

export const LOGO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 21V12"/><path d="M12 12C9 11 6.5 8 7 4c3 .5 5 3 5 8z"/><path d="M12 12c3-1 5.5-4 5-8-3 .5-5 3-5 8z"/><path d="M12 13c-2.5-3-6-3.5-9-2 1.5 3.5 5 4.5 9 2zM12 13c2.5-3 6-3.5 9-2-1.5 3.5-5 4.5-9 2z"/></svg>`;

/** Mở bảng trượt từ dưới lên. Đóng bằng: nút ✕, vuốt xuống, chạm ra ngoài, phím Esc. Trả về {el, close}. */
export function sheet(inner, { center = false, onClose, autofocus = false } = {}) {
  const scrim = h(`<div class="scrim ${center ? 'center' : ''}"><div class="sheet" role="dialog" aria-modal="true">${center ? '' : `<div class="sh-head"><div class="grab"></div><button class="ib sh-x" type="button" aria-label="Đóng">${icon('x')}</button></div>`}</div></div>`);
  const box = scrim.firstElementChild;
  if (typeof inner === 'string') box.insertAdjacentHTML('beforeend', inner); else box.appendChild(inner);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    scrim.remove();
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
  box.querySelector('.sh-x')?.addEventListener('click', close);
  document.addEventListener('keydown', onKey);

  // Vuốt xuống để đóng: kéo ở thanh trên cùng, hoặc ở bất kỳ đâu khi bảng đang ở đầu trang.
  if (!center) {
    let y0 = null, dy = 0, fromHead = false;
    box.addEventListener('touchstart', (e) => {
      const t = e.target;
      fromHead = !!t.closest('.sh-head');
      if (!fromHead && (box.scrollTop > 0 || t.closest('textarea,input,select'))) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0;
      box.style.transition = 'none';
    }, { passive: true });
    box.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { box.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); }
      else if (!fromHead) y0 = null;
    }, { passive: false });
    box.addEventListener('touchend', () => {
      if (y0 == null) return;
      y0 = null;
      box.style.transition = 'transform .15s';
      if (dy > 80) { box.style.transform = 'translateY(100%)'; setTimeout(close, 150); }
      else box.style.transform = '';
    });
  }

  document.body.appendChild(scrim);
  const first = box.querySelector('input,textarea,select');
  if (first && autofocus) setTimeout(() => first.focus(), 50);
  return { el: box, close };
}

/** Hộp thoại chọn. buttons: [{label, value, kind}] → Promise<value|null> */
export function ask(text, buttons, title = '') {
  return new Promise((resolve) => {
    const s = sheet(`${title ? `<h3>${esc(title)}</h3>` : ''}<p style="margin:0 0 14px">${esc(text)}</p><div class="row" style="justify-content:flex-end"></div>`, { center: true, onClose: () => resolve(null) });
    const row = s.el.querySelector('.row');
    for (const b of buttons) {
      const el = h(`<button class="btn ${b.kind || ''}">${esc(b.label)}</button>`);
      el.onclick = () => { resolve(b.value); s.close(); };
      row.appendChild(el);
    }
  });
}

/** Hộp nhập một dòng → Promise<string|null> */
export function prompt(title, value = '', placeholder = '') {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(`<h3>${esc(title)}</h3><input class="inp" value="${esc(value)}" placeholder="${esc(placeholder)}"><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-a="0">Huỷ</button><button class="btn pri" data-a="1">Xong</button></div>`, { autofocus: true, onClose: () => { if (!done) resolve(null); } });
    const inp = s.el.querySelector('input');
    const ok = () => { done = true; resolve(inp.value.trim()); s.close(); };
    s.el.querySelector('[data-a="1"]').onclick = ok;
    s.el.querySelector('[data-a="0"]').onclick = () => s.close();
    inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  });
}

/** Menu dạng danh sách. items: [{icon, label, value}] */
export function menu(title, items) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(`${title ? `<h3>${esc(title)}</h3>` : ''}<div class="menu"></div>`, { onClose: () => { if (!done) resolve(null); } });
    const m = s.el.querySelector('.menu');
    for (const it of items) {
      const b = h(`<button>${it.icon ? icon(it.icon) : ''}<span class="grow">${esc(it.label)}</span>${it.on ? icon('check') : ''}</button>`);
      if (it.danger) b.style.color = 'var(--err)';
      b.onclick = () => { done = true; resolve(it.value); s.close(); };
      m.appendChild(b);
    }
  });
}

let toastTimer;
export function toast(text, action) {
  document.querySelector('.toast')?.remove();
  const t = h(`<div class="toast" role="status"><span>${esc(text)}</span></div>`);
  if (action) {
    const b = h(`<button>${esc(action.label)}</button>`);
    b.onclick = () => { t.remove(); action.run(); };
    t.appendChild(b);
  }
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), action ? 6000 : 2500);
}

export const fmtTime = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (t) => {
  const d = new Date(t), n = new Date();
  if (d.toDateString() === n.toDateString()) return 'hôm nay ' + fmtTime(t);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }) + ' ' + fmtTime(t);
};

export function download(name, text, type = 'text/plain') {
  const mime = text instanceof Uint8Array ? type : `${type};charset=utf-8`;
  const blob = new Blob([text], { type: mime });
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && /Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare({ files: [file] })) {
    return navigator.share({ files: [file], title: name }).catch(() => {});
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = async () => {
      const f = i.files[0];
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    i.click();
  });
}

export const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'truyen';
