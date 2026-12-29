import { SaveScoutProfileDTO, ScoutDirectoryFilters, ScoutDirectoryItem, ScoutProfile } from '../types/scout';
import { IScoutRepository, MemoryScoutRepository, PgScoutRepository, defaultScoutRepository } from '../repositories/scout.repository';
import { IUserRepository, MemoryUserRepository, PgUserRepository, defaultUserRepository } from '../repositories/user.repository';
import { defaultPlayerRepository } from '../repositories/player.repository';
import { defaultJobRepository } from '../repositories/job.repository';
import { getDbPool } from '../db/db';
import { saveScoutProfileSchema } from '../utils/scout-validation';

export class ScoutService {
  private scoutRepo: IScoutRepository;
  private userRepo?: IUserRepository;

  constructor(scoutRepo?: IScoutRepository, userRepo?: IUserRepository) {
    this.scoutRepo = scoutRepo || defaultScoutRepository;
    this.userRepo = userRepo || defaultUserRepository;
  }

  /**
   * Helper to format scout profile response in camelCase
   */
  private formatScoutProfile(scout: ScoutProfile, user?: any) {
    return {
      id: scout.id,
      userId: scout.user_id,
      organizationName: scout.organization_name,
      scoutType: scout.scout_type,
      competitionCategory: scout.competition_category,
      city: scout.city,
      country: scout.country,
      websiteOrSocial: scout.website_or_social,
      contactPhone: scout.contact_phone,
      bioSummary: scout.bio_summary,
      isVerified: scout.is_verified,
      avatar_url: user?.avatar_url || scout.avatar_url || null,
      createdAt: scout.created_at,
      updated_at: scout.updated_at,
      user: user
        ? {
            id: user.id,
            email: user.email,
            avatar_url: user.avatar_url || null,
            fullName: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.organization_name || user.email,
            organizationName: user.organization_name,
          }
        : undefined,
    };
  }

  /**
   * US-3.1: Guardar o actualizar datos institucionales del club / agente
   */
  async saveProfile(userId: string, data: SaveScoutProfileDTO): Promise<any> {
    const validated = saveScoutProfileSchema.parse(data);
    const profile = await this.scoutRepo.createOrUpdateProfile(userId, validated as any);
    const user = this.userRepo ? await this.userRepo.findById(userId) : null;
    return this.formatScoutProfile(profile, user);
  }

  /**
   * Obtener perfil del scout autenticado
   */
  async getMyProfile(userId: string): Promise<any | null> {
    const profile = await this.scoutRepo.getProfileByUserId(userId);
    if (!profile) return null;
    const user = this.userRepo ? await this.userRepo.findById(userId) : null;
    return this.formatScoutProfile(profile, user);
  }

  /**
   * CA 3.1.2: Obtener datos de verificación pública (para membrete institucional)
   */
  async getPublicScoutProfile(id: string): Promise<any> {
    let scout = await this.scoutRepo.getProfileById(id);
    if (!scout) {
      scout = await this.scoutRepo.getProfileByUserId(id);
    }

    if (!scout) {
      const error: any = new Error('Perfil institucional no encontrado');
      error.statusCode = 404;
      throw error;
    }

    const user = this.userRepo ? await this.userRepo.findById(scout.user_id) : null;
    return this.formatScoutProfile(scout, user);
  }

  /**
   * Verificar perfil de club o reclutador mediante Google Pay
   */
  async verifyWithGooglePay(
    userId: string,
    data: { paymentToken?: string; amount?: number; currency?: string }
  ): Promise<any> {
    if (!data.paymentToken) {
      const error: any = new Error('Token de pago de Google Pay requerido');
      error.statusCode = 400;
      throw error;
    }

    let scout = await this.scoutRepo.getProfileByUserId(userId);
    if (!scout) {
      const user = this.userRepo ? await this.userRepo.findById(userId) : null;
      if (user) {
        scout = await this.scoutRepo.createOrUpdateProfile(userId, {
          organizationName: user.organization_name || 'Club / Entidad Deportiva',
          scoutType: 'club',
          city: 'Buenos Aires',
          country: 'Argentina',
          websiteOrSocial: 'https://jugadorlibre.com',
        });
      }
    }

    if (!scout) {
      const error: any = new Error('Perfil institucional no encontrado');
      error.statusCode = 404;
      throw error;
    }

    const verified = await this.scoutRepo.verifyProfile(scout.id);
    const user = this.userRepo ? await this.userRepo.findById(userId) : null;
    return this.formatScoutProfile(verified || scout, user);
  }

