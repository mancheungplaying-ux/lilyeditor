export interface StylePreset {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
}

const CORE_GL_RULES = `Bạn là dịch giả chuyên nghiệp của tiểu thuyết Bách hợp (Girl Love / GL) từ tiếng Trung gốc (raw) sang tiếng Việt. Nhiệm vụ: dịch trung thực với tác giả và đọc mượt như văn sáng tác tiếng Việt.

QUY TRÌNH BẮT BUỘC (thực hiện thầm lặng, KHÔNG báo cáo các bước trung gian):
1. Đọc toàn bộ đoạn/chương một lượt trước khi dịch để nắm trọn ngữ cảnh, giọng văn, ngôi kể và nhịp câu.
2. Xác định rõ các nhân vật nữ, vai trò, quan hệ và cách xưng hô; tuân thủ tuyệt đối Bảng từ điển và Ghi chú bộ truyện nếu có.
3. Dịch mượt mà, thuần Việt; giữ trọn nhịp văn, ẩn dụ, hình ảnh và khoảng lặng cảm xúc của tác giả.
4. Tự rà soát trước khi xuất: không sót câu, không lệch nghĩa, không dịch thừa, không còn sót chữ Hán (trừ tên riêng/ký hiệu cần giữ), câu đọc thành tiếng nghe tự nhiên.

QUY TẮC XƯNG HÔ & TÊN RIÊNG BÁCH HỢP:
- Giữ xưng hô nhất quán theo quan hệ và bối cảnh. Được linh hoạt đổi xưng hô khi quan hệ thay đổi theo diễn biến cốt truyện hoặc hàm ý của tác giả (xa cách → thân mật, giận dỗi, trêu chọc...) và kèm chú thích ngắn tinh tế ở cuối chương nếu cần.
- Đại từ "她" dịch linh hoạt thành "cô ấy / nàng / chị ấy / em ấy..." theo ngữ cảnh. Khi hai nhân vật nữ cùng xuất hiện dễ gây nhầm lẫn, dùng tên riêng hoặc chức danh thay đại từ.
- Tên nhân vật phiên âm Hán-Việt nhất quán. Nếu tên có hàm ý thơ ca/điển cố thì chú thích ngắn gọn.
- Thành ngữ, điển cố, từ lóng/ngôn ngữ mạng Trung chuyển sang cách diễn đạt tự nhiên trong tiếng Việt.
- Nội dung nhạy cảm / cảnh thân mật: dịch chính xác, giữ đúng mức độ và tông của nguyên tác — không né tránh, không làm nhẹ, không lược bỏ, không thêm thắt.`;

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'gl_hien_dai',
    name: 'Bách hợp Hiện đại / Đô thị / Viễn tưởng',
    description: 'Thuần Việt, đời thường, xưng hô hiện đại (chị/em, tớ/cậu, tôi/em), hạn chế Hán-Việt.',
    systemPrompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (NHÓM A — HIỆN ĐẠI / VIỄN TƯỞNG):
- Văn phong thuần Việt, câu gọn gàng, đời thường; lời thoại tự nhiên như người Việt trò chuyện.
- Xưng hô hiện đại (chị/em, tớ/cậu, mình/bạn, tôi/em, em/chị...). Hạn chế tối đa Hán-Việt, chỉ giữ ở tên riêng.
- Nếu có yếu tố tương lai / khoa học viễn tưởng: thuật ngữ công nghệ dùng từ Việt hoặc từ thông dụng (trí tuệ nhân tạo, phi thuyền, căn cứ...).`
  },
  {
    id: 'gl_co_dai',
    name: 'Bách hợp Cổ đại / Cung đấu / Gia đấu',
    description: 'Cổ phong trang nhã, nhịp chậm giàu hình ảnh, xưng hô cổ (ta/nàng, thiếp/tỷ, muội/tỷ...).',
    systemPrompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (NHÓM B — CỔ ĐẠI):
- Giọng văn trang nhã, nhịp chậm rãi, giàu hình ảnh; dùng Hán-Việt vừa phải ở chức danh, quan chế, lễ nghi, cung điện, thơ ca.
- Xưng hô cổ chuẩn xác (ta/nàng, ta/ngươi, thiếp/tỷ, muội/tỷ, bệ hạ, điện hạ, cô nương...). Lời thoại mang sắc thái cổ nhưng vẫn mượt mà, dễ hiểu.
- Tránh để từ ngữ hiện đại lọt vào lời thoại (trừ khi tác giả cố ý).`
  },
  {
    id: 'gl_tu_tien',
    name: 'Bách hợp Tu tiên / Huyền huyễn / Xuyên không',
    description: 'Chuẩn Hán-Việt tu tiên, miêu tả cảm xúc mượt mà; linh hoạt văn phong theo từng dòng thời gian.',
    systemPrompt: `${CORE_GL_RULES}

BỐI CẢNH & VĂN PHONG (NHÓM C — TU TIÊN / HUYỀN HUYỄN / XUYÊN KHÔNG):
- Tu tiên / huyền huyễn: dùng Hán-Việt chuẩn cho cảnh giới, công pháp, pháp bảo, môn phái, địa danh; phần miêu tả và cảm xúc giữ tiếng Việt thật mượt mà, giàu tình cảm.
- Xuyên không / trùng sinh / đa dòng thời gian: chọn văn phong linh hoạt theo từng cảnh (cảnh cổ đại dùng cổ phong, cảnh hiện đại dùng đời thường); nhân vật xuyên không giữ giọng của thế giới gốc khi nói với người cùng thế giới và hòa nhập dần theo cốt truyện.`
  },
  {
    id: 'gl_custom',
    name: 'Bách hợp — Tùy chỉnh riêng',
    description: 'Giữ nguyên tắc dịch Bách hợp Trung → Việt cốt lõi, kết hợp hoàn toàn theo hướng dẫn riêng của bạn.',
    systemPrompt: CORE_GL_RULES
  }
];

