// Cầu nối LilyEditor ↔ Gemini, chạy trên máy của bạn: node tools/gemini-bridge.mjs
// Mỗi phần dịch là một lần chạy lệnh chính thức `agy -p` (Antigravity CLI của Google), đăng nhập bằng tài khoản Google của bạn.
// Tệp này không đọc, không lưu token hay mật khẩu, và chỉ nhận yêu cầu dịch từ các trang trong danh sách cho phép.
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildPrompt, parseReply } from '../js/gemini-prompt.js';

const PORT = 8765;
const ORIGINS = ['https://mancheungplaying-ux.github.io', 'http://localhost:8123', 'http://127.0.0.1:8123'];
const MAX_BODY = 200_000;
const MAX_PROMPT = 30_000; // Windows giới hạn một dòng lệnh khoảng 32.000 ký tự

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function killTree(child) {
  if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill());
  else child.kill('SIGKILL');
}

function explain(msg) {
  if (/authenticat|sign.?in|log.?in/i.test(msg)) return 'Chưa đăng nhập Google. Mở cửa sổ lệnh, chạy "agy", đăng nhập rồi thử lại.';
  if (/quota|rate.?limit|usage limit/i.test(msg)) return 'Tài khoản đã hết lượt dùng Gemini lúc này. Chờ hạn mức làm mới rồi dịch tiếp. (' + msg.slice(0, 200) + ')';
  return 'Gemini báo lỗi: ' + (msg.slice(0, 400) || 'không rõ nguyên nhân');
}

function runAgy(prompt, { agy, preArgs, model, timeoutMs, cwd, signal }) {
  return new Promise((resolve, reject) => {
    const args = [...preArgs, '-p', prompt, '--output-format', 'json', ...(model ? ['--model', model] : [])];
    const child = spawn(agy, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '', err = '', timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    const onAbort = () => killTree(child);
    signal.addEventListener('abort', onAbort);
    const end = () => { clearTimeout(timer); signal.removeEventListener('abort', onAbort); };
    child.on('error', (e) => {
      end();
      reject(new HttpError(503, e.code === 'ENOENT' ? 'Máy chưa cài Antigravity CLI (lệnh agy).' : 'Không chạy được agy: ' + e.message));
    });
    child.on('close', (code) => {
      end();
      if (signal.aborted) return reject(new HttpError(499, 'Đã dừng.'));
      if (timedOut) return reject(new HttpError(504, 'Gemini không trả lời kịp. Hãy cập nhật agy lên bản mới nhất rồi thử lại.'));
      let j = null;
      try { j = JSON.parse(out); } catch { /* báo lỗi bên dưới */ }
      const failed = code !== 0 || !j || typeof j.response !== 'string' || j.finished_reason || (j.status && j.status !== 'SUCCESS');
      if (failed) {
        const e = j?.error;
        return reject(new HttpError(502, explain(String((typeof e === 'object' ? e?.message : e) || err || out).trim())));
      }
      resolve(j.response);
    });
  });
}

const strings = (a, max) => Array.isArray(a) && a.length <= max && a.every((x) => typeof x === 'string' && x.trim());

export function createBridge({ agy = 'agy', preArgs = [], model = '', origins = [], timeoutMs = 300_000 } = {}) {
  const allowed = new Set([...ORIGINS, ...origins]);
  const cwd = mkdtempSync(join(tmpdir(), 'lily-gemini-')); // thư mục trống: agy không thấy tệp nào của bạn
  let busy = false;

  return http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const send = (status, data) => { if (!res.destroyed) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(data ? JSON.stringify(data) : ''); } };
    res.setHeader('Vary', 'Origin');
    // Chặn trang lạ: kiểm cả Host (chống đổi DNS) lẫn Origin.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(403, { error: 'Host không được phép.' });
    if (!allowed.has(origin)) return send(403, { error: `Trang ${origin || '(không rõ)'} chưa được phép dùng cầu nối.` });
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      return send(204);
    }
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true, model: model || null });
    if (req.method !== 'POST' || req.url !== '/translate') return send(404, { error: 'Không có địa chỉ này.' });

    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort(); });
    let mine = false;
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const d of req) { raw += d; if (raw.length > MAX_BODY) throw new HttpError(413, 'Phần gửi quá dài.'); }
      let b;
      try { b = JSON.parse(raw); } catch { throw new HttpError(400, 'Dữ liệu gửi không đọc được.'); }
      if (!b || !strings(b.items, 500) || !b.items.length || !strings(b.prev ?? [], 5) || typeof (b.notes ?? '') !== 'string') throw new HttpError(400, 'Dữ liệu gửi không đúng dạng.');
      const prompt = buildPrompt({ items: b.items, notes: b.notes ?? '', prev: b.prev ?? [] });
      if (prompt.length > MAX_PROMPT) throw new HttpError(413, 'Có đoạn hoặc ghi chú quá dài cho một lần dịch.');
      if (busy) throw new HttpError(429, 'Đang dịch một phần khác. Chờ xong rồi thử lại.');
      busy = mine = true;
      const run = () => runAgy(prompt, { agy, preArgs, model, timeoutMs, cwd, signal: ac.signal });
      let items;
      try { items = parseReply(await run(), b.items.length); } catch (e) {
        if (e instanceof HttpError) throw e;
        console.log(`  ${e.message} Thử lại một lần.`);
        try { items = parseReply(await run(), b.items.length); } catch (e2) { throw e2 instanceof HttpError ? e2 : new HttpError(502, e2.message); }
      }
      console.log(`Đã dịch ${items.length} đoạn.`);
      send(200, { items });
    } catch (e) {
      if (!ac.signal.aborted) console.log('Lỗi:', e.message);
      send(e.status || 500, { error: e.message });
    } finally { if (mine) busy = false; }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: { model: { type: 'string' }, agy: { type: 'string' }, origin: { type: 'string', multiple: true } } });
  const agy = v.agy || 'agy';
  const ver = spawnSync(agy, ['--version'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  if (ver.error?.code === 'ENOENT') { console.error('Chưa thấy lệnh agy. Xem phần "Dịch bằng Gemini" trong README.md để cài.'); process.exit(1); }
  createBridge({ agy, model: v.model, origins: v.origin }).on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? 'Cầu nối đã chạy ở một cửa sổ khác.' : e.message); process.exit(1);
  }).listen(PORT, '127.0.0.1', () => console.log(`Cầu nối Gemini đang chạy (agy ${(ver.stdout || '').trim() || 'không rõ bản'}). Giữ cửa sổ này mở khi dịch; Ctrl+C để tắt.`));
}
