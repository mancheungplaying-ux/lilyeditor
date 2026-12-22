# LilyEditor — mã nguồn ứng dụng (giai đoạn 1)

Ứng dụng web cài được lên điện thoại (PWA). Không cần bước build: HTML + CSS + JavaScript thuần (ES module).
Dữ liệu lưu trên máy bằng IndexedDB, dùng được khi không có mạng.

## Chạy thử trên máy tính
```
npx http-server LilyEditor/app -p 8123 -c-1
```
Mở http://localhost:8123. Trên điện thoại: đặt thư mục `app/` lên một máy chủ HTTPS bất kỳ
(ví dụ một thư mục trên hosting của lilyholic.top), mở bằng Chrome/Safari rồi chọn "Thêm vào màn hình chính".

## Đã có (giai đoạn 1: lõi)
- **Thư viện**: công tắc Dịch truyện | Viết truyện (đổi màu theo chế độ), tìm, lọc trạng thái, thẻ "Tiếp tục dịch/viết", bộ mẫu "Trăng trên sông".
- **Bộ truyện**: thông tin (tên gốc, tác giả gốc, người dịch, nguồn, thể loại, trạng thái, tóm tắt), danh sách chương, cảnh báo số chương nhảy/trùng, chương còn lưu ý tô vàng, đổi trạng thái/tên/số, lên/xuống, sắp xếp theo số, xoá vào thùng rác (30 ngày, có Hoàn tác).
- **Trình soạn thảo**: tự lưu nháp liên tục; nút **Lưu** tạo phiên bản chính thức ("Đã lưu lúc HH:MM"); nhắc khi rời chương chưa bấm Lưu; Ctrl+S; lịch sử phiên bản và khôi phục; đếm chữ (cả đoạn đang chọn); thanh công cụ bám trên bàn phím; thanh trên tự ẩn khi cuộn; cỡ chữ, giãn dòng; tìm và thay trong chương; chương trước/sau.
  - Dịch truyện: **Tổng quát / Bản dịch / Bản gốc**. Bản gốc chỉ đọc, đánh số đoạn (sửa qua menu). Nút "Gốc" hiện đoạn gốc tương ứng với chỗ đang gõ. Tổng quát giai đoạn 1 kiểm: số đoạn lệch, chương chưa dịch, đoạn còn nguyên chữ gốc, chữ Hán/Nhật/Hàn sót, ký tự lỗi (�, □), dấu câu kiểu Trung, khoảng trắng thừa, đánh dấu tạm ([TODO], [??], (xem lại)), lỗi gõ Telex sót, ghi chú dịch giả; mỗi lưu ý có nút "Xem đoạn N".
  - Viết truyện: mục tiêu số chữ, số chữ hôm nay, Tập trung, Dàn ý, gạch thoại, ngoặc kép, **Gõ tắt** (`lt` → Lâm Tuyết), tự đổi `"` thành “ ” và `- ` đầu dòng thành `— `.
- **Nhập bản thảo**: dán hoặc chọn .txt → **xem trước tách chương** (sửa tiêu đề, gộp vào chương trên, bỏ chương; cảnh báo vàng không chặn) → chọn bộ truyện và trạng thái → nhập. Truyện dịch: nhập bản gốc trước, bản dịch sau, tự ghép theo số chương.
- **Bộ tách chương** (`js/splitter.js`): đủ các trường hợp ở plan.md mục 9 (Chương N: …, CHƯƠNG N - …, Chương N, Chapter N, số La Mã, 8.5, 第N章, Phiên ngoại; không tách nhầm "Chương trình"/"chương" giữa câu; số nhảy/trùng; `* * *`; ghi chú dịch giả; dòng trống, khoảng trắng thừa, CRLF, BOM; đọc "Tên truyện/Tác giả/Người dịch" ở đầu tệp).
- **Đăng và xuất**: xuất .txt/.md (truyện dịch chỉ xuất bản dịch), sao lưu/khôi phục .json (gộp hoặc thay), thùng rác, cài đặt (giao diện, cỡ chữ, gõ tắt).

## Dịch bằng Gemini (không dùng Gemini API)
Trong chương truyện dịch, bấm **Gemini** ở thanh công cụ. Có hai cách:

**Tự động, trên máy tính.** Ứng dụng gọi cầu nối `tools/gemini-bridge.mjs` chạy trên chính máy đó; cầu nối chạy lệnh chính thức `agy -p` của Google bằng tài khoản Google bạn đã đăng nhập.
1. Cài Node.js 20 trở lên, rồi cài Antigravity CLI. Windows PowerShell: `irm https://antigravity.google/cli/install.ps1 | iex`. Nên dùng bản 1.6.2 trở lên (các bản cũ có lỗi treo khi chạy tự động).
2. Mở cửa sổ lệnh mới, chạy `agy` một lần và đăng nhập Google.
3. Tải thư mục mã nguồn này về máy, nhấp đúp `tools/gemini-bridge.bat` (hoặc `node tools/gemini-bridge.mjs`) và giữ cửa sổ mở.
4. Mở LilyEditor bằng Chrome hoặc Edge. Nếu trình duyệt hỏi quyền truy cập thiết bị hoặc ứng dụng trên máy, chọn Cho phép.

Tuỳ chọn: `--model <tên>` (xem tên bằng `agy models`), `--agy <đường dẫn agy.exe>`, `--origin <https://địa-chỉ>` nếu mở LilyEditor ở địa chỉ khác GitHub Pages.

**Chép và dán, dùng được trên điện thoại.** Khi không thấy cầu nối, ứng dụng cho chép sẵn câu lệnh, mở gemini.google.com, rồi dán câu trả lời về.

Lưu ý: bản gốc được gửi tới Google và tính vào hạn mức của tài khoản. Theo README của Antigravity CLI, Google có thể thu thập dữ liệu tương tác; tắt trong phần cài đặt của `agy`. Chỉ dùng cho tài khoản của chính bạn, không chia sẻ cầu nối.

## Chưa có (các giai đoạn sau)
Sổ tay nhân vật/thuật ngữ và các kiểm tra theo sổ tay (tên, xưng hô, thuật ngữ, con số), Kiểm tra hoàn chỉnh 8 quy tắc, soát chính tả; Sơ đồ nhân vật/sự kiện, Tiêu chí; kéo thả chương; xuất .docx; đăng lên lilyholic.top; đồng bộ điện thoại–máy tính.

## Cấu trúc
- `index.html`, `manifest.webmanifest`, `sw.js` (chạy khi mất mạng), `icons/`
- `css/app.css` — màu theo Lilyholic Brand Guideline, sáng/dịu mắt/tối, kích thước gọn (thanh trên 48 px, thanh dưới 56 px); máy tính ≥ 900 px: thanh điều hướng bên trái.
- `js/app.js` — điều hướng và các màn hình; `js/ui.js` — bảng trượt, hộp thoại, biểu tượng
- `js/store.js` — bộ truyện, chương, phiên bản, thùng rác, nhập/xuất, sao lưu; `js/db.js` — IndexedDB
- `js/splitter.js` — tách chương; `js/checks.js` — kiểm tra Tổng quát
- `js/gemini-prompt.js` — câu lệnh dịch, ghép kết quả; `js/gemini.js` — gọi cầu nối; `tools/` — cầu nối Gemini
- `samples/` — bản sao tệp mẫu để thử trong ứng dụng
- `tests/splitter.test.mjs` — kiểm thử: `node --test LilyEditor/app/tests/*.test.mjs`
