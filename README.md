# LilyEditor — mã nguồn ứng dụng (giai đoạn 1)

Ứng dụng web cài được lên điện thoại (PWA). Không cần bước build: HTML + CSS + JavaScript thuần (ES module).
Dữ liệu lưu trên máy bằng IndexedDB, dùng được khi không có mạng.

## Chạy thử trên máy tính
```
npx http-server . -p 8123 -c-1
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
- **Tự tách chương khi gõ**: trong ô soạn (Viết truyện, Bản dịch), gõ tiêu đề trên một dòng riêng ("Chương 12", "Chương 12: Tên") rồi Enter → phần từ đó trở xuống thành chương mới đứng ngay sau, có Hoàn tác; bản chưa tách nằm trong Lịch sử phiên bản. Tắt được trong cài đặt.
- **Đăng và xuất**: xuất .txt/.md (truyện dịch chỉ xuất bản dịch), sao lưu/khôi phục .json (gộp hoặc thay), thùng rác, cài đặt (giao diện, cỡ chữ, gõ tắt).

- **Dịch bằng Gemini**: dán bản gốc vào chương chưa dịch (hoặc bấm nút **Gemini**) → gửi nguyên chương trong một lần, gọi kỹ năng dịch truyện của bạn trên gemini.google.com qua tiện ích Chrome/Edge, dán bản dịch về. Có nút Dừng và cách làm tay (sao chép/dán) khi không có tiện ích. Cài đặt và **rủi ro cần biết**: xem [extension/README.md](extension/README.md).
- **Đồng bộ máy tính và điện thoại** qua Supabase: đăng nhập cùng tài khoản, tự gộp khi hai máy cùng sửa. Xem [supabase/README.md](supabase/README.md).

- **Cách đoạn**: các đoạn cách nhau một khoảng chỉnh được (⋯ › Cỡ chữ và khoảng cách). Khoảng cách chỉ là cách hiện, chữ lưu và tệp xuất vẫn mỗi đoạn một dòng.
- **Beta truyện đã dịch**: Thư viện › + › "Nhập bản dịch có sẵn để beta". Không cần bản gốc; chương vào trạng thái "Đang beta" và tên riêng được quét luôn vào Sổ tay.
- **Dịch nền Cloud / Antigravity Neon (chuyên Bách hợp Trung → Việt)**:
  - Hỗ trợ **4 bối cảnh Bách hợp** (Hiện đại / Cổ đại / Tu tiên - Xuyên không / Tùy chỉnh) và **Ghi chú bộ truyện (`storyNotes`)** chuẩn quy tắc dịch thuần Việt, tự động gửi kèm **Sổ tay tên riêng** có sẵn của LilyEditor.
  - Đẩy chương chưa dịch từ điện thoại lên hàng đợi **Cloudflare Workers + D1** (`cloud-worker/`), tắt điện thoại vẫn tự dịch nền bằng **PC Worker (Antigravity / Gemini 4 Neon)** (`pc-worker/`), rồi nhận bản dịch về thẳng LilyEditor.
- **Xuất tệp ngoại tuyến `.docx` (Word) và `.epub` (Sách điện tử)**: hoạt động 100% offline ngay trong PWA (không phụ thuộc thư viện CDN).
- **Sổ tay tên riêng**: mỗi bộ truyện một sổ, quét tên trong mọi chương, chia Nhân vật / Địa danh / Khác, ghi tên gốc, tên gọi khác, ghi chú; đếm số lần và mở tới đúng chỗ; báo tên gần giống có thể gõ nhầm. Tên trong sổ được tô màu ngay trong ô soạn thảo (nút **Tên riêng**). Bộ quét dựa vào chữ viết hoa nên có thể sót hoặc nhầm: bỏ bằng ✕, thêm bằng cách bôi đen rồi bấm "Tên riêng".

## Chưa có (các giai đoạn sau)
Các kiểm tra theo sổ tay (tên, xưng hô, thuật ngữ, con số), Kiểm tra hoàn chỉnh 8 quy tắc, soát chính tả; Sơ đồ nhân vật/sự kiện, Tiêu chí; kéo thả chương; xuất .docx; đăng lên lilyholic.top.

## Cấu trúc
- `index.html`, `manifest.webmanifest`, `sw.js` (chạy khi mất mạng), `icons/`
- `css/app.css` — màu theo Lilyholic Brand Guideline, sáng/dịu mắt/tối, kích thước gọn (thanh trên 48 px, thanh dưới 56 px); máy tính ≥ 900 px: thanh điều hướng bên trái.
- `js/app.js` — điều hướng và các màn hình; `js/ui.js` — bảng trượt, hộp thoại, biểu tượng
- `js/store.js` — bộ truyện, chương, phiên bản, thùng rác, nhập/xuất, sao lưu; `js/db.js` — IndexedDB
- `js/splitter.js` — tách chương; `js/checks.js` — kiểm tra Tổng quát
- `js/editor.js` — ô soạn thảo (contenteditable, mỗi đoạn một khối, dùng như textarea)
- `js/names.js` — quét, tìm và tô màu tên riêng, đọc ghi mục trong sổ; `js/names-ui.js` — trang Sổ tay và bảng tên trong chương
- `js/gemini.js` — soạn lời nhắc, điều khiển tiện ích; `js/gemini-ui.js` — bảng dịch và cài đặt Gemini
- `js/sync.js` — gửi, nhận; `js/sync-merge.js` — gộp khi trùng; `js/sync-config.js` — địa chỉ Supabase; `supabase/schema.sql` — bảng và quyền
- `extension/` — tiện ích trình duyệt; mọi bộ chọn giao diện Gemini nằm ở `extension/gemini-selectors.js`
- `samples/` — bản sao tệp mẫu để thử trong ứng dụng
- `tests/` — kiểm thử: `node --test tests/*.test.mjs`
