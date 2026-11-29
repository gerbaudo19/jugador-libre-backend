import { Request, Response } from 'express';
import { ApplicationService } from '../services/application.service';
import { defaultApplicationRepository } from '../repositories/application.repository';
import { defaultPlayerRepository } from '../repositories/player.repository';
import { defaultJobRepository } from '../repositories/job.repository';
import { defaultScoutRepository } from '../repositories/scout.repository';

export class ApplicationController {
  private service: ApplicationService;

  constructor(service?: ApplicationService) {
    if (service) {
      this.service = service;
    } else {
      this.service = new ApplicationService(
        defaultApplicationRepository,
        defaultPlayerRepository,
        defaultJobRepository,
        defaultScoutRepository
      );
    }
  }

  // POST /api/applications (1-Click Apply)
  apply = async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id || (req as any).user?.userId;
      const { jobOfferId, coverMessage } = req.body;

      if (!jobOfferId) {
        return res.status(400).json({
          success: false,
          message: 'El ID de la convocatoria es requerido',
        });
      }

      const application = await this.service.applyToJob(userId, {
        jobOfferId,
        coverMessage,
      });

      return res.status(201).json({
        success: true,
        message: 'Postulación enviada exitosamente',
        data: application,
      });
    } catch (err: any) {
      const isClientError =
        err.message.includes('Debes completar') ||
        err.message.includes('Ya te has postulado') ||
        err.message.includes('no está activa') ||
        err.message.includes('300 caracteres') ||
        err.message.includes('no existe') ||
        err.message.includes('exclusiva para');

      const status = isClientError ? 400 : 500;
      return res.status(status).json({
        success: false,
        message: err.message || 'Error al procesar la postulación',
      });
    }
  };

  // GET /api/applications/check/:jobOfferId
  checkStatus = async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id || (req as any).user?.userId;
      const { jobOfferId } = req.params;

      const result = await this.service.getApplicationStatusForJob(userId, jobOfferId);
      return res.json({
        success: true,
        data: result,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al consultar estado de postulación',
      });
    }
  };

  // GET /api/applications/my (Mis Solicitudes)
  getMyApplications = async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id || (req as any).user?.userId;
      const items = await this.service.getPlayerApplications(userId);

      return res.json({
        success: true,
        data: items,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al obtener solicitudes',
      });
    }
  };

  // GET /api/jobs/:jobOfferId/candidates (Panel de Gestión ATS)
  getCandidates = async (req: Request, res: Response) => {
    try {
      const scoutUserId = (req as any).user?.id || (req as any).user?.userId;
      const { jobOfferId } = req.params;
      const { preferredFoot, minHeight, status } = req.query;

      const filters: any = {};
      if (preferredFoot) filters.preferredFoot = String(preferredFoot);
      if (minHeight) filters.minHeight = parseInt(String(minHeight), 10);
      if (status) filters.status = String(status);

      const candidates = await this.service.getJobCandidates(scoutUserId, jobOfferId, filters);

      return res.json({
        success: true,
        data: candidates,
      });
    } catch (err: any) {
      const isForbidden = err.message.includes('No tienes permisos');
      return res.status(isForbidden ? 403 : 400).json({
        success: false,
        message: err.message || 'Error al obtener candidatos',
      });
    }
  };

  // PATCH /api/applications/:id/status (Cambiar estado del embudo)
  updateStatus = async (req: Request, res: Response) => {
    try {
      const scoutUserId = (req as any).user?.id || (req as any).user?.userId;
      const { id } = req.params;
      const { status } = req.body;

      if (!status) {
        return res.status(400).json({
          success: false,
          message: 'El estado es requerido',
        });
      }

      const updated = await this.service.updateCandidateStatus(scoutUserId, id, status);

      return res.json({
        success: true,
        message: 'Estado del candidato actualizado correctamente',
        data: updated,
      });
    } catch (err: any) {
      const isForbidden = err.message.includes('No tienes permisos');
      return res.status(isForbidden ? 403 : 400).json({
        success: false,
        message: err.message || 'Error al actualizar estado del candidato',
      });
    }
  };

  // POST /api/applications/invite (DT-11: Invitación directa Club -> Jugador)
  invitePlayer = async (req: Request, res: Response) => {
    try {
      const scoutUserId = (req as any).user?.id || (req as any).user?.userId;
      const { playerId, jobOfferId, message } = req.body;

      if (!playerId || !jobOfferId) {
        return res.status(400).json({
          success: false,
          message: 'playerId y jobOfferId son obligatorios para enviar la invitación',
        });
      }

      const invitation = await this.service.invitePlayerToJob(scoutUserId, {
        playerId,
        jobOfferId,
        message,
      });

      return res.status(201).json({
        success: true,
        message: 'Invitación directa enviada al futbolista exitosamente',
        data: invitation,
      });
    } catch (err: any) {
      const isForbidden = err.message.includes('No tienes permisos');
      return res.status(isForbidden ? 403 : 400).json({
        success: false,
        message: err.message || 'Error al enviar invitación al jugador',
      });
    }
  };
}
