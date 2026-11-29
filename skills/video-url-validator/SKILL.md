---
name: video-url-validator
description: Lógica de validación, sanitización y normalización de URLs externas de video (YouTube, Vimeo, Google Drive) en backend para evitar XSS y SSRF a costo cero.
---

# 🛡️ Skill: Validador y Sanitizador de Enlaces de Video Externos

Esta skill define la lógica de backend para procesar enlaces de videos de jugadas (*highlights*) cargados por futbolistas, asegurando que solo se almacenen URLs verificadas y seguras.

## 🎯 Reglas de Arquitectura
1. **Lista Blanca de Dominios:** Solo se aceptan URLs que pertenezcan explícitamente a dominios autorizados: `youtube.com`, `youtu.be`, `vimeo.com`, `player.vimeo.com`, `drive.google.com`.
2. **Prevención de SSRF y XSS:** Rechazar esquemas `javascript:`, `file:`, `data:`, y direcciones IP privadas (`localhost`, `127.0.0.1`, `10.0.0.0/8`, etc.).
3. **Límite por Jugador:** Máximo 5 enlaces de video por perfil para evitar abuso de la base de datos.

---

## 💻 Implementación del Validador en TypeScript

```typescript
import { URL } from 'url';

export interface ValidatedVideoRecord {
  provider: 'youtube' | 'vimeo' | 'google_drive';
  cleanUrl: string;
  videoId: string;
}

const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
  'drive.google.com'
]);

export function validateAndCleanVideoUrl(rawUrl: string): ValidatedVideoRecord {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('La URL del video es requerida.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Formato de URL no válido.');
  }

  // 1. Validar protocolo estrictamente HTTPS
  if (parsed.protocol !== 'https:') {
    throw new Error('El enlace debe utilizar el protocolo seguro HTTPS.');
  }

  // 2. Validar que el host esté en la lista blanca
  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(hostname)) {
    throw new Error('Solo se permiten enlaces de YouTube, Vimeo y Google Drive.');
  }

  // 3. Extracción de ID para YouTube
  if (hostname.includes('youtube.com') || hostname === 'youtu.be') {
    let videoId: string | null = null;

    if (hostname === 'youtu.be') {
      videoId = parsed.pathname.slice(1);
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2];
    }

    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      throw new Error('ID de video de YouTube no reconocido.');
    }

    return {
      provider: 'youtube',
      cleanUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId
    };
  }

  // 4. Extracción de ID para Vimeo
  if (hostname.includes('vimeo.com')) {
    const match = parsed.pathname.match(/\/(\d+)(?:$|\/)/);
    if (!match || !match[1]) {
      throw new Error('ID de video de Vimeo no reconocido.');
    }
    return {
      provider: 'vimeo',
      cleanUrl: `https://vimeo.com/${match[1]}`,
      videoId: match[1]
    };
  }

  // 5. Extracción de ID para Google Drive
  if (hostname === 'drive.google.com') {
    const match = parsed.pathname.match(/\/file\/d\/([\w-]+)/);
    if (!match || !match[1]) {
      throw new Error('El enlace de Google Drive debe ser de tipo /file/d/[ID]/view.');
    }
    return {
      provider: 'google_drive',
      cleanUrl: `https://drive.google.com/file/d/${match[1]}/view`,
      videoId: match[1]
    };
  }

  throw new Error('Proveedor no soportado.');
}
```

---

## 🗄️ Esquema DDL de Enlaces de Video

```sql
CREATE TABLE video_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    title VARCHAR(80) NOT NULL,
    provider VARCHAR(20) CHECK (provider IN ('youtube', 'vimeo', 'google_drive')) NOT NULL,
    clean_url VARCHAR(255) NOT NULL,
    video_id VARCHAR(100) NOT NULL,
    is_featured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Constraint para máximo 5 videos por jugador mediante función/trigger en base de datos
```

---

## ✅ Buenas Prácticas
- Guardar la URL limpia (`cleanUrl`) eliminando parámetros de rastreo como `?si=...` o `?utm_source=...`.
- Asegurar que solo un video por jugador tenga `is_featured = TRUE`.
