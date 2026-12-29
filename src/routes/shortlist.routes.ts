import { Router, Response } from 'express';
import {
  AuthenticatedRequest,
  optionalAuth,
  requireAuth,
} from '../middlewares/auth.middleware';
import {
  defaultShortlistRepository,
  IShortlistRepository,
  ScoutShortlist,
} from '../repositories/shortlist.repository';
import { PlayerService } from '../services/player.service';
import { defaultScoutRepository, IScoutRepository } from '../repositories/scout.repository';

function formatShortlistMeta(item: ScoutShortlist) {
  return {
    id: item.id,
    userId: item.user_id,
    slug: item.slug,
    title: item.title,
    clubName: item.club_name,
    notes: item.notes,
    playerIds: item.player_ids,
    playersCount: item.player_ids.length,
    createdAt: item.created_at instanceof Date ? item.created_at.toISOString() : String(item.created_at),
    updatedAt: item.updated_at instanceof Date ? item.updated_at.toISOString() : String(item.updated_at),
  };
}

export function createShortlistRouter(deps?: {
  shortlistRepo?: IShortlistRepository;
  playerService?: PlayerService;
  scoutRepo?: IScoutRepository;
}): Router {
  const router = Router();
  const shortlistRepo = deps?.shortlistRepo || defaultShortlistRepository;
  const playerService = deps?.playerService || new PlayerService();
  const scoutRepo = deps?.scoutRepo || defaultScoutRepository;

  // Crear carpeta compartible (funciona con o sin sesión iniciada; si hay sesión vincula club/usuario)
  router.post('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const rawClubName = typeof req.body?.clubName === 'string' ? req.body.clubName.trim() : '';
      const rawNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const rawPlayerIds = Array.isArray(req.body?.playerIds) ? req.body.playerIds : [];

      const playerIds: string[] = Array.from(
        new Set<string>(
          rawPlayerIds
            .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id: string) => id.trim())
        )
      ).slice(0, 20);

      if (playerIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Debes seleccionar al menos 1 perfil para generar una carpeta compartible.',
        });
      }

      const title =
        rawTitle.length >= 3
          ? rawTitle.slice(0, 140)
          : `Carpeta de Scouting (${playerIds.length} perfiles)`;

      let resolvedClubName = rawClubName ? rawClubName.slice(0, 140) : null;
      if (!resolvedClubName && req.user?.id) {
        const scout = await scoutRepo.getProfileByUserId(req.user.id).catch(() => null);
        if (scout?.organization_name) {
          resolvedClubName = scout.organization_name;
        }
      }

      const created = await shortlistRepo.create({
        userId: req.user?.id || null,
        title,
        clubName: resolvedClubName,
        notes: rawNotes ? rawNotes.slice(0, 800) : null,
        playerIds,
      });

      return res.status(201).json({
        success: true,
        message: 'Carpeta compartible generada con éxito',
        data: formatShortlistMeta(created),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Error generando carpeta de scouting.',
      });
    }
  });

  // Listar mis carpetas guardadas
  router.get('/mine', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const list = await shortlistRepo.listByUserId(req.user.id);
      return res.status(200).json({
        success: true,
        data: list.map(formatShortlistMeta),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Error cargando carpetas guardadas.',
      });
    }
  });

  // Obtener carpeta pública hidratada con fichas técnicas
  router.get('/:slug', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const slug = (req.params.slug || '').trim();
      const record = await shortlistRepo.findBySlug(slug);
      if (!record) {
        return res.status(404).json({
          success: false,
          message: 'La carpeta solicitada no existe o fue eliminada.',
        });
      }

      const viewer = req.user ? { id: req.user.id, role: req.user.role } : undefined;
      const hydrated = await Promise.all(
        record.player_ids.map(async (pid) => {
          try {
            const p = await playerService.getPublicProfile(pid, viewer);
            if (p.consent_directory_visibility === false) return null;
            return p;
          } catch {
            return null;
          }
        })
      );

      return res.status(200).json({
        success: true,
        data: {
          shortlist: formatShortlistMeta(record),
          players: hydrated.filter(Boolean),
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Error obteniendo carpeta compartida.',
      });
    }
  });

  // Eliminar carpeta propia o por admin
  router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const existing = await shortlistRepo.findById(req.params.id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Carpeta no encontrada.' });
      }
      if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'No tienes permisos para eliminar esta carpeta.',
        });
      }
      await shortlistRepo.deleteById(existing.id);
      return res.status(200).json({
        success: true,
        message: 'Carpeta eliminada.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Error eliminando carpeta.',
      });
    }
  });

  return router;
}

export const shortlistRouter = createShortlistRouter();
