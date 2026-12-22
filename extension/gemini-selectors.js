// TẤT CẢ những gì phụ thuộc giao diện Gemini nằm ở đây.
// Khi Google đổi giao diện và tiện ích báo "không tìm thấy …", chỉ cần sửa tệp này rồi bấm ⟳ ở chrome://extensions.
// Mỗi mục là danh sách bộ chọn CSS, thử lần lượt từ trên xuống, lấy cái đầu tiên khớp.
// Ưu tiên bộ chọn không phụ thuộc ngôn ngữ hiển thị (Việt/Anh); nhãn chữ chỉ để dự phòng.
globalThis.LILY_GEMINI = {
  // Ô nhập lời nhắc
  composer: [
    'rich-textarea .ql-editor[contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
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
    'button.send-button.stop',
    '[data-test-id="send-button-container"] button:has(mat-icon[fonticon="stop"])',
    'button[aria-label^="Stop" i]',
    'button[aria-label^="Ngừng" i]',
    'button[aria-label^="Dừng" i]',
  ],
  // Một lượt trả lời của Gemini
  response: ['model-response'],
  // Phần chữ trả lời bên trong một lượt
  responseText: ['message-content .markdown', 'message-content', '.model-response-text'],
  // Dấu hiệu lượt trả lời đã xong (hàng nút thích, sao chép…)
  responseDone: ['message-actions', '.response-footer.complete'],
  // Phần không phải bản dịch, bỏ qua khi đọc
  ignore: 'model-thoughts, .cdk-visually-hidden, .visually-hidden, [aria-hidden="true"], button, mat-icon, sources-list, source-footnote, style, script',
  // Có liên kết này nghĩa là chưa đăng nhập
  signIn: ['a[href*="accounts.google.com/ServiceLogin"]', 'a[href*="accounts.google.com/signin"]'],
  // Dòng bấm được trong bảng chọn kỹ năng
  pickerItem: '[role="option"], [role="menuitem"], mat-option, button, li, a',
  // Ký tự mở bảng chọn kỹ năng. Google đang đổi dần từ "/" sang "@".
  skillTriggers: ['/', '@'],
};
