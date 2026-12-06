import { Router, Request, Response } from 'express';
import multer from 'multer';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { ENV } from '../config/env';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { AdRepository } from '../repositories/ad.repository';
import { EmailService, IEmailService } from '../services/email.service';
import { StorageService } from '../services/storage.service';
import {
  AD_IMAGE_SPECS,
  AD_PLANS,
  AdPlacementTier,
  AdPlanDurationId,
  getAdPlanMeta,
} from '../types/ad';
import { logger } from '../utils/logger';

const uploadAdImages = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Formato de imagen inválido. Solo se admiten JPEG, PNG o WebP.'));
    }
  },
});

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createAdRouter(deps?: {
  repo?: AdRepository;
  storage?: StorageService;
  emailService?: IEmailService;
}): Router {
  const router = Router();
  const repo = deps?.repo || new AdRepository();
  const storage = deps?.storage || new StorageService();
  const emailService = deps?.emailService || new EmailService();

  const maxSlotsForTier = (tier: AdPlacementTier) =>
    tier === 'banner_premium' ? ENV.AD_MAX_ACTIVE_PREMIUM : ENV.AD_MAX_ACTIVE_FEED;

  async function notifyAdvertiserPaid(campaignId: string) {
    const campaign = await repo.findById(campaignId);
    if (!campaign) return;
    const baseUrl =
      ENV.FRONTEND_URL && !ENV.FRONTEND_URL.includes('localhost')
        ? ENV.FRONTEND_URL
        : 'https://jugadorlibre.com';
    const panelUrl = `${baseUrl}/publicitar/panel?code=${encodeURIComponent(campaign.accessCode)}&email=${encodeURIComponent(campaign.advertiserEmail)}`;
    const tierName =
      campaign.placementTier === 'banner_premium'
        ? 'Pack A: Banner Principal + Pie'
        : 'Pack B: Listados cada 6 (4 secciones)';

    logger.info('[DirectAds] Campaña pagada habilitada para carga de creatividad', {
      campaignId: campaign.id,
      accessCode: campaign.accessCode,
      email: campaign.advertiserEmail,
    });

    if ('sendCustomEmail' in emailService && typeof (emailService as any).sendCustomEmail === 'function') {
      await (emailService as any).sendCustomEmail({
        to: campaign.advertiserEmail,
        subject: `✅ Tu espacio publicitario en Jugador Libre está listo (Código ${campaign.accessCode})`,
        title: `¡Pago confirmado, ${campaign.advertiserName}!`,
        bodyHtml: `
          <p>Tu compra de <strong>${tierName}</strong> por <strong>${campaign.durationDays} días</strong> fue confirmada.</p>
          <p>Usá este código para subir tu banner y seguir tus métricas en tiempo real:</p>
          <p style="font-size:20px;font-weight:900;letter-spacing:2px;color:#059669;margin:16px 0;">${campaign.accessCode}</p>
          <p>Una vez que subas tu imagen, nuestro equipo la aprobará desde administración y desde ese momento comenzarán a correr tus ${campaign.durationDays} días.</p>
        `,
        ctaLabel: 'Subir mi anuncio ahora',
        ctaUrl: panelUrl,
      });
    }
  }

  // 1. Planes públicos, cupos disponibles y métricas reales de audiencia
  router.get('/plans', async (_req: Request, res: Response) => {
    try {
      const [premiumSlots, feedSlots, stats] = await Promise.all([
        repo.countOccupiedSlots('banner_premium'),
        repo.countOccupiedSlots('feed_native'),
        repo.getAudienceStats(),
      ]);

      return res.json({
        success: true,
        data: {
          isCheckoutEnabled: Boolean(ENV.MERCADOPAGO_ACCESS_TOKEN),
          plans: AD_PLANS,
          imageSpecs: AD_IMAGE_SPECS,
          placements: {
            banner_premium: {
              id: 'banner_premium',
              title: 'Pack A — Banner Principal (Arriba) + Pie (Abajo)',
              description:
                'Máxima visibilidad en la cabecera y el pie de Convocatorias, Jugadores, Staff, Artículos y Ayuda.',
              maxSlots: ENV.AD_MAX_ACTIVE_PREMIUM,
              occupiedSlots: premiumSlots.occupied,
              availableSlots: Math.max(0, ENV.AD_MAX_ACTIVE_PREMIUM - premiumSlots.occupied),
              nextAvailableAt: premiumSlots.nextAvailableAt,
            },
            feed_native: {
              id: 'feed_native',
              title: 'Pack B — Listados cada 6 (4 Secciones)',
              description:
                'Tarjetas patrocinadas intercaladas cada 6 resultados en Convocatorias, Jugadores, Staff y Artículos.',
              maxSlots: ENV.AD_MAX_ACTIVE_FEED,
              occupiedSlots: feedSlots.occupied,
              availableSlots: Math.max(0, ENV.AD_MAX_ACTIVE_FEED - feedSlots.occupied),
              nextAvailableAt: feedSlots.nextAvailableAt,
            },
          },
          audienceStats: stats,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error cargando planes publicitarios', error: err.message });
    }
  });

  // 2. Iniciar compra única con Mercado Pago
  router.post('/checkout', async (req: Request, res: Response) => {
    try {
      const { advertiserEmail, advertiserName, placementTier, planId } = req.body || {};

      if (!advertiserEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(advertiserEmail).trim())) {
        return res.status(400).json({ success: false, message: 'Ingresá un email de contacto válido.' });
      }
      if (!advertiserName || String(advertiserName).trim().length < 2) {
        return res.status(400).json({ success: false, message: 'Ingresá el nombre de tu marca o negocio.' });
      }
      if (placementTier !== 'banner_premium' && placementTier !== 'feed_native') {
        return res.status(400).json({ success: false, message: 'Tipo de espacio publicitario inválido.' });
      }

      const planMeta = getAdPlanMeta(placementTier, planId as AdPlanDurationId);
      if (!planMeta) {
        return res.status(400).json({ success: false, message: 'Duración de plan inválida (30d, 90d, 180d o 365d).' });
      }

      const slotInfo = await repo.countOccupiedSlots(placementTier);
      const maxSlots = maxSlotsForTier(placementTier);
      if (slotInfo.occupied >= maxSlots) {
        return res.status(409).json({
          success: false,
          message: `El cupo máximo simultáneo (${maxSlots}) para este espacio está completo en este momento.`,
          nextAvailableAt: slotInfo.nextAvailableAt,
        });
      }

      if (!ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(503).json({
          success: false,
          message: 'El checkout de Mercado Pago aún no está configurado en el servidor.',
        });
      }

      const campaign = await repo.createCampaign({
        advertiserEmail: String(advertiserEmail),
        advertiserName: String(advertiserName).slice(0, 120),
        placementTier,
        planId,
        durationDays: planMeta.durationDays,
        amountArs: planMeta.amountArs,
      });

      const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
      const preference = new Preference(client);

      const frontendBase =
        ENV.FRONTEND_URL && !ENV.FRONTEND_URL.includes('localhost')
          ? ENV.FRONTEND_URL
          : 'https://jugadorlibre.com';
      const backendBase = ENV.PUBLIC_API_URL.replace(/\/$/, '');

      const tierTitle =
        placementTier === 'banner_premium'
          ? 'Publicidad Jugador Libre — Banner Principal + Pie'
          : 'Publicidad Jugador Libre — Listados cada 6 (4 secciones)';

      const panelQuery = `code=${encodeURIComponent(campaign.accessCode)}&email=${encodeURIComponent(campaign.advertiserEmail)}`;

      const prefResult = await preference.create({
        body: {
          external_reference: campaign.id,
          notification_url: `${backendBase}/api/ads/webhook`,
          payer: {
            email: campaign.advertiserEmail,
            name: campaign.advertiserName,
          },
          items: [
            {
              id: `ad-${placementTier}-${planId}`,
              title: `${tierTitle} (${planMeta.label})`,
              description: `Código de campaña ${campaign.accessCode} — Pago único por ${planMeta.durationDays} días`,
              quantity: 1,
              unit_price: planMeta.amountArs,
              currency_id: 'ARS',
            },
          ],
          back_urls: {
            success: `${frontendBase}/publicitar/panel?mp_status=approved&${panelQuery}`,
            pending: `${frontendBase}/publicitar/panel?mp_status=pending&${panelQuery}`,
            failure: `${frontendBase}/publicitar/panel?mp_status=failure&${panelQuery}`,
          },
          auto_return: 'approved',
        },
      });

      if (prefResult.id) {
        await repo.attachPreferenceId(campaign.id, prefResult.id);
      }

      return res.status(201).json({
        success: true,
        data: {
          campaignId: campaign.id,
          accessCode: campaign.accessCode,
          amountArs: campaign.amountArs,
          init_point: prefResult.init_point,
          sandbox_init_point: prefResult.sandbox_init_point,
        },
      });
    } catch (err: any) {
      logger.error('[DirectAds] Error en checkout Mercado Pago', { error: err?.message });
      return res.status(500).json({
        success: false,
        message: 'No se pudo generar la orden de pago en Mercado Pago.',
        error: err.message,
      });
    }
  });

  // 3. Webhook oficial de Mercado Pago (IPN / Webhooks v2)
  router.post('/webhook', async (req: Request, res: Response) => {
    try {
      const paymentId =
        req.body?.data?.id ||
        (req.query['data.id'] as string | undefined) ||
        (req.query.id as string | undefined);
      const topic = req.body?.type || (req.query.topic as string | undefined);

      if (!paymentId || (topic && topic !== 'payment')) {
        return res.status(200).json({ received: true });
      }

      if (!ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(200).json({ received: true });
      }

      const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
      const paymentApi = new Payment(client);
      const payment = await paymentApi.get({ id: String(paymentId) });

      if (payment.status === 'approved' && payment.external_reference) {
        const campaign = await repo.findById(String(payment.external_reference));
        if (campaign && Number(payment.transaction_amount || 0) >= campaign.amountArs) {
          const wasPending = campaign.paymentStatus !== 'approved';
          await repo.markPaymentApproved(campaign.id, String(paymentId));
          if (wasPending) {
            await notifyAdvertiserPaid(campaign.id);
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err: any) {
      logger.warn('[DirectAds] Error procesando webhook MP', { error: err?.message });
      return res.status(200).json({ received: true });
    }
  });

  // 4. Verificación activa al retornar del Checkout Pro de Mercado Pago
  router.get('/verify-payment', async (req: Request, res: Response) => {
    try {
      const paymentId = String(req.query.payment_id || req.query.collection_id || '').trim();
      const code = String(req.query.code || '').trim();
      const email = String(req.query.email || '').trim();

      const campaign = await repo.findByAccessCode(code, email || undefined);
      if (!campaign) {
        return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
      }

      if (
        paymentId &&
        campaign.paymentStatus !== 'approved' &&
        campaign.paymentStatus !== 'manual' &&
        ENV.MERCADOPAGO_ACCESS_TOKEN
      ) {
        const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
        const payment = await new Payment(client).get({ id: paymentId });
        if (
          payment.status === 'approved' &&
          String(payment.external_reference) === campaign.id &&
          Number(payment.transaction_amount || 0) >= campaign.amountArs
        ) {
          await repo.markPaymentApproved(campaign.id, paymentId);
          await notifyAdvertiserPaid(campaign.id);
        }
      }

      const updated = await repo.findById(campaign.id);
      return res.json({ success: true, data: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error verificando el pago', error: err.message });
    }
  });

  // 5. Portal del Anunciante: consultar estado y métricas
  router.get('/portal', async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '').trim();
      const email = String(req.query.email || '').trim();
      if (!code || !email) {
        return res.status(400).json({ success: false, message: 'Ingresá tu código de campaña y email.' });
      }

      const campaign = await repo.findByAccessCode(code, email);
      if (!campaign) {
        return res.status(404).json({
          success: false,
          message: 'No encontramos ninguna campaña con ese código y email.',
        });
      }

      return res.json({
        success: true,
        data: {
          campaign,
          imageSpecs: AD_IMAGE_SPECS,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error cargando tu panel', error: err.message });
    }
  });

  // 6. Portal del Anunciante: subir imágenes con medidas exactas + textos -> queda pendiente de aprobación manual
  router.post(
    '/portal/creative',
    uploadAdImages.fields([
      { name: 'imageDesktop', maxCount: 1 },
      { name: 'imageMobile', maxCount: 1 },
    ]),
    async (req: Request, res: Response) => {
      try {
        const { code, email, adTitle, adDescription, adCtaLabel, adTargetUrl } = req.body || {};
        if (!code || !email) {
          return res.status(400).json({ success: false, message: 'Faltan código de campaña y email.' });
        }

        const campaign = await repo.findByAccessCode(String(code), String(email));
        if (!campaign) {
          return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
        }

        if (campaign.paymentStatus !== 'approved' && campaign.paymentStatus !== 'manual') {
          return res.status(402).json({
            success: false,
            message: 'El pago de esta campaña aún no fue confirmado por Mercado Pago.',
          });
        }

        if (!adTitle || String(adTitle).trim().length < 3 || String(adTitle).trim().length > 80) {
          return res.status(400).json({ success: false, message: 'El título debe tener entre 3 y 80 caracteres.' });
        }
        if (!adDescription || String(adDescription).trim().length < 10 || String(adDescription).trim().length > 160) {
          return res.status(400).json({ success: false, message: 'La descripción debe tener entre 10 y 160 caracteres.' });
        }
        if (!adTargetUrl || !isSafeHttpsUrl(String(adTargetUrl))) {
          return res.status(400).json({ success: false, message: 'El enlace de destino debe comenzar con https://' });
        }

        const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
        const desktopFile = files.imageDesktop?.[0];
        const mobileFile = files.imageMobile?.[0];

        let desktopUrl = campaign.adImageDesktopUrl;
        let mobileUrl = campaign.adImageMobileUrl;

        if (campaign.placementTier === 'banner_premium') {
          if (!desktopFile && !desktopUrl) {
            return res.status(400).json({
              success: false,
              message: `Debes subir la imagen Desktop (${AD_IMAGE_SPECS.banner_desktop.label}).`,
            });
          }
          if (!mobileFile && !mobileUrl) {
            return res.status(400).json({
              success: false,
              message: `Debes subir la imagen Mobile (${AD_IMAGE_SPECS.banner_mobile.label}).`,
            });
          }
          if (desktopFile) {
            const uploaded = await storage.uploadAdCreative(desktopFile.buffer, desktopFile.mimetype, 'banner_desktop');
            desktopUrl = uploaded.url;
          }
          if (mobileFile) {
            const uploaded = await storage.uploadAdCreative(mobileFile.buffer, mobileFile.mimetype, 'banner_mobile');
            mobileUrl = uploaded.url;
          }
        } else {
          if (!desktopFile && !desktopUrl) {
            return res.status(400).json({
              success: false,
              message: `Debes subir la imagen cuadrada/tarjeta (${AD_IMAGE_SPECS.feed_native.label}).`,
            });
          }
          if (desktopFile) {
            const uploaded = await storage.uploadAdCreative(desktopFile.buffer, desktopFile.mimetype, 'feed_native');
            desktopUrl = uploaded.url;
          }
        }

        const updated = await repo.saveCreativeForApproval(campaign.id, {
          adTitle: String(adTitle).trim(),
          adDescription: String(adDescription).trim(),
          adCtaLabel: String(adCtaLabel || 'Visitar sitio').trim().slice(0, 32),
          adTargetUrl: String(adTargetUrl).trim(),
          adImageDesktopUrl: desktopUrl,
          adImageMobileUrl: mobileUrl,
        });

        return res.json({
          success: true,
          message: 'Anuncio guardado y enviado a revisión manual del administrador.',
          data: updated,
        });
      } catch (err: any) {
        const status = err?.statusCode || 500;
        return res.status(status).json({
          success: false,
          message: err?.message || 'Error guardando la creatividad del anuncio.',
        });
      }
    }
  );

  // 7. Servir anuncios activos públicos (para AdSlot)
  router.get('/serve', async (_req: Request, res: Response) => {
    try {
      const active = await repo.getActiveCampaigns();
      const mapPublic = (c: any) => ({
        id: c.id,
        advertiserName: c.advertiserName,
        placementTier: c.placementTier,
        adTitle: c.adTitle,
        adDescription: c.adDescription,
        adCtaLabel: c.adCtaLabel || 'Ver más',
        adTargetUrl: c.adTargetUrl,
        adImageDesktopUrl: c.adImageDesktopUrl,
        adImageMobileUrl: c.adImageMobileUrl,
      });

      return res.json({
        success: true,
        data: {
          banner_premium: active.filter((c) => c.placementTier === 'banner_premium').map(mapPublic),
          feed_native: active.filter((c) => c.placementTier === 'feed_native').map(mapPublic),
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error obteniendo anuncios activos' });
    }
  });

  // 8. Tracking liviano de impresiones y clics
  router.post('/:id/impression', async (req: Request, res: Response) => {
    await repo.incrementMetric(req.params.id, 'impressions').catch(() => {});
    return res.json({ success: true });
  });

  router.post('/:id/click', async (req: Request, res: Response) => {
    await repo.incrementMetric(req.params.id, 'clicks').catch(() => {});
    return res.json({ success: true });
  });

  // 9. Endpoints de Administración (/admin)
  router.get('/admin/list', requireAuth, requireRole('admin'), async (_req: Request, res: Response) => {
    try {
      const campaigns = await repo.listAllForAdmin();
      const totalRevenueArs = campaigns
        .filter((c) => c.paymentStatus === 'approved' || c.paymentStatus === 'manual')
        .reduce((sum, c) => sum + c.amountArs, 0);
      return res.json({
        success: true,
        data: {
          campaigns,
          totalRevenueArs,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error listando campañas' });
    }
  });

  router.patch('/admin/:id/moderate', requireAuth, requireRole('admin'), async (req: Request, res: Response) => {
    try {
      const { action, note } = req.body || {};
      if (!['approve', 'reject', 'pause', 'resume'].includes(action)) {
        return res.status(400).json({ success: false, message: 'Acción de moderación inválida.' });
      }
      const updated = await repo.moderateCampaign(req.params.id, action, note ? String(note) : undefined);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
      }
      return res.json({ success: true, data: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error moderando campaña' });
    }
  });

  router.post('/admin/manual', requireAuth, requireRole('admin'), async (req: Request, res: Response) => {
    try {
      const { advertiserEmail, advertiserName, placementTier, planId } = req.body || {};
      const planMeta = getAdPlanMeta(placementTier, planId as AdPlanDurationId);
      if (!advertiserEmail || !advertiserName || !planMeta) {
        return res.status(400).json({ success: false, message: 'Datos incompletos para alta manual.' });
      }
      const campaign = await repo.createCampaign({
        advertiserEmail: String(advertiserEmail),
        advertiserName: String(advertiserName),
        placementTier,
        planId,
        durationDays: planMeta.durationDays,
        amountArs: planMeta.amountArs,
        paymentStatus: 'manual',
        status: 'awaiting_creative',
      });
      return res.status(201).json({ success: true, data: campaign });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error creando campaña manual' });
    }
  });

  return router;
}

export const adRouter = createAdRouter();
