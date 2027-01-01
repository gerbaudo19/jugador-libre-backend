import { Router } from 'express';
import { ApplicationController } from '../controllers/application.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';

export function createApplicationRouter(applicationController?: ApplicationController): Router {
  const router = Router();
  const controller = applicationController || new ApplicationController();

  // Rutas para Jugadores y Staff (US-6.1 y US-6.3)
  router.post('/', requireAuth, requireRole('player', 'staff'), controller.apply);
  router.get('/check/:jobOfferId', requireAuth, requireRole('player', 'staff'), controller.checkStatus);
  router.get('/my', requireAuth, requireRole('player', 'staff'), controller.getMyApplications);

  // Rutas para Clubes / Scouts (US-6.2 ATS y DT-11 Invitación Directa)
  router.post('/invite', requireAuth, requireRole('scout', 'curator', 'admin'), controller.invitePlayer);
  router.get('/job/:jobOfferId/candidates', requireAuth, requireRole('scout', 'curator', 'admin'), controller.getCandidates);
  router.patch('/:id/status', requireAuth, requireRole('scout', 'curator', 'admin'), controller.updateStatus);

  return router;
}

export const applicationRouter = createApplicationRouter();
