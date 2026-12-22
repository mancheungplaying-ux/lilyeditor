// Gọi cầu nối Gemini trên chính máy này (tools/gemini-bridge.mjs). Không dùng Gemini API, không giữ khoá hay mật khẩu.
import { chunk } from './gemini-prompt.js';

export const BRIDGE = 'http://127.0.0.1:8765';

export async function bridgeStatus() {
  try {
    const r = await fetch(BRIDGE + '/health', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** Dịch lần lượt từng phần; onProgress nhận mọi đoạn đã xong để giữ lại khi dừng giữa chừng. */
export async function translateAll(items, { notes, prev = [], signal, onProgress }) {
  const done = [];
  for (const part of chunk(items)) {
    let r;
    try {
      r = await fetch(BRIDGE + '/translate', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: part, notes, prev: done.length ? done.slice(-2) : prev }),
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new Error('Mất kết nối với cầu nối Gemini.');
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Cầu nối báo lỗi ${r.status}.`);
    done.push(...data.items);
    onProgress(done);
  }
  return done;
}
