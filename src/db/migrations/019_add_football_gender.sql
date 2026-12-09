-- 019_add_football_gender.sql
-- Agrega separación por rama/género ('masculino' | 'femenino') en perfiles de futbolistas
-- y ('masculino' | 'femenino' | 'mixto') en convocatorias/búsquedas.
-- Todos los registros previos quedan automáticamente asignados a 'masculino' (o 'mixto' si es staff).

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS gender VARCHAR(20) NOT NULL DEFAULT 'masculino';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_players_gender'
  ) THEN
    ALTER TABLE players
      ADD CONSTRAINT chk_players_gender
      CHECK (gender IN ('masculino', 'femenino'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_players_gender_active
  ON players (gender, is_active_search);

ALTER TABLE job_offers
  ADD COLUMN IF NOT EXISTS target_gender VARCHAR(20) NOT NULL DEFAULT 'masculino';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_job_offers_target_gender'
  ) THEN
    ALTER TABLE job_offers
      ADD CONSTRAINT chk_job_offers_target_gender
      CHECK (target_gender IN ('masculino', 'femenino', 'mixto'));
  END IF;
END $$;

-- Las ofertas de Cuerpo Técnico/Staff son indistintas en género
UPDATE job_offers
SET target_gender = 'mixto'
WHERE offer_type = 'staff' AND target_gender = 'masculino';

CREATE INDEX IF NOT EXISTS idx_job_offers_target_gender_status
  ON job_offers (target_gender, status);
