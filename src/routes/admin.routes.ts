import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import rateLimit from 'express-rate-limit';
import { AdminController } from '../controllers/admin.controller';
import { requireAuth, requireRole, optionalAuth } from '../middlewares/auth.middleware';
import { ENV } from '../config/env';
import { logger } from '../utils/logger';

const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hora
  max: process.env.NODE_ENV === 'test' ? 1000 : 10, // máximo 10 reportes por hora por IP
  message: {
    success: false,
    message: 'Has alcanzado el límite de reportes permitidos. Por favor, intenta más tarde.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

let isHarvesterRunning = false;
let lastHarvesterRunAt: string | null = null;

function isValidCronSecret(provided: unknown): boolean {
  if (typeof provided !== 'string' || !ENV.CRON_SECRET || ENV.CRON_SECRET.length < 16) {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(ENV.CRON_SECRET);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminRouter(controller?: AdminController): Router {
  const router = Router();
  const ctrl = controller || new AdminController();

  // Reportar oferta sospechosa (abierto a usuarios autenticados o visitantes, protegido con rate-limiting)
  router.post('/jobs/:id/report', reportLimiter, optionalAuth, ctrl.reportJobOffer);

  // Panel de Administración y Moderación (exclusivo rol admin)
  router.get('/overview', requireAuth, requireRole('admin'), ctrl.getOverview);
  router.patch('/scouts/:id/verify', requireAuth, requireRole('admin'), ctrl.toggleScoutVerification);
  router.patch('/jobs/:id/status', requireAuth, requireRole('admin'), ctrl.moderateJobStatus);
  router.patch('/reports/:id/resolve', requireAuth, requireRole('admin'), ctrl.resolveReport);

  // Ejecución remota del Harvester Nocturno (protegido por X-Cron-Secret para cron-job.org)
  router.post('/cron/harvest', (req: Request, res: Response) => {
    const headerSecret = req.headers['x-cron-secret'];
    if (!isValidCronSecret(headerSecret)) {
      return res.status(401).json({ success: false, message: 'No autorizado' });
    }

    if (process.env.ENABLE_NIGHTLY_HARVEST !== 'true') {
      return res.status(200).json({
        success: true,
        status: 'paused_manual_curation',
        message: 'Harvester automático pausado: las convocatorias se cargan manualmente.',
      });
    }

    if (isHarvesterRunning) {
      return res.status(200).json({
        success: true,
        status: 'already_running',
        lastRunAt: lastHarvesterRunAt,
      });
    }

    const scriptCandidates = [
      path.join(process.cwd(), 'scripts', 'harvester-convocatorias.js'),
      path.join(process.cwd(), '..', 'scripts', 'harvester-convocatorias.js'),
    ];
    const scriptPath = scriptCandidates.find((p) => fs.existsSync(p));
    if (!scriptPath) {
      return res.status(404).json({ success: false, message: 'Script harvester no encontrado' });
    }

    isHarvesterRunning = true;
    lastHarvesterRunAt = new Date().toISOString();

    const child = spawn(process.execPath, [scriptPath], {
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stdout?.on('data', (chunk) => {
      logger.info(`[Harvester] ${String(chunk).trim()}`);
    });
    child.stderr?.on('data', (chunk) => {
      logger.warn(`[Harvester ERR] ${String(chunk).trim()}`);
    });
    child.on('close', (code) => {
      isHarvesterRunning = false;
      logger.info(`[Harvester] Finalizado con código ${code}`);
    });
    child.on('error', (err) => {
      isHarvesterRunning = false;
      logger.error('[Harvester] Error lanzando proceso', err);
    });

    return res.status(202).json({
      success: true,
      status: 'started',
      startedAt: lastHarvesterRunAt,
    });
  });

  return router;
}

export const adminRouter = createAdminRouter();
