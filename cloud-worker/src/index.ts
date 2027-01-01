import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  STYLE_PRESETS,
  buildTranslationPrompt,
  parseTranslatedOutput,
  type GlossaryEntry
} from './presets';
import { verifySecretHeader } from './auth';
import { translateChapterCloud, type CloudAIConfig } from './cloud-ai';

interface AppEnv {
  DB: D1Database;
  WORKER_SECRET?: string;
  APP_PASSWORD?: string;
}

const app = new Hono<{ Bindings: AppEnv }>();

app.use('/api/*', cors());

// Optional app password guard for user endpoints
app.use('/api/*', async (c, next) => {
  const path = c.req.path;
  if (path === '/api/health' || path === '/api/presets' || path.startsWith('/api/worker/')) {
    return next();
  }
  const ok = await verifySecretHeader(c.req.raw, c.env.APP_PASSWORD, 'X-App-Token');
  if (!ok) {
    return c.json({ error: 'Unauthorized: sai hoặc thiếu mật khẩu ứng dụng.' }, 401);
  }
  return next();
});

// Worker secret guard for PC worker bridge endpoints
app.use('/api/worker/*', async (c, next) => {
  const ok = await verifySecretHeader(c.req.raw, c.env.WORKER_SECRET, 'X-Worker-Secret');
  if (!ok) {
    return c.json({ error: 'Unauthorized worker secret' }, 401);
  }
  return next();
});

// --- Health & Presets ---
app.get('/api/health', async (c) => {
  const workers = await c.env.DB.prepare(
    `SELECT id, name, model, status, current_chapter_id, last_seen
     FROM workers
     WHERE datetime(last_seen) >= datetime('now', '-2 minutes')
     ORDER BY last_seen DESC`
  ).all();

  return c.json({
    ok: true,
    requiresAppPassword: Boolean(c.env.APP_PASSWORD),
    onlineWorkers: workers.results || []
  });
});

app.get('/api/presets', (c) => {
  return c.json({ presets: STYLE_PRESETS });
});

app.get('/api/workers', async (c) => {
  const res = await c.env.DB.prepare(
    `SELECT id, name, model, status, current_chapter_id, last_seen
     FROM workers
     WHERE datetime(last_seen) >= datetime('now', '-3 minutes')
     ORDER BY last_seen DESC`
  ).all();
  return c.json({ workers: res.results || [] });
});

// --- Novels CRUD ---
app.get('/api/novels', async (c) => {
  const res = await c.env.DB.prepare(`
    SELECT n.*,
      (SELECT COUNT(*) FROM chapters ch WHERE ch.novel_id = n.id) AS total_chapters,
      (SELECT COUNT(*) FROM chapters ch WHERE ch.novel_id = n.id AND ch.status = 'done') AS done_chapters,
      (SELECT COUNT(*) FROM chapters ch WHERE ch.novel_id = n.id AND ch.status IN ('queued', 'translating')) AS active_chapters,
      (SELECT COUNT(*) FROM chapters ch WHERE ch.novel_id = n.id AND ch.status = 'error') AS error_chapters,
      (SELECT COUNT(*) FROM glossary g WHERE g.novel_id = n.id) AS glossary_count
    FROM novels n
    ORDER BY n.updated_at DESC
  `).all();
  return c.json({ novels: res.results || [] });
});

