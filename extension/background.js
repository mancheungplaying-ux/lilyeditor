// Trung chuyển giữa app LilyEditor và cửa sổ Gemini.
// Không giữ trạng thái công việc ở đây (Chrome có thể tắt phần nền bất cứ lúc nào):
// app là bên điều khiển, trang Gemini là bên làm, phần nền chỉ nhớ cửa sổ nào là của mình.
const GEMINI = 'https://gemini.google.com/';
const PAGE_COMMANDS = new Set(['ready', 'submit', 'poll', 'stop', 'trace']);

const getTabId = async () => (await chrome.storage.session.get('tabId')).tabId;
const getTab = async () => {
  const id = await getTabId();
  if (id == null) return null;
  try { return await chrome.tabs.get(id); } catch { return null; }
};

async function openGemini(url) {
  if (typeof url !== 'string' || !url.startsWith(GEMINI)) return { ok: false, code: 'bad-url' };
  const tab = await getTab();
  // Chỉ dùng lại cửa sổ do tiện ích mở; không đụng tới các tab Gemini khác của người dùng.
  if (tab) {
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' });
  } else {
    const w = await chrome.windows.create({ url, type: 'popup', width: 560, height: 800, focused: true });
    await chrome.storage.session.set({ tabId: w.tabs[0].id });
  }
  return { ok: true };
}

async function show() {
  const tab = await getTab();
  if (!tab) return { ok: false, code: 'closed' };
  await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' });
  return { ok: true };
}

async function toPage(cmd, data) {
  const tab = await getTab();
  if (!tab) return { ok: false, code: 'closed' };
  try {
    return await chrome.tabs.sendMessage(tab.id, { cmd, data });
  } catch (err) {
    if (tab.status !== 'complete') return { ok: false, code: 'loading' };
    // Tiện ích chỉ đọc được địa chỉ của gemini.google.com; trang khác nghĩa là đang ở màn đăng nhập.
    if (!tab.url?.startsWith(GEMINI)) return { ok: false, code: 'login' };
    return { ok: false, code: 'loading', detail: String(err?.message || err) };
  }
}

async function handle({ cmd, data }) {
  if (cmd === 'ping') return { ok: true, version: chrome.runtime.getManifest().version };
  if (cmd === 'open') return openGemini(data.url);
  if (cmd === 'show') return show();
  // Tab LilyEditor bị che lâu thì Chrome làm chậm đồng hồ của nó tới một phút một nhịp; phần nền không bị vậy.
  if (cmd === 'sleep') {
    await new Promise((r) => setTimeout(r, Math.min(Number(data.ms) || 0, 5000)));
    return { ok: true };
  }
  if (PAGE_COMMANDS.has(cmd)) return toPage(cmd, data);
  return { ok: false, code: 'internal', detail: `Lệnh lạ: ${cmd}` };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(msg).then(reply, (err) => reply({ ok: false, code: 'internal', detail: String(err?.message || err) }));
  return true;
});
