// Ô soạn thảo: mỗi đoạn là một khối riêng nên chỉnh được khoảng cách đoạn và tô màu đúng chỗ.
// Dùng giống <textarea>: value, selectionStart, selectionEnd, setSelectionRange, select, focus, sự kiện input/paste/select.

const isBlock = (n) => n.nodeName === 'DIV' || n.nodeName === 'P';

/** Đọc cây thành chữ, kèm vị trí của từng nút: {text, items: [{node, start, end}]}. Mỗi khối là một dòng. */
function read(root) {
  let text = '', open = false, brk = false;
  const items = [];
  const line = () => { if (brk) { text += '\n'; brk = false; } open = true; };
  const visit = (parent) => {
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) {
        if (!n.data) continue;
        line();
        items.push({ node: n, start: text.length, end: text.length + n.data.length });
        text += n.data;
      } else if (n.nodeName === 'BR') {
        if (parent === root && !n.nextSibling && n.previousSibling && isBlock(n.previousSibling)) continue; // Safari để thừa sau khối cuối
        line();
        items.push({ node: n, start: text.length, end: text.length });
        // <br> cuối khối chỉ giữ chỗ cho dòng trống; ở giữa khối mới là xuống dòng.
        if (n.nextSibling && !isBlock(n.nextSibling)) text += '\n';
      } else if (isBlock(n)) {
        if (open) brk = true;
        const before = items.length;
        visit(n);
        if (items.length === before) { line(); items.push({ node: n, start: text.length, end: text.length }); }
        brk = true;
      } else visit(n);
    }
  };
  visit(root);
  return { text: text.replace(/\u00a0/g, ' '), items };
}

/** Biến một phần tử trống thành ô soạn thảo. */
export function makeEditor(root) {
  let cache = null, saved = [0, 0], internal = false;
  const doc = () => (cache ||= read(root));
  const clamp = (n) => Math.max(0, Math.min(n, doc().text.length));

  const toDom = (pos) => {
    const { items } = doc();
    const it = items.find((x) => pos >= x.start && pos <= x.end) || items[items.length - 1];
    if (!it) return [root, 0];
    if (it.node.nodeType === 3) return [it.node, Math.min(pos - it.start, it.node.length)];
    if (it.node.nodeName === 'BR') return [it.node.parentNode, [...it.node.parentNode.childNodes].indexOf(it.node)];
    return [it.node, 0];
  };
  const fromDom = (node, off) => {
    const { items, text } = doc();
    const own = items.find((x) => x.node === node);
    if (own) return own.start + (node.nodeType === 3 ? off : 0);
    const child = node.childNodes[off];
    if (child) {
      const next = items.find((x) => child === x.node || child.contains(x.node) || (child.compareDocumentPosition(x.node) & 4));
      return next ? next.start : text.length;
    }
    const inside = items.filter((x) => node.contains(x.node));
    return inside.length ? inside[inside.length - 1].end : text.length;
  };
  /** Vị trí đang chọn; khi con trỏ ở chỗ khác (ví dụ trong bảng Tìm và thay) thì là vị trí lần cuối. */
  const range = () => {
    const s = getSelection();
    if (s.rangeCount && root.contains(s.anchorNode) && root.contains(s.focusNode)) {
      const r = s.getRangeAt(0);
      saved = [fromDom(r.startContainer, r.startOffset), fromDom(r.endContainer, r.endOffset)];
    }
    return [clamp(saved[0]), clamp(saved[1])];
  };
  const apply = () => { const a = toDom(clamp(saved[0])), b = toDom(clamp(saved[1])); getSelection().setBaseAndExtent(...a, ...b); };
  const markEmpty = () => root.classList.toggle('empty', !doc().text);

  root.contentEditable = 'true';
  Object.defineProperties(root, {
    value: {
      get: () => doc().text,
      set: (v) => {
        root.replaceChildren(...String(v ?? '').split(/\r?\n/).map((l) => { const d = document.createElement('div'); d.append(l || document.createElement('br')); return d; }));
        cache = null;
        markEmpty();
      },
    },
    selectionStart: { get: () => range()[0] },
    selectionEnd: { get: () => range()[1] },
    // Không đang gõ thì chỉ nhớ vị trí, để điện thoại không tự bật bàn phím.
    setSelectionRange: { value: (a, b) => { saved = [a, b]; if (document.activeElement === root) apply(); } },
    select: { value: () => { saved = [0, doc().text.length]; if (document.activeElement === root) apply(); } },
    focus: {
      value: (opt) => {
        const at = range();
        if (document.activeElement !== root) HTMLElement.prototype.focus.call(root, opt);
        saved = at; apply();
      },
    },
    /** Vùng trên màn hình của đoạn chữ [a, b). */
    rangeOf: { value: (a, b) => { const r = document.createRange(); r.setStart(...toDom(a)); r.setEnd(...toDom(b)); return r; } },
    /** Chèn chữ thường, giữ được Hoàn tác. */
    insertText: { value: (text) => { root.focus({ preventScroll: true }); document.execCommand(text ? 'insertText' : 'delete', false, text); } },
  });

  root.addEventListener('input', (e) => {
    cache = null;
    // Xoá hết thì trình duyệt bỏ luôn khối: tạo lại ngay (vẫn Hoàn tác được) để chữ gõ tiếp nằm đúng trong đoạn.
    const loose = !root.firstElementChild || !isBlock(root.firstElementChild);
    if (loose && !/^history/.test(e.inputType) && !e.isComposing && !internal) { internal = true; document.execCommand('formatBlock', false, 'div'); internal = false; cache = null; }
    markEmpty();
  });
  root.addEventListener('beforeinput', (e) => { if (!internal && /^(format|insert(Ordered|Unordered|Horizontal|Link|FromDrop))/.test(e.inputType)) e.preventDefault(); });
  // Dán, chép, cắt đều chỉ dùng chữ thường.
  root.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (text) root.insertText(text.includes('\n') ? text.split('\n').filter((l) => l.trim()).join('\n') : text);
  });
  const copy = (e) => {
    const [a, b] = range();
    if (a === b) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', doc().text.slice(a, b));
    if (e.type === 'cut') document.execCommand('delete');
  };
  root.addEventListener('copy', copy);
  root.addEventListener('cut', copy);
  const onSelection = () => {
    if (!root.isConnected) return document.removeEventListener('selectionchange', onSelection);
    if (document.activeElement === root) { range(); root.dispatchEvent(new Event('select')); }
  };
  document.addEventListener('selectionchange', onSelection);
  return root;
}