app.post('/api/novels', async (c) => {
  const body = await c.req.json<{
    title?: string;
    author?: string;
    style_preset?: string;
    story_notes?: string;
    custom_prompt?: string;
  }>();

  const title = body.title?.trim();
  if (!title) {
    return c.json({ error: 'Vui lòng nhập tên truyện.' }, 400);
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO novels (id, title, author, source_lang, target_lang, style_preset, story_notes, custom_prompt)
     VALUES (?, ?, ?, 'zh', 'vi', ?, ?, ?)`
  )
    .bind(
      id,
      title,
      body.author?.trim() || '',
      body.style_preset || 'gl_hien_dai',
      body.story_notes?.trim() || '',
      body.custom_prompt?.trim() || ''
    )
    .run();

  const created = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?').bind(id).first();
  return c.json({ novel: created }, 201);
});

app.get('/api/novels/:id', async (c) => {
  const id = c.req.param('id');
  const novel = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?').bind(id).first();
  if (!novel) return c.json({ error: 'Không tìm thấy truyện.' }, 404);
  return c.json({ novel });
});

app.patch('/api/novels/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    title?: string;
    author?: string;
    style_preset?: string;
    story_notes?: string;
    custom_prompt?: string;
  }>();

  const existing = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Không tìm thấy truyện.' }, 404);

  await c.env.DB.prepare(
    `UPDATE novels
     SET title = ?, author = ?, style_preset = ?, story_notes = ?, custom_prompt = ?, updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      body.title?.trim() ?? existing.title,
      body.author?.trim() ?? existing.author,
      body.style_preset ?? existing.style_preset,
      body.story_notes ?? existing.story_notes ?? '',
      body.custom_prompt ?? existing.custom_prompt,
      id
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?').bind(id).first();
  return c.json({ novel: updated });
});

app.delete('/api/novels/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM chapters WHERE novel_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM glossary WHERE novel_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM novels WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// --- Chapters CRUD & Import ---
app.get('/api/novels/:id/chapters', async (c) => {
  const novelId = c.req.param('id');
  const full = c.req.query('full') === '1';

  const sql = full
    ? `SELECT * FROM chapters WHERE novel_id = ? ORDER BY chapter_number ASC`
    : `SELECT id, novel_id, chapter_number, original_title, translated_title, status, error_message, worker_id,
              LENGTH(source_text) AS source_length, LENGTH(translated_text) AS translated_length, updated_at
       FROM chapters WHERE novel_id = ? ORDER BY chapter_number ASC`;

  const res = await c.env.DB.prepare(sql).bind(novelId).all();
  return c.json({ chapters: res.results || [] });
});

app.post('/api/novels/:id/chapters/import', async (c) => {
  const novelId = c.req.param('id');
  const novel = await c.env.DB.prepare('SELECT id FROM novels WHERE id = ?').bind(novelId).first();
  if (!novel) return c.json({ error: 'Không tìm thấy truyện.' }, 404);

  const body = await c.req.json<{
    chapters: Array<{
      chapter_number?: number;
      original_title?: string;
      source_text: string;
    }>;
    autoQueue?: boolean;
  }>();

  if (!Array.isArray(body.chapters) || body.chapters.length === 0) {
    return c.json({ error: 'Danh sách chương trống.' }, 400);
  }

  const maxRow = await c.env.DB.prepare(
    'SELECT COALESCE(MAX(chapter_number), 0) AS max_num FROM chapters WHERE novel_id = ?'
  )
    .bind(novelId)
    .first<{ max_num: number }>();

  let nextNum = (maxRow?.max_num || 0) + 1;
  const initialStatus = body.autoQueue ? 'queued' : 'pending';
  const stmts: D1PreparedStatement[] = [];

  for (const ch of body.chapters) {
    const text = ch.source_text?.trim();
    if (!text) continue;
    const chNum = typeof ch.chapter_number === 'number' && ch.chapter_number > 0 ? ch.chapter_number : nextNum++;
    if (chNum >= nextNum) nextNum = chNum + 1;

    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO chapters (id, novel_id, chapter_number, original_title, source_text, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        crypto.randomUUID(),
        novelId,
        chNum,
        ch.original_title?.trim() || `Chương ${chNum}`,
        text,
        initialStatus
      )
    );
  }

  if (stmts.length === 0) {
    return c.json({ error: 'Không có nội dung chương hợp lệ.' }, 400);
  }

  // Batch in groups of 50 for D1 limits
  for (let i = 0; i < stmts.length; i += 50) {
    await c.env.DB.batch(stmts.slice(i, i + 50));
  }

  await c.env.DB.prepare(`UPDATE novels SET updated_at = datetime('now') WHERE id = ?`).bind(novelId).run();

  return c.json({ ok: true, importedCount: stmts.length }, 201);
});

app.get('/api/chapters/:id', async (c) => {
  const id = c.req.param('id');
  const chapter = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ?').bind(id).first();
  if (!chapter) return c.json({ error: 'Không tìm thấy chương.' }, 404);
  return c.json({ chapter });
});

app.patch('/api/chapters/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    original_title?: string;
    translated_title?: string;
    source_text?: string;
    translated_text?: string;
    status?: string;
  }>();

  const existing = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Không tìm thấy chương.' }, 404);

  await c.env.DB.prepare(
    `UPDATE chapters
     SET original_title = ?, translated_title = ?, source_text = ?, translated_text = ?, status = ?, error_message = '', updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      body.original_title ?? existing.original_title,
      body.translated_title ?? existing.translated_title,
      body.source_text ?? existing.source_text,
      body.translated_text ?? existing.translated_text,
      body.status ?? existing.status,
      id
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ?').bind(id).first();
  return c.json({ chapter: updated });
});

app.delete('/api/chapters/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM chapters WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// --- Queue Controls ---
app.post('/api/novels/:id/queue', async (c) => {
  const novelId = c.req.param('id');
  const body = await c.req.json<{ chapterIds?: string[]; includeDone?: boolean }>().catch(() => ({} as { chapterIds?: string[]; includeDone?: boolean }));

  if (Array.isArray(body.chapterIds) && body.chapterIds.length > 0) {
    const placeholders = body.chapterIds.map(() => '?').join(',');
    await c.env.DB.prepare(
      `UPDATE chapters SET status = 'queued', error_message = '', updated_at = datetime('now')
       WHERE novel_id = ? AND id IN (${placeholders})`
    )
      .bind(novelId, ...body.chapterIds)
      .run();
  } else if (body.includeDone) {
    await c.env.DB.prepare(
      `UPDATE chapters SET status = 'queued', error_message = '', updated_at = datetime('now')
       WHERE novel_id = ?`
    )
      .bind(novelId)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE chapters SET status = 'queued', error_message = '', updated_at = datetime('now')
       WHERE novel_id = ? AND status IN ('pending', 'error')`
    )
      .bind(novelId)
      .run();
  }

  return c.json({ ok: true });
});

