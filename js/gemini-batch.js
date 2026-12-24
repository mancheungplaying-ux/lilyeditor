// Dịch lần lượt nhiều chương. Chỉ có phần điều khiển, không đụng giao diện và không tự đọc ghi dữ liệu.

/** Chương có bản gốc mà chưa có bản dịch. */
export const needsTranslation = (c) => !!c && !c.trashedAt && !!c.goc?.trim() && !c.dich?.trim();

/**
 * Dịch từng chương theo thứ tự, lưu xong chương này mới sang chương sau, dừng ở chương lỗi đầu tiên.
 * @param o.ids       mã các chương
 * @param o.load      (id) => Promise<chương>; đọc lại ngay trước khi dịch vì chương có thể vừa được sửa
 * @param o.translate (chương) => Promise<{text, noSkill}>
 * @param o.save      (id, text) => Promise<boolean>; false là chương đã có bản dịch nên không ghi đè
 * @param o.rest      () => Promise; nghỉ giữa hai chương
 * @param o.allowNoSkill  người dùng đã đồng ý dịch tiếp dù không chọn được kỹ năng
 * @param o.onProgress ({current, done, skipped, left})
 * @returns {Promise<{done: string[], skipped: string[], left: string[], error?, current?}>}
 *   left: các chương chưa dịch, bắt đầu từ chương bị dừng.
 */
export async function runBatch({ ids, load, translate, save, rest = async () => {}, signal, allowNoSkill = false, onProgress = () => {} }) {
  const done = [], skipped = [], left = [...ids];
  let current = null;
  try {
    while (left.length) {
      if (signal?.aborted) throw Object.assign(new Error('stopped'), { code: 'stopped' });
      current = await load(left[0]);
      if (!needsTranslation(current)) { skipped.push(left.shift()); continue; }
      onProgress({ current, done, skipped, left });
      const { text, noSkill } = await translate(current);
      (await save(current.id, text) ? done : skipped).push(left.shift());
      onProgress({ current, done, skipped, left });
      // Sai kỹ năng thì cả loạt sẽ sai giọng, nên hỏi lại trước khi đi tiếp.
      if (noSkill && !allowNoSkill && left.length) throw Object.assign(new Error('no-skill'), { code: 'no-skill' });
      if (left.length) await rest();
    }
    return { done, skipped, left };
  } catch (error) {
    return { done, skipped, left, error, current };
  }
}
