-- =============================================================================
-- Migración 004: Cumplimiento Legal Ley 25.326 (Argentina), AAIP Res. 47/2018,
-- Menores de Edad (CCyCN Art. 26 / AAIP Res. 4/2019), Derechos de Imagen (Art. 53)
-- y Derechos ARCO / Convenio 108+ (Ley 27.483)
-- =============================================================================

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS consent_directory_visibility BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS consent_club_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS consent_image_rights BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS consent_direct_whatsapp BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS guardian_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS guardian_dni VARCHAR(30),
  ADD COLUMN IF NOT EXISTS guardian_relationship VARCHAR(40),
  ADD COLUMN IF NOT EXISTS consent_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS privacy_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID,
  target_user_id UUID,
  action VARCHAR(60) NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_privacy_audit_target ON privacy_audit_logs (target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_privacy_audit_action ON privacy_audit_logs (action, created_at DESC);
