-- Migración 013: Registro de visualizaciones de perfiles de jugadores para métricas de scouting
CREATE TABLE IF NOT EXISTS player_profile_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  viewer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  viewer_role VARCHAR(50),
  viewer_organization_name VARCHAR(255),
  is_verified_scout BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_views_player_date ON player_profile_views(player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_views_scout ON player_profile_views(viewer_role, is_verified_scout);
