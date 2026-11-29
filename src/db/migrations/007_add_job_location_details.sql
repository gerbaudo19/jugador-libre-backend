-- Migración 007: Agregar campos detallados de geolocalización a job_offers
-- Permite granularidad: País, Provincia/Estado, Ciudad/Localidad y Dirección/Sede/Predio exacta.

ALTER TABLE job_offers 
  ADD COLUMN IF NOT EXISTS location_state VARCHAR(150),
  ADD COLUMN IF NOT EXISTS location_address VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_jobs_location_geo 
  ON job_offers (location_country, location_state, location_city);
