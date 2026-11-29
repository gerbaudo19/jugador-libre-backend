import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import {
  INotificationRepository,
  defaultNotificationRepository,
} from '../repositories/notification.repository';

export class NotificationController {
  private repo: INotificationRepository;

  constructor(repo?: INotificationRepository) {
    this.repo = repo || defaultNotificationRepository;
  }

  listMyNotifications = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const [items, unreadCount] = await Promise.all([
        this.repo.listByUser(req.user.id, 30),
        this.repo.countUnread(req.user.id),
      ]);
      return res.status(200).json({
        success: true,
        data: {
          items,
          unreadCount,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al obtener notificaciones',
      });
    }
  };

  markAsRead = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      const updated = await this.repo.markAsRead(req.user.id, id);
      if (!updated) {
        return res.status(404).json({
          success: false,
          message: 'Notificación no encontrada',
        });
      }
      return res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al actualizar notificación',
      });
    }
  };

  markAllAsRead = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const count = await this.repo.markAllAsRead(req.user.id);
      return res.status(200).json({
        success: true,
        message: 'Todas las notificaciones marcadas como leídas',
        data: { updatedCount: count },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al marcar notificaciones',
      });
    }
  };
}
