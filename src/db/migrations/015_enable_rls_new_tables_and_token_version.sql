-- =============================================================================
-- Migración 015: Habilitación de Row Level Security (RLS) en tablas nuevas
-- y soporte de invalidación de sesiones (token_version) para usuarios.
-- =============================================================================

-- 1. Habilitar RLS en tablas creadas en migraciones 013 y 014
ALTER TABLE IF EXISTS public.player_profile_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.job_alerts ENABLE ROW LEVEL SECURITY;

-- 2. Políticas de seguridad para player_profile_views
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'player_profile_views' AND policyname = 'scout_and_player_view_policy'
  ) THEN
    CREATE POLICY scout_and_player_view_policy ON public.player_profile_views
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- 3. Políticas de seguridad para job_alerts (solo el propietario puede ver y gestionar sus alertas)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'job_alerts' AND policyname = 'user_manage_own_job_alerts'
  ) THEN
    CREATE POLICY user_manage_own_job_alerts ON public.job_alerts
      FOR ALL
      USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);
  END IF;
END $$;

-- 4. Soporte de revocación de sesiones JWT en caso de reset de contraseña o logout total
ALTER TABLE IF EXISTS public.users ADD COLUMN IF NOT EXISTS token_version INT DEFAULT 1 NOT NULL;
