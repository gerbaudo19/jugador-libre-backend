import { Router, Request, Response } from 'express';
import multer from 'multer';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { ENV } from '../config/env';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middlewares/auth.middleware';
import { AdRepository } from '../repositories/ad.repository';
import { EmailService, IEmailService } from '../services/email.service';
import { getGa4TrafficStats } from '../services/ga4.service';
import { StorageService } from '../services/storage.service';
import {
  AD_IMAGE_SPECS,
  AD_PLANS,
  AD_SECTION_META,
  AdPlacementTier,
  AdPlanDurationId,
  AdTargetSection,
  DirectAdCampaign,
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

const VALID_SECTIONS: AdTargetSection[] = ['all', 'empleos', 'jugadores', 'profesionales', 'articulos'];

function normalizeSection(raw: unknown): AdTargetSection {
  const s = String(raw || 'all').trim().toLowerCase() as AdTargetSection;
  return VALID_SECTIONS.includes(s) ? s : 'all';
}

function normalizeAdTargetUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Permitir emails directos o mailto: o https://user@domain.tld mal tipeado como mail
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (emailRegex.test(trimmed)) {
    return `mailto:${trimmed.toLowerCase()}`;
  }
  if (trimmed.toLowerCase().startsWith('mailto:')) {
    const emailPart = trimmed.slice(7).trim();
    return emailRegex.test(emailPart) ? `mailto:${emailPart.toLowerCase()}` : null;
  }
  if (trimmed.toLowerCase().startsWith('https://')) {
    const withoutProto = trimmed.slice(8);
    if (emailRegex.test(withoutProto)) {
      return `mailto:${withoutProto.toLowerCase()}`;
    }
  }

  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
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

  async function processCreativeUpload(
    campaign: DirectAdCampaign,
    body: any,
    files: Record<string, Express.Multer.File[]>
  ): Promise<{ status: number; payload: any }> {
    if (campaign.paymentStatus !== 'approved' && campaign.paymentStatus !== 'manual') {
      return {
        status: 402,
        payload: {
          success: false,
          message: 'El pago de esta campaña aún no fue confirmado por Mercado Pago.',
        },
      };
    }

    const { adTitle, adDescription, adCtaLabel, adTargetUrl } = body || {};
    if (!adTitle || String(adTitle).trim().length < 3 || String(adTitle).trim().length > 80) {
      return {
        status: 400,
        payload: { success: false, message: 'El título debe tener entre 3 y 80 caracteres.' },
      };
    }
    if (!adDescription || String(adDescription).trim().length < 10 || String(adDescription).trim().length > 160) {
      return {
        status: 400,
        payload: { success: false, message: 'La descripción debe tener entre 10 y 160 caracteres.' },
      };
    }
    const normalizedTargetUrl = adTargetUrl ? normalizeAdTargetUrl(String(adTargetUrl)) : null;
    if (!normalizedTargetUrl) {
      return {
        status: 400,
        payload: {
          success: false,
          message: 'El enlace de destino debe comenzar con https:// o ser un email válido (mailto:).',
        },
      };
    }

    const desktopFile = files.imageDesktop?.[0];
    const mobileFile = files.imageMobile?.[0];

    let desktopUrl = campaign.adImageDesktopUrl;
    let mobileUrl = campaign.adImageMobileUrl;

    if (campaign.placementTier === 'banner_premium') {
      if (!desktopFile && !desktopUrl) {
        return {
          status: 400,
          payload: {
            success: false,
            message: `Debes subir la imagen Desktop (${AD_IMAGE_SPECS.banner_desktop.label}).`,
          },
        };
      }
      if (!mobileFile && !mobileUrl) {
        return {
          status: 400,
          payload: {
            success: false,
            message: `Debes subir la imagen Mobile (${AD_IMAGE_SPECS.banner_mobile.label}).`,
          },
        };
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
        return {
          status: 400,
          payload: {
            success: false,
            message: `Debes subir la imagen de campaña (${AD_IMAGE_SPECS.feed_native.label}).`,
          },
        };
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
      adTargetUrl: normalizedTargetUrl,
      adImageDesktopUrl: desktopUrl,
      adImageMobileUrl: mobileUrl,
    });

    return {
      status: 200,
      payload: {
        success: true,
        message: 'Anuncio guardado y enviado a revisión manual del administrador.',
        data: updated,
      },
    };
  }

  async function notifyAdvertiserPaid(campaignId: string) {
    const campaign = await repo.findById(campaignId);
    if (!campaign) return;
    const baseUrl =
      ENV.FRONTEND_URL && !ENV.FRONTEND_URL.includes('localhost')
        ? ENV.FRONTEND_URL
        : 'https://jugadorlibre.com';
    const panelUrl = `${baseUrl}/publicitar?tab=panel&campaign_id=${encodeURIComponent(campaign.id)}`;
    const tierName =
      campaign.placementTier === 'banner_premium'
        ? 'Pack A: Banner Principal + Pie'
        : `Pack B: ${AD_SECTION_META[campaign.targetSection]?.label || 'Listados cada 6'}`;

    logger.info('[DirectAds] Campaña pagada habilitada para carga de creatividad', {
      campaignId: campaign.id,
      accessCode: campaign.accessCode,
      email: campaign.advertiserEmail,
    });

    if ('sendCustomEmail' in emailService && typeof (emailService as any).sendCustomEmail === 'function') {
      await (emailService as any).sendCustomEmail({
        to: campaign.advertiserEmail,
        subject: `✅ Tu espacio publicitario en Jugador Libre está listo (${campaign.accessCode})`,
        title: `¡Pago confirmado, ${campaign.advertiserName}!`,
        bodyHtml: `
          <p>Tu compra de <strong>${tierName}</strong> por <strong>${campaign.durationDays} días</strong> fue acreditada.</p>
          <p>Ingresá a tu panel con tu cuenta para subir tu banner con vista previa en vivo y consultar tus estadísticas:</p>
          <p style="font-size:16px;font-weight:800;color:#059669;margin:12px 0;">Referencia: ${campaign.accessCode}</p>
          <p>Tus ${campaign.durationDays} días comenzarán a correr recién cuando el equipo apruebe tu anuncio.</p>
        `,
        ctaLabel: 'Ir a Mi Panel Publicitario',
        ctaUrl: panelUrl,
      });
    }
  }

  // 1. Planes públicos, cupos por sección y métricas reales de audiencia
  router.get('/plans', async (_req: Request, res: Response) => {
    try {
      const [premiumSlots, feedAll, feedEmpleos, feedJugadores, feedProf, feedArt, stats, ga4Stats] =
        await Promise.all([
          repo.countOccupiedSlots('banner_premium', 'all'),
          repo.countOccupiedSlots('feed_native', 'all'),
          repo.countOccupiedSlots('feed_native', 'empleos'),
          repo.countOccupiedSlots('feed_native', 'jugadores'),
          repo.countOccupiedSlots('feed_native', 'profesionales'),
          repo.countOccupiedSlots('feed_native', 'articulos'),
          repo.getAudienceStats(),
          getGa4TrafficStats(),
        ]);

      const buildSectionSlot = (s: { occupied: number; nextAvailableAt: string | null }) => ({
        maxSlots: ENV.AD_MAX_ACTIVE_FEED,
        occupiedSlots: s.occupied,
        availableSlots: Math.max(0, ENV.AD_MAX_ACTIVE_FEED - s.occupied),
        nextAvailableAt: s.nextAvailableAt,
      });

      return res.json({
        success: true,
        data: {
          isCheckoutEnabled: Boolean(ENV.MERCADOPAGO_ACCESS_TOKEN),
          plans: AD_PLANS,
          imageSpecs: AD_IMAGE_SPECS,
          sections: AD_SECTION_META,
          placements: {
            banner_premium: {
              id: 'banner_premium',
              title: 'Pack A — Banner Principal (Arriba) + Pie (Abajo)',
              description:
                'Doble impacto simultáneo en la cabecera y el pie de todas las secciones públicas habilitadas.',
              maxSlots: ENV.AD_MAX_ACTIVE_PREMIUM,
              occupiedSlots: premiumSlots.occupied,
              availableSlots: Math.max(0, ENV.AD_MAX_ACTIVE_PREMIUM - premiumSlots.occupied),
              nextAvailableAt: premiumSlots.nextAvailableAt,
            },
            feed_native: {
              id: 'feed_native',
              title: 'Pack B — Tarjetas Nativas cada 6 resultados',
              description:
                'Integrado en el recorrido natural de lectura cada 6 fichas o convocatorias. Elegí 1 sección específica o las 4 juntas.',
              maxSlots: ENV.AD_MAX_ACTIVE_FEED,
              occupiedSlots: feedAll.occupied,
              availableSlots: Math.max(0, ENV.AD_MAX_ACTIVE_FEED - feedAll.occupied),
              nextAvailableAt: feedAll.nextAvailableAt,
              bySection: {
                all: buildSectionSlot(feedAll),
                empleos: buildSectionSlot(feedEmpleos),
                jugadores: buildSectionSlot(feedJugadores),
                profesionales: buildSectionSlot(feedProf),
                articulos: buildSectionSlot(feedArt),
              },
            },
          },
          audienceStats: stats,
          ga4Stats,
        },
      });
    } catch (err: any) {
      return res
        .status(500)
        .json({ success: false, message: 'Error cargando planes publicitarios', error: err.message });
    }
  });

  // 2. Iniciar compra única con Mercado Pago (Requiere cuenta registrada)
  router.post('/checkout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.user!;
      const { advertiserName, placementTier, targetSection: rawSection, planId } = req.body || {};

      const cleanName = String(advertiserName || '').trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ success: false, message: 'Ingresá el nombre de tu marca o negocio.' });
      }
      if (placementTier !== 'banner_premium' && placementTier !== 'feed_native') {
        return res.status(400).json({ success: false, message: 'Tipo de espacio publicitario inválido.' });
      }

      const targetSection: AdTargetSection =
        placementTier === 'banner_premium' ? 'all' : normalizeSection(rawSection);
      const planMeta = getAdPlanMeta(placementTier, planId as AdPlanDurationId, targetSection);
      if (!planMeta) {
        return res.status(400).json({ success: false, message: 'Duración de plan inválida (30d, 90d, 180d o 365d).' });
      }

      if (!ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(503).json({
          success: false,
          message: 'El checkout de Mercado Pago aún no está configurado en el servidor.',
        });
      }

      const campaign = await repo.createCampaign({
        userId: authUser.id,
        advertiserEmail: authUser.email,
        advertiserName: cleanName.slice(0, 120),
        placementTier,
        targetSection,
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
          : `Publicidad Jugador Libre — ${AD_SECTION_META[targetSection].label}`;

      const returnQuery = `tab=panel&campaign_id=${encodeURIComponent(campaign.id)}&code=${encodeURIComponent(campaign.accessCode)}`;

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
              id: `ad-${placementTier}-${targetSection}-${planId}`,
              title: `${tierTitle} (${planMeta.label})`,
              description: `Campaña ${campaign.accessCode} — Pago único por ${planMeta.durationDays} días`,
              quantity: 1,
              unit_price: planMeta.amountArs,
              currency_id: 'ARS',
            },
          ],
          back_urls: {
            success: `${frontendBase}/publicitar?mp_status=approved&${returnQuery}`,
            pending: `${frontendBase}/publicitar?mp_status=pending&${returnQuery}`,
            failure: `${frontendBase}/publicitar?mp_status=failure&${returnQuery}`,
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

  // 3. Webhook oficial de Mercado Pago
  router.post('/webhook', async (req: Request, res: Response) => {
    try {
      const paymentId =
        req.body?.data?.id ||
        (req.query['data.id'] as string | undefined) ||
        (req.query.id as string | undefined);
      const topic = req.body?.type || (req.query.topic as string | undefined);

      if (!paymentId || (topic && topic !== 'payment') || !ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(200).json({ received: true });
      }

      const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
      const payment = await new Payment(client).get({ id: String(paymentId) });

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

  // 4. Panel autenticado del anunciante: mis campañas + verificación MP + resumen de métricas
  router.get('/my-campaigns', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.user!;
      const paymentId = String(req.query.payment_id || req.query.collection_id || '').trim();
      const verifyCampaignId = String(req.query.campaign_id || '').trim();

      if (paymentId && verifyCampaignId && ENV.MERCADOPAGO_ACCESS_TOKEN) {
        const target = await repo.findById(verifyCampaignId);
        if (
          target &&
          (target.userId === authUser.id || target.advertiserEmail.toLowerCase() === authUser.email.toLowerCase()) &&
          target.paymentStatus !== 'approved' &&
          target.paymentStatus !== 'manual'
        ) {
          try {
            const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
            const payment = await new Payment(client).get({ id: paymentId });
            if (
              payment.status === 'approved' &&
              String(payment.external_reference) === target.id &&
              Number(payment.transaction_amount || 0) >= target.amountArs
            ) {
              await repo.markPaymentApproved(target.id, paymentId);
              await notifyAdvertiserPaid(target.id);
            }
          } catch {
            // Ignorar si MP aún procesa el ID
          }
        }
      }

      const campaigns = await repo.listByUser(authUser.id, authUser.email);
      const totalImpressions = campaigns.reduce((s, c) => s + c.impressionsCount, 0);
      const totalClicks = campaigns.reduce((s, c) => s + c.clicksCount, 0);
      const ctr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
      const activeCount = campaigns.filter((c) => c.status === 'active').length;

      return res.json({
        success: true,
        data: {
          campaigns,
          summary: {
            totalImpressions,
            totalClicks,
            ctr,
            activeCount,
            totalCampaigns: campaigns.length,
          },
          imageSpecs: AD_IMAGE_SPECS,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error cargando tus campañas', error: err.message });
    }
  });

  // 5. Subir creatividad autenticada desde Mi Panel
  router.post(
    '/my-campaigns/:id/creative',
    requireAuth,
    uploadAdImages.fields([
      { name: 'imageDesktop', maxCount: 1 },
      { name: 'imageMobile', maxCount: 1 },
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.user!;
        const campaign = await repo.findById(req.params.id);
        if (!campaign) {
          return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
        }
        const isOwner =
          campaign.userId === authUser.id ||
          campaign.advertiserEmail.toLowerCase() === authUser.email.toLowerCase() ||
          authUser.role === 'admin';
        if (!isOwner) {
          return res.status(403).json({ success: false, message: 'No tenés permiso para editar esta campaña.' });
        }

        const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
        const result = await processCreativeUpload(campaign, req.body, files);
        return res.status(result.status).json(result.payload);
      } catch (err: any) {
        const status = err?.statusCode || 500;
        return res.status(status).json({
          success: false,
          message: err?.message || 'Error guardando la creatividad del anuncio.',
        });
      }
    }
  );

  // Compatibilidad con código directo (/portal)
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

  router.get('/portal', async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '').trim();
      const email = String(req.query.email || '').trim();
      if (!code || !email) {
        return res.status(400).json({ success: false, message: 'Ingresá tu código de campaña y email.' });
      }
      const campaign = await repo.findByAccessCode(code, email);
      if (!campaign) {
        return res.status(404).json({ success: false, message: 'No encontramos esa campaña.' });
      }
      return res.json({ success: true, data: { campaign, imageSpecs: AD_IMAGE_SPECS } });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Error cargando tu panel', error: err.message });
    }
  });

  router.post(
    '/portal/creative',
    uploadAdImages.fields([
      { name: 'imageDesktop', maxCount: 1 },
      { name: 'imageMobile', maxCount: 1 },
    ]),
    async (req: Request, res: Response) => {
      try {
        const { code, email } = req.body || {};
        if (!code || !email) {
          return res.status(400).json({ success: false, message: 'Faltan código de campaña y email.' });
        }
        const campaign = await repo.findByAccessCode(String(code), String(email));
        if (!campaign) {
          return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
        }
        const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
        const result = await processCreativeUpload(campaign, req.body, files);
        return res.status(result.status).json(result.payload);
      } catch (err: any) {
        const status = err?.statusCode || 500;
        return res.status(status).json({
          success: false,
          message: err?.message || 'Error guardando la creatividad del anuncio.',
        });
      }
    }
  );

  // 7. Servir anuncios activos públicos filtrados por sección (para AdSlot)
  router.get('/serve', async (req: Request, res: Response) => {
    try {
      const section = req.query.section ? normalizeSection(req.query.section) : undefined;
      const active = await repo.getActiveCampaigns(section);
      const mapPublic = (c: DirectAdCampaign) => ({
        id: c.id,
        advertiserName: c.advertiserName,
        placementTier: c.placementTier,
        targetSection: c.targetSection,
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
    } catch {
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

  // 9. Endpoints de Administración (/admin/publicidad)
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
    } catch {
      return res.status(500).json({ success: false, message: 'Error listando campañas' });
    }
  });

  router.get('/admin/:id', requireAuth, requireRole('admin'), async (req: Request, res: Response) => {
    try {
      const campaign = await repo.findByIdForAdmin(req.params.id);
      if (!campaign) {
        return res.status(404).json({ success: false, message: 'Campaña no encontrada.' });
      }
      return res.json({ success: true, data: campaign });
    } catch {
      return res.status(500).json({ success: false, message: 'Error obteniendo campaña' });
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
    } catch {
      return res.status(500).json({ success: false, message: 'Error moderando campaña' });
    }
  });

  router.post('/admin/manual', requireAuth, requireRole('admin'), async (req: Request, res: Response) => {
    try {
      const { advertiserEmail, advertiserName, placementTier, targetSection: rawSec, planId } = req.body || {};
      const targetSection: AdTargetSection =
        placementTier === 'banner_premium' ? 'all' : normalizeSection(rawSec);
      const planMeta = getAdPlanMeta(placementTier, planId as AdPlanDurationId, targetSection);
      if (!advertiserEmail || !advertiserName || !planMeta) {
        return res.status(400).json({ success: false, message: 'Datos incompletos para alta manual.' });
      }
      const campaign = await repo.createCampaign({
        advertiserEmail: String(advertiserEmail),
        advertiserName: String(advertiserName),
        placementTier,
        targetSection,
        planId,
        durationDays: planMeta.durationDays,
        amountArs: planMeta.amountArs,
        paymentStatus: 'manual',
        status: 'awaiting_creative',
      });
      return res.status(201).json({ success: true, data: campaign });
    } catch {
      return res.status(500).json({ success: false, message: 'Error creando campaña manual' });
    }
  });

  return router;
}

export const adRouter = createAdRouter();