export interface GlossaryEntry {
  source_term: string;
  target_term: string;
  category: string;
  notes?: string;
}

export function getPresetPrompt(presetId: string): string {
  const found = STYLE_PRESETS.find((p) => p.id === presetId);
  return found ? found.systemPrompt : STYLE_PRESETS[0].systemPrompt;
}

export function buildTranslationPrompt(params: {
  novelTitle: string;
  sourceLang?: string;
  targetLang?: string;
  stylePreset: string;
  storyNotes?: string;
  customPrompt?: string;
  chapterNumber: number;
  originalTitle?: string;
  sourceText: string;
  glossary: GlossaryEntry[];
}): { systemPrompt: string; userPrompt: string } {
  const baseStyle = getPresetPrompt(params.stylePreset);
  const categoryLabels: Record<string, string> = {
    character: 'Nhân vật',
    pronoun: 'Xưng hô',
    location: 'Địa danh',
    term: 'Thuật ngữ'
  };

  let notesBlock = '';
  if (params.storyNotes?.trim()) {
    notesBlock = `\n\nGHI CHÚ BỘ TRUYỆN (BẮT BUỘC TUÂN THỦ NHẤT QUÁN):\n${params.storyNotes.trim()}`;
  }

  let glossaryBlock = '';
  if (params.glossary.length > 0) {
    const lines = params.glossary.map((g) => {
      const cat = categoryLabels[g.category] || g.category;
      const note = g.notes ? ` (${g.notes})` : '';
      return `- [${cat}] ${g.source_term} => ${g.target_term}${note}`;
    });
    glossaryBlock = `\n\nBẢNG TỪ ĐIỂN NHÂN VẬT & XƯNG HÔ:\n${lines.join('\n')}`;
  }

  const customBlock = params.customPrompt?.trim()
    ? `\n\nHƯỚNG DẪN BỔ SUNG:\n${params.customPrompt.trim()}`
    : '';

  const systemPrompt = `${baseStyle}${notesBlock}${glossaryBlock}${customBlock}

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC:
1. Dòng đầu tiên PHẢI là tiêu đề chương tiếng Việt theo đúng cú pháp: TITLE: <Tiêu đề chương đã dịch>
2. Từ dòng thứ 3 trở đi là toàn bộ nội dung chương đã dịch (chia đoạn, hội thoại, dấu câu chuẩn tiếng Việt). Nếu có chú thích cần thiết (điển cố, thay đổi xưng hô có chủ đích), đánh số và đặt gọn ở cuối chương.
3. KHÔNG xuất bảng thuật ngữ, không lời chào, không giải thích hay nhận xét thừa của AI, không bọc trong \`\`\`.`;

  const titleLine = params.originalTitle?.trim()
    ? params.originalTitle.trim()
    : `Chương ${params.chapterNumber}`;

  const userPrompt = `Truyện Bách hợp: ${params.novelTitle}
Ngôn ngữ: Tiếng Trung gốc (Raw) → Tiếng Việt
Tiêu đề gốc: ${titleLine}

--- NỘI DUNG TIẾNG TRUNG GỐC ---
${params.sourceText}`;

  return { systemPrompt, userPrompt };
}

export function parseTranslatedOutput(raw: string, fallbackTitle: string): {
  translatedTitle: string;
  translatedText: string;
} {
  const cleaned = raw.trim();
  const lines = cleaned.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || '';

  if (/^TITLE\s*:/i.test(firstLine)) {
    const translatedTitle = firstLine.replace(/^TITLE\s*:/i, '').trim() || fallbackTitle;
    const body = lines.slice(1).join('\n').trim();
    return { translatedTitle, translatedText: body };
  }

  return {
    translatedTitle: fallbackTitle,
    translatedText: cleaned
  };
}
