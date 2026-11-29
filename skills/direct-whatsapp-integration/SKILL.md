---
name: direct-whatsapp-integration
description: Lógica de backend para validación de teléfonos E.164, privacidad de contacto y generación segura de enlaces WhatsApp wa.me a costo cero.
---

# 💬 Skill: Integración de Contacto Directo vía WhatsApp ($0 Messaging)

Esta skill define la implementación backend para gestionar la comunicación directa entre clubes y futbolistas utilizando la API gratuita de enlaces de WhatsApp (`wa.me`), garantizando privacidad y cumplimiento de formato internacional sin pagar servicios de mensajería SMS ni plataformas de chat en tiempo real.

## 🎯 Reglas de Privacidad y Seguridad
1. **Ocultamiento por Defecto:** El número telefónico del jugador **nunca es público** en la API general ni en el explorador abierto de talentos para prevenir spam y fraudes.
2. **Acceso Restringido a Reclutadores Autorizados:** El número de WhatsApp solo se expone en la respuesta JSON si:
   - El reclutador tiene una oferta activa a la que el jugador se postuló y está en estado `revision` o `preseleccionado`.
   - O el reclutador cuenta con una membresía/verificación oficial activa en la plataforma.
3. **Formato E.164 Estricto:** Validación de código de país y número telefónico sin espacios, guiones ni ceros iniciales.

---

## 💻 Implementación de Validación y Formateo E.164

```typescript
export function sanitizeAndValidatePhone(rawPhone: string): string {
  if (!rawPhone) {
    throw new Error('El número telefónico es obligatorio para contacto.');
  }

  // Eliminar espacios, guiones, paréntesis y puntos
  let cleaned = rawPhone.replace(/[\s\-\(\)\.]/g, '');

  // Asegurar prefijo '+'
  if (!cleaned.startsWith('+')) {
    cleaned = `+${cleaned}`;
  }

  // Validación formato E.164: + seguido de 7 a 15 dígitos
  const e164Regex = /^\+[1-9]\d{6,14}$/;
  if (!e164Regex.test(cleaned)) {
    throw new Error('El número debe incluir el código de país (ej. +54 9 11 1234 5678 o +34 612 345 678).');
  }

  return cleaned;
}

export function generateWhatsAppDeepLink(
  phoneNumberE164: string,
  playerName: string,
  clubName: string,
  jobTitle: string
): string {
  // Quitar el '+' para el enlace de wa.me
  const numericOnly = phoneNumberE164.replace('+', '');

  const message = `Hola ${playerName}, nos comunicamos desde ${clubName}. Vimos tu perfil en Jugador Libre para la convocatoria "${jobTitle}" y nos gustaría coordinar una prueba / entrevista. ¿Cómo estás de disponibilidad?`;

  return `https://wa.me/${numericOnly}?text=${encodeURIComponent(message)}`;
}
```

---

## 🔒 Filtro de Privacidad en Respuestas JSON de la API

```typescript
export function sanitizePlayerResponseForViewer(player: any, viewerRole: string, isApplicantForViewer: boolean) {
  const { phone_whatsapp, ...publicFields } = player;

  // Solo exponer el teléfono si el visor es un reclutador con postulación activa
  if (viewerRole === 'scout' && isApplicantForViewer) {
    return {
      ...publicFields,
      phoneWhatsapp: phone_whatsapp,
      whatsAppUrl: generateWhatsAppDeepLink(
        phone_whatsapp,
        player.first_name,
        'nuestro club',
        'nuestra convocatoria'
      )
    };
  }

  // Para usuarios anónimos o scouts sin relación activa:
  return {
    ...publicFields,
    phoneWhatsapp: null,
    isContactHidden: true
  };
}
```

---

## ✅ Beneficios para el Proyecto
- **Cero Costo Operativo:** No se contratan servicios de mensajería como Twilio ni servidores WebSocket de chat.
- **Canal Preferido por el Deporte:** En el fútbol formativo y de ascenso, el 95% de las pruebas y citaciones se gestionan directamente a través de WhatsApp.