app.post('/api/novels/:id/pause', async (c) => {
  const novelId = c.req.param('id');
  await c.env.DB.prepare(
    `UPDATE chapters SET status = 'pending', updated_at = datetime('now')
     WHERE novel_id = ? AND status = 'queued'`
  )
    .bind(novelId)
    .run();
  return c.json({ ok: true });
});

// --- Optional Cloud Direct Translation (Fallback when PC is off) ---
app.post('/api/chapters/:id/translate-cloud', async (c) => {
  const chapterId = c.req.param('id');
  const body = await c.req.json<{ cloudConfig: CloudAIConfig }>();

  const chapter = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ?')
    .bind(chapterId)
    .first<{
      id: string;
      novel_id: string;
      chapter_number: number;
      original_title: string;
      source_text: string;
    }>();

  if (!chapter) return c.json({ error: 'Không tìm thấy chương.' }, 404);

  const novel = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?')
    .bind(chapter.novel_id)
    .first<{
      title: string;
      source_lang: string;
      target_lang: string;
      style_preset: string;
      story_notes: string;
      custom_prompt: string;
    }>();

  if (!novel) return c.json({ error: 'Không tìm thấy truyện.' }, 404);

  const glossaryRes = await c.env.DB.prepare(
    'SELECT source_term, target_term, category, notes FROM glossary WHERE novel_id = ?'
  )
    .bind(chapter.novel_id)
    .all<GlossaryEntry>();

  const { systemPrompt } = buildTranslationPrompt({
    novelTitle: novel.title,
    sourceLang: novel.source_lang,
    targetLang: novel.target_lang,
    stylePreset: novel.style_preset,
    storyNotes: novel.story_notes,
    customPrompt: novel.custom_prompt,
    chapterNumber: chapter.chapter_number,
    originalTitle: chapter.original_title,
    sourceText: chapter.source_text,
    glossary: glossaryRes.results || []
  });

  await c.env.DB.prepare(
    `UPDATE chapters SET status = 'translating', worker_id = 'cloud-ai', claimed_at = datetime('now'), error_message = '' WHERE id = ?`
  )
    .bind(chapterId)
    .run();

  try {
    const result = await translateChapterCloud({
      config: body.cloudConfig,
      systemPrompt,
      originalTitle: chapter.original_title || `Chương ${chapter.chapter_number}`,
      sourceText: chapter.source_text,
      novelTitle: novel.title,
      sourceLang: novel.source_lang,
      targetLang: novel.target_lang
    });

    await c.env.DB.prepare(
      `UPDATE chapters
       SET translated_title = ?, translated_text = ?, status = 'done', error_message = '', updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(result.translatedTitle, result.translatedText, chapterId)
      .run();

    const updated = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ?').bind(chapterId).first();
    return c.json({ chapter: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await c.env.DB.prepare(
      `UPDATE chapters SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(message, chapterId)
      .run();
    return c.json({ error: message }, 500);
  }
});

// --- Glossary CRUD ---
app.get('/api/novels/:id/glossary', async (c) => {
  const novelId = c.req.param('id');
  const res = await c.env.DB.prepare(
    'SELECT * FROM glossary WHERE novel_id = ? ORDER BY category ASC, source_term ASC'
  )
    .bind(novelId)
    .all();
  return c.json({ glossary: res.results || [] });
});

app.post('/api/novels/:id/glossary', async (c) => {
  const novelId = c.req.param('id');
  const body = await c.req.json<{
    entries: Array<{
      source_term: string;
      target_term: string;
      category?: string;
      notes?: string;
    }>;
  }>();

  if (!Array.isArray(body.entries) || body.entries.length === 0) {
    return c.json({ error: 'Danh sách từ điển trống.' }, 400);
  }

  const stmts: D1PreparedStatement[] = [];
  for (const e of body.entries) {
    const src = e.source_term?.trim();
    const tgt = e.target_term?.trim();
    if (!src || !tgt) continue;
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO glossary (id, novel_id, source_term, target_term, category, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        crypto.randomUUID(),
        novelId,
        src,
        tgt,
        e.category || 'character',
        e.notes?.trim() || ''
      )
    );
  }

  if (stmts.length > 0) {
    await c.env.DB.batch(stmts);
  }
  return c.json({ ok: true, added: stmts.length }, 201);
});

