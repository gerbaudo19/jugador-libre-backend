import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { getDbPool } from '../db/db';
import { logger } from '../utils/logger';

export class AlertController {
  /**
   * Crear o actualizar una alerta deportiva del usuario
   */
  createOrUpdateAlert = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      const { position, country, state, minAge, maxAge, pushSubscription } = req.body;
      const pool = getDbPool();

      if (!pool) {
        return res.status(200).json({
          success: true,
          message: 'Alerta guardada (modo en memoria)',
          data: { id: 'mock-alert-id', position, country, minAge, maxAge },
        });
      }

      const result = await pool.query(
        `INSERT INTO job_alerts (user_id, position, country, state, min_age, max_age, push_subscription)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          req.user.id,
          position || null,
          country || null,
          state || null,
          minAge ? parseInt(minAge, 10) : null,
          maxAge ? parseInt(maxAge, 10) : null,
          pushSubscription ? JSON.stringify(pushSubscription) : null,
        ]
      );

      return res.status(201).json({
        success: true,
        message: '¡Alerta deportiva configurada con éxito!',
        data: result.rows[0],
      });
    } catch (err: any) {
      logger.error('Error al crear alerta deportiva:', err);
      return res.status(500).json({ success: false, message: 'Error al configurar la alerta' });
    }
  };

  /**
   * Listar mis alertas activas
   */
  getMyAlerts = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      const pool = getDbPool();
      if (!pool) {
        return res.status(200).json({ success: true, data: [] });
      }

      const result = await pool.query(
        `SELECT id, position, country, state, min_age as "minAge", max_age as "maxAge", is_active as "isActive", created_at as "createdAt"
         FROM job_alerts
         WHERE user_id = $1 AND is_active = true
         ORDER BY created_at DESC`,
        [req.user.id]
      );

      return res.status(200).json({
        success: true,
        data: result.rows,
      });
    } catch (err: any) {
      logger.error('Error al listar alertas deportivas:', err);
      return res.status(500).json({ success: false, message: 'Error al obtener alertas' });
    }
  };

  /**
   * Eliminar o desactivar una alerta
   */
  deleteAlert = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      const { id } = req.params;
      const pool = getDbPool();
      if (pool) {
        await pool.query('DELETE FROM job_alerts WHERE id = $1 AND user_id = $2', [id, req.user.id]);
      }

      return res.status(200).json({
        success: true,
        message: 'Alerta eliminada exitosamente',
      });
    } catch (err: any) {
      logger.error('Error al eliminar alerta deportiva:', err);
      return res.status(500).json({ success: false, message: 'Error al eliminar alerta' });
    }
  };

  /**
   * Obtener convocatorias coincidentes para las alertas del usuario o perfil del jugador
   */
  getMatchingJobs = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      const pool = getDbPool();
      if (!pool) {
        return res.status(200).json({ success: true, data: [] });
      }

      // Si el usuario es jugador, buscar tanto sus alertas como su posición deportiva
      const playerRes = await pool.query('SELECT primary_position, birth_date, current_country FROM players WHERE user_id = $1', [req.user.id]);
      const player = playerRes.rows[0];

      let age: number | null = null;
      if (player && player.birth_date) {
        age = Math.floor((Date.now() - new Date(player.birth_date).getTime()) / (365.25 * 24 * 60 * 60 * 1000));
      }

      // Convocatorias activas que coincidan con la posición o alertas
      const query = `
        SELECT j.id, j.title, j.position_sought as "positionSought", j.min_age as "minAge", j.max_age as "maxAge",
               j.location_city as "locationCity", j.location_country as "locationCountry",
               j.compensation_type as "compensationType", j.offer_type as "offerType",
               s.organization_name as "organizationName", s.is_verified as "isVerified",
               j.created_at as "createdAt"
        FROM job_offers j
        JOIN scouts s ON j.scout_id = s.id
        WHERE j.status = 'active'
          AND (
            ($1::text IS NOT NULL AND (LOWER(j.position_sought) LIKE LOWER('%' || $1 || '%') OR LOWER(j.position_sought) LIKE '%todas%'))
            OR ($2::int IS NOT NULL AND $2 >= j.min_age AND $2 <= j.max_age)
            OR ($3::text IS NOT NULL AND LOWER(j.location_country) = LOWER($3))
          )
        ORDER BY j.created_at DESC
        LIMIT 10
      `;

      const matchesRes = await pool.query(query, [
        player?.primary_position || null,
        age || null,
        player?.current_country || null,
      ]);

      return res.status(200).json({
        success: true,
        data: matchesRes.rows,
      });
    } catch (err: any) {
      logger.error('Error al buscar coincidencias de alertas:', err);
      return res.status(500).json({ success: false, message: 'Error al buscar coincidencias' });
    }
  };
}
