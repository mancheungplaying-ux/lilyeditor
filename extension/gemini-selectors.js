// TẤT CẢ những gì phụ thuộc giao diện Gemini nằm ở đây.
// Đã đối chiếu với gemini.google.com ngày 22/12/2026 (khi chưa đăng nhập).
// Khi Google đổi giao diện và tiện ích báo "không tìm thấy …", chỉ cần sửa tệp này rồi bấm ⟳ ở chrome://extensions.
// Mỗi mục là danh sách bộ chọn CSS, thử lần lượt từ trên xuống, lấy cái đầu tiên khớp.
// Ưu tiên bộ chọn không phụ thuộc ngôn ngữ hiển thị (Việt/Anh); nhãn chữ chỉ để dự phòng.
globalThis.LILY_GEMINI = {
  // Ô nhập lời nhắc. Lúc trang mới tải có một ô tạm không phải .ql-editor; đừng dùng, chữ gõ vào đó sẽ mất.
  composer: [
    'rich-textarea .ql-editor[contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
  ],
  // Nút gửi
  send: [
    '[data-test-id="send-button-container"] button',
    'button.send-button',
    'button[aria-label="Send message"]',
    'button[aria-label="Gửi tin nhắn"]',
  ],
  // Nút dừng (chỉ có khi Gemini đang trả lời). Có thể chính là nút gửi đổi biểu tượng.
  stop: [
    '.send-button.stop button',
    'button.send-button.stop',
    'button[aria-label="Stop response"]',
    'button[aria-label="Ngừng tạo câu trả lời"]',
  ],
  // Một lượt trả lời của Gemini
  response: ['model-response'],
  // Phần chữ trả lời bên trong một lượt
  responseText: ['message-content .markdown', 'message-content', '.model-response-text'],
  // Dấu hiệu lượt trả lời đã xong (hàng nút thích, sao chép…)
  responseDone: ['message-actions'],
  // Phần không phải bản dịch, bỏ qua khi đọc
  ignore: 'model-thoughts, .cdk-visually-hidden, .visually-hidden, [aria-hidden="true"], button, mat-icon, sources-list, source-footnote, style, script',
  // Thấy nút này nghĩa là chưa đăng nhập
  signIn: ['.mavatar-sign-in-button', '[data-test-id="bard-sign-in-button"]', 'a[href*="accounts.google.com/ServiceLogin"]', 'a[href*="accounts.google.com/signin"]'],
  // Dòng bấm được trong bảng chọn kỹ năng
  pickerItem: '.at-mentions-menu_item, [role="option"], [role="menuitem"], mat-option, button, li, a',
  // Tên của từng dòng trong bảng chọn
  menuLabel: '.at-mentions-menu_item .menu-item-label, .at-mentions-menu_item [class*="label"]',
  // Kỹ năng đã chọn, hiện thành một thẻ trong ô nhập
  chip: '[data-at-mention-chip], .inline-chip',
  // Ký tự mở bảng chọn kỹ năng. Google đang đổi dần từ "/" sang "@".
  skillTriggers: ['@', '/'],
};
