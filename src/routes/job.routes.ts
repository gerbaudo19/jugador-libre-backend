import { Router } from 'express';
import multer from 'multer';
import { JobController } from '../controllers/job.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';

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
  router.get('/my/offers', requireAuth, requireRole('scout', 'admin'), controller.getMyJobs);
  router.post('/flyer', requireAuth, requireRole('scout', 'admin'), uploadFlyer.single('flyer'), controller.uploadFlyer);
  router.post('/extract-from-flyer', requireAuth, requireRole('scout', 'admin'), uploadFlyer.single('flyer'), controller.extractFromFlyer);
  router.post('/', requireAuth, requireRole('scout', 'admin'), controller.createJob);
  router.patch('/:id/status', requireAuth, requireRole('scout', 'admin'), controller.updateStatus);
  router.put('/:id', requireAuth, requireRole('scout', 'admin'), controller.updateJob);

  // Rutas públicas
  router.get('/', controller.listActive);
  router.get('/:id', controller.getJobById);

  return router;
}

export const jobRouter = createJobRouter();
