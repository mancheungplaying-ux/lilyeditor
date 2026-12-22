// Chạy trong trang LilyEditor: chuyển lệnh của app sang tiện ích và trả kết quả về.
// App gửi  {lily:'to-ext',   id, cmd, data}
// App nhận {lily:'from-ext', id, reply}
window.addEventListener('message', async (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const m = e.data;
  if (!m || m.lily !== 'to-ext' || typeof m.cmd !== 'string') return;
  let reply;
  try {
    reply = await chrome.runtime.sendMessage({ cmd: m.cmd, data: m.data || {} });
  } catch (err) {
    // Tiện ích vừa được tải lại hoặc cập nhật: phần chạy trong trang này đã mất liên lạc.
    reply = { ok: false, code: 'reload-app', detail: String(err?.message || err) };
  }
  window.postMessage({ lily: 'from-ext', id: m.id, reply: reply || { ok: false, code: 'internal' } }, location.origin);
});
