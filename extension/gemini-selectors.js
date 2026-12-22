// TẤT CẢ những gì phụ thuộc giao diện Gemini nằm ở đây.
// Đã đối chiếu với gemini.google.com ngày 22/12/2026 (khi chưa đăng nhập).
// Khi Google đổi giao diện và tiện ích báo "không tìm thấy …", chỉ cần sửa tệp này rồi bấm ⟳ ở chrome://extensions.
// Mỗi mục là danh sách bộ chọn CSS, thử lần lượt từ trên xuống, lấy cái đầu tiên khớp.
// Ưu tiên bộ chọn không phụ thuộc ngôn ngữ hiển thị (Việt/Anh); nhãn chữ chỉ để dự phòng.
globalThis.LILY_GEMINI = {
  // Ô nhập lời nhắc. Google dùng nhiều loại ô khác nhau tuỳ tài khoản.
  composer: [
    'rich-textarea .ql-editor[contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    'rich-textarea-no-quill [role="textbox"][contenteditable="true"]',
    '[data-testid="vega-composer"] [contenteditable="true"]:not([tabindex="-1"])',
    '[data-chat-composer-dock] [contenteditable="true"]:not([tabindex="-1"])',
  ],
  // Lúc trang mới tải, Gemini hiện một ô tạm rồi thay bằng ô thật; chữ gõ vào ô tạm sẽ mất.
  // Ô khớp mục này chắc chắn là ô thật. Ô khác phải đứng yên vài giây mới được dùng.
  composerReal: '.ql-editor, rich-textarea-no-quill.ng-star-inserted [role="textbox"]',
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
  response: ['model-response', 'dual-model-response'],
  // Phần chữ trả lời bên trong một lượt. Tuỳ tài khoản, Gemini dựng câu trả lời bằng các thẻ khác nhau.
  // Thử từng mục, bỏ qua phần nằm trong "ignore" (như phần suy nghĩ), lấy đoạn dài nhất.
  responseText: ['message-content .markdown', 'message-content', 'structured-content-container', 'structured-node-sequence', '.model-response-text', 'model-response-content'],
  // Canvas: khi Gemini viết bản dịch vào khung tài liệu bên cạnh thay vì trong khung chat
  canvas: ['immersive-editor .ProseMirror', 'immersive-panel .ProseMirror', '.immersive-editor-container [contenteditable]'],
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
