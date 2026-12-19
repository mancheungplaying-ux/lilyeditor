// Kiểm tra bản dịch so với bản gốc (phần "Tổng quát"), giai đoạn 1: các kiểm tra không cần sổ tay.
import { paragraphs, countWords } from './splitter.js';

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/u;
const CJK_ALL = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/gu;
const BROKEN = /[\uFFFD\u25A1]/u;
const CN_PUNCT = /[（），。、；：？！【】《》「」『』]/u;
const MARKERS = /\[(todo|\?\?+|xem lại|check)\]|\((xem lại|\?\?+)\)|\?\?\?/iu;
const NOTE = /^\s*[(（\[]\s*(ghi chú dịch giả|gcdg|tn|t\/n|ghi chú|chú thích)\s*[:：]/iu;
const TELEX = /(^|[^\p{L}])([\p{L}]*(dd|aa|ee|uw|aw)[\p{L}]*)(?=$|[^\p{L}])/iu;

/**
 * @returns {{stats:{goc:number,dich:number,words:number}, alerts:Array<{level:'warn'|'info',code:string,text:string,para:number|null}>}}
 */
export function overview(goc, dich) {
  const pg = paragraphs(goc).filter((p) => p !== '* * *');
  const allDich = paragraphs(dich);
  const pd = allDich.filter((p) => p !== '* * *' && !NOTE.test(p));
  const alerts = [];
  const push = (level, code, text, para = null) => alerts.push({ level, code, text, para });

  if (!pg.length && !pd.length) return { stats: { goc: 0, dich: 0, words: 0 }, alerts };
  if (!pd.length) push('warn', 'empty', 'Chương chưa có bản dịch.');
  else if (!pg.length) push('info', 'no-goc', 'Chương chưa có bản gốc để đối chiếu.');
  else if (pg.length !== pd.length) {
    const diff = pg.length - pd.length;
    push('warn', 'para-count', diff > 0
      ? `Bản gốc ${pg.length} đoạn, bản dịch ${pd.length} đoạn: thiếu ${diff} đoạn (chưa dịch hoặc đã gộp đoạn).`
      : `Bản dịch nhiều hơn bản gốc ${-diff} đoạn (đã tách đoạn?).`);
  }

  // Vị trí đoạn tính theo danh sách đoạn bản dịch (đánh số từ 1, gồm cả ngắt cảnh và ghi chú).
  allDich.forEach((p, i) => {
    const n = i + 1;
    if (NOTE.test(p)) { push('info', 'note', `Đoạn ${n} là ghi chú dịch giả.`, n); return; }
    const cjk = (p.match(CJK_ALL) || []).length;
    if (cjk && cjk / p.replace(/\s/g, '').length > 0.5) push('warn', 'untranslated', `Đoạn ${n} còn nguyên chữ gốc, có thể chưa dịch.`, n);
    else if (CJK.test(p)) push('warn', 'cjk', `Đoạn ${n} còn sót chữ Hán/Nhật/Hàn.`, n);
    if (BROKEN.test(p)) push('warn', 'broken', `Đoạn ${n} có ký tự lỗi mã hoá (� hoặc □).`, n);
    if (CN_PUNCT.test(p)) push('warn', 'cn-punct', `Đoạn ${n} lẫn dấu câu kiểu Trung （，。、）.`, n);
    if (/ {2,}| [,.!?;:]/.test(p)) push('info', 'space', `Đoạn ${n} có khoảng trắng thừa.`, n);
    if (MARKERS.test(p)) push('warn', 'marker', `Đoạn ${n} còn đánh dấu tạm ([TODO], [??], (xem lại)…).`, n);
    const t = p.match(TELEX);
    if (t) push('warn', 'telex', `Đoạn ${n} có thể sót lỗi gõ Telex: “${t[2]}”.`, n);
  });

  return { stats: { goc: pg.length, dich: pd.length, words: countWords(dich) }, alerts };
}

/** Vị trí (ký tự) bắt đầu và kết thúc của đoạn thứ n (từ 1) trong văn bản. */
export function paragraphRange(text, n) {
  const lines = String(text).split('\n');
  let pos = 0, k = 0;
  for (const line of lines) {
    if (line.trim()) {
      k++;
      if (k === n) return [pos, pos + line.length];
    }
    pos += line.length + 1;
  }
  return [0, 0];
}
