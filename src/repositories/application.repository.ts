import crypto from 'crypto';
import { Pool } from 'pg';
import {
  Application,
  ApplicationStatus,
  ApplicationWithDetails,
  CandidateFilterQuery,
  CreateApplicationDTO,
  PlayerApplicationItem,
} from '../types/application';
import { getDbPool } from '../db/db';
import { IPlayerRepository, defaultPlayerRepository } from './player.repository';
import { IJobRepository, defaultJobRepository } from './job.repository';
import { calculateAge } from '../utils/player-validation';

export interface IApplicationRepository {
  create(playerId: string, data: CreateApplicationDTO): Promise<Application>;
  findByJobAndPlayer(jobOfferId: string, playerId: string): Promise<Application | null>;
  findById(id: string): Promise<Application | null>;
  updateStatus(id: string, status: ApplicationStatus): Promise<Application | null>;
  listByJob(jobOfferId: string, filters?: CandidateFilterQuery): Promise<ApplicationWithDetails[]>;
  listByPlayer(playerId: string): Promise<PlayerApplicationItem[]>;
  deleteByPlayerId?(playerId: string): Promise<number>;
}

export class MemoryApplicationRepository implements IApplicationRepository {
  private applications: Map<string, Application> = new Map();
  private playerRepo?: IPlayerRepository;
  private jobRepo?: IJobRepository;

  constructor(playerRepo?: IPlayerRepository, jobRepo?: IJobRepository) {
    this.playerRepo = playerRepo;
    this.jobRepo = jobRepo;
  }

  setRepositories(playerRepo: IPlayerRepository, jobRepo: IJobRepository) {
    this.playerRepo = playerRepo;
    this.jobRepo = jobRepo;
  }

  async create(playerId: string, data: CreateApplicationDTO): Promise<Application> {
    const existing = await this.findByJobAndPlayer(data.jobOfferId, playerId);
    if (existing) {
      throw new Error('Ya te has postulado a esta búsqueda');
    }

    const now = new Date();
    const app: Application = {
      id: crypto.randomUUID(),
      job_offer_id: data.jobOfferId,
      player_id: playerId,
      cover_message: data.coverMessage || null,
      status: 'recibido',
      created_at: now,
      updated_at: now,
    };

    this.applications.set(app.id, app);
    return { ...app };
  }

  async findByJobAndPlayer(jobOfferId: string, playerId: string): Promise<Application | null> {
    for (const app of this.applications.values()) {
      if (app.job_offer_id === jobOfferId && app.player_id === playerId) {
        return { ...app };
      }
    }
    return null;
  }

  async findById(id: string): Promise<Application | null> {
    const app = this.applications.get(id);
    return app ? { ...app } : null;
  }

  async updateStatus(id: string, status: ApplicationStatus): Promise<Application | null> {
    const app = this.applications.get(id);
    if (!app) return null;

    app.status = status;
    app.updated_at = new Date();
    this.applications.set(id, app);
    return { ...app };
  }

