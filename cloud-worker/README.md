# AI Novel Translator — Cloudflare Workers + Antigravity Neon

Ứng dụng dịch truyện chữ tự động bằng AI, thiết kế **tối ưu cho điện thoại (PWA)**, hỗ trợ **tắt điện thoại vẫn tự động dịch nền** nhờ kiến trúc kết hợp:

- **Cloudflare Workers + D1 (Chạy 24/7 miễn phí trên cloud)**: Lưu truyện, chương, từ điển nhân vật/xưng hô (Glossary), hàng đợi dịch và giao diện web PWA đọc/sửa/xuất file (`.txt`, `.docx`, `.epub`).
- **PC Worker (Chạy trên máy tính với Antigravity / Gemini 4 Neon)**: Tự động nhận chương từ hàng đợi Cloudflare, dịch theo đúng văn phong & từ điển, rồi đẩy bản dịch lên lại Cloudflare.
- **Tùy chọn dự phòng Cloud AI**: Có thể nhập Gemini API Free Tier (hỗ trợ xoay vòng nhiều key) hoặc OpenRouter ngay trong Cài đặt nếu muốn dịch khi máy tính đang tắt.

---

## 1. Chạy thử ngay trên máy tính (Local)

```powershell
npm.cmd install
npm.cmd run db:migrate:local
npm.cmd run dev
```

Mở trình duyệt tại `http://127.0.0.1:8787`.

---

## 2. Triển khai lên Cloudflare Workers (Dùng trên điện thoại mọi lúc mọi nơi)

1. Đăng nhập Cloudflare bằng Wrangler:
   ```powershell
   npx wrangler login
   ```
2. Tạo cơ sở dữ liệu D1 trên Cloudflare:
   ```powershell
   npx wrangler d1 create ai-novel-translator-db
   ```
3. Copy `database_id` vừa tạo dán vào `wrangler.jsonc` (thay dòng `00000000-0000-0000-0000-000000000000`).
4. Chạy migration tạo bảng trên Cloudflare D1:
   ```powershell
   npm.cmd run db:migrate:remote
   ```
5. (Khuyên dùng) Đặt mật khẩu bảo vệ cho PC Worker và Web App:
   ```powershell
   npx wrangler secret put WORKER_SECRET
   npx wrangler secret put APP_PASSWORD
   ```
6. Deploy lên Cloudflare:
   ```powershell
   npm.cmd run deploy
   ```
   Sau khi deploy xong, Cloudflare sẽ cấp đường link dạng `https://ai-novel-translator.<subdomain>.workers.dev` — mở link này trên điện thoại và chọn **Thêm vào màn hình chính (Add to Home Screen)**!

---

## 3. Chạy dịch tự động bằng Antigravity (Gemini 4 Neon)

### Cách A: Chạy trực tiếp trong Antigravity App (Không cần API key!)
1. Copy `pc-worker/.env.example` thành `pc-worker/.env`, điền `CLOUDFLARE_URL` và `WORKER_SECRET`.
2. Trên điện thoại, tải truyện lên và bấm **▶ Dịch tự động tất cả** rồi tắt điện thoại.
3. Mở Antigravity (chọn model **Gemini 4 Neon**) và gõ `/goal`:
   > Hãy dùng `pc-worker/queue_tool.py` để liên tục lấy (`claim`) từng chương đang chờ, dịch thật mượt theo `systemPrompt` & `userPrompt` nhận được, rồi lưu kết quả vào file tạm và gửi lại bằng `complete` cho đến khi hết hàng đợi.

### Cách B: Chạy tự động nền bằng `pc-worker/start-worker.bat`
1. Copy `pc-worker/.env.example` thành `pc-worker/.env` và cấu hình `CLOUDFLARE_URL`, `WORKER_SECRET`, `BACKEND` (`antigravity-sdk`, `agy-cli`, `gemini`, hoặc `openai`).
2. Nếu dùng `antigravity-sdk`, cài SDK:
   ```powershell
   pip install google-antigravity
   ```
3. Nháy đúp `pc-worker/start-worker.bat` để chạy nền trên máy tính.
