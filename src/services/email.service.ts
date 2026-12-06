import { ENV } from '../config/env';
import { logger } from '../utils/logger';

export interface SentEmail {
  to: string;
  subject: string;
  resetLink: string;
  token: string;
  expiresInMinutes: number;
  html?: string;
  category?: 'password_reset' | 'welcome' | 'application_status' | 'club_invitation';
  sentAt: Date;
}

export interface IEmailService {
  sendPasswordResetEmail(to: string, token: string): Promise<void>;
  sendWelcomeVerificationEmail?(to: string, name: string): Promise<void>;
  sendApplicationStatusEmail?(params: {
    to: string;
    playerName: string;
    jobTitle: string;
    clubName: string;
    status: string;
  }): Promise<void>;
  sendClubInvitationEmail?(params: {
    to: string;
    playerName: string;
    jobTitle: string;
    clubName: string;
    message?: string;
  }): Promise<void>;
  getLastSentEmail(to?: string): SentEmail | undefined;
  clear(): void;
}

export class EmailService implements IEmailService {
  private sentEmails: SentEmail[] = [];

  private buildHtmlWrapper(title: string, bodyHtml: string, ctaLabel?: string, ctaUrl?: string): string {
    return `
      <!DOCTYPE html>
      <html lang="es">
      <body style="font-family: system-ui, -apple-system, sans-serif; background:#f8fafc; padding:24px; color:#0f172a;">
        <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:16px; padding:28px;">
          <div style="font-weight:900; color:#059669; font-size:14px; letter-spacing:0.08em; text-transform:uppercase; margin-bottom:8px;">
            ⚽ JUGADOR LIBRE — SCOUTING & CONVOCATORIAS
          </div>
          <h1 style="font-size:20px; font-weight:800; margin:0 0 16px; color:#0f172a;">${title}</h1>
          <div style="font-size:14px; line-height:1.6; color:#334155;">${bodyHtml}</div>
          ${
            ctaLabel && ctaUrl
              ? `<div style="margin-top:24px;">
                  <a href="${ctaUrl}" style="display:inline-block; background:#059669; color:#ffffff; font-weight:700; font-size:14px; text-decoration:none; padding:12px 20px; border-radius:10px;">
                    ${ctaLabel}
                  </a>
                </div>`
              : ''
          }
          <hr style="border:none; border-top:1px solid #f1f5f9; margin:24px 0 12px;" />
          <p style="font-size:11px; color:#94a3b8; margin:0;">
            Este correo fue enviado automáticamente por Jugador Libre.
          </p>
        </div>
      </body>
      </html>
    `.trim();
  }

