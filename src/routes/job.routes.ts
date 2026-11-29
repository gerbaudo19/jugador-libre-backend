import { Router } from 'express';
import { JobController } from '../controllers/job.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';

export function createJobRouter(jobController?: JobController): Router {
  const router = Router();
  const controller = jobController || new JobController();

  // Rutas públicas
  router.get('/', controller.listActive);
  router.get('/:id', controller.getJobById);

  // Rutas de administración para clubes y scouts
  router.post('/', requireAuth, requireRole('scout', 'admin'), controller.createJob);
  router.get('/my/offers', requireAuth, requireRole('scout', 'admin'), controller.getMyJobs);
  router.patch('/:id/status', requireAuth, requireRole('scout', 'admin'), controller.updateStatus);
  router.put('/:id', requireAuth, requireRole('scout', 'admin'), controller.updateJob);

  return router;
}

export const jobRouter = createJobRouter();
