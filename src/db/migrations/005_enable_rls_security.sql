-- =============================================================================
-- Migración 005: Habilitación de Row Level Security (RLS) en tablas públicas
-- Bloquea el acceso directo no autorizado desde PostgREST / Data API externa,
-- manteniendo el acceso total desde el backend Node.js autenticado (rol postgres).
-- =============================================================================

ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.player_experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.video_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.scouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.job_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.job_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.privacy_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.schema_migrations ENABLE ROW LEVEL SECURITY;
