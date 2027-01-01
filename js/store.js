// Nghiệp vụ: bộ truyện, chương, phiên bản, thùng rác, sao lưu.
import * as db from './db.js';
import { countWords, paragraphs, checkSequence, displayTitle } from './splitter.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => Date.now();
const TRASH_DAYS = 30;
const MAX_VERSIONS = 50;

export const STORY_STATUS = {
  dich: ['Đang dịch', 'Đang beta', 'Đã dịch xong', 'Tạm dừng', 'Đang chờ gây quỹ'],
  viet: ['Đang viết', 'Hoàn thành', 'Tạm dừng'],
};
export const CHAPTER_STATUS = {
  dich: ['Chưa dịch', 'Đang dịch', 'Đã dịch', 'Đang beta', 'Đã duyệt', 'Đã đăng'],
  viet: ['Nháp', 'Đang viết', 'Hoàn thành', 'Đã đăng'],
};

// ---------- Bộ truyện ----------
export async function listStories({ trashed = false } = {}) {
  const list = await db.all('stories');
  return list.filter((s) => !!s.trashedAt === trashed).sort((a, b) => b.updatedAt - a.updatedAt);
}
export const getStory = (id) => db.get('stories', id);

export async function createStory(data) {
  const t = now();
  const s = {
    id: uid(), type: data.type || 'dich', title: data.title || 'Bộ truyện mới', author: data.author || '',
    originalAuthor: data.originalAuthor || '', titleGoc: data.titleGoc || '', translator: data.translator || '',
    source: data.source || '', genres: data.genres || '', summary: data.summary || '',
    glStyle: data.glStyle || 'gl_hien_dai', storyNotes: data.storyNotes || '', cloudNovelId: data.cloudNovelId || '',
    status: data.status || STORY_STATUS[data.type || 'dich'][0], createdAt: t, updatedAt: t, trashedAt: null,
  };
  await db.put('stories', s);
  return s;
}
export async function updateStory(s, patch = {}) {
  // Đọc lại bản mới nhất: đồng bộ có thể vừa cập nhật sau khi màn hình nạp dữ liệu.
  Object.assign(s, await db.get('stories', s.id), patch, { updatedAt: now() });
  await db.put('stories', s);
  return s;
}
export async function trashStory(s) { return updateStory(s, { trashedAt: now() }); }
export async function restoreStory(s) { return updateStory(s, { trashedAt: null }); }
export async function purgeStory(id) {
  for (const c of await db.byIndex('chapters', 'storyId', id)) await purgeChapter(c.id);
  await db.del('stories', id);
}

// ---------- Chương ----------
export async function listChapters(storyId, { trashed = false } = {}) {
  const list = await db.byIndex('chapters', 'storyId', storyId);
  return list.filter((c) => !!c.trashedAt === trashed).sort((a, b) => a.order - b.order);
}
export const getChapter = (id) => db.get('chapters', id);

export function newChapterObj(story, data = {}) {
  const t = now();
  return {
    id: uid(), storyId: story.id, order: data.order ?? t, number: data.number ?? null,
    title: data.title || '', status: data.status || CHAPTER_STATUS[story.type][0],
    // Truyện viết
    content: data.content || '', outline: data.outline || '', wordGoal: data.wordGoal || 0,
    // Truyện dịch
    titleGoc: data.titleGoc || '', goc: data.goc || '', dich: data.dich || '',
    dirty: false, savedAt: null, createdAt: t, updatedAt: t, trashedAt: null,
  };
}

export async function createChapter(story, data = {}) {
  const list = await listChapters(story.id);
  const last = list[list.length - 1];
  const nextNum = Math.floor(Math.max(0, ...list.map((c) => c.number || 0))) + 1;
  const c = newChapterObj(story, {
    order: last ? last.order + 1 : 1, number: nextNum, title: `Chương ${nextNum}`, ...data,
  });
  await db.put('chapters', c);
  await touchStory(story.id);
  return c;
}

/** Ghi bản nháp (tự lưu). Đánh dấu "chưa bấm Lưu". */
export async function saveDraft(c, patch) {
  Object.assign(c, patch, { dirty: true, updatedAt: now() });
  await db.put('chapters', c);
  return c;
}

/** Bấm Lưu: tạo phiên bản chính thức trong lịch sử. */
export async function commitChapter(c) {
  const t = now();
  const v = {
    id: uid(), chapterId: c.id, at: t,
    snapshot: { title: c.title, content: c.content, outline: c.outline, titleGoc: c.titleGoc, goc: c.goc, dich: c.dich },
  };
  await db.put('versions', v);
  Object.assign(c, { dirty: false, savedAt: t, updatedAt: t });
  await db.put('chapters', c);
  await touchStory(c.storyId);
  const vs = await listVersions(c.id);
  for (const old of vs.slice(MAX_VERSIONS)) await db.del('versions', old.id);
  return v;
}