app.delete('/api/glossary/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM glossary WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// --- PC Worker Bridge Endpoints (Antigravity Neon) ---
app.post('/api/worker/heartbeat', async (c) => {
  const body = await c.req.json<{
    workerId: string;
    name?: string;
    model?: string;
    status?: 'idle' | 'busy';
    currentChapterId?: string;
  }>();

  const workerId = body.workerId || 'pc-worker-1';
  await c.env.DB.prepare(
    `INSERT INTO workers (id, name, model, status, current_chapter_id, last_seen)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       model = excluded.model,
       status = excluded.status,
       current_chapter_id = excluded.current_chapter_id,
       last_seen = datetime('now')`
  )
    .bind(
      workerId,
      body.name || 'PC Antigravity Worker',
      body.model || 'Gemini 4 Neon',
      body.status || 'idle',
      body.currentChapterId || ''
    )
    .run();

  return c.json({ ok: true });
});

app.post('/api/worker/claim', async (c) => {
  const body = await c.req.json<{ workerId?: string; name?: string; model?: string }>().catch(
    () => ({} as { workerId?: string; name?: string; model?: string })
  );
  const workerId = body.workerId || 'pc-worker-1';

  // Update heartbeat
  await c.env.DB.prepare(
    `INSERT INTO workers (id, name, model, status, current_chapter_id, last_seen)
     VALUES (?, ?, ?, 'idle', '', datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       model = excluded.model,
       last_seen = datetime('now')`
  )
    .bind(workerId, body.name || 'PC Antigravity Worker', body.model || 'Gemini 4 Neon')
    .run();

  // Requeue stale translating chapters (> 15 mins)
  await c.env.DB.prepare(
    `UPDATE chapters SET status = 'queued', worker_id = '', claimed_at = NULL
     WHERE status = 'translating' AND claimed_at IS NOT NULL AND datetime(claimed_at) < datetime('now', '-15 minutes')`
  ).run();

  // Find next queued chapter
  const nextChapter = await c.env.DB.prepare(
    `SELECT * FROM chapters WHERE status = 'queued' ORDER BY updated_at ASC, chapter_number ASC LIMIT 1`
  ).first<{
    id: string;
    novel_id: string;
    chapter_number: number;
    original_title: string;
    source_text: string;
  }>();

  if (!nextChapter) {
    return c.json({ job: null });
  }

  // Mark as translating
  await c.env.DB.prepare(
    `UPDATE chapters SET status = 'translating', worker_id = ?, claimed_at = datetime('now'), error_message = ''
     WHERE id = ? AND status = 'queued'`
  )
    .bind(workerId, nextChapter.id)
    .run();

  await c.env.DB.prepare(
    `UPDATE workers SET status = 'busy', current_chapter_id = ?, last_seen = datetime('now') WHERE id = ?`
  )
    .bind(nextChapter.id, workerId)
    .run();

  const novel = await c.env.DB.prepare('SELECT * FROM novels WHERE id = ?')
    .bind(nextChapter.novel_id)
    .first<{
      id: string;
      title: string;
      source_lang: string;
      target_lang: string;
      style_preset: string;
      story_notes: string;
      custom_prompt: string;
    }>();

  const glossaryRes = await c.env.DB.prepare(
    'SELECT source_term, target_term, category, notes FROM glossary WHERE novel_id = ?'
  )
    .bind(nextChapter.novel_id)
    .all<GlossaryEntry>();

  const glossary = glossaryRes.results || [];
  const prompt = buildTranslationPrompt({
    novelTitle: novel?.title || 'Truyện Bách hợp',
    sourceLang: 'zh',
    targetLang: 'vi',
    stylePreset: novel?.style_preset || 'gl_hien_dai',
    storyNotes: novel?.story_notes || '',
    customPrompt: novel?.custom_prompt || '',
    chapterNumber: nextChapter.chapter_number,
    originalTitle: nextChapter.original_title,
    sourceText: nextChapter.source_text,
    glossary
  });

  return c.json({
    job: {
      chapterId: nextChapter.id,
      novelId: nextChapter.novel_id,
      novelTitle: novel?.title || '',
      chapterNumber: nextChapter.chapter_number,
      originalTitle: nextChapter.original_title,
      sourceText: nextChapter.source_text,
      glossary,
      systemPrompt: prompt.systemPrompt,
      userPrompt: prompt.userPrompt
    }
  });
});

app.post('/api/worker/complete', async (c) => {
  const body = await c.req.json<{
    workerId?: string;
    chapterId: string;
    rawOutput?: string;
    translatedTitle?: string;
    translatedText?: string;
  }>();

  if (!body.chapterId) {
    return c.json({ error: 'Thiếu chapterId' }, 400);
  }

  const chapter = await c.env.DB.prepare('SELECT original_title, chapter_number FROM chapters WHERE id = ?')
    .bind(body.chapterId)
    .first<{ original_title: string; chapter_number: number }>();

  const fallbackTitle = chapter?.original_title || `Chương ${chapter?.chapter_number || 1}`;
  let translatedTitle = body.translatedTitle?.trim() || '';
  let translatedText = body.translatedText?.trim() || '';

  if (body.rawOutput && !translatedText) {
    const parsed = parseTranslatedOutput(body.rawOutput, fallbackTitle);
    translatedTitle = parsed.translatedTitle;
    translatedText = parsed.translatedText;
  }

  await c.env.DB.prepare(
    `UPDATE chapters
     SET translated_title = ?, translated_text = ?, status = 'done', error_message = '', updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(translatedTitle || fallbackTitle, translatedText, body.chapterId)
    .run();

  if (body.workerId) {
    await c.env.DB.prepare(
      `UPDATE workers SET status = 'idle', current_chapter_id = '', last_seen = datetime('now') WHERE id = ?`
    )
      .bind(body.workerId)
      .run();
  }

  return c.json({ ok: true });
});

app.post('/api/worker/fail', async (c) => {
  const body = await c.req.json<{
    workerId?: string;
    chapterId: string;
    error?: string;
  }>();

  if (!body.chapterId) {
    return c.json({ error: 'Thiếu chapterId' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE chapters SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(body.error || 'Lỗi dịch từ worker', body.chapterId)
    .run();

  if (body.workerId) {
    await c.env.DB.prepare(
      `UPDATE workers SET status = 'idle', current_chapter_id = '', last_seen = datetime('now') WHERE id = ?`
    )
      .bind(body.workerId)
      .run();
  }

  return c.json({ ok: true });
});

// Root health info for API-only deployment (frontend runs on LilyEditor PWA / GitHub Pages)
app.get('/', (c) => {
  return c.json({ name: 'LilyEditor Cloud Translation Worker', ok: true });
});

export default app;
