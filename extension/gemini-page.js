// Chạy trong trang gemini.google.com: điền lời nhắc, chọn kỹ năng, gửi, đọc câu trả lời.
// Bộ chọn giao diện nằm ở gemini-selectors.js.
(() => {
  const UI = globalThis.LILY_GEMINI;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const find = (list, root = document) => {
    for (const s of list) for (const el of root.querySelectorAll(s)) if (visible(el)) return el;
    return null;
  };
  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(100);
    }
  };
  const fail = (code, detail) => Object.assign(new Error(detail || code), { code, detail });
  const squash = (s) => String(s || '').normalize('NFC').replace(/[\s\u200B\uFEFF]+/g, '');
  const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

  // Việc đang làm trong trang này. Trang tải lại thì mất, app sẽ nhận mã "lost".
  let job = null; // { id, part, seen:Set<Element> }

  const composer = () => find(UI.composer);
  const responses = () => [...document.querySelectorAll(UI.response.join(','))];
  const generating = () => !!find(UI.stop);

  // ---------- Ô nhập ----------
  const caretToEnd = (box) => {
    box.focus();
    const r = document.createRange();
    r.selectNodeContents(box);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  };
  const clear = async (box) => {
    box.focus();
    const r = document.createRange();
    r.selectNodeContents(box);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    document.execCommand('delete');
    await sleep(100);
  };
  const type = (box, text) => { caretToEnd(box); document.execCommand('insertText', false, text); };

  async function insertBlock(box, text) {
    const want = squash(text);
    const inserted = () => squash(box.textContent).endsWith(want);
    caretToEnd(box);
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    if (await waitFor(inserted, 1500)) return;
    // Chỉ thử cách hai khi cách một chưa chèn gì, để không bị lặp chữ.
    if (!squash(box.textContent).includes(want.slice(0, 40))) {
      type(box, text);
      if (await waitFor(inserted, 1500)) return;
    }
    throw fail('insert-failed');
  }

  // ---------- Chọn kỹ năng ----------
  // Không dựa vào tên lớp của bảng chọn: tìm phần tử VỪA HIỆN RA có chữ đúng bằng tên kỹ năng.
  const named = (want, box) => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      // Tên có thể bị chia nhỏ để tô đậm phần đang gõ, nên xét cả vài phần tử bao ngoài.
      let el = walk.currentNode.parentElement;
      for (let up = 0; el && up < 3; up++, el = el.parentElement) {
        if (!box.contains(el) && !el.contains(box) && slug(el.textContent) === want && visible(el)) { out.push(el); break; }
      }
    }
    return out;
  };

  async function pickSkill(box, name) {
    const want = slug(name);
    for (const trigger of UI.skillTriggers) {
      const before = new Set(named(want, box));
      type(box, trigger);
      await sleep(150);
      type(box, name);
      const hit = await waitFor(() => named(want, box).find((el) => !before.has(el)), 3500);
      if (hit) {
        const html = box.innerHTML;
        const target = hit.closest(UI.pickerItem) || hit;
        for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
          target.dispatchEvent(new (t.startsWith('p') ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, button: 0 }));
        }
        target.click();
        if (await waitFor(() => box.innerHTML !== html, 2000)) { await sleep(150); return; }
        await clear(box);
        throw fail('skill-not-applied', name);
      }
      await clear(box);
    }
    throw fail('skill-not-found', name);
  }

  // ---------- Đọc câu trả lời ----------
  const BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|TABLE|TR|SECTION|ARTICLE|CODE-BLOCK|RESPONSE-ELEMENT)$/;
  function readText(root) {
    let out = '';
    const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const t = node.data.replace(/\s+/g, ' ');
        out += !out || out.endsWith('\n') ? t.trimStart() : t;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(UI.ignore)) return;
      const tag = node.tagName;
      if (tag === 'BR') { nl(); return; }
      if (tag === 'HR') { nl(); out += '* * *\n'; return; }
      if (tag === 'PRE') { nl(); out += node.textContent; nl(); return; }
      const mark = { B: '**', STRONG: '**', I: '*', EM: '*' }[tag];
      if (mark && node.textContent.trim()) {
        out += mark; node.childNodes.forEach(walk); out += mark;
        return;
      }
      const block = BLOCK.test(tag);
      if (block) nl();
      node.childNodes.forEach(walk);
      if (block) nl();
    };
    walk(root);
    return out.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  }

  // ---------- Lệnh từ app ----------
  const commands = {
    ready() {
      if (find(UI.signIn)) return { ok: false, code: 'login' };
      if (!composer()) return { ok: false, code: 'loading', detail: 'ô nhập lời nhắc' };
      return { ok: true, hidden: document.hidden };
    },

    async submit({ job: id, part, skill, text }) {
      if (job?.busy) throw fail('busy');
      const box = composer();
      if (!box) throw fail('ui-changed', 'ô nhập lời nhắc');
      if (find(UI.signIn)) throw fail('login');
      if (generating()) throw fail('busy');
      if (squash(box.textContent)) throw fail('draft');
      job = { id, part, seen: new Set(responses()), busy: true };
      try {
        if (skill) await pickSkill(box, skill);
        await insertBlock(box, (skill ? '\n' : '') + text);
        const btn = await waitFor(() => {
          const b = find(UI.send);
          return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' ? b : null;
        }, 5000);
        if (!btn) throw fail('ui-changed', 'nút gửi');
        btn.click();
        if (!(await waitFor(() => !squash(composer()?.textContent) || generating(), 6000))) throw fail('not-sent');
        return { ok: true };
      } catch (err) {
        // Dọn phần chữ của mình để lần thử lại không vướng.
        const b = composer();
        if (b && !generating()) await clear(b);
        // Nút đăng nhập hiện ra sau ô nhập vài giây, nên có thể đến đây mới biết.
        if (find(UI.signIn)) throw fail('login');
        throw err;
      } finally {
        job.busy = false;
      }
    },

    poll({ job: id, part }) {
      if (!job || job.id !== id || job.part !== part) return { ok: false, code: 'lost' };
      const el = responses().filter((r) => !job.seen.has(r)).pop();
      let body = null;
      if (el) for (const s of UI.responseText) if ((body = el.querySelector(s))) break;
      return {
        ok: true,
        generating: generating(),
        answered: !!el,
        done: !!(el && find(UI.responseDone, el)),
        text: body ? readText(body) : '',
        hidden: document.hidden,
      };
    },

    stop() {
      const b = find(UI.stop);
      b?.click();
      return { ok: true, stopped: !!b };
    },
  };

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !Object.hasOwn(commands, msg?.cmd)) return false;
    (async () => commands[msg.cmd](msg.data || {}))()
      .then(reply, (err) => reply({ ok: false, code: err.code || 'internal', detail: err.detail || err.message }));
    return true;
  });
})();
