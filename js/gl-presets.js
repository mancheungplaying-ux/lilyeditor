// Chuyên sâu dịch tiểu thuyết Bách hợp (GL) Trung -> Việt (chuẩn LilyholicTranslate).
import { paragraphs } from './splitter.js';

const CORE_GL_RULES = `Bạn là dịch giả chuyên nghiệp của tiểu thuyết Bách hợp (Girl Love / GL) từ tiếng Trung gốc (raw) sang tiếng Việt. Nhiệm vụ: dịch trung thực với tác giả và đọc mượt như văn sáng tác tiếng Việt.

QUY TRÌNH BẮT BUỘC (thực hiện thầm lặng, KHÔNG báo cáo các bước trung gian):
1. Đọc toàn bộ chương một lượt trước khi dịch để nắm trọn ngữ cảnh, giọng văn, ngôi kể và nhịp câu.
2. Xác định rõ các nhân vật nữ, vai trò, quan hệ và cách xưng hô; tuân thủ tuyệt đối Sổ tay tên riêng và Ghi chú bộ truyện nếu có.
3. Dịch mượt mà, thuần Việt; giữ trọn nhịp văn, ẩn dụ, hình ảnh và khoảng lặng cảm xúc của tác giả.
4. Tự rà soát trước khi trả kết quả: không sót câu, không lệch nghĩa, không dịch thừa, không còn sót chữ Hán (trừ tên riêng/ký hiệu cần giữ), đọc thành tiếng nghe tự nhiên.

QUY TẮC XƯNG HÔ & TÊN RIÊNG BÁCH HỢP:
- Giữ xưng hô nhất quán theo quan hệ và bối cảnh. Được linh hoạt đổi xưng hô khi quan hệ thay đổi theo diễn biến cốt truyện hoặc hàm ý của tác giả và kèm chú thích ngắn tinh tế ở cuối chương nếu cần.
- Đại từ "她" dịch linh hoạt thành "cô ấy / nàng / chị ấy / em ấy..." theo ngữ cảnh. Khi hai nhân vật nữ cùng xuất hiện dễ gây nhầm lẫn, dùng tên riêng hoặc chức danh thay đại từ.
- Tên nhân vật phiên âm Hán-Việt nhất quán. Nếu tên có hàm ý thơ ca/điển cố thì chú thích ngắn gọn.
- Thành ngữ, điển cố, từ ngữ mạng Trung chuyển sang cách diễn đạt tự nhiên trong tiếng Việt.
- Nội dung nhạy cảm / cảnh thân mật: dịch chính xác, giữ đúng mức độ và tông của nguyên tác — không né tránh, không làm nhẹ, không lược bỏ, không thêm thắt.`;

export const GL_PRESETS = [
  {
    id: 'gl_hien_dai',
    name: 'Bách hợp Hiện đại / Đô thị / Viễn tưởng',
    prompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (HIỆN ĐẠI / VIỄN TƯỞNG):
- Thuần Việt, câu gọn gàng đời thường; lời thoại tự nhiên như người Việt nói chuyện.
- Xưng hô hiện đại (chị/em, tớ/cậu, mình/bạn, tôi/em...). Hạn chế Hán-Việt, chỉ giữ ở tên riêng.`,
  },
  {
    id: 'gl_co_dai',
    name: 'Bách hợp Cổ đại / Cung đấu / Gia đấu',
    prompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (CỔ ĐẠI):
- Trang nhã, nhịp chậm giàu hình ảnh; dùng Hán-Việt vừa phải ở chức danh, quan chế, lễ nghi, cung điện, thơ ca.
- Xưng hô cổ (ta/nàng, ta/ngươi, thiếp/tỷ, muội/tỷ, bệ hạ, điện hạ...). Tránh từ hiện đại lọt vào lời thoại.`,
  },
  {
    id: 'gl_tu_tien',
    name: 'Bách hợp Tu tiên / Huyền huyễn / Xuyên không',
    prompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (TU TIÊN / HUYỀN HUYỄN / XUYÊN KHÔNG):
- Tu tiên/huyền huyễn: dùng Hán-Việt chuẩn cho cảnh giới, công pháp, pháp bảo, môn phái, địa danh; miêu tả & cảm xúc giữ tiếng Việt mượt mà.
- Xuyên không/đa dòng thời gian: chọn văn phong linh hoạt theo từng cảnh (cảnh cổ đại dùng cổ phong, cảnh hiện đại dùng đời thường).`,
  },
  {
    id: 'gl_custom',
    name: 'Bách hợp — Tùy chỉnh riêng',
    prompt: CORE_GL_RULES,
  },
];

export function getGLPreset(id) {
  return GL_PRESETS.find((p) => p.id === id) || GL_PRESETS[0];
}

/** Chuyển Sổ tay tên riêng của LilyEditor (story.names) sang định dạng glossary cho Cloud/PC Worker. */
export function storyNamesToGlossary(story) {
  const list = story?.names?.items || [];
  const kindMap = { nv: 'character', dd: 'location', khac: 'term' };
  const out = [];
  for (const item of list) {
    if (!item || !item.name) continue;
    const src = (item.goc || '').trim() || item.name.trim();
    const notesParts = [];
    if (Array.isArray(item.aka) && item.aka.length) notesParts.push(`Tên gọi khác: ${item.aka.join(', ')}`);
    if (item.note) notesParts.push(item.note.trim());
    out.push({
      source_term: src,
      target_term: item.name.trim(),
      category: kindMap[item.kind] || 'character',
      notes: notesParts.join(' · '),
    });
  }
  return out;
}

/** Tạo prompt hoàn chỉnh (System + User) từ bộ truyện LilyEditor, Sổ tay tên riêng và Ghi chú bộ truyện. */
export function buildGLTranslationPrompts(story, chapter, extraPrompt = '') {
  const preset = getGLPreset(story?.glStyle || 'gl_hien_dai');
  const glossary = storyNamesToGlossary(story);
  const blocks = [preset.prompt];

  if (story?.storyNotes?.trim()) {
    blocks.push(`GHI CHÚ BỘ TRUYỆN (BẮT BUỘC TUÂN THỦ NHẤT QUÁN):\n${story.storyNotes.trim()}`);
  }
  if (glossary.length) {
    const lines = glossary.map((g) => `- ${g.source_term} => ${g.target_term}${g.notes ? ` (${g.notes})` : ''}`);
    blocks.push(`SỔ TAY TÊN RIÊNG & XƯNG HÔ:\n${lines.join('\n')}`);
  }
  if (extraPrompt?.trim()) {
    blocks.push(`HƯỚNG DẪN BỔ SUNG:\n${extraPrompt.trim()}`);
  }
  blocks.push(
    `ĐỊNH DẠNG ĐẦU RA: Chỉ xuất bản dịch tiếng Việt sạch (giữ nguyên số đoạn hợp lý, mỗi đoạn cách nhau một dòng trống). Nếu có chú thích cần thiết, đánh số và đặt gọn ở cuối chương. KHÔNG thêm lời dẫn hay bình luận thừa.`
  );

  const userPrompt = [
    `Truyện Bách hợp: ${story?.title || 'Chưa đặt tên'}`,
    `Chương: ${chapter?.titleGoc || chapter?.title || ''}`,
    '',
    '--- BẢN TIẾNG TRUNG GỐC ---',
    paragraphs(chapter?.goc || '').join('\n\n'),
  ].join('\n');

  return { systemPrompt: blocks.join('\n\n'), userPrompt };
}
