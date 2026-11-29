-- Migración 009: Soporte para Bolsa de Empleo y Perfiles de "Staff Técnico y Profesional" ($0 Storage)
-- 1. Ampliar rango de edad máxima en job_offers hasta 75 años para permitir búsquedas de DT, PF, Analistas, Kinesiólogos y Utileros.
ALTER TABLE job_offers
  DROP CONSTRAINT IF EXISTS job_offers_check;

ALTER TABLE job_offers
  ADD CONSTRAINT job_offers_check CHECK (max_age >= min_age AND max_age <= 75);

-- 2. Ampliar longitud de primary_position y secondary_position en players para alojar roles de Staff Técnico.
ALTER TABLE players
  ALTER COLUMN primary_position TYPE VARCHAR(80),
  ALTER COLUMN secondary_position TYPE VARCHAR(80);

-- 3. Permitir trayectorias desde 1980 para Directores Técnicos y Staff con experiencia.
ALTER TABLE player_experiences
  DROP CONSTRAINT IF EXISTS player_experiences_start_year_check;

ALTER TABLE player_experiences
  ADD CONSTRAINT player_experiences_start_year_check CHECK (start_year >= 1980);
