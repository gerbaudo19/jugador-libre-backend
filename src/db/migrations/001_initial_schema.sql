-- ==========================================================
-- Migración 001: Esquema Base Consolidado de Jugador Libre
-- Idempotente (IF NOT EXISTS) para PostgreSQL de Producción
-- ==========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tabla de Usuarios (Autenticación y Roles)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) CHECK (role IN ('player', 'scout', 'admin')) NOT NULL,
    first_name VARCHAR(60),
    last_name VARCHAR(60),
    organization_name VARCHAR(100),
    avatar_url VARCHAR(255),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 1.1 Tabla de Tokens para Recuperación de Contraseña
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_token ON password_reset_tokens(token);

-- 2. Perfil del Jugador (Ficha Técnica / CV Digital Integrado)
CREATE TABLE IF NOT EXISTS players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    first_name VARCHAR(60) NOT NULL,
    last_name VARCHAR(60) NOT NULL,
    birth_date DATE NOT NULL,
    primary_position VARCHAR(40) NOT NULL,
    secondary_position VARCHAR(40),
    preferred_foot VARCHAR(15) CHECK (preferred_foot IN ('Derecha', 'Izquierda', 'Ambidiestro')) NOT NULL,
    height_cm SMALLINT NOT NULL CHECK (height_cm BETWEEN 130 AND 220),
    weight_kg SMALLINT NOT NULL CHECK (weight_kg BETWEEN 40 AND 140),
    nationality VARCHAR(50) NOT NULL,
    current_city VARCHAR(60) NOT NULL,
    current_country VARCHAR(60) NOT NULL,
    has_eu_passport BOOLEAN DEFAULT FALSE,
    can_relocate BOOLEAN DEFAULT FALSE,
    phone_whatsapp VARCHAR(20),
    bio_summary TEXT CHECK (LENGTH(bio_summary) <= 600),
    is_active_search BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Trayectoria / Clubes Anteriores del Jugador
CREATE TABLE IF NOT EXISTS player_experiences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    club_name VARCHAR(80) NOT NULL,
    division_category VARCHAR(60) NOT NULL,
    start_year SMALLINT NOT NULL CHECK (start_year >= 1990),
    end_year SMALLINT CHECK (end_year >= start_year),
    is_current BOOLEAN DEFAULT FALSE,
    achievements_notes VARCHAR(300),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Enlaces de Video de Jugadas (YouTube, Vimeo, Google Drive)
CREATE TABLE IF NOT EXISTS video_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    title VARCHAR(80) NOT NULL,
    provider VARCHAR(20) CHECK (provider IN ('youtube', 'vimeo', 'google_drive')) NOT NULL,
    clean_url VARCHAR(255) NOT NULL,
    video_id VARCHAR(100) NOT NULL,
    is_featured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Perfil de Reclutador (Clubes, Agentes, Academias)
CREATE TABLE IF NOT EXISTS scouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    organization_name VARCHAR(100) NOT NULL,
    scout_type VARCHAR(30) CHECK (scout_type IN ('club', 'agente', 'academia', 'independiente')) NOT NULL,
    competition_category VARCHAR(100),
    city VARCHAR(60) NOT NULL,
    country VARCHAR(60) NOT NULL,
    website_or_social VARCHAR(255),
    contact_phone VARCHAR(20),
    bio_summary TEXT,
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Convocatorias / Ofertas de Empleo Futbolístico
CREATE TABLE IF NOT EXISTS job_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scout_id UUID NOT NULL REFERENCES scouts(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    position_sought VARCHAR(40) NOT NULL,
    min_age SMALLINT NOT NULL CHECK (min_age >= 14),
    max_age SMALLINT NOT NULL CHECK (max_age >= min_age AND max_age <= 45),
    preferred_foot VARCHAR(15) CHECK (preferred_foot IN ('Cualquiera', 'Derecha', 'Izquierda', 'Ambidiestro')) DEFAULT 'Cualquiera',
    location_city VARCHAR(60) NOT NULL,
    location_country VARCHAR(60) NOT NULL,
    compensation_type VARCHAR(30) CHECK (compensation_type IN ('sueldo', 'viaticos', 'hospedaje', 'amateur')) NOT NULL,
    status VARCHAR(20) CHECK (status IN ('active', 'paused', 'closed')) DEFAULT 'active',
    deadline DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Postulaciones / ATS Deportivo
CREATE TABLE IF NOT EXISTS applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_offer_id UUID NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cover_message VARCHAR(400),
    status VARCHAR(20) CHECK (status IN ('recibido', 'revision', 'preseleccionado', 'descartado')) DEFAULT 'recibido',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT unique_application UNIQUE (job_offer_id, player_id)
);

-- Índices B-Tree
CREATE INDEX IF NOT EXISTS idx_players_search ON players (primary_position, birth_date, preferred_foot);
CREATE INDEX IF NOT EXISTS idx_jobs_filter ON job_offers (status, position_sought, min_age, max_age, location_country);
CREATE INDEX IF NOT EXISTS idx_applications_job ON applications (job_offer_id, status);
