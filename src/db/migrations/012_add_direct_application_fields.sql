-- ==========================================================
-- Migración 012: Campos de Acción Directa para Convocatorias (Google Forms, WhatsApp, Flyer)
-- ==========================================================

ALTER TABLE job_offers 
  ADD COLUMN IF NOT EXISTS application_type VARCHAR(30) DEFAULT 'in_app',
  ADD COLUMN IF NOT EXISTS application_url TEXT,
  ADD COLUMN IF NOT EXISTS contact_whatsapp VARCHAR(60),
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(120),
  ADD COLUMN IF NOT EXISTS flyer_image_url TEXT;

-- Índice para filtrado rápido por tipo de acción de postulación
CREATE INDEX IF NOT EXISTS idx_jobs_application_type 
  ON job_offers (application_type);
