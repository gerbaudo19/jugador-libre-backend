import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z, ZodError } from 'zod';
import { defaultEmailService } from '../services/email.service';
import { logger } from '../utils/logger';

const CONTACT_REASONS: Record<string, string> = {
  problema_tecnico: 'Problema técnico o error en la web',
  cuenta_ficha: 'Problema con cuenta o ficha (Jugador / DT / Club)',
  club_convocatoria: 'Verificación de club o convocatoria',
  propuesta_comercial: 'Propuesta comercial / Alianza / Sponsor',
  publicidad: 'Publicidad en Jugador Libre',
  sugerencia: 'Sugerencia o mejora',
  otro: 'Otro motivo',
};

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Ingresá tu nombre (mínimo 2 caracteres)')
    .max(100, 'El nombre no puede superar los 100 caracteres'),
  email: z.string().trim().email('Ingresá un correo electrónico válido'),
  reason: z
    .string()
    .trim()
    .min(2, 'Seleccioná un motivo de contacto')
    .max(80),
  message: z
    .string()
    .trim()
    .min(10, 'Contanos un poco más en tu mensaje (mínimo 10 caracteres)')
    .max(2000, 'El mensaje no puede superar los 2000 caracteres'),
  website: z.string().optional(),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 10,
  message: {
    success: false,
    message: 'Demasiados mensajes enviados. Por favor intentá nuevamente en unos minutos.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export function createContactRouter(): Router {
  const router = Router();

  router.post('/', contactLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = contactSchema.parse(req.body);

      // Honeypot anti-spam silencioso
      if (parsed.website && parsed.website.trim().length > 0) {
        return res.status(200).json({
          success: true,
          message: 'Mensaje recibido correctamente.',
        });
      }

      const reasonLabel = CONTACT_REASONS[parsed.reason] || parsed.reason;
      const safeName = escapeHtml(parsed.name);
      const safeEmail = escapeHtml(parsed.email);
      const safeReason = escapeHtml(reasonLabel);
      const safeMessage = escapeHtml(parsed.message).replace(/\n/g, '<br />');

      await defaultEmailService.sendCustomEmail({
        to: 'soportejugadorlibre@gmail.com',
        subject: `[Contacto · ${reasonLabel}] ${parsed.name}`,
        title: `Nuevo mensaje desde el formulario de Contacto`,
        bodyHtml: `
          <p><strong>Motivo:</strong> ${safeReason}</p>
          <p><strong>Nombre:</strong> ${safeName}</p>
          <p><strong>Correo para responder:</strong> <a href="mailto:${safeEmail}">${safeEmail}</a></p>
          <hr style="border:none; border-top:1px solid #e2e8f0; margin:16px 0;" />
          <p style="white-space:pre-line;">${safeMessage}</p>
        `,
        ctaLabel: `Responder a ${parsed.name}`,
        ctaUrl: `mailto:${parsed.email}?subject=${encodeURIComponent(`Re: ${reasonLabel} - Jugador Libre`)}`,
      });

      logger.info('[CONTACT FORM] Mensaje enviado a soporte', {
        reason: parsed.reason,
        senderEmail: parsed.email,
      });

      return res.status(200).json({
        success: true,
        message: '¡Mensaje enviado! Te responderemos a la brevedad a tu correo.',
      });
    } catch (error: any) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          success: false,
          message: error.errors[0]?.message || 'Revisá los campos del formulario.',
        });
      }
      logger.error('[CONTACT FORM] Error al enviar mensaje', { error: error?.message });
      return res.status(500).json({
        success: false,
        message: 'No pudimos enviar tu mensaje en este momento. Intentá nuevamente.',
      });
    }
  });

  return router;
}

export const contactRouter = createContactRouter();
