-- ==========================================================
-- Migración 011: Enlaces Profesionales de Staff (LinkedIn, Sitio Web, Portafolio Cloud)
-- ==========================================================

ALTER TABLE players ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS website_url VARCHAR(255);
ALTER TABLE players ADD COLUMN IF NOT EXISTS portfolio_url VARCHAR(255);
