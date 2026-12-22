// Chạy chung môi trường với trang Gemini (world: MAIN) để gọi được bộ soạn thảo Quill của ô nhập.
// Chỉ làm một việc: chèn chữ vào cuối ô nhập. Không đọc gì từ trang, không gửi gì đi đâu.
document.addEventListener('lily-insert', (e) => {
  let el = document.querySelector('rich-textarea .ql-editor');
  while (el && !el.__quill) el = el.parentElement;
  const quill = el?.__quill;
  if (quill && typeof e.detail === 'string') quill.insertText(quill.getLength() - 1, e.detail, 'user');
});
