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

  // Nhật ký từng bước để tìm lỗi. Chỉ ghi tên kỹ năng và số chữ, không ghi nội dung truyện.
  let steps = [];
  const note = (text) => { steps.push({ t: Date.now(), text }); if (steps.length > 60) steps.shift(); };

  const composer = () => find(UI.composer);
  let seenBox = { el: undefined, at: 0 };
  const describe = (el) => `${el.parentElement?.closest('[class]')?.tagName.toLowerCase()} > ${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/)[0]}`;
  const boxes = () => [...document.querySelectorAll('[contenteditable], textarea, [role="textbox"]')].slice(0, 6).map((el) => describe(el) + (visible(el) ? '' : ' (ẩn)')).join('; ');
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

  async function insertBlock(text) {
    const want = squash(text);
    const now = () => squash(composer()?.textContent);
    // Lấy lại ô nhập mỗi lần: chọn kỹ năng xong, Gemini có thể đã thay ô cũ bằng ô mới.
    const ways = [
      // Gọi thẳng bộ soạn thảo của trang (gemini-main.js); không phụ thuộc cửa sổ có đang được chọn hay không.
      () => document.dispatchEvent(new CustomEvent('lily-insert', { detail: text })),
      (box) => {
        caretToEnd(box);
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      },
      (box) => type(box, text),
    ];
    for (const [i, way] of ways.entries()) {
      const box = composer();
      if (!box) break;
      if (i === 0 && !box.matches('.ql-editor')) continue; // ô loại khác không có bộ soạn thảo Quill
      way(box);
      const ok = await waitFor(() => now().endsWith(want), 1500);
      note(`dán cách ${i + 1}: cần ${want.length} chữ, trong ô có ${now().length}`);
      if (ok) return;
      // Đã vào một phần thì dừng, thử tiếp sẽ bị lặp chữ.
      if (now().includes(want.slice(0, 40))) break;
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

  // Bảng chọn đang mở mà không có dòng trùng hẳn: nhận dòng duy nhất có tên chứa phần cần tìm.
  const nearMatch = (want) => {
    const hits = [...document.querySelectorAll(UI.menuLabel)].filter((el) => visible(el) && slug(el.textContent).includes(want));
    return hits.length === 1 ? hits[0] : null;
  };

  const menuNames = () => [...new Set([...document.querySelectorAll(UI.menuLabel)].filter(visible).map((el) => el.textContent.trim().slice(0, 40)))].slice(0, 12).join(' | ');

  /** Chọn kỹ năng trong bảng chọn. Trả về false (ô nhập đã dọn sạch) nếu không chọn được. */
  async function pickSkill(name) {
    const want = slug(name);
    // Gemini lọc theo đúng chữ gõ vào, nên "dich-truyen" không ra "Dịch truyện".
    // Vì vậy gõ mỗi ký tự mở bảng rồi dò theo tên không dấu trước, sau đó mới gõ tên để lọc.
    for (const trigger of UI.skillTriggers) {
      const before = new Set(named(want, composer()));
      const exact = () => named(want, composer()).find((el) => !before.has(el));
      type(composer(), trigger);
      let hit = await waitFor(exact, 1500);
      if (!hit) {
        type(composer(), name);
        hit = await waitFor(exact, 2000) || nearMatch(want);
      }
      note(`gõ ${trigger}: ${hit ? 'thấy kỹ năng' : 'không thấy kỹ năng'}; bảng đang có: ${menuNames() || 'trống'}`);
      if (hit) {
        const typed = squash(composer().textContent);
        const html = composer().innerHTML;
        const target = hit.closest(UI.pickerItem) || hit;
        for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
          target.dispatchEvent(new (t.startsWith('p') ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, button: 0 }));
        }
        target.click();
        const applied = await waitFor(() => {
          const box = composer();
          // Tuỳ loại ô, tên kỹ năng thành một thẻ, hoặc chỉ được tô đậm và chữ giữ nguyên.
          return box && box.innerHTML !== html && (box.querySelector(UI.chip) || squash(box.textContent) !== typed || !visible(hit));
        }, 2000);
        note(applied ? 'đã chọn kỹ năng' : 'bấm vào kỹ năng nhưng ô nhập không đổi');
        if (applied) { await sleep(150); return true; }
      }
      await clear(composer());
    }
    return false;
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
      const display = getComputedStyle(node).display;
      if (display === 'none') return;
      const block = BLOCK.test(tag) || /^(block|flex|grid|list-item|table)/.test(display);
      if (block) nl();
      node.childNodes.forEach(walk);
      if (block) nl();
    };
    walk(root);
    return out.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  }

  /** Chữ còn sót trong ô nhập có phải do lần gửi trước để lại không (Gemini tự khôi phục bản nháp). */
  const isOurs = (box, skill, text) => {
    const left = squash(box.textContent).replace(/^[@/]/, '');
    const name = squash(skill);
    return slug(left) === slug(skill) || left === squash(text) || left === name + squash(text);
  };

  /** Tìm phần chữ của câu trả lời: {text, from}. from rỗng là chưa tìm thấy. */
  function readAnswer(el) {
    for (const s of UI.responseText) {
      const best = [...el.querySelectorAll(s)].filter((n) => !n.closest(UI.ignore))
        .map(readText).sort((a, b) => b.length - a.length)[0];
      if (!best) continue;
      const canvas = find(UI.canvas);
      const doc = canvas ? readText(canvas) : '';
      return doc.length > best.length ? { text: doc, from: 'canvas' } : { text: best, from: s };
    }
    return { text: '', from: '' };
  }
  let lastRead = '';

  // ---------- Lệnh từ app ----------
  const commands = {
    ready() {
      if (find(UI.signIn)) return { ok: false, code: 'login' };
      const box = composer();
      if (box !== seenBox.el) {
        seenBox = { el: box, at: Date.now() };
        note(box ? `thấy ô chat: ${describe(box)}` : `chưa thấy ô chat; các ô đang có: ${boxes() || 'không có'}`);
      }
      if (!box || Date.now() - seenBox.at < (box.matches(UI.composerReal) ? 500 : 6000)) return { ok: false, code: 'loading', detail: 'ô nhập lời nhắc' };
      return { ok: true, hidden: document.hidden };
    },

    async submit({ job: id, part, skill, text, needSkill }) {
      if (job?.busy) throw fail('busy');
      note(`bắt đầu điền; cửa sổ ${document.hidden ? 'bị che' : 'đang hiện'}, ${document.hasFocus() ? 'có' : 'không có'} tiêu điểm`);
      const box = composer();
      if (!box) throw fail('ui-changed', 'ô nhập lời nhắc');
      if (find(UI.signIn)) throw fail('login');
      if (generating()) throw fail('busy');
      if (squash(box.textContent)) {
        if (!isOurs(box, skill || '', text)) throw fail('draft');
        note('xoá chữ sót từ lần gửi trước');
        await clear(box);
      }
      job = { id, part, seen: new Set(responses()), busy: true };
      try {
        const picked = skill ? await pickSkill(skill) : false;
        // Cửa sổ đang ẩn mà không chọn được: báo để app hiện cửa sổ lên rồi thử lại, chưa gửi gì.
        if (skill && !picked && needSkill && document.hidden) throw fail('need-show');
        // Không chọn được thì gọi kỹ năng bằng chữ, để đoạn truyện vẫn được gửi đi; app sẽ báo cho người dùng.
        await insertBlock(!skill ? text : picked ? `\n${text}` : `Dùng kỹ năng "${skill}".\n${text}`);
        const btn = await waitFor(() => {
          const b = find(UI.send);
          return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' ? b : null;
        }, 5000);
        if (!btn) throw fail('ui-changed', 'nút gửi');
        btn.click();
        note('đã bấm gửi');
        if (!(await waitFor(() => !squash(composer()?.textContent) || generating(), 6000))) throw fail('not-sent');
        return { ok: true, picked };
      } catch (err) {
        note(`lỗi ${err.code || err.message}`);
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
      const { text, from } = el ? readAnswer(el) : { text: '', from: '' };
      const state = { generating: generating(), done: !!(el && find(UI.responseDone, el)) };
      const now = `${el ? 'có' : 'chưa có'} câu trả lời, đọc từ: ${from || 'chưa thấy chữ'}, ${state.generating ? 'đang viết' : 'không viết'}, ${state.done ? 'đã xong' : 'chưa thấy dấu xong'}`;
      if (now !== lastRead) {
        lastRead = now;
        const tags = el && !from ? `; các thẻ: ${[...new Set([...el.querySelectorAll('*')].map((n) => n.tagName.toLowerCase()).filter((t) => t.includes('-')))].slice(0, 15).join(' ')}` : '';
        note(`${now}, ${text.length} ký tự${tags}`);
      }
      return { ok: true, ...state, answered: !!el, text, hidden: document.hidden };
    },

    trace: () => ({ ok: true, steps }),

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
