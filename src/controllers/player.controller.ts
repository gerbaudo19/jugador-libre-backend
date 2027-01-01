import { Response } from 'express';
import { ZodError } from 'zod';
import { PlayerService } from '../services/player.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { clearAuthCookie } from '../utils/cookies';

export class PlayerController {
  private playerService: PlayerService;

  constructor(playerService?: PlayerService) {
    this.playerService = playerService || new PlayerService();
  }

  private handleError(res: Response, error: any) {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message);
      return res.status(400).json({
        success: false,
        message: messages[0] || 'Error de validación en la ficha técnica',
        errors: error.errors,
      });
    }

    const statusCode = error.statusCode || 500;
    const message = error.message || 'Error interno del servidor';

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }

  getMyStats = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const stats = await this.playerService.getMyStats(req.user.id);
      return res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getMyProfile = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const profile = await this.playerService.getMyProfile(req.user.id);
      return res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  saveProfile = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const profile = await this.playerService.saveProfile(req.user.id, req.body);
      return res.status(200).json({
        success: true,
        message: 'Ficha técnica guardada exitosamente',
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getPublicProfile = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const profile = await this.playerService.getPublicProfile(id, req.user);
      return res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getDirectory = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        q,
        primaryPosition,
        preferredFoot,
        staffDepartment,
        isStaff,
        gender,
        minAge,
        maxAge,
        minHeight,
        maxHeight,
        minWeight,
        maxWeight,
        nationality,
        country,
        state,
        city,
        hasEuPassport,
        canRelocate,
        hasVideo,
        sortBy,
        limit,
        offset,
      } = req.query;

      const filters: import('../types/player').PlayerDirectoryFilters = {
        q: q ? String(q) : undefined,
        primaryPosition: primaryPosition ? String(primaryPosition) : undefined,
        preferredFoot: preferredFoot ? (String(preferredFoot) as any) : undefined,
        staffDepartment: staffDepartment ? String(staffDepartment) : undefined,
        isStaff: isStaff !== undefined ? isStaff === 'true' : undefined,
        gender: gender ? (String(gender) as any) : undefined,
        minAge: minAge ? parseInt(String(minAge), 10) : undefined,
        maxAge: maxAge ? parseInt(String(maxAge), 10) : undefined,
        minHeight: minHeight ? parseInt(String(minHeight), 10) : undefined,
        maxHeight: maxHeight ? parseInt(String(maxHeight), 10) : undefined,
        minWeight: minWeight ? parseInt(String(minWeight), 10) : undefined,
        maxWeight: maxWeight ? parseInt(String(maxWeight), 10) : undefined,
        nationality: nationality ? String(nationality) : undefined,
        country: country ? String(country) : undefined,
        state: state ? String(state) : undefined,
        city: city ? String(city) : undefined,
        hasEuPassport: hasEuPassport !== undefined ? hasEuPassport === 'true' : undefined,
        canRelocate: canRelocate !== undefined ? canRelocate === 'true' : undefined,
        hasVideo: hasVideo !== undefined ? hasVideo === 'true' : undefined,
        sortBy: sortBy ? (String(sortBy) as any) : undefined,
        limit: limit ? parseInt(String(limit), 10) : undefined,
        offset: offset ? parseInt(String(offset), 10) : undefined,
      };

      const result = await this.playerService.searchDirectory(filters, req.user);
      return res.status(200).json({
        success: true,
        data: result.items,
        total: result.total,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getWhatsAppLink = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { jobTitle, scoutClubName } = req.query;

      // Solo scouts, curadores o admins autenticados pueden generar el enlace directo
      if (!req.user || (req.user.role !== 'scout' && req.user.role !== 'curator' && req.user.role !== 'admin')) {
        return res.status(403).json({
          success: false,
          message: 'Inicia sesión como club o agente para contactar al jugador',
        });
      }

      const profile = await this.playerService.getPublicProfile(id, req.user);
      if (!profile.phone_whatsapp) {
        return res.status(400).json({
          success: false,
          message: 'El futbolista no tiene un teléfono de WhatsApp configurado',
        });
      }

      const fullName = `${profile.first_name} ${profile.last_name}`;
      const waUrl = this.playerService.generateWhatsAppLink(
        profile.phone_whatsapp,
        fullName,
        jobTitle ? String(jobTitle) : undefined,
        scoutClubName ? String(scoutClubName) : undefined
      );

      return res.status(200).json({
        success: true,
        data: {
          whatsappUrl: waUrl,
          phone: profile.phone_whatsapp,
        },
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  addExperience = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const experience = await this.playerService.addExperience(req.user.id, req.body);
      return res.status(201).json({
        success: true,
        message: 'Trayectoria agregada exitosamente',
        data: experience,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  updateExperience = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      const updated = await this.playerService.updateExperience(req.user.id, id, req.body);
      return res.status(200).json({
        success: true,
        message: 'Trayectoria actualizada',
        data: updated,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  deleteExperience = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      await this.playerService.deleteExperience(req.user.id, id);
      return res.status(200).json({
        success: true,
        message: 'Registro de trayectoria eliminado',
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  addVideoLink = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const video = await this.playerService.addVideoLink(req.user.id, req.body);
      return res.status(201).json({
        success: true,
        message: 'Video vinculado correctamente',
        data: video,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  deleteVideoLink = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      await this.playerService.deleteVideoLink(req.user.id, id);
      return res.status(200).json({
        success: true,
        message: 'Video desvinculado correctamente',
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  setFeaturedVideo = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      await this.playerService.setFeaturedVideo(req.user.id, id);
      return res.status(200).json({
        success: true,
        message: 'Video marcado como principal',
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  verifyVideoLink = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawUrl = String(req.query.url || req.body?.url || '').trim();
      if (!rawUrl) {
        return res.status(400).json({
          success: false,
          message: 'Debe proporcionar el parámetro url para verificar el video.',
        });
      }
      const { verifyVideoAvailability } = await import('../utils/video-validator');
      const result = await verifyVideoAvailability(rawUrl);
      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        message: error.message || 'Enlace de video inválido',
      });
    }
  };

  exportMyData = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const bundle = await this.playerService.exportPlayerData(req.user.id);
      return res.status(200).json({
        success: true,
        data: bundle,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  updateMyConsents = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const updated = await this.playerService.updateMyConsents(req.user.id, {
        consentDirectoryVisibility:
          typeof req.body?.consentDirectoryVisibility === 'boolean'
            ? req.body.consentDirectoryVisibility
            : undefined,
        consentClubNotifications:
          typeof req.body?.consentClubNotifications === 'boolean'
            ? req.body.consentClubNotifications
            : undefined,
        consentImageRights:
          typeof req.body?.consentImageRights === 'boolean'
            ? req.body.consentImageRights
            : undefined,
        consentDirectWhatsapp:
          typeof req.body?.consentDirectWhatsapp === 'boolean'
            ? req.body.consentDirectWhatsapp
            : undefined,
      });
      return res.status(200).json({
        success: true,
        message: 'Preferencias de privacidad actualizadas correctamente',
        data: updated,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  deleteMyAccount = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const result = await this.playerService.deletePlayerAccount(req.user.id);
      clearAuthCookie(res);
      return res.status(200).json({
        success: true,
        message:
          'Tu cuenta y todos tus datos personales, biométricos, videos y postulaciones han sido eliminados definitivamente.',
        data: result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };
}
