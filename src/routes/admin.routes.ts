import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AdminController } from '../controllers/admin.controller';
import { requireAuth, requireRole, optionalAuth } from '../middlewares/auth.middleware';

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

  return router;
}

export const adminRouter = createAdminRouter();
