-- ==========================================================
-- Migración 010: Rol Staff de primer nivel y Departamentos Especializados
-- ==========================================================

-- 1. Ampliar restricción de roles en users para admitir 'staff'
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('player', 'scout', 'admin', 'staff'));

-- 2. Hacer opcionales altura, peso y pie hábil en players para perfiles de Staff
ALTER TABLE players ALTER COLUMN height_cm DROP NOT NULL;
ALTER TABLE players ALTER COLUMN weight_kg DROP NOT NULL;
ALTER TABLE players ALTER COLUMN preferred_foot DROP NOT NULL;

-- 3. Columnas de departamento, licencias/matrículas y herramientas de Staff en players
ALTER TABLE players ADD COLUMN IF NOT EXISTS staff_department VARCHAR(100);
ALTER TABLE players ADD COLUMN IF NOT EXISTS licenses_credentials VARCHAR(300);
ALTER TABLE players ADD COLUMN IF NOT EXISTS tools_software VARCHAR(300);

-- 4. Ampliar ofertas de trabajo para aceptar departamento de staff
ALTER TABLE job_offers ADD COLUMN IF NOT EXISTS staff_department VARCHAR(100);

-- 5. Índices de búsqueda
CREATE INDEX IF NOT EXISTS idx_players_staff_dept ON players(staff_department);
CREATE INDEX IF NOT EXISTS idx_job_offers_staff_dept ON job_offers(staff_department);
