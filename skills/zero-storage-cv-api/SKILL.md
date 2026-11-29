---
name: zero-storage-cv-api
description: Arquitectura y endpoints backend para la gestión de Ficha Técnica / CV Digital 100% relacional en PostgreSQL sin subida de archivos ($0 S3).
---

# 💾 Skill: API de Ficha Técnica Digital (Zero-Storage Backend)

Esta skill define el diseño de endpoints, modelos relacionales y validaciones de negocio en el backend para persistir el CV completo de un futbolista en base de datos sin requerir almacenamiento de objetos en la nube (AWS S3, GCS, Azure Blob).

## 🎯 Reglas de Arquitectura
1. **Sin Endpoints Multipart:** No admitir `multipart/form-data` para subida de currículums. Toda la API consume y devuelve exclusivamente `application/json`.
2. **Normalización Relacional:** Los datos físicos, la trayectoria cronológica y los enlaces de video residen en tablas separadas vinculadas por claves foráneas con eliminación en cascada.
3. **Validación Biométrico-Deportiva:** Reglas estrictas de validación de rangos (altura, peso, edad) a nivel de esquema (Zod / Joi).

---

## 🗄️ Esquema DDL Relacional (PostgreSQL)

```sql
-- Perfil Principal del Futbolista
CREATE TABLE players (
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Trayectoria / Historial de Clubes
CREATE TABLE player_experiences (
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
```

---

## 💻 Ejemplo de Controlador / Route Handler (Node.js / Next.js)

```typescript
import { z } from 'zod';
import { db } from '@/lib/db';

const PlayerProfileSchema = z.object({
  firstName: z.string().min(2).max(60),
  lastName: z.string().min(2).max(60),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  primaryPosition: z.string().min(3).max(40),
  secondaryPosition: z.string().max(40).optional(),
  preferredFoot: z.enum(['Derecha', 'Izquierda', 'Ambidiestro']),
  heightCm: z.number().int().min(130).max(220),
  weightKg: z.number().int().min(40).max(140),
  nationality: z.string().min(2).max(50),
  currentCity: z.string().min(2).max(60),
  currentCountry: z.string().min(2).max(60),
  hasEuPassport: z.boolean().default(false),
  canRelocate: z.boolean().default(false),
  phoneWhatsapp: z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),
  bioSummary: z.string().max(600).optional()
});

export async function upsertPlayerProfile(userId: string, body: unknown) {
  // 1. Validar cuerpo JSON estrictamente
  const validated = PlayerProfileSchema.parse(body);

  // 2. Insertar o actualizar (Upsert)
  const query = `
    INSERT INTO players (
      user_id, first_name, last_name, birth_date, primary_position,
      secondary_position, preferred_foot, height_cm, weight_kg,
      nationality, current_city, current_country, has_eu_passport,
      can_relocate, phone_whatsapp, bio_summary, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      first_name = EXCLUDED.first_name,
      last_name = EXCLUDED.last_name,
      birth_date = EXCLUDED.birth_date,
      primary_position = EXCLUDED.primary_position,
      secondary_position = EXCLUDED.secondary_position,
      preferred_foot = EXCLUDED.preferred_foot,
      height_cm = EXCLUDED.height_cm,
      weight_kg = EXCLUDED.weight_kg,
      nationality = EXCLUDED.nationality,
      current_city = EXCLUDED.current_city,
      current_country = EXCLUDED.current_country,
      has_eu_passport = EXCLUDED.has_eu_passport,
      can_relocate = EXCLUDED.can_relocate,
      phone_whatsapp = EXCLUDED.phone_whatsapp,
      bio_summary = EXCLUDED.bio_summary,
      updated_at = NOW()
    RETURNING *;
  `;

  const values = [
    userId, validated.firstName, validated.lastName, validated.birthDate,
    validated.primaryPosition, validated.secondaryPosition || null,
    validated.preferredFoot, validated.heightCm, validated.weightKg,
    validated.nationality, validated.currentCity, validated.currentCountry,
    validated.hasEuPassport, validated.canRelocate, validated.phoneWhatsapp || null,
    validated.bioSummary || null
  ];

  return await db.query(query, values);
}
```

---

## ✅ Directrices de Seguridad y Costo
- Bloquear cualquier cabecera `Content-Type: multipart/form-data` con código HTTP 415 (Unsupported Media Type).
- Usar consultas parametrizadas para evitar inyección SQL.
- El perfil consolidado se indexa con B-Tree en `players(primary_position, birth_date, preferred_foot)` para responder en menos de 20ms a las búsquedas de los clubes.
