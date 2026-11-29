---
name: recruitment-ats-api
description: API y reglas de negocio para el sistema de postulaciones y seguimiento de candidatos tipo ATS deportivo en Jugador Libre.
---

# 📑 Skill: API de Postulaciones y ATS Deportivo

Esta skill define la lógica de backend para procesar el flujo completo de postulaciones de futbolistas a convocatorias de clubes, garantizando integridad relacional, prevención de spam y trazabilidad de estados.

## 🎯 Reglas de Negocio
1. **Unicidad de Postulación:** Un jugador solo puede postularse una vez a cada convocatoria activa.
2. **Requisito de Perfil Mínimo:** Solo los jugadores con ficha técnica completa (edad, altura, peso, pie hábil y posición principal) pueden enviar solicitudes.
3. **Control de Autorización:** Solo el club o agente propietario de la convocatoria puede cambiar el estado de un postulante o consultar sus datos de contacto.

---

## 🗄️ Esquema DDL Relacional

```sql
CREATE TYPE application_status AS ENUM ('recibido', 'revision', 'preseleccionado', 'descartado');

CREATE TABLE applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_offer_id UUID NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    cover_message VARCHAR(400),
    status application_status DEFAULT 'recibido',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Evitar postulaciones duplicadas a nivel de base de datos
    CONSTRAINT unique_player_per_job UNIQUE (job_offer_id, player_id)
);

CREATE INDEX idx_applications_job_status ON applications(job_offer_id, status);
CREATE INDEX idx_applications_player ON applications(player_id);
```

---

## 💻 Implementación de Controladores

### 1. Endpoint: Enviar Postulación (`POST /api/applications`)

```typescript
import { db } from '@/lib/db';

export async function submitApplication(playerId: string, jobOfferId: string, coverMessage?: string) {
  // 1. Validar que la oferta exista y esté 'activa'
  const job = await db.query(
    `SELECT id, status, deadline FROM job_offers WHERE id = $1`,
    [jobOfferId]
  );
  if (!job.rows[0] || job.rows[0].status !== 'active') {
    throw new Error('Esta convocatoria no está activa o ya ha finalizado.');
  }

  // 2. Validar que la ficha del jugador tenga datos mínimos obligatorios
  const player = await db.query(
    `SELECT id, height_cm, weight_kg, primary_position, birth_date FROM players WHERE id = $1`,
    [playerId]
  );
  if (!player.rows[0] || !player.rows[0].primary_position || !player.rows[0].height_cm) {
    throw new Error('Debes completar tus datos biométricos y posición antes de postularte.');
  }

  // 3. Insertar postulación
  try {
    const result = await db.query(
      `INSERT INTO applications (job_offer_id, player_id, cover_message, status)
       VALUES ($1, $2, $3, 'recibido')
       RETURNING id, job_offer_id, status, created_at`,
      [jobOfferId, playerId, coverMessage ? coverMessage.slice(0, 400) : null]
    );
    return result.rows[0];
  } catch (error: any) {
    if (error.code === '23505') { // Violación de unicidad en Postgres
      throw new Error('Ya te has postulado previamente a esta convocatoria.');
    }
    throw error;
  }
}
```

---

### 2. Endpoint: Actualizar Estado del Candidato (`PATCH /api/applications/:id/status`)

```typescript
export async function updateApplicantStatus(
  scoutUserId: string,
  applicationId: string,
  newStatus: 'recibido' | 'revision' | 'preseleccionado' | 'descartado'
) {
  // Verificar que el usuario sea el creador de la oferta vinculada
  const result = await db.query(
    `UPDATE applications a
     SET status = $1, updated_at = NOW()
     FROM job_offers j
     JOIN scouts s ON j.scout_id = s.id
     WHERE a.id = $2 AND a.job_offer_id = j.id AND s.user_id = $3
     RETURNING a.id, a.status, a.player_id`,
    [newStatus, applicationId, scoutUserId]
  );

  if (result.rowCount === 0) {
    throw new Error('No tienes permisos para modificar esta postulación o la solicitud no existe.');
  }

  return result.rows[0];
}
```

---

## ✅ Auditoría y Rendimiento
- Notificación al jugador en segundo plano (correo transaccional en tier gratuito o webhook interno) cuando su estado pasa a `preseleccionado`.
- Consulta de lista de candidatos optimizada en un solo `JOIN` uniendo `players`, `player_experiences` y enlaces de video.
