-- ============================================================================
-- MIGRATION 021: Carpetas Compartibles de Scouting (Shortlists B2B)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.scout_shortlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  slug VARCHAR(80) UNIQUE NOT NULL,
  title VARCHAR(140) NOT NULL,
  club_name VARCHAR(140),
  notes TEXT,
  player_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scout_shortlists_slug ON public.scout_shortlists (slug);
CREATE INDEX IF NOT EXISTS idx_scout_shortlists_user_id ON public.scout_shortlists (user_id);

ALTER TABLE public.scout_shortlists ENABLE ROW LEVEL SECURITY;
