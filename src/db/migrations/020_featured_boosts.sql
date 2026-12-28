-- 020_featured_boosts.sql
-- Posicionamiento destacado en Primera Página (Top 15 plazas) para /empleos, /jugadores, /jugadoras y /profesionales

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS featured_started_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_players_featured_until
  ON public.players (featured_until DESC NULLS LAST, updated_at DESC);

ALTER TABLE public.job_offers
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS featured_started_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_job_offers_featured_until
  ON public.job_offers (featured_until DESC NULLS LAST, created_at DESC);

CREATE TABLE IF NOT EXISTS public.featured_boost_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  access_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type VARCHAR(16) NOT NULL CHECK (target_type IN ('player', 'job')),
  player_id UUID NULL REFERENCES public.players(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES public.job_offers(id) ON DELETE CASCADE,
  directory_type VARCHAR(24) NOT NULL CHECK (directory_type IN ('empleos', 'jugadores', 'jugadoras', 'profesionales')),
  target_label VARCHAR(160) NOT NULL DEFAULT '',
  buyer_email VARCHAR(255) NOT NULL,
  buyer_name VARCHAR(160) NOT NULL DEFAULT '',
  plan_id VARCHAR(16) NOT NULL CHECK (plan_id IN ('14d', '30d')),
  duration_days INT NOT NULL CHECK (duration_days IN (14, 30)),
  amount_ars INT NOT NULL CHECK (amount_ars >= 0),
  payment_status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'approved', 'rejected', 'refunded', 'manual')),
  mp_preference_id VARCHAR(255),
  mp_payment_id VARCHAR(255),
  paid_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_featured_boost_orders_dir_status
  ON public.featured_boost_orders (directory_type, payment_status, expires_at);

CREATE INDEX IF NOT EXISTS idx_featured_boost_orders_user
  ON public.featured_boost_orders (user_id, created_at DESC);

-- Habilitar Row Level Security (el backend Node usa conexión directa de servidor)
ALTER TABLE IF EXISTS public.featured_boost_orders ENABLE ROW LEVEL SECURITY;
