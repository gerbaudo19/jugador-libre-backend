import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { authRouter } from './routes/auth.routes';
import { playerRouter } from './routes/player.routes';
import { scoutRouter } from './routes/scout.routes';
import { jobRouter } from './routes/job.routes';
import { applicationRouter } from './routes/application.routes';
import { notificationRouter } from './routes/notification.routes';
import { adminRouter } from './routes/admin.routes';
import { donationRouter } from './routes/donation.routes';
import { alertRouter } from './routes/alert.routes';
import { adRouter } from './routes/ad.routes';
import { boostRouter } from './routes/boost.routes';
import { contactRouter } from './routes/contact.routes';
import { shortlistRouter } from './routes/shortlist.routes';
import { ENV } from './config/env';
import { getDbPool } from './db/db';
import { logger, requestLoggerMiddleware } from './utils/logger';

export function createApp(
  customAuthRouter?: express.Router,
  customPlayerRouter?: express.Router,
  customScoutRouter?: express.Router,
  customJobRouter?: express.Router,
  customApplicationRouter?: express.Router,
  customNotificationRouter?: express.Router,
  customAdminRouter?: express.Router
): Application {
  const app: Application = express();

  // Render/Vercel operan detrás de un proxy reverso; habilita IP real del cliente en express-rate-limit
  app.set('trust proxy', 1);

  // Defensa en profundidad: Cabeceras de seguridad HTTP
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // Permite servir avatares e imágenes a clientes de orígenes autorizados
      contentSecurityPolicy: false, // Delegado al frontend Next.js en la capa de vista
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
    })
  );

  app.use(
    cors({
      origin: [
        ENV.FRONTEND_URL,
        'https://jugadorlibre.com',
        'https://www.jugadorlibre.com',
        'http://localhost:3000',
        'http://127.0.0.1:3000',
      ],
      credentials: true,
    })
  );

  app.use(express.json());
  app.use(requestLoggerMiddleware);

  // Archivos estáticos de avatares subidos con auto-recuperación desde SeaweedFS S3
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  app.get(
    ['/uploads/:filename', '/uploads/profile-images/:filename', '/api/uploads/:filename'],
    async (req: Request, res: Response, next: NextFunction) => {
      const rawParam = req.params.filename || '';
      const filename = path.basename(rawParam);
      if (!filename || filename === '.' || filename === '/') {
        return next();
      }

      const localPath = path.join(uploadsDir, filename);

      if (fs.existsSync(localPath)) {
        return res.sendFile(localPath);
      }

      // Si no existe en disco local, intentar recuperarlo de Supabase Storage
      if (ENV.SUPABASE_URL) {
        try {
          const supaUrl = `${ENV.SUPABASE_URL}/storage/v1/object/public/${ENV.SUPABASE_STORAGE_BUCKET}/${filename}`;
          const supaRes = await fetch(supaUrl);
          if (supaRes.ok) {
            const buffer = Buffer.from(await supaRes.arrayBuffer());
            await fs.promises.writeFile(localPath, buffer).catch(() => {});
            res.setHeader('Content-Type', supaRes.headers.get('content-type') || 'image/webp');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return res.send(buffer);
          }
        } catch {
          // Continuar con S3 local
        }
      }

      // Si no existe en Supabase ni disco local, recuperarlo de SeaweedFS S3 si está configurado
      if (ENV.S3_ACCESS_KEY) {
        try {
          const s3Url = `${ENV.S3_ENDPOINT}/${ENV.S3_BUCKET_PROFILE_IMAGES}/${filename}`;
          const s3Res = await fetch(s3Url);
          if (s3Res.ok) {
            const buffer = Buffer.from(await s3Res.arrayBuffer());
            await fs.promises.writeFile(localPath, buffer).catch(() => {});
            res.setHeader('Content-Type', s3Res.headers.get('content-type') || 'image/webp');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return res.send(buffer);
          }
        } catch (s3Err) {
          logger.warn(`[UploadsFallback] No se pudo recuperar ${filename} desde S3`, { error: String(s3Err) });
        }
      }

      // Auto-sanación de avatares huérfanos tras redeploy en disco efímero
      if (filename.startsWith('avatar-')) {
        const pool = getDbPool();
        if (pool) {
          pool
            .query('UPDATE users SET avatar_url = NULL WHERE avatar_url LIKE $1', [`%/${filename}`])
            .catch(() => {});
        }
      }

      return res.status(404).json({ success: false, message: 'Archivo no encontrado' });
    }
  );

  app.use('/uploads', express.static(uploadsDir));

  // Rutas base
  app.get('/robots.txt', (_req: Request, res: Response) => {
    res
      .status(200)
      .type('text/plain; charset=utf-8')
      .set('Cache-Control', 'public, max-age=86400')
      .send('User-agent: *\nDisallow: /\n');
  });

  app.get('/api/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'jugador-libre-backend', timestamp: new Date() });
  });

  // Rutas de Autenticación
  app.use('/api/auth', customAuthRouter || authRouter);

  // Rutas de Ficha Técnica de Jugadores
  app.use('/api/players', customPlayerRouter || playerRouter);

  // Rutas de Perfil Institucional / Scouts / Clubes
  app.use('/api/scouts', customScoutRouter || scoutRouter);

  // Rutas de Convocatorias y Empleos
  app.use('/api/jobs', customJobRouter || jobRouter);

  // Rutas de Postulaciones y ATS Deportivo
  app.use('/api/applications', customApplicationRouter || applicationRouter);

  // DT-12: Rutas de Notificaciones In-App
  app.use('/api/notifications', customNotificationRouter || notificationRouter);

  // DT-13: Rutas de Administración y Moderación Anti-Spam
  app.use('/api/admin', customAdminRouter || adminRouter);

  // Rutas de Donaciones y Aporte Comunitario (Mercado Pago)
  app.use('/api/donations', donationRouter);
  // Red Publicitaria Propia Self-Serve (Mercado Pago)
  app.use('/api/ads', adRouter);
  // Posicionamiento Destacado en 1.ª Página (Top 15 plazas en los 4 directorios)
  app.use('/api/boosts', boostRouter);
  // Funcionalidad 5: Sistema de Alertas de Convocatorias
  app.use('/api/alerts', alertRouter);
  // Formulario público gratuito de Contacto
  app.use('/api/contact', contactRouter);
  // Carpetas compartibles de scouting para cuerpos técnicos y comisiones directivas
  app.use('/api/shortlists', shortlistRouter);

  // Manejador global 404
  app.use((req: Request, res: Response) => {
    res.status(404).json({ success: false, message: 'Ruta no encontrada' });
  });

  // Manejador global de errores
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    logger.error('Unhandled HTTP error', err);
    res.status(500).json({
      success: false,
      message: 'Ocurrió un error inesperado en el servidor',
    });
  });

  return app;
}

export const app = createApp();
