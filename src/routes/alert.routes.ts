import { Router } from 'express';
import { AlertController } from '../controllers/alert.controller';
import { requireAuth } from '../middlewares/auth.middleware';

export function createAlertRouter(alertController?: AlertController): Router {
  const router = Router();
  const controller = alertController || new AlertController();

  router.post('/', requireAuth, controller.createOrUpdateAlert);
  router.get('/', requireAuth, controller.getMyAlerts);
  router.get('/matches', requireAuth, controller.getMatchingJobs);
  router.delete('/:id', requireAuth, controller.deleteAlert);

  return router;
}

export const alertRouter = createAlertRouter();
