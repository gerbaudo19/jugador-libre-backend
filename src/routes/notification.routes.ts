import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller';
import { requireAuth } from '../middlewares/auth.middleware';

export function createNotificationRouter(controller?: NotificationController): Router {
  const router = Router();
  const ctrl = controller || new NotificationController();

  router.get('/', requireAuth, ctrl.listMyNotifications);
  router.patch('/read-all', requireAuth, ctrl.markAllAsRead);
  router.patch('/:id/read', requireAuth, ctrl.markAsRead);

  return router;
}

export const notificationRouter = createNotificationRouter();
