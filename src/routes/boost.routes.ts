import { Router, Request, Response } from 'express';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { ENV } from '../config/env';
import {
  AuthenticatedRequest,
  optionalAuth,
  requireAuth,
  requireRole,
} from '../middlewares/auth.middleware';
import { BoostRepository } from '../repositories/boost.repository';
import { IPlayerRepository, defaultPlayerRepository } from '../repositories/player.repository';
import { IJobRepository, defaultJobRepository } from '../repositories/job.repository';
import { IScoutRepository, defaultScoutRepository } from '../repositories/scout.repository';
import { IUserRepository, defaultUserRepository } from '../repositories/user.repository';
import {
  INotificationRepository,
  defaultNotificationRepository,
} from '../repositories/notification.repository';
import { EmailService, IEmailService } from '../services/email.service';
import {
  BOOST_DIRECTORY_META,
  BOOST_MAX_SLOTS_PER_DIRECTORY,
  BOOST_PLANS,
  BoostDirectoryType,
  BoostPlanId,
  FeaturedBoostOrder,
  getBoostPlanMeta,
  resolvePlayerBoostDirectory,
} from '../types/boost';
import { logger } from '../utils/logger';

export function createBoostRouter(deps?: {
  repo?: BoostRepository;
  playerRepo?: IPlayerRepository;
  jobRepo?: IJobRepository;
  scoutRepo?: IScoutRepository;
  userRepo?: IUserRepository;
  notificationRepo?: INotificationRepository;
  emailService?: IEmailService;
}): Router {
  const router = Router();
  const playerRepo = deps?.playerRepo || defaultPlayerRepository;
  const jobRepo = deps?.jobRepo || defaultJobRepository;
  const scoutRepo = deps?.scoutRepo || defaultScoutRepository;
  const userRepo = deps?.userRepo || defaultUserRepository;
  const notificationRepo = deps?.notificationRepo || defaultNotificationRepository;
  const emailService = deps?.emailService || new EmailService();
  const repo =
    deps?.repo ||
    new BoostRepository({
      playerRepo,
      jobRepo,
    });

  async function notifyBoostActivated(order: FeaturedBoostOrder) {
    const dirMeta = BOOST_DIRECTORY_META[order.directoryType];
    const baseUrl =
      ENV.FRONTEND_URL && !ENV.FRONTEND_URL.includes('localhost')
        ? ENV.FRONTEND_URL
        : 'https://jugadorlibre.com';
    const targetUrl = `${baseUrl}${dirMeta.path}`;
    const expiresLabel = order.expiresAt
      ? new Date(order.expiresAt).toLocaleDateString('es-AR')
      : `${order.durationDays} días`;

    await notificationRepo
      .create({
        userId: order.userId,
        type: 'system_alert',
        title: '★ Posicionamiento en 1.ª página activado',
        message: `"${order.targetLabel}" ya figura en las primeras 15 plazas de ${dirMeta.shortLabel} hasta el ${expiresLabel}.`,
        link: dirMeta.path,
      })
      .catch(() => {});

    if (
      'sendCustomEmail' in emailService &&
      typeof (emailService as any).sendCustomEmail === 'function'
    ) {
      await (emailService as any)
        .sendCustomEmail({
          to: order.buyerEmail,
          subject: `★ Tu posicionamiento en 1.ª página está activo (${order.accessCode})`,
          title: `¡Ya estás en las primeras filas de ${dirMeta.shortLabel}!`,
          bodyHtml: `
            <p>Tu contratación por <strong>${order.durationDays} días</strong> para <strong>${order.targetLabel}</strong> quedó activa.</p>
            <p>Tu publicación ya aparece destacada en las primeras 15 plazas de <strong>${dirMeta.label}</strong> hasta el <strong>${expiresLabel}</strong>.</p>
            <p style="font-size:15px;font-weight:800;color:#059669;margin:12px 0;">Código de orden: ${order.accessCode}</p>
          `,
          ctaLabel: `Ver en ${dirMeta.shortLabel}`,
          ctaUrl: targetUrl,
        })
        .catch(() => {});
    }
  }

  // 1. Planes, cupos de las 4 secciones (15 plazas c/u) y contexto del usuario autenticado
  router.get('/plans', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const directories = await repo.getAllDirectoriesAvailability();
      let myContext: any = null;
      let myOrders: FeaturedBoostOrder[] = [];

      if (req.user) {
        myOrders = await repo.listByUser(req.user.id);

        if (req.user.role === 'scout' || req.user.role === 'curator') {
          const scout = await scoutRepo.getProfileByUserId(req.user.id);
          const scoutJobsRaw = scout ? await jobRepo.findByScoutId(scout.id, 'active') : [];
          const nowMs = Date.now();
          const scoutJobs = scoutJobsRaw.map((j) => {
            const isFeat = Boolean(
              j.featured_until && new Date(j.featured_until).getTime() > nowMs
            );
            return {
              id: j.id,
              title: j.title,
              positionSought: j.position_sought,
              locationCity: j.location_city,
              locationCountry: j.location_country,
              isFeatured: isFeat,
              featuredUntil:
                isFeat && j.featured_until ? new Date(j.featured_until).toISOString() : null,
            };
          });

          myContext = {
            mode: 'job',
            directoryType: 'empleos' as BoostDirectoryType,
            hasScoutProfile: Boolean(scout),
            organizationName: scout?.organization_name || null,
            hasEligibleTarget: scoutJobs.length > 0,
            scoutJobs,
          };
        } else {
          const profile = await playerRepo.getProfileByUserId(req.user.id);
          if (profile) {
            const dirType = resolvePlayerBoostDirectory(profile);
            const nowMs = Date.now();
            const isFeat = Boolean(
              profile.featured_until && new Date(profile.featured_until).getTime() > nowMs
            );
            const isComplete = Boolean(
              profile.first_name &&
                profile.primary_position &&
                profile.is_active_search &&
                (profile.consent_directory_visibility ?? true)
            );

            myContext = {
              mode: 'player',
              directoryType: dirType,
              hasEligibleTarget: isComplete,
              profile: {
                id: profile.id,
                userId: profile.user_id,
                fullName: `${profile.first_name || ''} ${profile.last_name || ''}`.trim(),
                primaryPosition: profile.primary_position,
                city: profile.current_city,
                country: profile.current_country,
                avatarUrl: profile.avatar_url || null,
                isActiveSearch: profile.is_active_search,
                isFeatured: isFeat,
                featuredUntil:
                  isFeat && profile.featured_until
                    ? new Date(profile.featured_until).toISOString()
                    : null,
              },
            };
          } else {
            myContext = {
              mode: 'player',
              directoryType:
                req.user.role === 'staff'
                  ? ('profesionales' as BoostDirectoryType)
                  : ('jugadores' as BoostDirectoryType),
              hasEligibleTarget: false,
              profile: null,
            };
          }
        }
      }

      return res.json({
        success: true,
        data: {
          isCheckoutEnabled: Boolean(ENV.MERCADOPAGO_ACCESS_TOKEN),
          maxSlotsPerDirectory: BOOST_MAX_SLOTS_PER_DIRECTORY,
          plans: BOOST_PLANS,
          directoryMeta: BOOST_DIRECTORY_META,
          directories,
          myContext,
          myOrders,
        },
      });
    } catch (err: any) {
      logger.error('[Boosts] Error cargando planes y cupos', { error: err?.message });
      return res.status(500).json({
        success: false,
        message: 'No se pudieron cargar los cupos de posicionamiento.',
      });
    }
  });

  // 2. Crear orden y preferencia de Mercado Pago para posicionarse en el Top 15
  router.post('/checkout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.user!;
      const { planId, jobId } = req.body || {};
      const planMeta = getBoostPlanMeta(String(planId || '30d'));
      if (!planMeta) {
        return res.status(400).json({
          success: false,
          message: 'Plan de posicionamiento inválido. Elegí 14d o 30d.',
        });
      }

      const dbUser = await userRepo.findById(authUser.id);
      const buyerEmail = dbUser?.email || authUser.email;

      let targetType: 'player' | 'job' = 'player';
      let directoryType: BoostDirectoryType = 'jugadores';
      let resolvedPlayerId: string | null = null;
      let resolvedJobId: string | null = null;
      let targetLabel = '';
      let buyerName = '';
      let alreadyFeatured = false;
      const nowMs = Date.now();

      if (authUser.role === 'scout' || authUser.role === 'curator' || jobId) {
        targetType = 'job';
        directoryType = 'empleos';
        if (!jobId) {
          return res.status(400).json({
            success: false,
            message: 'Seleccioná qué convocatoria activa querés posicionar en primera página.',
          });
        }
        const job = await jobRepo.findById(String(jobId));
        if (!job || job.status !== 'active') {
          return res.status(400).json({
            success: false,
            message: 'La convocatoria seleccionada no existe o no se encuentra activa.',
          });
        }

        if (authUser.role !== 'admin') {
          const scout = await scoutRepo.getProfileByUserId(authUser.id);
          if (!scout || scout.id !== job.scout_id) {
            return res.status(403).json({
              success: false,
              message: 'Solo podés destacar convocatorias publicadas desde tu cuenta institucional.',
            });
          }
          buyerName = scout.organization_name;
        } else {
          buyerName = 'Administrador Jugador Libre';
        }

        resolvedJobId = job.id;
        targetLabel = job.title || `${job.position_sought} (${job.location_city})`;
        alreadyFeatured = Boolean(
          job.featured_until && new Date(job.featured_until).getTime() > nowMs
        );
      } else {
        const profile = await playerRepo.getProfileByUserId(authUser.id);
        if (!profile || !profile.first_name || !profile.primary_position) {
          return res.status(400).json({
            success: false,
            message:
              'Primero completá tu ficha técnica para poder posicionar tu perfil en primera página.',
          });
        }
        if (!profile.is_active_search || (profile.consent_directory_visibility ?? true) === false) {
          return res.status(400).json({
            success: false,
            message:
              'Tu perfil debe estar visible y en búsqueda activa para aparecer en el directorio.',
          });
        }

        targetType = 'player';
        directoryType = resolvePlayerBoostDirectory(profile);
        resolvedPlayerId = profile.id;
        buyerName = `${profile.first_name} ${profile.last_name}`.trim();
        targetLabel = `${buyerName} (${profile.primary_position})`;
        alreadyFeatured = Boolean(
          profile.featured_until && new Date(profile.featured_until).getTime() > nowMs
        );
      }

      // Validar cupo estricto de 15 plazas en primera página (si ya ocupa una plaza, puede renovar)
      const slots = await repo.getSlotAvailability(directoryType);
      if (slots.availableSlots <= 0 && !alreadyFeatured) {
        return res.status(409).json({
          success: false,
          message: `Las ${BOOST_MAX_SLOTS_PER_DIRECTORY} plazas destacadas de ${BOOST_DIRECTORY_META[directoryType].shortLabel} están ocupadas en este momento.`,
          data: { nextAvailableAt: slots.nextAvailableAt },
        });
      }

      if (!ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(503).json({
          success: false,
          message: 'El checkout de Mercado Pago aún no está configurado en el servidor.',
        });
      }

      const order = await repo.createOrder({
        userId: authUser.id,
        targetType,
        playerId: resolvedPlayerId,
        jobId: resolvedJobId,
        directoryType,
        targetLabel,
        buyerEmail,
        buyerName,
        planId: planMeta.planId,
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
      const dirMeta = BOOST_DIRECTORY_META[directoryType];
      const returnQuery = `boost_id=${encodeURIComponent(order.id)}&code=${encodeURIComponent(
        order.accessCode
      )}`;

      const prefResult = await preference.create({
        body: {
          external_reference: order.id,
          notification_url: `${backendBase}/api/boosts/webhook`,
          payer: {
            email: order.buyerEmail,
            name: order.buyerName || 'Usuario Jugador Libre',
          },
          items: [
            {
              id: `boost-${directoryType}-${planMeta.planId}`,
              title: `Destacado 1.ª Página (${dirMeta.shortLabel}) — ${planMeta.label}`,
              description: `${order.targetLabel} (${order.accessCode})`,
              quantity: 1,
              unit_price: order.amountArs,
              currency_id: 'ARS',
            },
          ],
          back_urls: {
            success: `${frontendBase}/destacar?mp_status=approved&${returnQuery}`,
            pending: `${frontendBase}/destacar?mp_status=pending&${returnQuery}`,
            failure: `${frontendBase}/destacar?mp_status=failure&${returnQuery}`,
          },
          auto_return: 'approved',
        },
      });

      if (prefResult.id) {
        await repo.attachPreferenceId(order.id, prefResult.id);
      }

      return res.status(201).json({
        success: true,
        data: {
          orderId: order.id,
          accessCode: order.accessCode,
          amountArs: order.amountArs,
          directoryType,
          init_point: prefResult.init_point,
          sandbox_init_point: prefResult.sandbox_init_point,
        },
      });
    } catch (err: any) {
      logger.error('[Boosts] Error creando checkout Mercado Pago', { error: err?.message });
      return res.status(500).json({
        success: false,
        message: 'No se pudo generar el pago en Mercado Pago.',
      });
    }
  });

  // 3. Webhook oficial de Mercado Pago para activación automática 24/7
  router.post('/webhook', async (req: Request, res: Response) => {
    try {
      const paymentId =
        req.body?.data?.id ||
        req.query?.['data.id'] ||
        (req.body?.type === 'payment' ? req.body?.id : undefined) ||
        req.query?.id;
      const topic = req.body?.type || req.query?.topic || req.query?.type;

      if (!paymentId || (topic && topic !== 'payment') || !ENV.MERCADOPAGO_ACCESS_TOKEN) {
        return res.status(200).json({ received: true });
      }

      const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
      const payment = await new Payment(client).get({ id: String(paymentId) });

      if (payment.status === 'approved' && payment.external_reference) {
        const existing = await repo.findById(String(payment.external_reference));
        if (existing && Number(payment.transaction_amount || 0) >= existing.amountArs) {
          const wasPending =
            existing.paymentStatus !== 'approved' && existing.paymentStatus !== 'manual';
          const activated = await repo.activateBoostOrder(
            existing.id,
            'approved',
            String(paymentId)
          );
          if (wasPending && activated) {
            await notifyBoostActivated(activated);
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err: any) {
      logger.warn('[Boosts] Error procesando webhook MP', { error: err?.message });
      return res.status(200).json({ received: true });
    }
  });

  // 4. Verificación inmediata al volver del checkout de Mercado Pago
  router.get('/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const boostId = String(req.query.boost_id || '').trim();
      const paymentId = String(req.query.payment_id || req.query.collection_id || '').trim();
      if (!boostId) {
        return res.status(400).json({ success: false, message: 'Falta boost_id.' });
      }

      let order = await repo.findById(boostId);
      if (!order) {
        return res.status(404).json({ success: false, message: 'Orden no encontrada.' });
      }
      if (order.userId !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'No autorizado.' });
      }

      if (
        paymentId &&
        order.paymentStatus !== 'approved' &&
        order.paymentStatus !== 'manual' &&
        ENV.MERCADOPAGO_ACCESS_TOKEN
      ) {
        try {
          const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
          const payment = await new Payment(client).get({ id: paymentId });
          if (
            payment.status === 'approved' &&
            String(payment.external_reference) === order.id &&
            Number(payment.transaction_amount || 0) >= order.amountArs
          ) {
            const activated = await repo.activateBoostOrder(order.id, 'approved', paymentId);
            if (activated) {
              order = activated;
              await notifyBoostActivated(activated);
            }
          }
        } catch (err: any) {
          logger.warn('[Boosts] Fallo verificando pago MP en /verify', { error: err?.message });
        }
      }

      return res.json({ success: true, data: order });
    } catch {
      return res.status(500).json({ success: false, message: 'Error verificando la orden.' });
    }
  });

  // 5. Administración (/admin/publicidad -> pestaña Top 15 Destacados)
  router.get('/admin/list', requireAuth, requireRole('admin'), async (_req: Request, res: Response) => {
    try {
      const [orders, directories] = await Promise.all([
        repo.listAllForAdmin(),
        repo.getAllDirectoriesAvailability(),
      ]);
      const totalRevenueArs = orders
        .filter((o) => o.paymentStatus === 'approved')
        .reduce((sum, o) => sum + o.amountArs, 0);

      return res.json({
        success: true,
        data: {
          orders,
          directories,
          totalRevenueArs,
        },
      });
    } catch {
      return res.status(500).json({
        success: false,
        message: 'Error listando órdenes de posicionamiento destacado.',
      });
    }
  });

  router.post(
    '/admin/manual',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { userEmail, jobId, planId } = req.body || {};
        const planMeta = getBoostPlanMeta(String(planId || '30d'));
        if (!planMeta) {
          return res.status(400).json({ success: false, message: 'Plan inválido.' });
        }

        if (jobId) {
          const job = await jobRepo.findById(String(jobId).trim());
          if (!job || job.status !== 'active') {
            return res.status(404).json({
              success: false,
              message: 'Convocatoria no encontrada o inactiva.',
            });
          }
          const slots = await repo.getSlotAvailability('empleos');
          const alreadyFeat = Boolean(
            job.featured_until && new Date(job.featured_until).getTime() > Date.now()
          );
          if (slots.availableSlots <= 0 && !alreadyFeat) {
            return res.status(409).json({
              success: false,
              message: 'Las 15 plazas destacadas de Convocatorias ya están ocupadas.',
            });
          }

          const scout = await scoutRepo.getProfileById(job.scout_id);
          const ownerUser = scout ? await userRepo.findById(scout.user_id) : null;
          const order = await repo.createOrder({
            userId: ownerUser?.id || req.user!.id,
            targetType: 'job',
            jobId: job.id,
            directoryType: 'empleos',
            targetLabel: job.title || job.position_sought,
            buyerEmail: ownerUser?.email || req.user!.email,
            buyerName: scout?.organization_name || 'Club Verificado',
            planId: planMeta.planId,
            durationDays: planMeta.durationDays,
            amountArs: 0,
            paymentStatus: 'pending',
          });
          const activated = await repo.activateBoostOrder(order.id, 'manual');
          if (activated) await notifyBoostActivated(activated);
          return res.status(201).json({ success: true, data: activated });
        }

        if (!userEmail) {
          return res.status(400).json({
            success: false,
            message: 'Ingresá el email del jugador/staff o el ID de la convocatoria.',
          });
        }

        const targetUser = await userRepo.findByEmail(String(userEmail).trim().toLowerCase());
        if (!targetUser) {
          return res.status(404).json({
            success: false,
            message: 'No existe ningún usuario registrado con ese email.',
          });
        }
        const profile = await playerRepo.getProfileByUserId(targetUser.id);
        if (!profile || !profile.primary_position) {
          return res.status(400).json({
            success: false,
            message: 'Ese usuario todavía no completó su ficha técnica.',
          });
        }

        const directoryType = resolvePlayerBoostDirectory(profile);
        const slots = await repo.getSlotAvailability(directoryType);
        const alreadyFeat = Boolean(
          profile.featured_until && new Date(profile.featured_until).getTime() > Date.now()
        );
        if (slots.availableSlots <= 0 && !alreadyFeat) {
          return res.status(409).json({
            success: false,
            message: `Las 15 plazas destacadas de ${BOOST_DIRECTORY_META[directoryType].shortLabel} están ocupadas.`,
          });
        }

        const buyerName = `${profile.first_name} ${profile.last_name}`.trim();
        const order = await repo.createOrder({
          userId: targetUser.id,
          targetType: 'player',
          playerId: profile.id,
          directoryType,
          targetLabel: `${buyerName} (${profile.primary_position})`,
          buyerEmail: targetUser.email,
          buyerName,
          planId: planMeta.planId,
          durationDays: planMeta.durationDays,
          amountArs: 0,
          paymentStatus: 'pending',
        });
        const activated = await repo.activateBoostOrder(order.id, 'manual');
        if (activated) await notifyBoostActivated(activated);
        return res.status(201).json({ success: true, data: activated });
      } catch (err: any) {
        logger.error('[Boosts] Error en alta manual admin', { error: err?.message });
        return res.status(500).json({
          success: false,
          message: 'Error activando el posicionamiento manual.',
        });
      }
    }
  );

  return router;
}

export const boostRouter = createBoostRouter();