  async listByJob(jobOfferId: string, filters?: CandidateFilterQuery): Promise<ApplicationWithDetails[]> {
    const list: ApplicationWithDetails[] = [];

    for (const app of this.applications.values()) {
      if (app.job_offer_id !== jobOfferId) continue;

      if (filters?.status && app.status !== filters.status) {
        continue;
      }

      let playerDetails: any = null;
      if (this.playerRepo) {
        const rawPlayer = await this.playerRepo.getProfileById(app.player_id);
        if (rawPlayer) {
          const experiences = await this.playerRepo.getExperiences(rawPlayer.id);
          const videos = await this.playerRepo.getVideoLinks(rawPlayer.id);
          const featured_video = videos.find((v) => v.is_featured) || (videos.length > 0 ? videos[0] : null);
          const age = calculateAge(rawPlayer.birth_date);

          playerDetails = {
            ...rawPlayer,
            age,
            experiences,
            videos,
            featured_video,
          };
        }
      }

      if (playerDetails) {
        if (filters?.preferredFoot && filters.preferredFoot !== 'Cualquiera' && playerDetails.preferred_foot !== filters.preferredFoot) {
          continue;
        }
        if (filters?.minHeight && playerDetails.height_cm < filters.minHeight) {
          continue;
        }
      }

      list.push({
        ...app,
        player: playerDetails,
      });
    }

    // Ordenar de más reciente a más antigua
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async listByPlayer(playerId: string): Promise<PlayerApplicationItem[]> {
    const list: PlayerApplicationItem[] = [];

    for (const app of this.applications.values()) {
      if (app.player_id !== playerId) continue;

      let jobDetails: any = null;
      if (this.jobRepo) {
        const job = await this.jobRepo.findWithScoutById(app.job_offer_id);
        if (job) {
          jobDetails = {
            ...job,
            club_name: job.scout?.organization_name || 'Club Oficial',
            organization_name: job.scout?.organization_name || 'Club Oficial',
          };
        }
      }

      list.push({
        ...app,
        job: jobDetails,
      });
    }

    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async deleteByPlayerId(playerId: string): Promise<number> {
    let deleted = 0;
    for (const [id, app] of this.applications.entries()) {
      if (app.player_id === playerId) {
        this.applications.delete(id);
        deleted++;
      }
    }
    return deleted;
  }
}

export class PgApplicationRepository implements IApplicationRepository {
  private pool: Pool;
  private playerRepo?: IPlayerRepository;
  private jobRepo?: IJobRepository;

  constructor(pool?: Pool, playerRepo?: IPlayerRepository, jobRepo?: IJobRepository) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar la conexión con PostgreSQL para ApplicationRepository');
    }
    this.pool = p;
    this.playerRepo = playerRepo;
    this.jobRepo = jobRepo;
  }

  async create(playerId: string, data: CreateApplicationDTO): Promise<Application> {
    const checkSql = `
      SELECT id FROM applications 
      WHERE job_offer_id = $1 AND player_id = $2
      LIMIT 1
    `;
    const checkRes = await this.pool.query(checkSql, [data.jobOfferId, playerId]);
    if (checkRes.rows.length > 0) {
      throw new Error('Ya te has postulado a esta búsqueda');
    }

    const insertSql = `
      INSERT INTO applications (job_offer_id, player_id, cover_message, status)
      VALUES ($1, $2, $3, 'recibido')
      RETURNING *
    `;
    const result = await this.pool.query(insertSql, [data.jobOfferId, playerId, data.coverMessage || null]);
    return result.rows[0];
  }

  async findByJobAndPlayer(jobOfferId: string, playerId: string): Promise<Application | null> {
    const sql = `
      SELECT * FROM applications
      WHERE job_offer_id = $1 AND player_id = $2
      LIMIT 1
    `;
    const result = await this.pool.query(sql, [jobOfferId, playerId]);
    return result.rows[0] || null;
  }

  async findById(id: string): Promise<Application | null> {
    const sql = `SELECT * FROM applications WHERE id = $1`;
    const result = await this.pool.query(sql, [id]);
    return result.rows[0] || null;
  }

