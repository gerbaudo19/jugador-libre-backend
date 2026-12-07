-- =============================================================================
-- Migración 018: Cuentas de Anunciante (role = 'advertiser') y Segmentación por Sección
-- Vincula campañas publicitarias a user_id y permite elegir sección específica
-- ('empleos', 'jugadores', 'profesionales', 'articulos') o las 4 juntas ('all').
-- =============================================================================

ALTER TABLE IF EXISTS public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE IF EXISTS public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('player', 'scout', 'admin', 'staff', 'advertiser'));

ALTER TABLE IF EXISTS public.direct_ad_campaigns
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE IF EXISTS public.direct_ad_campaigns
  ADD COLUMN IF NOT EXISTS target_section VARCHAR(32) NOT NULL DEFAULT 'all';

ALTER TABLE IF EXISTS public.direct_ad_campaigns
  DROP CONSTRAINT IF EXISTS direct_ad_campaigns_target_section_check;

ALTER TABLE IF EXISTS public.direct_ad_campaigns
  ADD CONSTRAINT direct_ad_campaigns_target_section_check
  CHECK (target_section IN ('all', 'empleos', 'jugadores', 'profesionales', 'articulos'));

CREATE INDEX IF NOT EXISTS idx_direct_ads_user_id
  ON public.direct_ad_campaigns (user_id);

CREATE INDEX IF NOT EXISTS idx_direct_ads_section_status
  ON public.direct_ad_campaigns (status, placement_tier, target_section, expires_at);