  private async dispatchEmail(entry: SentEmail): Promise<void> {
    this.sentEmails.push(entry);

    // DT-16: Si existe RESEND_API_KEY configurada, despacha mediante API HTTP de Resend ($0 tier)
    const resendKey = process.env.RESEND_API_KEY;
    if (resendKey && ENV.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      try {
        const primaryFrom = process.env.EMAIL_FROM || 'Jugador Libre <notificaciones@jugadorlibre.com>';
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: primaryFrom,
            to: [entry.to],
            subject: entry.subject,
            html: entry.html || `<p>${entry.subject}</p>`,
          }),
        });

        // Si el dominio propio aún no está verificado en Resend, reintentar con onboarding@resend.dev
        if (!res.ok && primaryFrom !== 'Jugador Libre <onboarding@resend.dev>') {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: 'Jugador Libre <onboarding@resend.dev>',
              to: [entry.to],
              subject: entry.subject,
              html: entry.html || `<p>${entry.subject}</p>`,
            }),
          });
        }
      } catch (err) {
        logger.warn('Fallo al despachar vía Resend API; registrado en buzón local', {
          to: entry.to,
          err: String(err),
        });
      }
    }

    if (ENV.NODE_ENV !== 'test') {
      logger.info('[EMAIL SERVICE] Correo transaccional procesado', {
        to: entry.to,
        category: entry.category,
        subject: entry.subject,
        link: entry.resetLink,
      });
    }
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const resetLink = `${ENV.FRONTEND_URL}/restablecer-contrasena?token=${token}`;
    const subject = '⚽ Jugador Libre — Recuperación de Contraseña';
    const html = this.buildHtmlWrapper(
      'Restablece tu contraseña en Jugador Libre',
      `<p>Recibimos una solicitud para restablecer la clave de tu cuenta deportiva.</p>
       <p>Este enlace es válido por <strong>${ENV.PASSWORD_RESET_TOKEN_EXPIRATION_MINUTES} minutos</strong>.</p>`,
      'Crear nueva contraseña',
      resetLink
    );

    await this.dispatchEmail({
      to,
      subject,
      resetLink,
      token,
      expiresInMinutes: ENV.PASSWORD_RESET_TOKEN_EXPIRATION_MINUTES,
      html,
      category: 'password_reset',
      sentAt: new Date(),
    });
  }

  async sendWelcomeVerificationEmail(to: string, name: string): Promise<void> {
    const dashboardLink = `${ENV.FRONTEND_URL}/empleos`;
    const subject = '⚽ ¡Bienvenido a Jugador Libre! Tu cuenta está activa';
    const html = this.buildHtmlWrapper(
      `¡Hola ${name}! Bienvenido a Jugador Libre`,
      `<p>Tu cuenta ya se encuentra registrada y verificada en nuestra red de scouting deportivo.</p>
       <p>Completa tu ficha técnica o publica tus convocatorias para conectar sin intermediarios costosos.</p>`,
      'Explorar Convocatorias',
      dashboardLink
    );

    await this.dispatchEmail({
      to,
      subject,
      resetLink: dashboardLink,
      token: 'welcome',
      expiresInMinutes: 0,
      html,
      category: 'welcome',
      sentAt: new Date(),
    });
  }

  async sendApplicationStatusEmail(params: {
    to: string;
    playerName: string;
    jobTitle: string;
    clubName: string;
    status: string;
  }): Promise<void> {
    const statusLabels: Record<string, string> = {
      recibido: 'Recibida',
      revision: 'En Revisión por el Cuerpo Técnico',
      preseleccionado: '¡Preseleccionado para Prueba Deportiva!',
      descartado: 'Finalizada',
    };
    const label = statusLabels[params.status] || params.status;
    const link = `${ENV.FRONTEND_URL}/mis-solicitudes`;
    const subject = `⚽ Actualización de tu postulación en ${params.clubName}: ${label}`;
    const html = this.buildHtmlWrapper(
      `Novedades sobre tu postulación, ${params.playerName}`,
      `<p>La institución <strong>${params.clubName}</strong> actualizó el estado de tu solicitud para la búsqueda <strong>"${params.jobTitle}"</strong>:</p>
       <p style="font-size:16px; font-weight:700; color:#059669;">Estado actual: ${label}</p>`,
      'Ver Mis Solicitudes',
      link
    );

    await this.dispatchEmail({
      to: params.to,
      subject,
      resetLink: link,
      token: params.status,
      expiresInMinutes: 0,
      html,
      category: 'application_status',
      sentAt: new Date(),
    });
  }

  async sendClubInvitationEmail(params: {
    to: string;
    playerName: string;
    jobTitle: string;
    clubName: string;
    message?: string;
  }): Promise<void> {
    const link = `${ENV.FRONTEND_URL}/mis-solicitudes`;
    const subject = `⚽ ¡Invitación directa a prueba de ${params.clubName}!`;
    const html = this.buildHtmlWrapper(
      `¡${params.clubName} te invitó a su convocatoria!`,
      `<p>Hola <strong>${params.playerName}</strong>, el equipo de captación de <strong>${params.clubName}</strong> revisó tu Ficha Técnica en Jugador Libre y te ha invitado directamente a la convocatoria <strong>"${params.jobTitle}"</strong>.</p>
       ${params.message ? `<blockquote style="border-left:3px solid #059669; padding-left:12px; color:#475569;">"${params.message}"</blockquote>` : ''}`,
      'Ver Invitación en Mis Solicitudes',
      link
    );

    await this.dispatchEmail({
      to: params.to,
      subject,
      resetLink: link,
      token: 'invitation',
      expiresInMinutes: 0,
      html,
      category: 'club_invitation',
      sentAt: new Date(),
    });
  }

  async sendCustomEmail(params: {
    to: string;
    subject: string;
    title: string;
    bodyHtml: string;
    ctaLabel?: string;
    ctaUrl?: string;
  }): Promise<void> {
    const html = this.buildHtmlWrapper(params.title, params.bodyHtml, params.ctaLabel, params.ctaUrl);
    await this.dispatchEmail({
      to: params.to,
      subject: params.subject,
      resetLink: params.ctaUrl || ENV.FRONTEND_URL,
      token: 'custom',
      expiresInMinutes: 0,
      html,
      category: 'welcome',
      sentAt: new Date(),
    });
  }

  getLastSentEmail(to?: string): SentEmail | undefined {
    if (to) {
      return [...this.sentEmails].reverse().find((e) => e.to.toLowerCase() === to.toLowerCase());
    }
    return this.sentEmails[this.sentEmails.length - 1];
  }

  clear(): void {
    this.sentEmails = [];
  }
}

export const defaultEmailService = new EmailService();
