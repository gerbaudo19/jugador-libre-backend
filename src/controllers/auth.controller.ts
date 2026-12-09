import { Request, Response } from 'express';
import { ZodError } from 'zod';
import { AuthService } from '../services/auth.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { setAuthCookie, clearAuthCookie } from '../utils/cookies';

export class AuthController {
  private authService: AuthService;

  constructor(authService?: AuthService) {
    this.authService = authService || new AuthService();
  }

  private handleError(res: Response, error: any) {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message);
      return res.status(400).json({
        success: false,
        message: messages[0] || 'Error de validación',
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

  register = async (req: Request, res: Response) => {
    try {
      const result = await this.authService.register(req.body);
      setAuthCookie(res, result.token);
      return res.status(201).json({
        success: true,
        message: 'Usuario registrado exitosamente',
        data: result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  login = async (req: Request, res: Response) => {
    try {
      const result = await this.authService.login(req.body);
      setAuthCookie(res, result.token);
      return res.status(200).json({
        success: true,
        message: 'Sesión iniciada correctamente',
        data: result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  logout = async (req: AuthenticatedRequest, res: Response) => {
    clearAuthCookie(res);
    if (req.user?.id) {
      try {
        await this.authService.revokeUserTokens(req.user.id);
      } catch {
        // En caso de fallo transitorio en BD, la cookie ya fue eliminada
      }
    }
    return res.status(200).json({
      success: true,
      message: 'Sesión cerrada correctamente',
    });
  };

  forgotPassword = async (req: Request, res: Response) => {
    try {
      const result = await this.authService.forgotPassword(req.body);
      return res.status(200).json({
        success: true,
        message: result.message,
        tokenSent: result.tokenSent,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  resetPassword = async (req: Request, res: Response) => {
    try {
      const result = await this.authService.resetPassword(req.body);
      return res.status(200).json({
        success: true,
        message: result.message,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  getMe = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'No autenticado',
        });
      }
      const user = await this.authService.getCurrentUser(req.user.id);
      return res.status(200).json({
        success: true,
        data: user,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  uploadAvatar = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'No autenticado',
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Debe seleccionar un archivo de imagen (JPEG, PNG o WebP, máx 5 MB)',
        });
      }

      const updatedUser = await this.authService.updateAvatar(
        req.user.id,
        req.file.buffer,
        req.file.mimetype
      );

      return res.status(200).json({
        success: true,
        message: 'Foto de perfil actualizada exitosamente',
        data: updatedUser,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  deleteAvatar = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'No autenticado',
        });
      }

      const updatedUser = await this.authService.removeAvatar(req.user.id);
      return res.status(200).json({
        success: true,
        message: 'Foto de perfil eliminada exitosamente',
        data: updatedUser,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  switchProfileMode = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: 'No autenticado',
        });
      }

      const targetRole = req.body?.role;
      const result = await this.authService.switchProfileMode(req.user.id, targetRole);
      setAuthCookie(res, result.token);

      return res.status(200).json({
        success: true,
        message:
          result.user.role === 'staff'
            ? 'Perfil cambiado a Cuerpo Técnico / DT'
            : 'Perfil cambiado a Futbolista',
        data: result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };
}
