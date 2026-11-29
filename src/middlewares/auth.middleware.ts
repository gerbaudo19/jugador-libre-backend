import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { UserRole } from '../types/auth';
import { extractTokenFromRequest } from '../utils/cookies';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: UserRole;
    token_version?: number;
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);

  if (!token) {
    res.status(401).json({
      success: false,
      message: 'No autenticado. Token ausente o formato incorrecto.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as {
      id: string;
      email: string;
      role: UserRole;
      token_version?: number;
    };
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({
      success: false,
      message: 'Token inválido o expirado.',
    });
  }
}

export function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as {
      id: string;
      email: string;
      role: UserRole;
      token_version?: number;
    };
    req.user = decoded;
  } catch {
    // Si el token es inválido o expiró, simplemente sigue como anónimo
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'No autenticado.',
      });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: 'Acceso denegado. No tienes permisos para realizar esta acción.',
      });
      return;
    }

    next();
  };
}
