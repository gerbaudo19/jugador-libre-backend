import { Response } from 'express';
import { ZodError } from 'zod';
import { ScoutService } from '../services/scout.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

export class ScoutController {
  private scoutService: ScoutService;

  constructor(scoutService?: ScoutService) {
    this.scoutService = scoutService || new ScoutService();
  }

  private handleError(res: Response, error: any) {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message);
      const errors = error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return res.status(400).json({
        success: false,
        message: messages[0] || 'Error de validación en el perfil de club/agente',
        errors,
      });
    }

    const statusCode = error.statusCode || 500;
    const message = error.message || 'Error interno del servidor';

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }

  getMyProfile = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const profile = await this.scoutService.getMyProfile(req.user.id);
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
      const profile = await this.scoutService.saveProfile(req.user.id, req.body);
      return res.status(200).json({
        success: true,
        message: 'Perfil institucional guardado exitosamente',
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getPublicProfile = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const profile = await this.scoutService.getPublicScoutProfile(id);
      return res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  verifyGooglePay = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { paymentToken, amount, currency } = req.body;
      const profile = await this.scoutService.verifyWithGooglePay(req.user.id, {
        paymentToken,
        amount,
        currency,
      });
      return res.status(200).json({
        success: true,
        message: '¡Perfil institucional verificado exitosamente con Google Pay!',
        data: profile,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  listPublicDirectory = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { q, country, scoutType, onlyVerified, limit, offset } = req.query;
      const result = await this.scoutService.listPublicDirectory({
        q: q ? String(q) : undefined,
        country: country ? String(country) : undefined,
        scoutType: scoutType ? String(scoutType) : undefined,
        onlyVerified: onlyVerified === 'true',
        limit: limit ? parseInt(String(limit), 10) : 24,
        offset: offset ? parseInt(String(offset), 10) : 0,
      });
      return res.status(200).json({
        success: true,
        data: result.items,
        total: result.total,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getB2bStats = async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const stats = await this.scoutService.getB2bPlatformStats();
      return res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };
}