export async function updateChapter(c, patch) {
  Object.assign(c, await db.get('chapters', c.id), patch, { updatedAt: now() });
  await db.put('chapters', c);
  await touchStory(c.storyId);
  return c;
}

export async function listVersions(chapterId) {
  return (await db.byIndex('versions', 'chapterId', chapterId)).sort((a, b) => b.at - a.at);
}
export async function restoreVersion(c, v) {
  return saveDraft(c, { ...v.snapshot });
}

export async function trashChapter(c) { return updateChapter(c, { trashedAt: now() }); }
export async function restoreChapter(c) { return updateChapter(c, { trashedAt: null }); }
export async function purgeChapter(id) {
  for (const v of await db.byIndex('versions', 'chapterId', id)) await db.del('versions', v.id);
  await db.del('chapters', id);
}

export async function moveChapter(c, dir) {
  const list = await listChapters(c.storyId);
  const i = list.findIndex((x) => x.id === c.id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const other = list[j];
  const mine = list[i];
  [mine.order, other.order] = [other.order, mine.order];
  c.order = mine.order;
  mine.updatedAt = other.updatedAt = now();
  await db.putMany('chapters', [mine, other]);
}

/**
 * Tách chương đang soạn: `before` ở lại, `rest` sang chương mới đứng ngay sau.
 * Nếu đã có chương cùng số mà phần này còn trống (ví dụ mới nhập bản gốc) thì điền vào chương đó.
 * @param side 'dich' | 'content'
 * @returns {{chapter: object, undo: object}} undo: dữ liệu cho undoSplit
 */
export async function splitChapter(story, c, side, { heading, before, rest }) {
  await commitChapter(c); // giữ bản chưa tách trong Lịch sử phiên bản
  const list = await listChapters(story.id);
  const title = displayTitle(heading), t = now();
  const match = heading.number != null && list.find((x) => x.id !== c.id && x.number === heading.number && !x[side].trim());
  const undo = { from: c.id, side, heading: heading.raw, old: match ? { title: match.title, status: match.status } : null };
  const changed = [];
  let chapter = match;
  if (match) {
    if (heading.title || !match.title) match.title = title;
    if (match.status === CHAPTER_STATUS[story.type][0]) match.status = CHAPTER_STATUS[story.type][1];
  } else {
    const after = list.slice(list.findIndex((x) => x.id === c.id) + 1);
    let order = c.order + 1;
    if (after.length && after[0].order <= order) order = (c.order + after[0].order) / 2;
    if (after.length && !(order - c.order > 1e-6 && after[0].order - order > 1e-6)) {
      order = c.order + 1; // hết chỗ chen giữa: đẩy các chương sau xuống
      const by = order + 1 - after[0].order;
      for (const x of after) { x.order += by; x.updatedAt = t; changed.push(x); }
    }
    chapter = newChapterObj(story, { order, title, status: CHAPTER_STATUS[story.type][1] });
    chapter.number = heading.number;
  }
  Object.assign(chapter, { [side]: rest, dirty: true, updatedAt: t });
  Object.assign(c, { [side]: before, dirty: true, updatedAt: t });
  await db.putMany('chapters', [c, chapter, ...changed]);
  await touchStory(story.id);
  return { chapter, undo: { ...undo, id: chapter.id } };
}

/** Hoàn tác splitChapter: nối chữ hiện có của hai chương lại, kể cả chữ vừa gõ thêm. */
export async function undoSplit({ from, id, side, heading, old }) {
  const a = await getChapter(from), b = await getChapter(id);
  if (!a || !b || a.trashedAt || b.trashedAt) return false;
  const t = now();
  Object.assign(a, { [side]: [a[side], heading, b[side]].filter(Boolean).join('\n'), dirty: true, updatedAt: t });
  if (old) Object.assign(b, old, { [side]: '', updatedAt: t });
  else Object.assign(b, { trashedAt: t, updatedAt: t });
  await db.putMany('chapters', [a, b]);
  await touchStory(a.storyId);
  return true;
}

async function touchStory(id) {
  const s = await db.get('stories', id);
  if (s) { s.updatedAt = now(); await db.put('stories', s); }
}

// ---------- Thống kê ----------
export function chapterWords(story, c) {
  return countWords(story.type === 'dich' ? c.dich : c.content);
}
export function chapterProgress(c) {
  const g = paragraphs(c.goc).filter((p) => p !== '* * *').length;
  const d = paragraphs(c.dich).filter((p) => p !== '* * *' && !/^\s*[(（\[]\s*ghi chú/i.test(p)).length;
  return { goc: g, dich: Math.min(d, g || d) };
}
export function isTranslated(c) {
  return ['Đã dịch', 'Đang beta', 'Đã duyệt', 'Đã đăng'].includes(c.status);
}
/** Cảnh báo số chương nhảy/trùng trong danh sách đã lưu. */
export function sequenceWarnings(chapters) {
  const items = chapters.map((c, i) => ({ index: i, number: c.number, rawHeading: c.title || '', body: 'x', words: 99, warnings: [] }));
  return checkSequence(items).filter((w) => w.code === 'jump' || w.code === 'dup' || w.code === 'order');
}

// Số chữ viết trong ngày (chế độ Viết).
const today = () => new Date().toLocaleDateString('sv');
export async function addTodayWords(delta) {
  if (!delta) return;
  const key = 'words:' + today();
  await db.kvSet(key, Math.max(0, (await db.kvGet(key, 0)) + delta));
}
export const getTodayWords = () => db.kvGet('words:' + today(), 0);

// ---------- Nhập chương đã tách ----------
/**
 * @param story bộ truyện đích
 * @param parsed danh sách chương từ splitChapters (đã chỉnh ở màn xem trước)
 * @param side 'goc' | 'dich' | 'content'
 */
export async function importChapters(story, parsed, side, status) {
  const existing = await listChapters(story.id);
  const byNum = new Map(existing.filter((c) => c.number != null).map((c) => [String(c.number), c]));
  let order = existing.length ? existing[existing.length - 1].order + 1 : 1;
  const out = [];
  let created = 0, merged = 0;
  for (const p of parsed) {
    const match = story.type === 'dich' && p.number != null ? byNum.get(String(p.number)) : null;
    if (match && !match[side]) {
      if (side === 'goc') match.titleGoc = p.title; else match.title = p.title;
      match[side] = p.body;
      if (side === 'dich' && match.status === 'Chưa dịch') match.status = status || 'Đã dịch';
      match.updatedAt = now();
      byNum.delete(String(p.number));
      out.push(match); merged++;
      continue;
    }
    const data = { order: order++, number: p.number, status };
    if (side === 'goc') Object.assign(data, { titleGoc: p.title, title: p.number != null ? `Chương ${p.number}` : p.title, goc: p.body, status: status || 'Chưa dịch' });
    else if (side === 'dich') Object.assign(data, { title: p.title, dich: p.body });
    else Object.assign(data, { title: p.title, content: p.body });
    out.push(newChapterObj(story, data)); created++;
  }
  await db.putMany('chapters', out);
  await touchStory(story.id);
  return { created, merged, chapters: out };
}

// ---------- Thùng rác ----------
export async function listTrash() {
  const stories = (await db.all('stories')).filter((s) => s.trashedAt);
  const chapters = (await db.all('chapters')).filter((c) => c.trashedAt);
  return { stories, chapters };
}
export async function purgeOldTrash() {
  const limit = now() - TRASH_DAYS * 86400000;
  const { stories, chapters } = await listTrash();
  for (const c of chapters) if (c.trashedAt < limit) await purgeChapter(c.id);
  for (const s of stories) if (s.trashedAt < limit) await purgeStory(s.id);
}

// ---------- Sao lưu ----------
export async function exportBackup() {
  const data = { app: 'LilyEditor', format: 1, exportedAt: new Date().toISOString() };
  for (const s of db.STORES) data[s] = await db.all(s);
  return data;
}
export async function importBackup(data, { replace = false } = {}) {
  if (!data || data.app !== 'LilyEditor') throw new Error('Tệp không phải bản sao lưu LilyEditor.');
  if (replace) await db.clearAll();
  for (const s of db.STORES) if (Array.isArray(data[s])) await db.putMany(s, data[s]);
}

// ---------- Xuất ----------
export async function exportStoryText(story, format = 'txt', chapterIds = null) {
  let chapters = await listChapters(story.id);
  if (chapterIds) chapters = chapters.filter((c) => chapterIds.includes(c.id));
  const md = format === 'md';
  const head = [];
  head.push(md ? `# ${story.title}` : `Tên truyện: ${story.title}`);
  if (story.type === 'dich') {
    if (story.originalAuthor) head.push(md ? `*Tác giả:* ${story.originalAuthor}  ` : `Tác giả: ${story.originalAuthor}`);
    if (story.translator) head.push(md ? `*Người dịch:* ${story.translator}  ` : `Người dịch: ${story.translator}`);
  } else if (story.author) head.push(md ? `*Tác giả:* ${story.author}  ` : `Tác giả: ${story.author}`);
  const parts = [head.join('\n')];
  for (const c of chapters) {
    const body = story.type === 'dich' ? c.dich : c.content;
    let text = (body || '').split('\n').filter((l) => l.trim()).join(md ? '\n\n' : '\n');
    if (md) text = text.replace(/^\* \* \*$/gm, '\\* \\* \\*');
    parts.push((md ? `## ${c.title}` : c.title) + '\n' + (md ? '\n' : '') + text);
  }
  return parts.join('\n\n') + '\n';
}
