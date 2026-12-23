# Tiện ích nối LilyEditor với Gemini

Tiện ích mở trang gemini.google.com bằng tài khoản bạn đang đăng nhập, chọn kỹ năng (Skill) dịch truyện của bạn, gửi nguyên bản gốc của chương, đợi trả lời xong rồi mang bản dịch về LilyEditor. Không cần khoá API. Tiện ích không gửi dữ liệu đi đâu ngoài Gemini.

## Rủi ro cần biết trước khi dùng
- **Có thể trái điều khoản của Google.** Điều khoản dịch vụ của Google hạn chế việc truy cập dịch vụ bằng phương tiện tự động. Tiện ích này bấm và gõ thay bạn trên trang Gemini, nên Google có thể hạn chế hoặc khoá tài khoản. Hãy dùng ở mức vừa phải và tự cân nhắc.
- **Dễ hỏng.** Google đổi giao diện Gemini lúc nào cũng được. Khi đó tiện ích dừng và báo thiếu phần nào; trong lúc chờ sửa, dùng mục “Làm tay” trong bảng dịch.
- **Tính vào hạn mức Gemini Pro.** Mỗi chương là một lượt hỏi.

## Cài đặt (Chrome hoặc Edge trên máy tính)
1. Tải mã nguồn: mở [trang kho mã](https://github.com/mancheungplaying-ux/lilyeditor), bấm **Code → Download ZIP**, rồi giải nén. Để thư mục ở chỗ cố định, vì xoá hay chuyển đi thì tiện ích ngừng chạy.
2. Mở `chrome://extensions` (Edge: `edge://extensions`).
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục **`extension`** bên trong thư mục vừa giải nén.
5. Đăng nhập [gemini.google.com](https://gemini.google.com/app) trong cùng trình duyệt.
6. **Tải lại** trang LilyEditor. Vào **Đăng và xuất → Cài đặt Gemini**: phải thấy “✓ Đã nối với tiện ích”. Nhập tên kỹ năng.

**Tên kỹ năng** là tên hiện ra khi bạn gõ `/` (hoặc `@`) trong ô chat Gemini, ví dụ `dich-truyen`. Google đã [thay Gem bằng Skill](https://support.google.com/gemini/answer/18560919) cho tài khoản cá nhân từ 17/12/2026 và tự chuyển Gem cũ thành kỹ năng. Nếu không thấy, vào mục Skills của Gemini kiểm tra kỹ năng đã bật chưa. Nếu tiện ích không chọn được kỹ năng trong bảng chọn, nó vẫn gửi đoạn truyện, gọi tên kỹ năng bằng chữ, và app sẽ báo để bạn kiểm tra giọng dịch.

## Dùng
1. Mở một chương dịch, bấm **Gemini** ở thanh công cụ, rồi dán bản gốc. App tự gửi đi. Dán bản gốc vào tab Bản dịch của chương mới, hoặc nhập một chương gốc ở mục Nhập bản thảo, cũng tự gửi.
2. Gemini chạy trong một cửa sổ riêng được thu nhỏ, và chỉ hiện lên khi cần (chưa đăng nhập, không chọn được kỹ năng, đợi quá lâu). **Đừng đóng cửa sổ đó** khi đang chạy. Muốn luôn nhìn thấy, tắt “Chạy Gemini ngầm” trong Cài đặt Gemini.
3. Khi xong, bản dịch được dán vào tab Bản dịch. Đọc lại rồi bấm **Lưu**.

Chương được gửi trong một lần. Ô chat Gemini nhận khoảng 32.000 ký tự một lần; dài hơn thì app báo để bạn tách chương. Chương rất dài cũng có thể bị Gemini dịch thiếu đoạn; app đếm số đoạn và báo khi lệch với bản gốc.

**Dịch nhiều chương:** ở trang bộ truyện, bấm **Dịch tiếp … chương chưa dịch**, chọn chương bắt đầu và số chương. App dịch lần lượt, lưu từng chương, và dừng khi gặp lỗi. Mỗi chương là một lượt hỏi, nên truyện dài có thể hết hạn mức giữa chừng; khi có lại hạn mức, bấm tiếp là app dịch từ chương còn thiếu.

Bấm **Dừng** lúc nào cũng được. Chương đã có bản dịch thì app hỏi trước khi thay, và bản cũ vẫn nằm trong Lịch sử phiên bản.

## Khi Gemini đổi giao diện
Mọi thứ phụ thuộc giao diện Gemini nằm trong [`gemini-selectors.js`](gemini-selectors.js). Thông báo lỗi nói rõ thiếu gì (ô nhập, nút gửi…). Sửa đúng mục đó, bấm ⟳ ở `chrome://extensions`, rồi tải lại LilyEditor.

## Cập nhật tiện ích
Tải ZIP mới, chép đè thư mục cũ, bấm ⟳ ở `chrome://extensions`, rồi tải lại LilyEditor.