  async updateStatus(id: string, status: ApplicationStatus): Promise<Application | null> {
    const sql = `
      UPDATE applications
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    const result = await this.pool.query(sql, [status, id]);
    return result.rows[0] || null;
  }

  async listByJob(jobOfferId: string, filters?: CandidateFilterQuery): Promise<ApplicationWithDetails[]> {
    let sql = `
      SELECT 
        a.id, a.job_offer_id, a.player_id, a.cover_message, a.status, a.created_at, a.updated_at,
        p.id as p_id, p.user_id as p_user_id, p.first_name, p.last_name, p.birth_date,
        p.primary_position, p.secondary_position, p.preferred_foot, p.height_cm, p.weight_kg,
        p.nationality, p.current_city, p.current_country, p.has_eu_passport, p.can_relocate,
        p.phone_whatsapp, p.bio_summary, p.is_active_search
      FROM applications a
      JOIN players p ON a.player_id = p.id
      WHERE a.job_offer_id = $1
    `;
    const params: any[] = [jobOfferId];

    if (filters?.status) {
      params.push(filters.status);
      sql += ` AND a.status = $${params.length}`;
    }

    if (filters?.preferredFoot && filters.preferredFoot !== 'Cualquiera') {
      params.push(filters.preferredFoot);
      sql += ` AND p.preferred_foot = $${params.length}`;
    }

    if (filters?.minHeight) {
      params.push(filters.minHeight);
      sql += ` AND p.height_cm >= $${params.length}`;
    }

    sql += ` ORDER BY a.created_at DESC`;

    const result = await this.pool.query(sql, params);
    const list: ApplicationWithDetails[] = [];

    for (const row of result.rows) {
      const birthDateStr = row.birth_date ? new Date(row.birth_date).toISOString().split('T')[0] : '';
      const age = birthDateStr ? calculateAge(birthDateStr) : 0;

      // Obtener experiencias y videos del jugador
      let experiences: any[] = [];
      let videos: any[] = [];
      let featured_video = null;

      if (this.playerRepo) {
        experiences = await this.playerRepo.getExperiences(row.player_id);
        videos = await this.playerRepo.getVideoLinks(row.player_id);
        featured_video = videos.find((v) => v.is_featured) || (videos.length > 0 ? videos[0] : null);
      }

      list.push({
        id: row.id,
        job_offer_id: row.job_offer_id,
        player_id: row.player_id,
        cover_message: row.cover_message,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
        player: {
          id: row.p_id,
          user_id: row.p_user_id,
          first_name: row.first_name,
          last_name: row.last_name,
          birth_date: birthDateStr,
          age,
          primary_position: row.primary_position,
          secondary_position: row.secondary_position,
          preferred_foot: row.preferred_foot,
          height_cm: row.height_cm,
          weight_kg: row.weight_kg,
          nationality: row.nationality,
          current_city: row.current_city,
          current_country: row.current_country,
          has_eu_passport: row.has_eu_passport,
          can_relocate: row.can_relocate,
          phone_whatsapp: row.phone_whatsapp,
          bio_summary: row.bio_summary,
          is_active_search: row.is_active_search,
          created_at: row.created_at,
          updated_at: row.updated_at,
          experiences,
          videos,
          featured_video,
        },
      });
    }

    return list;
  }

  async listByPlayer(playerId: string): Promise<PlayerApplicationItem[]> {
    const sql = `
      SELECT 
        a.id, a.job_offer_id, a.player_id, a.cover_message, a.status, a.created_at, a.updated_at,
        j.id as j_id, j.title as j_title, j.position_sought as j_position_sought,
        j.location_city as j_location_city, j.location_country as j_location_country,
        j.compensation_type as j_compensation_type, j.status as j_status, j.created_at as j_created_at,
        s.organization_name
      FROM applications a
      JOIN job_offers j ON a.job_offer_id = j.id
      JOIN scouts s ON j.scout_id = s.id
      WHERE a.player_id = $1
      ORDER BY a.created_at DESC
    `;
    const result = await this.pool.query(sql, [playerId]);

    return result.rows.map((row) => ({
      id: row.id,
      job_offer_id: row.job_offer_id,
      player_id: row.player_id,
      cover_message: row.cover_message,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      job: {
        id: row.j_id,
        scout_id: '',
        title: row.j_title,
        description: '',
        position_sought: row.j_position_sought,
        min_age: 0,
        max_age: 0,
        preferred_foot: 'Cualquiera',
        location_city: row.j_location_city,
        location_country: row.j_location_country,
        compensation_type: row.j_compensation_type,
        status: row.j_status,
        created_at: row.j_created_at,
        updated_at: row.j_created_at,
        club_name: row.organization_name,
        organization_name: row.organization_name,
      },
    }));
  }

  async deleteByPlayerId(playerId: string): Promise<number> {
    const res = await this.pool.query('DELETE FROM applications WHERE player_id = $1', [playerId]);
    return res.rowCount ?? 0;
  }
}

const pool = getDbPool();
export const defaultApplicationRepository: IApplicationRepository = pool
  ? new PgApplicationRepository(pool, defaultPlayerRepository, defaultJobRepository)
  : new MemoryApplicationRepository(defaultPlayerRepository, defaultJobRepository);


