// Kết nối LilyEditor với hàng đợi dịch nền Cloudflare Workers + PC Worker (Antigravity Neon).
import { storyNamesToGlossary } from './gl-presets.js';
import { formatLike } from './gemini.js';

export const CLOUD_DEFAULTS = {
  cloudUrl: '',
  cloudToken: '',
};

const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '');

async function cloudApi(settings, path, options = {}) {
  const base = normUrl(settings.cloudUrl);
  if (!base) throw new Error('Chưa nhập địa chỉ Cloudflare Worker trong Cài đặt.');
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (settings.cloudToken?.trim()) headers['X-App-Token'] = settings.cloudToken.trim();
  const res = await fetch(base + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Lỗi máy chủ Cloud (${res.status})`);
  return data;
}

export async function checkCloudHealth(settings) {
  if (!normUrl(settings.cloudUrl)) return { configured: false, ok: false, onlineWorkers: [] };
  try {
    const data = await cloudApi(settings, '/api/health');
    return { configured: true, ok: !!data.ok, onlineWorkers: data.onlineWorkers || [] };
  } catch (err) {
    return { configured: true, ok: false, error: err.message, onlineWorkers: [] };
  }
}

/** Đảm bảo bộ truyện đã có bản tương ứng trên Cloudflare D1 và đồng bộ Văn phong + Ghi chú + Sổ tay tên riêng. */
async function ensureCloudNovel(settings, story, updateStory) {
  const payload = {
    title: story.title,
    author: story.originalAuthor || story.author || '',
    style_preset: story.glStyle || 'gl_hien_dai',
    story_notes: story.storyNotes || '',
    custom_prompt: '',
  };

  let cloudId = story.cloudNovelId;
  if (cloudId) {
    try {
      await cloudApi(settings, `/api/novels/${cloudId}`, { method: 'PATCH', body: JSON.stringify(payload) });
    } catch {
      cloudId = null;
    }
  }
  if (!cloudId) {
    const created = await cloudApi(settings, '/api/novels', { method: 'POST', body: JSON.stringify(payload) });
    cloudId = created.novel.id;
    await updateStory(story, { cloudNovelId: cloudId });
  }

  // Đồng bộ Sổ tay tên riêng mới (tránh trùng từ gốc)
  const localGlossary = storyNamesToGlossary(story);
  if (localGlossary.length) {
    const remote = await cloudApi(settings, `/api/novels/${cloudId}/glossary`);
    const existingKeys = new Set((remote.glossary || []).map((g) => `${g.source_term}::${g.target_term}`));
    const missing = localGlossary.filter((g) => !existingKeys.has(`${g.source_term}::${g.target_term}`));
    if (missing.length) {
      await cloudApi(settings, `/api/novels/${cloudId}/glossary`, {
        method: 'POST',
        body: JSON.stringify({ entries: missing }),
      });
    }
  }
  return cloudId;
}

/** Đẩy danh sách chương chưa dịch lên Cloudflare Workers để PC Worker (Antigravity Neon) tự dịch nền. */
export async function enqueueChaptersToCloud({ settings, story, chapters, updateStory }) {
  const cloudId = await ensureCloudNovel(settings, story, updateStory);
  const remoteList = await cloudApi(settings, `/api/novels/${cloudId}/chapters`);
  const existingNums = new Set((remoteList.chapters || []).map((c) => Number(c.chapter_number)));

  const toImport = [];
  let fallbackNum = Math.max(0, ...[...existingNums]) + 1;
  for (const c of chapters) {
    const num = c.number != null ? Math.floor(Number(c.number)) : fallbackNum++;
    if (existingNums.has(num)) continue;
    existingNums.add(num);
    toImport.push({
      chapter_number: num,
      original_title: c.titleGoc || c.title || `Chương ${num}`,
      source_text: c.goc,
    });
  }

  let importedCount = 0;
  if (toImport.length) {
    const res = await cloudApi(settings, `/api/novels/${cloudId}/chapters/import`, {
      method: 'POST',
      body: JSON.stringify({ chapters: toImport, autoQueue: true }),
    });
    importedCount = res.importedCount || 0;
  } else {
    // Nếu các chương đã có trên cloud nhưng đang pending/error thì bật lại hàng đợi
    await cloudApi(settings, `/api/novels/${cloudId}/queue`, { method: 'POST', body: '{}' });
  }

  return { cloudId, importedCount };
}

/** Kiểm tra tiến độ và kéo các chương đã dịch xong trên Cloudflare về thẳng LilyEditor. */
export async function syncResultsFromCloud({ settings, story, localChapters, saveResult }) {
  if (!story.cloudNovelId) return null;
  const data = await cloudApi(settings, `/api/novels/${story.cloudNovelId}/chapters?full=1`);
  const remote = data.chapters || [];
  const byNum = new Map(localChapters.filter((c) => c.number != null).map((c) => [Math.floor(Number(c.number)), c]));

  let imported = 0;
  for (const r of remote) {
    if (r.status !== 'done' || !r.translated_text?.trim()) continue;
    const local = byNum.get(Number(r.chapter_number));
    if (!local || local.dich?.trim()) continue;
    const formatted = formatLike(local.goc || '', r.translated_text);
    const saved = await saveResult(local.id, formatted);
    if (saved) imported++;
  }

  return {
    total: remote.length,
    done: remote.filter((r) => r.status === 'done').length,
    queued: remote.filter((r) => r.status === 'queued').length,
    translating: remote.filter((r) => r.status === 'translating').length,
    error: remote.filter((r) => r.status === 'error').length,
    imported,
  };
}
