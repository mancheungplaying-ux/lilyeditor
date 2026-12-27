// Gộp một bản ghi khi máy này và máy chủ cùng thay đổi. Hàm thuần, không đụng tới lưu trữ.

/** Mã băm ngắn (cyrb53) để biết một trường đã đổi so với lần đồng bộ trước. */
function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const h = (v) => hash(JSON.stringify(v) ?? '');
export const fieldHashes = (rec) => Object.fromEntries(Object.entries(rec || {}).map(([k, v]) => [k, h(v)]));

/** Trường chữ do người dùng soạn: hai máy cùng sửa thì phải giữ lại cả hai bản. */
export const TEXT_FIELDS = ['title', 'titleGoc', 'goc', 'dich', 'content', 'outline', 'summary'];

/**
 * Gộp theo từng trường: trường nào chỉ một bên sửa thì lấy bên đó; cả hai cùng sửa thì lấy bản sửa sau.
 * @param base mã băm từng trường ở lần đồng bộ trước (null nếu chưa từng)
 * @returns {{merged:object, conflict:boolean, loser:object|null, same:boolean}}
 *   conflict: có trường chữ bị sửa ở cả hai bên; loser: bản không được chọn. same: kết quả giống hệt máy chủ.
 */
export function mergeRecord(local, remote, base) {
  const localWins = (local.updatedAt || 0) > (remote.updatedAt || 0);
  const merged = {};
  let conflict = false;
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    // Trường mới chỉ một máy có (ví dụ một tên vừa thêm vào sổ): giữ lại, dù máy kia sửa sau.
    if (!(k in (base || {})) && !(k in local && k in remote)) { merged[k] = k in local ? local[k] : remote[k]; continue; }
    const hl = h(local[k]), hr = h(remote[k]);
    if (hl === hr || hl === base?.[k]) { merged[k] = remote[k]; continue; }
    if (hr === base?.[k]) { merged[k] = local[k]; continue; }
    merged[k] = localWins ? local[k] : remote[k];
    // Một bên để trống thì không có gì để mất: giữ bên có chữ.
    if (TEXT_FIELDS.includes(k)) {
      if (!local[k]) merged[k] = remote[k];
      else if (!remote[k]) merged[k] = local[k];
      else conflict = true;
    }
  }
  merged.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  const same = Object.keys(merged).every((k) => h(merged[k]) === h(remote[k])) && Object.keys(remote).every((k) => k in merged);
  return { merged, conflict, loser: conflict ? (localWins ? remote : local) : null, same };
}
