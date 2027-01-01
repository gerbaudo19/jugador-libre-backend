import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { JobController } from '../controllers/job.controller';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middlewares/auth.middleware';

function requireSupportOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const email = (req.user?.email || '').toLowerCase();
  if (
    req.user?.role === 'curator' ||
    req.user?.role === 'admin' ||
    email === 'soportejugadorlibre@gmail.com' ||
    email.endsWith('@jugadorlibre.com')
  ) {
    next();
    return;
  }
  res.status(403).json({
    success: false,
    message: 'Esta herramienta está habilitada únicamente para cuentas de soporte o administración.',
  });
}

const uploadFlyer = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Formato de imagen inválido. Solo se admiten archivos JPEG, PNG y WebP.'));
    }
  },
});

export function createJobRouter(jobController?: JobController): Router {
  const router = Router();
  const controller = jobController || new JobController();

  // Rutas de administración para clubes y scouts (antes de /:id para evitar colisiones)
  router.get('/admin/coverage', requireAuth, requireRole('admin'), controller.getGlobalCoverage);
  router.post('/admin/maintenance', requireAuth, requireRole('admin'), controller.runMaintenance);
  router.post('/admin/harvest', requireAuth, requireRole('admin'), controller.runHarvest);
  router.get('/my/offers', requireAuth, requireRole('scout', 'curator', 'admin'), controller.getMyJobs);
  router.post('/flyer', requireAuth, requireRole('scout', 'curator', 'admin'), uploadFlyer.single('flyer'), controller.uploadFlyer);
  router.post('/extract-from-flyer', requireAuth, requireSupportOrAdmin, uploadFlyer.single('flyer'), controller.extractFromFlyer);
  router.post('/', requireAuth, requireRole('scout', 'curator', 'admin'), controller.createJob);
  router.patch('/:id/status', requireAuth, requireRole('scout', 'curator', 'admin'), controller.updateStatus);
  router.put('/:id', requireAuth, requireRole('scout', 'curator', 'admin'), controller.updateJob);

  // Rutas públicas
  router.get('/', controller.listActive);
  router.get('/:id', controller.getJobById);

  return router;
}

export const jobRouter = createJobRouter();
