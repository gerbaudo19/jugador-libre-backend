-- =============================================================================
-- Migración 017: Red Publicitaria Propia (Publicidad Directa Self-Serve)
-- Soporta planes de pago único (30, 90, 180, 365 días), webhook de Mercado Pago,
-- validación de medidas exactas y aprobación manual en /admin.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.direct_ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  access_code VARCHAR(24) UNIQUE NOT NULL,
  advertiser_email VARCHAR(255) NOT NULL,
  advertiser_name VARCHAR(120) NOT NULL,

  placement_tier VARCHAR(32) NOT NULL CHECK (placement_tier IN ('banner_premium', 'feed_native')),
  plan_id VARCHAR(16) NOT NULL CHECK (plan_id IN ('30d', '90d', '180d', '365d')),
  duration_days INT NOT NULL CHECK (duration_days IN (30, 90, 180, 365)),
  amount_ars INT NOT NULL CHECK (amount_ars > 0),

  payment_status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'approved', 'rejected', 'refunded', 'manual')),
  mp_preference_id VARCHAR(160),
  mp_payment_id VARCHAR(160),
  paid_at TIMESTAMPTZ,

  ad_title VARCHAR(80),
  ad_description VARCHAR(160),
  ad_cta_label VARCHAR(32),
  ad_target_url TEXT,
  ad_image_desktop_url TEXT,
  ad_image_mobile_url TEXT,

  status VARCHAR(32) NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN (
      'pending_payment',
      'awaiting_creative',
      'pending_approval',
      'active',
      'paused',
      'rejected',
      'expired'
    )),
  moderation_note TEXT,
  reviewed_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,

  impressions_count INT NOT NULL DEFAULT 0,
  clicks_count INT NOT NULL DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_direct_ads_status_tier
  ON public.direct_ad_campaigns (status, placement_tier, expires_at);

CREATE INDEX IF NOT EXISTS idx_direct_ads_access_code
  ON public.direct_ad_campaigns (access_code);

-- Habilitar Row Level Security (el backend Node usa service role / conexión directa)
ALTER TABLE IF EXISTS public.direct_ad_campaigns ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'direct_ad_campaigns' AND policyname = 'public_read_active_direct_ads'
  ) THEN
    CREATE POLICY public_read_active_direct_ads ON public.direct_ad_campaigns
      FOR SELECT
      USING (status = 'active' AND (expires_at IS NULL OR expires_at > NOW()));
  END IF;
END $$;
