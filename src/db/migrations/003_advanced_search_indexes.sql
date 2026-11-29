-- =============================================================================
-- JUGADOR LIBRE - MIGRACIÓN 003: ÍNDICES COMPUESTOS PARA FILTROS AVANZADOS (DT-19)
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_players_directory_composite
  ON players (is_active_search, primary_position, preferred_foot, current_country, height_cm, birth_date);

CREATE INDEX IF NOT EXISTS idx_players_relocate_eu
  ON players (is_active_search, can_relocate, has_eu_passport);

CREATE INDEX IF NOT EXISTS idx_job_offers_active_composite
  ON job_offers (status, position_sought, compensation_type, location_country, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_scouts_verification_type
  ON scouts (is_verified, scout_type, country);
