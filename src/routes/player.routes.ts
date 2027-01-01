import { Router } from 'express';
import { PlayerController } from '../controllers/player.controller';
import { requireAuth, requireRole, optionalAuth } from '../middlewares/auth.middleware';

export function createPlayerRouter(playerController?: PlayerController): Router {
  const router = Router();
  const controller = playerController || new PlayerController();

  // US-7.1: Directorio público/autenticado de talentos y staff (CA 7.1.1)
  router.get('/directory', optionalAuth, controller.getDirectory);

  // DT-06: Verificación de disponibilidad de enlaces externos de video
  router.get('/videos/verify', optionalAuth, controller.verifyVideoLink);

  // US-7.2: Generar enlace WhatsApp (CA 7.2.1)
  router.get('/profile/:id/whatsapp', requireAuth, requireRole('scout', 'curator', 'admin'), controller.getWhatsAppLink);

  // Rutas públicas (para clubes, agentes o enlaces compartidos con privacidad CA 7.1.2)
  router.get('/profile/:id', optionalAuth, controller.getPublicProfile);

  // Rutas privadas para el jugador/staff autenticado y ajustes de cuenta
  router.get('/me', requireAuth, requireRole('player', 'staff', 'admin'), controller.getMyProfile);
  router.put('/me', requireAuth, requireRole('player', 'staff', 'admin'), controller.saveProfile);
  router.patch('/me/consents', requireAuth, requireRole('player', 'staff', 'admin'), controller.updateMyConsents);
  router.get('/me/export-data', requireAuth, requireRole('player', 'staff', 'scout', 'curator', 'admin'), controller.exportMyData);
  router.delete('/me/account', requireAuth, requireRole('player', 'staff', 'scout', 'curator', 'admin'), controller.deleteMyAccount);

  // Trayectoria deportiva / profesional
  router.post('/me/experiences', requireAuth, requireRole('player', 'staff', 'admin'), controller.addExperience);
  router.put('/me/experiences/:id', requireAuth, requireRole('player', 'staff', 'admin'), controller.updateExperience);
  router.delete('/me/experiences/:id', requireAuth, requireRole('player', 'staff', 'admin'), controller.deleteExperience);

  // Videos de jugadas y enlaces de portafolio
  router.post('/me/videos', requireAuth, requireRole('player', 'staff', 'admin'), controller.addVideoLink);
  router.delete('/me/videos/:id', requireAuth, requireRole('player', 'staff', 'admin'), controller.deleteVideoLink);
  router.patch('/me/videos/:id/featured', requireAuth, requireRole('player', 'staff', 'admin'), controller.setFeaturedVideo);

  return router;
}

export const playerRouter = createPlayerRouter();
