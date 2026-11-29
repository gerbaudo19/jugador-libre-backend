---
name: open-graph-generator
description: Generación dinámica en SSR de metadatos Open Graph y Twitter Cards para viralizar perfiles y convocatorias en WhatsApp y redes sociales a costo cero.
---

# 🌐 Skill: Generador Dinámico Open Graph (Social Cards sin Almacenamiento)

Esta skill define la implementación backend / SSR para generar metaetiquetas sociales (`og:title`, `og:description`, `og:image`) dinámicamente cuando un jugador o club comparte un enlace en WhatsApp, Twitter/X, Instagram o Facebook, sin pagar almacenamiento S3 para imágenes previas.

## 🎯 Principios de Diseño
1. **$0 Storage en Vistas Previas:** La información viaja en las cabeceras HTML del SSR directamente desde la base de datos PostgreSQL.
2. **Imágenes Sociales Dinámicas Vía SVG o Edge:** Si se requiere imagen visual para Twitter/Facebook, se usa un endpoint de borde (*Edge handler*) que genera un SVG / PNG ligero al vuelo usando `@vercel/og` o SVG estático precomputado sin almacenar archivos en disco.
3. **Resúmenes Específicos para WhatsApp:** WhatsApp prioriza el título y la descripción; ambos deben contener los datos futbolísticos clave en texto legible.

---

## 💻 Implementación en Next.js (App Router `generateMetadata`)

### 1. Metadatos Dinámicos para el Perfil del Jugador (`/perfil/[id]`)

```typescript
import { Metadata } from 'next';
import { getPlayerProfileById } from '@/lib/db/players';

interface Props {
  params: { id: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const player = await getPlayerProfileById(params.id);

  if (!player) {
    return {
      title: 'Jugador Libre — Talento Futbolístico',
      description: 'Plataforma de reclutamiento y oportunidades para futbolistas libres.'
    };
  }

  const age = new Date().getFullYear() - new Date(player.birthDate).getFullYear();
  const title = `⚽ ${player.firstName} ${player.lastName} — ${player.primaryPosition} (${age} años)`;
  const description = `Ficha Deportiva: Altura ${player.heightCm}cm | Pierna ${player.preferredFoot} | ${player.currentCity}, ${player.currentCountry}. Estado: Libre. Mira sus videos de jugadas y trayectoria completa.`;
  const url = `https://jugadorlibre.com/perfil/${params.id}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      siteName: 'Jugador Libre',
      type: 'profile',
      images: [
        {
          url: `https://jugadorlibre.com/api/og/player?id=${params.id}`,
          width: 1200,
          height: 630,
          alt: `Ficha técnica de ${player.firstName} ${player.lastName}`
        }
      ]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description
    }
  };
}
```

---

### 2. Metadatos Dinámicos para Convocatorias de Clubes (`/empleos/[id]`)

```typescript
import { Metadata } from 'next';
import { getJobOfferById } from '@/lib/db/jobs';

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const job = await getJobOfferById(params.id);

  if (!job) {
    return { title: 'Convocatoria no encontrada — Jugador Libre' };
  }

  const title = `📢 Búsqueda de ${job.positionSought} — ${job.organizationName}`;
  const description = `📍 ${job.locationCity}, ${job.locationCountry} | Edades: ${job.minAge} a ${job.maxAge} años | Condiciones: ${job.compensationType}. ¡Postúlate sin costo con tu Ficha Técnica!`;
  const url = `https://jugadorlibre.com/empleos/${params.id}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      siteName: 'Jugador Libre',
      type: 'article',
      images: [
        {
          url: `https://jugadorlibre.com/api/og/job?id=${params.id}`,
          width: 1200,
          height: 630,
          alt: title
        }
      ]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description
    }
  };
}
```

---

## 🎨 Generador de Imagen al Vuelo en Edge (`/api/og/job`)

Usando `@vercel/og` (Open Graph Image Generation), la imagen de la tarjeta se sintetiza en memoria RAM en milisegundos sin guardarse en disco ni consumir almacenamiento S3:

```typescript
import { ImageResponse } from 'next/og';
// Genera tarjeta visual con fondo oscuro, bandera, tipografía deportiva y datos clave en 1200x630
```

---

## ✅ Criterios de Rendimiento
- Respuestas de metadatos cacheadas con cabecera `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`.
- Tiempos de generación menores a 80ms para garantizar que los bots de WhatsApp y Twitter extraigan el preview sin timeouts.
