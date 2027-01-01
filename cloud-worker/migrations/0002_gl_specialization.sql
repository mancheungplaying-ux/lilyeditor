-- Add story_notes (Ghi chú bộ truyện) for consistent GL novel translation across chapters
ALTER TABLE novels ADD COLUMN story_notes TEXT DEFAULT '';
