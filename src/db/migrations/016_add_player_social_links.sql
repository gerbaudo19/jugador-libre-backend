-- ==========================================================
-- Migración 016: Redes Sociales y Perfiles Deportivos Externos para Futbolistas (DT-25)
-- ==========================================================

ALTER TABLE players ADD COLUMN IF NOT EXISTS instagram_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS tiktok_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS youtube_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS x_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS stats_profile_url VARCHAR(255);
