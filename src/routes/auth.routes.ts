import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller';
import { requireAuth, optionalAuth } from '../middlewares/auth.middleware';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 50,
  message: {
    success: false,
    message: 'Demasiadas solicitudes desde esta IP, por favor intente nuevamente en 15 minutos',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

import multer from 'multer';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max input
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Formato de imagen inválido. Solo se admiten archivos JPEG, PNG y WebP.'));
    }
  },
});

export function createAuthRouter(authController?: AuthController): Router {
  const router = Router();
  const controller = authController || new AuthController();

  router.post('/register', authLimiter, controller.register);
  router.post('/login', authLimiter, controller.login);
  router.post('/logout', optionalAuth, controller.logout);
  router.post('/forgot-password', authLimiter, controller.forgotPassword);
  router.post('/reset-password', authLimiter, controller.resetPassword);
  router.get('/me', requireAuth, controller.getMe);
  router.patch('/switch-profile-mode', requireAuth, controller.switchProfileMode);
  router.post('/avatar', requireAuth, upload.single('avatar'), controller.uploadAvatar);
  router.delete('/avatar', requireAuth, controller.deleteAvatar);

  return router;
}

export const authRouter = createAuthRouter();
