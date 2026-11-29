-- Migración 005: Ampliar límites de caracteres y rango de edad para convocatorias
ALTER TABLE job_offers 
  ALTER COLUMN location_city TYPE VARCHAR(150),
  ALTER COLUMN location_country TYPE VARCHAR(150),
  ALTER COLUMN position_sought TYPE VARCHAR(100);

ALTER TABLE job_offers 
  DROP CONSTRAINT IF EXISTS job_offers_min_age_check;

ALTER TABLE job_offers 
  ADD CONSTRAINT job_offers_min_age_check CHECK (min_age >= 5);

ALTER TABLE job_offers 
  DROP CONSTRAINT IF EXISTS job_offers_check;

ALTER TABLE job_offers 
  ADD CONSTRAINT job_offers_check CHECK (max_age >= min_age AND max_age <= 50);

ALTER TABLE scouts 
  ALTER COLUMN city TYPE VARCHAR(150),
  ALTER COLUMN country TYPE VARCHAR(150);