  async listPublicDirectory(
    filters?: ScoutDirectoryFilters
  ): Promise<{ items: any[]; total: number }> {
    if (this.scoutRepo.listPublicDirectory) {
      const { items, total } = await this.scoutRepo.listPublicDirectory(filters);
      return {
        items: items.map((s: ScoutDirectoryItem) => ({
          ...this.formatScoutProfile(s),
          activeJobsCount: s.active_jobs_count || 0,
        })),
        total,
      };
    }

    const all = this.scoutRepo.listAll ? await this.scoutRepo.listAll() : [];
    const filtered = all.filter(
      (s) => s.organization_name && s.organization_name !== 'Jugador Libre Oficial'
    );
    return {
      items: filtered.map((s) => ({ ...this.formatScoutProfile(s), activeJobsCount: 0 })),
      total: filtered.length,
    };
  }

  async getB2bPlatformStats(): Promise<{
    playersCount: number;
    womenPlayersCount: number;
    staffCount: number;
    clubsCount: number;
    activeJobsCount: number;
  }> {
    const pool = getDbPool();
    if (pool && this.scoutRepo instanceof PgScoutRepository) {
      const res = await pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM players p LEFT JOIN users u ON p.user_id = u.id
            WHERE p.is_active_search = TRUE AND COALESCE(p.consent_directory_visibility, TRUE) = TRUE
              AND COALESCE(u.role, 'player') <> 'staff' AND COALESCE(p.gender, 'masculino') = 'masculino') AS players_count,
          (SELECT COUNT(*)::int FROM players p LEFT JOIN users u ON p.user_id = u.id
            WHERE p.is_active_search = TRUE AND COALESCE(p.consent_directory_visibility, TRUE) = TRUE
              AND COALESCE(u.role, 'player') <> 'staff' AND p.gender = 'femenino') AS women_players_count,
          (SELECT COUNT(*)::int FROM players p LEFT JOIN users u ON p.user_id = u.id
            WHERE p.is_active_search = TRUE AND COALESCE(p.consent_directory_visibility, TRUE) = TRUE
              AND (u.role = 'staff' OR p.staff_department IS NOT NULL)) AS staff_count,
          (SELECT COUNT(*)::int FROM scouts s
            WHERE TRIM(COALESCE(s.organization_name, '')) <> '' AND s.organization_name <> 'Jugador Libre Oficial') AS clubs_count,
          (SELECT COUNT(*)::int FROM job_offers j
            WHERE j.status = 'active' AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)) AS active_jobs_count
      `);
      const row = res.rows[0] || {};
      return {
        playersCount: row.players_count || 0,
        womenPlayersCount: row.women_players_count || 0,
        staffCount: row.staff_count || 0,
        clubsCount: row.clubs_count || 0,
        activeJobsCount: row.active_jobs_count || 0,
      };
    }

    const [items, scoutsDir, jobs] = await Promise.all([
      defaultPlayerRepository.getAllActiveProfiles(),
      this.listPublicDirectory({ limit: 500 }),
      defaultJobRepository.listActive({ limit: 500 }),
    ]);

    return {
      playersCount: items.filter((p) => !p.staff_department && (p.gender || 'masculino') === 'masculino').length,
      womenPlayersCount: items.filter((p) => !p.staff_department && p.gender === 'femenino').length,
      staffCount: items.filter((p) => Boolean(p.staff_department)).length,
      clubsCount: scoutsDir.total,
      activeJobsCount: jobs.total,
    };
  }
}
