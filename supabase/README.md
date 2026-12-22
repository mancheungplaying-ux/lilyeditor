# Đồng bộ máy tính và điện thoại (Supabase)

Dự án Supabase: **lilyeditor** ([mở trang quản lý](https://supabase.com/dashboard/project/kxgztotcdbngewsiazfj)). App đã nối sẵn; chỉ cần một tài khoản đăng nhập.

## Tạo tài khoản (một lần)
1. Mở [Authentication → Users](https://supabase.com/dashboard/project/kxgztotcdbngewsiazfj/auth/users), bấm **Add user → Create new user**. Nhập email và một mật khẩu mới, để bật **Auto Confirm User**.
2. Mở [Sign In / Providers](https://supabase.com/dashboard/project/kxgztotcdbngewsiazfj/auth/providers), tắt **Allow new users to sign up** rồi lưu, để người lạ không tự tạo tài khoản.

## Bật trên từng máy
Mở LilyEditor → **Đăng và xuất** → mục **Đồng bộ và sao lưu** → đăng nhập bằng email và mật khẩu vừa tạo. Bắt đầu từ máy đang có nhiều truyện nhất, rồi tới máy kia.

## Cách hoạt động
- Tự gửi vài giây sau khi sửa, tự nhận khoảng 45 giây một lần khi đang mở app và mỗi khi quay lại app. Mất mạng vẫn soạn được, có mạng thì gửi sau.
- Hai máy sửa hai phần khác nhau của một chương: gộp cả hai. Cùng sửa một phần: giữ bản mới hơn, bản kia nằm trong **Lịch sử phiên bản** của máy vừa gộp.
- **Không** đồng bộ: lịch sử phiên bản, cài đặt (cỡ chữ, gõ tắt, Gemini), số chữ trong ngày.
- Bộ truyện và chương xoá hẳn ở một máy cũng bị xoá ở máy kia. Thùng rác thì đồng bộ, khôi phục được trong 30 ngày. Đồng bộ không thay cho sao lưu.

## Gói miễn phí
500 MB dữ liệu. Dự án **tạm dừng sau 1 tuần không dùng**: dữ liệu vẫn còn, vào trang quản lý bấm khôi phục. Trong lúc đó app vẫn dùng được trên từng máy.

## Bảo mật
Địa chỉ và khoá "publishable" trong `js/sync-config.js` công khai được. Mỗi tài khoản chỉ đọc và ghi được dữ liệu của mình (RLS trong `schema.sql`). Không bao giờ đưa khoá "secret" hoặc "service_role" vào mã nguồn. Quên mật khẩu: đổi trong trang Users ở trên.
