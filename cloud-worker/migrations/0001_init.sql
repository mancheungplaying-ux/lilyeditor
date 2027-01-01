-- Novels table
CREATE TABLE IF NOT EXISTS novels (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT DEFAULT '',
  source_lang TEXT NOT NULL DEFAULT 'zh',
  target_lang TEXT NOT NULL DEFAULT 'vi',
  style_preset TEXT NOT NULL DEFAULT 'bach_hop',
  custom_prompt TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chapters table
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  novel_id TEXT NOT NULL,
  chapter_number INTEGER NOT NULL,
  original_title TEXT DEFAULT '',
  translated_title TEXT DEFAULT '',
  source_text TEXT NOT NULL,
  translated_text TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | queued | translating | done | error
  error_message TEXT DEFAULT '',
  worker_id TEXT DEFAULT '',
  claimed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chapters_novel_num ON chapters(novel_id, chapter_number);
CREATE INDEX IF NOT EXISTS idx_chapters_status ON chapters(status, chapter_number);

-- Glossary table (names, terms, locations, pronouns)
CREATE TABLE IF NOT EXISTS glossary (
  id TEXT PRIMARY KEY,
  novel_id TEXT NOT NULL,
  source_term TEXT NOT NULL,
  target_term TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'character', -- character | pronoun | term | location
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_glossary_novel ON glossary(novel_id);

-- Worker heartbeats (tracks PC Antigravity Neon worker online status)
CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT DEFAULT 'Gemini 4 Neon',
  status TEXT NOT NULL DEFAULT 'idle', -- idle | busy
  current_chapter_id TEXT DEFAULT '',
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
