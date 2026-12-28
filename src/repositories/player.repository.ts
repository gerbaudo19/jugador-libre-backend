import crypto from 'crypto';
import { Pool } from 'pg';
import {
  PlayerExperience,
  PlayerProfile,
  PrivacyAuditLog,
  SaveExperienceDTO,
  SavePlayerProfileDTO,
  VideoLink,
} from '../types/player';
import { getDbPool } from '../db/db';

export interface IPlayerRepository {
  createOrUpdateProfile(userId: string, data: SavePlayerProfileDTO): Promise<PlayerProfile>;
  getProfileByUserId(userId: string): Promise<PlayerProfile | null>;
  getProfileById(playerId: string): Promise<PlayerProfile | null>;

  addExperience(playerId: string, data: SaveExperienceDTO): Promise<PlayerExperience>;
  updateExperience(playerId: string, experienceId: string, data: SaveExperienceDTO): Promise<PlayerExperience | null>;
  deleteExperience(playerId: string, experienceId: string): Promise<boolean>;
  getExperiences(playerId: string): Promise<PlayerExperience[]>;

  addVideoLink(playerId: string, data: {
    title: string;
    provider: 'youtube' | 'vimeo' | 'google_drive';
    cleanUrl: string;
    videoId: string;
    isFeatured: boolean;
  }): Promise<VideoLink>;
  deleteVideoLink(playerId: string, videoId: string): Promise<boolean>;
  setFeaturedVideo(playerId: string, videoId: string): Promise<void>;
  getVideoLinks(playerId: string): Promise<VideoLink[]>;

  getAllActiveProfiles(): Promise<PlayerProfile[]>;
  setFeaturedUntil?(
    playerId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<PlayerProfile | null>;
  listAllForAdmin?(): Promise<any[]>;
  updatePlayerConsents?(
    userId: string,
    consents: {
      consentDirectoryVisibility?: boolean;
      consentClubNotifications?: boolean;
      consentImageRights?: boolean;
      consentDirectWhatsapp?: boolean;
    }
  ): Promise<PlayerProfile | null>;
  deletePlayerDataCascade?(playerId: string): Promise<boolean>;
  recordPrivacyAuditLog?(entry: {
    actorUserId?: string | null;
    targetUserId?: string | null;
    action: PrivacyAuditLog['action'];
    metadata?: Record<string, any>;
  }): Promise<PrivacyAuditLog>;
  getPrivacyAuditLogs?(targetUserId: string): Promise<PrivacyAuditLog[]>;
  recordProfileView?(
    playerId: string,
    viewerUserId?: string | null,
    viewerRole?: string | null,
    viewerOrgName?: string | null,
    isVerifiedScout?: boolean
  ): Promise<void>;
  getPlayerStats?(playerId: string): Promise<{
    totalViews: number;
    weeklyViews: number;
    recentScoutViews: Array<{ organizationName: string; isVerified: boolean; viewedAt: Date }>;
  }>;
}

export class MemoryPlayerRepository implements IPlayerRepository {
  private players: Map<string, PlayerProfile> = new Map(); // key: playerId
  private experiences: Map<string, PlayerExperience> = new Map(); // key: experienceId
  private videos: Map<string, VideoLink> = new Map(); // key: videoId
  private auditLogs: PrivacyAuditLog[] = [];

  async createOrUpdateProfile(userId: string, data: SavePlayerProfileDTO): Promise<PlayerProfile> {
    let existing = await this.getProfileByUserId(userId);
    const now = new Date();

    if (existing) {
      existing = {
        ...existing,
        first_name: data.firstName,
        last_name: data.lastName,
        birth_date: data.birthDate,
        gender: data.gender ?? existing.gender ?? 'masculino',
        primary_position: data.primaryPosition,
        secondary_position: data.secondaryPosition || null,
        preferred_foot: data.preferredFoot,
        height_cm: data.heightCm,
        weight_kg: data.weightKg,
        nationality: data.nationality,
        current_city: data.currentCity,
        current_state: data.currentState !== undefined ? data.currentState : (existing.current_state ?? null),
        current_country: data.currentCountry,
        current_address: data.currentAddress !== undefined ? data.currentAddress : (existing.current_address ?? null),
        has_eu_passport: data.hasEuPassport ?? false,
        can_relocate: data.canRelocate ?? false,
        phone_whatsapp: data.phoneWhatsapp || null,
        bio_summary: data.bioSummary || null,
        staff_department: data.staffDepartment || null,
        licenses_credentials: data.licensesCredentials || null,
        tools_software: data.toolsSoftware || null,
        linkedin_url: data.linkedinUrl || null,
        website_url: data.websiteUrl || null,
        portfolio_url: data.portfolioUrl || null,
        instagram_url: data.instagramUrl !== undefined ? data.instagramUrl : (existing.instagram_url ?? null),
        tiktok_url: data.tiktokUrl !== undefined ? data.tiktokUrl : (existing.tiktok_url ?? null),
        youtube_url: data.youtubeUrl !== undefined ? data.youtubeUrl : (existing.youtube_url ?? null),
        x_url: data.xUrl !== undefined ? data.xUrl : (existing.x_url ?? null),
        stats_profile_url:
          data.statsProfileUrl !== undefined ? data.statsProfileUrl : (existing.stats_profile_url ?? null),
        is_active_search: data.isActiveSearch ?? true,
        consent_directory_visibility: data.consentDirectoryVisibility ?? existing.consent_directory_visibility ?? true,
        consent_club_notifications: data.consentClubNotifications ?? existing.consent_club_notifications ?? true,
        consent_image_rights: data.consentImageRights ?? existing.consent_image_rights ?? true,
        consent_direct_whatsapp: data.consentDirectWhatsapp ?? existing.consent_direct_whatsapp ?? true,
        guardian_name: data.guardianName !== undefined ? data.guardianName : (existing.guardian_name ?? null),
        guardian_dni: data.guardianDni !== undefined ? data.guardianDni : (existing.guardian_dni ?? null),
        guardian_relationship:
          data.guardianRelationship !== undefined ? data.guardianRelationship : (existing.guardian_relationship ?? null),
        consent_updated_at: now,
        updated_at: now,
      };
      this.players.set(existing.id, existing);
      return { ...existing };
    }

    const newProfile: PlayerProfile = {
      id: crypto.randomUUID(),
      user_id: userId,
      first_name: data.firstName,
      last_name: data.lastName,
      birth_date: data.birthDate,
      gender: data.gender || 'masculino',
      primary_position: data.primaryPosition,
      secondary_position: data.secondaryPosition || null,
      preferred_foot: data.preferredFoot,
      height_cm: data.heightCm,
      weight_kg: data.weightKg,
      nationality: data.nationality,
      current_city: data.currentCity,
      current_state: data.currentState || null,
      current_country: data.currentCountry,
      current_address: data.currentAddress || null,
      has_eu_passport: data.hasEuPassport ?? false,
      can_relocate: data.canRelocate ?? false,
      phone_whatsapp: data.phoneWhatsapp || null,
      bio_summary: data.bioSummary || null,
      staff_department: data.staffDepartment || null,
      licenses_credentials: data.licensesCredentials || null,
      tools_software: data.toolsSoftware || null,
      linkedin_url: data.linkedinUrl || null,
      website_url: data.websiteUrl || null,
      portfolio_url: data.portfolioUrl || null,
      instagram_url: data.instagramUrl || null,
      tiktok_url: data.tiktokUrl || null,
      youtube_url: data.youtubeUrl || null,
      x_url: data.xUrl || null,
      stats_profile_url: data.statsProfileUrl || null,
      is_active_search: data.isActiveSearch ?? true,
      consent_directory_visibility: data.consentDirectoryVisibility ?? true,
      consent_club_notifications: data.consentClubNotifications ?? true,
      consent_image_rights: data.consentImageRights ?? true,
      consent_direct_whatsapp: data.consentDirectWhatsapp ?? true,
      guardian_name: data.guardianName || null,
      guardian_dni: data.guardianDni || null,
      guardian_relationship: data.guardianRelationship || null,
      consent_updated_at: now,
      created_at: now,
      updated_at: now,
    };
    this.players.set(newProfile.id, newProfile);
    return { ...newProfile };
  }

  async getProfileByUserId(userId: string): Promise<PlayerProfile | null> {
    for (const player of this.players.values()) {
      if (player.user_id === userId) {
        return { ...player };
      }
    }
    return null;
  }

  async getProfileById(playerId: string): Promise<PlayerProfile | null> {
    const player = this.players.get(playerId);
    return player ? { ...player } : null;
  }

  async addExperience(playerId: string, data: SaveExperienceDTO): Promise<PlayerExperience> {
    const exp: PlayerExperience = {
      id: crypto.randomUUID(),
      player_id: playerId,
      club_name: data.clubName,
      division_category: data.divisionCategory,
      start_year: data.startYear,
      end_year: data.isCurrent ? null : (data.endYear || null),
      is_current: data.isCurrent ?? false,
      achievements_notes: data.achievementsNotes || null,
      created_at: new Date(),
    };
    this.experiences.set(exp.id, exp);
    return { ...exp };
  }

  async updateExperience(
    playerId: string,
    experienceId: string,
    data: SaveExperienceDTO
  ): Promise<PlayerExperience | null> {
    const exp = this.experiences.get(experienceId);
    if (!exp || exp.player_id !== playerId) return null;

    const updated: PlayerExperience = {
      ...exp,
      club_name: data.clubName,
      division_category: data.divisionCategory,
      start_year: data.startYear,
      end_year: data.isCurrent ? null : (data.endYear || null),
      is_current: data.isCurrent ?? false,
      achievements_notes: data.achievementsNotes || null,
    };
    this.experiences.set(experienceId, updated);
    return { ...updated };
  }

  async deleteExperience(playerId: string, experienceId: string): Promise<boolean> {
    const exp = this.experiences.get(experienceId);
    if (!exp || exp.player_id !== playerId) return false;
    return this.experiences.delete(experienceId);
  }

  async getExperiences(playerId: string): Promise<PlayerExperience[]> {
    const list: PlayerExperience[] = [];
    for (const exp of this.experiences.values()) {
      if (exp.player_id === playerId) {
        list.push({ ...exp });
      }
    }

    // CA 2.2.1: Orden cronológico inverso (el más reciente arriba)
    return list.sort((a, b) => {
      if (a.is_current && !b.is_current) return -1;
      if (!a.is_current && b.is_current) return 1;
      const endA = a.end_year ?? a.start_year;
      const endB = b.end_year ?? b.start_year;
      if (endB !== endA) return endB - endA;
      return b.start_year - a.start_year;
    });
  }

  async addVideoLink(playerId: string, data: {
    title: string;
    provider: 'youtube' | 'vimeo' | 'google_drive';
    cleanUrl: string;
    videoId: string;
    isFeatured: boolean;
  }): Promise<VideoLink> {
    if (data.isFeatured) {
      for (const [key, v] of this.videos.entries()) {
        if (v.player_id === playerId && v.is_featured) {
          v.is_featured = false;
          this.videos.set(key, v);
        }
      }
    }

    const existingCount = (await this.getVideoLinks(playerId)).length;
    const shouldBeFeatured = data.isFeatured || existingCount === 0;

    const video: VideoLink = {
      id: crypto.randomUUID(),
      player_id: playerId,
      title: data.title,
      provider: data.provider,
      clean_url: data.cleanUrl,
      video_id: data.videoId,
      is_featured: shouldBeFeatured,
      created_at: new Date(),
    };

    this.videos.set(video.id, video);
    return { ...video };
  }

  async deleteVideoLink(playerId: string, videoId: string): Promise<boolean> {
    const v = this.videos.get(videoId);
    if (!v || v.player_id !== playerId) return false;
    const wasFeatured = v.is_featured;
    this.videos.delete(videoId);

    if (wasFeatured) {
      const remaining = await this.getVideoLinks(playerId);
      if (remaining.length > 0) {
        remaining[0].is_featured = true;
        this.videos.set(remaining[0].id, remaining[0]);
      }
    }
    return true;
  }

  async setFeaturedVideo(playerId: string, videoId: string): Promise<void> {
    for (const [key, v] of this.videos.entries()) {
      if (v.player_id === playerId) {
        v.is_featured = v.id === videoId;
        this.videos.set(key, v);
      }
    }
  }

  async getVideoLinks(playerId: string): Promise<VideoLink[]> {
    const list: VideoLink[] = [];
    for (const v of this.videos.values()) {
      if (v.player_id === playerId) {
        list.push({ ...v });
      }
    }
    return list.sort((a, b) => {
      if (a.is_featured) return -1;
      if (b.is_featured) return 1;
      return b.created_at.getTime() - a.created_at.getTime();
    });
  }

  async getAllActiveProfiles(): Promise<PlayerProfile[]> {
    const nowMs = Date.now();
    const list: PlayerProfile[] = [];
    for (const p of this.players.values()) {
      const directoryConsented = p.consent_directory_visibility ?? true;
      if (p.is_active_search && directoryConsented) {
        list.push({ ...p });
      }
    }
    return list.sort((a, b) => {
      const aFeat = a.featured_until && new Date(a.featured_until).getTime() > nowMs ? 1 : 0;
      const bFeat = b.featured_until && new Date(b.featured_until).getTime() > nowMs ? 1 : 0;
      if (aFeat !== bFeat) return bFeat - aFeat;
      if (aFeat && bFeat) {
        const aStart = a.featured_started_at ? new Date(a.featured_started_at).getTime() : 0;
        const bStart = b.featured_started_at ? new Date(b.featured_started_at).getTime() : 0;
        if (aStart !== bStart) return bStart - aStart;
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }

  async setFeaturedUntil(
    playerId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<PlayerProfile | null> {
    const existing = this.players.get(playerId);
    if (!existing) return null;
    existing.featured_until = featuredUntil;
    existing.featured_started_at = featuredStartedAt ?? (featuredUntil ? new Date() : null);
    this.players.set(playerId, existing);
    return { ...existing };
  }

  async listAllForAdmin(): Promise<any[]> {
    const list: any[] = [];
    for (const p of this.players.values()) {
      list.push({
        ...p,
        email: 'usuario@futbol.com',
        user_role: p.staff_department ? 'staff' : 'player',
        user_created_at: p.created_at,
        user_is_active: true,
      });
    }
    return list;
  }

  async updatePlayerConsents(
    userId: string,
    consents: {
      consentDirectoryVisibility?: boolean;
      consentClubNotifications?: boolean;
      consentImageRights?: boolean;
      consentDirectWhatsapp?: boolean;
    }
  ): Promise<PlayerProfile | null> {
    const existing = await this.getProfileByUserId(userId);
    if (!existing) return null;
    const now = new Date();
    const updated: PlayerProfile = {
      ...existing,
      consent_directory_visibility:
        consents.consentDirectoryVisibility ?? existing.consent_directory_visibility ?? true,
      consent_club_notifications:
        consents.consentClubNotifications ?? existing.consent_club_notifications ?? true,
      consent_image_rights:
        consents.consentImageRights ?? existing.consent_image_rights ?? true,
      consent_direct_whatsapp:
        consents.consentDirectWhatsapp ?? existing.consent_direct_whatsapp ?? true,
      consent_updated_at: now,
      updated_at: now,
    };
    this.players.set(updated.id, updated);
    return { ...updated };
  }

  async deletePlayerDataCascade(playerId: string): Promise<boolean> {
    for (const [expId, exp] of this.experiences.entries()) {
      if (exp.player_id === playerId) {
        this.experiences.delete(expId);
      }
    }
    for (const [vidId, vid] of this.videos.entries()) {
      if (vid.player_id === playerId) {
        this.videos.delete(vidId);
      }
    }
    return this.players.delete(playerId);
  }

  async recordPrivacyAuditLog(entry: {
    actorUserId?: string | null;
    targetUserId?: string | null;
    action: PrivacyAuditLog['action'];
    metadata?: Record<string, any>;
  }): Promise<PrivacyAuditLog> {
    const log: PrivacyAuditLog = {
      id: crypto.randomUUID(),
      actor_user_id: entry.actorUserId || null,
      target_user_id: entry.targetUserId || null,
      action: entry.action,
      metadata: entry.metadata || {},
      created_at: new Date(),
    };
    this.auditLogs.push(log);
    return { ...log };
  }

  async getPrivacyAuditLogs(targetUserId: string): Promise<PrivacyAuditLog[]> {
    return this.auditLogs
      .filter((l) => l.target_user_id === targetUserId)
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }

  clear(): void {
    this.players.clear();
    this.experiences.clear();
    this.videos.clear();
    this.auditLogs = [];
  }
}

export class PgPlayerRepository implements IPlayerRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar la conexión con PostgreSQL para jugadores');
    }
    this.pool = p;
  }

  async createOrUpdateProfile(userId: string, data: SavePlayerProfileDTO): Promise<PlayerProfile> {
    const query = `
      INSERT INTO players (
        user_id, first_name, last_name, birth_date, primary_position, secondary_position,
        preferred_foot, height_cm, weight_kg, nationality, current_city, current_country,
        has_eu_passport, can_relocate, phone_whatsapp, bio_summary, is_active_search,
        consent_directory_visibility, consent_club_notifications, consent_image_rights,
        consent_direct_whatsapp, guardian_name, guardian_dni, guardian_relationship,
        current_state, current_address,
        staff_department, licenses_credentials, tools_software,
        linkedin_url, website_url, portfolio_url,
        instagram_url, tiktok_url, youtube_url, x_url, stats_profile_url,
        gender,
        consent_updated_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17,
        $18, $19, $20,
        $21, $22, $23, $24,
        $25, $26,
        $27, $28, $29,
        $30, $31, $32,
        $33, $34, $35, $36, $37,
        $38,
        NOW(), NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        birth_date = EXCLUDED.birth_date,
        primary_position = EXCLUDED.primary_position,
        secondary_position = EXCLUDED.secondary_position,
        preferred_foot = EXCLUDED.preferred_foot,
        height_cm = EXCLUDED.height_cm,
        weight_kg = EXCLUDED.weight_kg,
        nationality = EXCLUDED.nationality,
        current_city = EXCLUDED.current_city,
        current_state = EXCLUDED.current_state,
        current_country = EXCLUDED.current_country,
        current_address = EXCLUDED.current_address,
        has_eu_passport = EXCLUDED.has_eu_passport,
        can_relocate = EXCLUDED.can_relocate,
        phone_whatsapp = EXCLUDED.phone_whatsapp,
        bio_summary = EXCLUDED.bio_summary,
        staff_department = EXCLUDED.staff_department,
        licenses_credentials = EXCLUDED.licenses_credentials,
        tools_software = EXCLUDED.tools_software,
        linkedin_url = EXCLUDED.linkedin_url,
        website_url = EXCLUDED.website_url,
        portfolio_url = EXCLUDED.portfolio_url,
        instagram_url = EXCLUDED.instagram_url,
        tiktok_url = EXCLUDED.tiktok_url,
        youtube_url = EXCLUDED.youtube_url,
        x_url = EXCLUDED.x_url,
        stats_profile_url = EXCLUDED.stats_profile_url,
        is_active_search = EXCLUDED.is_active_search,
        consent_directory_visibility = EXCLUDED.consent_directory_visibility,
        consent_club_notifications = EXCLUDED.consent_club_notifications,
        consent_image_rights = EXCLUDED.consent_image_rights,
        consent_direct_whatsapp = EXCLUDED.consent_direct_whatsapp,
        guardian_name = EXCLUDED.guardian_name,
        guardian_dni = EXCLUDED.guardian_dni,
        guardian_relationship = EXCLUDED.guardian_relationship,
        gender = EXCLUDED.gender,
        consent_updated_at = NOW(),
        updated_at = NOW()
      RETURNING *;
    `;
    const values = [
      userId,
      data.firstName,
      data.lastName,
      data.birthDate,
      data.primaryPosition,
      data.secondaryPosition || null,
      data.preferredFoot,
      data.heightCm,
      data.weightKg,
      data.nationality,
      data.currentCity,
      data.currentCountry,
      data.hasEuPassport ?? false,
      data.canRelocate ?? false,
      data.phoneWhatsapp || null,
      data.bioSummary || null,
      data.isActiveSearch ?? true,
      data.consentDirectoryVisibility ?? true,
      data.consentClubNotifications ?? true,
      data.consentImageRights ?? true,
      data.consentDirectWhatsapp ?? true,
      data.guardianName || null,
      data.guardianDni || null,
      data.guardianRelationship || null,
      data.currentState || null,
      data.currentAddress || null,
      data.staffDepartment || null,
      data.licensesCredentials || null,
      data.toolsSoftware || null,
      data.linkedinUrl || null,
      data.websiteUrl || null,
      data.portfolioUrl || null,
      data.instagramUrl || null,
      data.tiktokUrl || null,
      data.youtubeUrl || null,
      data.xUrl || null,
      data.statsProfileUrl || null,
      data.gender || 'masculino',
    ];
    const res = await this.pool.query(query, values);
    return res.rows[0];
  }

  async getProfileByUserId(userId: string): Promise<PlayerProfile | null> {
    const res = await this.pool.query(
      'SELECT p.*, u.avatar_url FROM players p LEFT JOIN users u ON p.user_id = u.id WHERE p.user_id = $1 LIMIT 1',
      [userId]
    );
    return res.rows.length ? res.rows[0] : null;
  }

  async getProfileById(playerId: string): Promise<PlayerProfile | null> {
    const res = await this.pool.query(
      'SELECT p.*, u.avatar_url FROM players p LEFT JOIN users u ON p.user_id = u.id WHERE p.id = $1 LIMIT 1',
      [playerId]
    );
    return res.rows.length ? res.rows[0] : null;
  }

  async addExperience(playerId: string, data: SaveExperienceDTO): Promise<PlayerExperience> {
    const query = `
      INSERT INTO player_experiences (player_id, club_name, division_category, start_year, end_year, is_current, achievements_notes)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *;
    `;
    const values = [
      playerId,
      data.clubName,
      data.divisionCategory,
      data.startYear,
      data.isCurrent ? null : (data.endYear || null),
      data.isCurrent ?? false,
      data.achievementsNotes || null,
    ];
    const res = await this.pool.query(query, values);
    return res.rows[0];
  }

  async updateExperience(playerId: string, experienceId: string, data: SaveExperienceDTO): Promise<PlayerExperience | null> {
    const query = `
      UPDATE player_experiences
      SET club_name = $1, division_category = $2, start_year = $3, end_year = $4, is_current = $5, achievements_notes = $6
      WHERE id = $7 AND player_id = $8
      RETURNING *;
    `;
    const values = [
      data.clubName,
      data.divisionCategory,
      data.startYear,
      data.isCurrent ? null : (data.endYear || null),
      data.isCurrent ?? false,
      data.achievementsNotes || null,
      experienceId,
      playerId,
    ];
    const res = await this.pool.query(query, values);
    return res.rows.length ? res.rows[0] : null;
  }

  async deleteExperience(playerId: string, experienceId: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM player_experiences WHERE id = $1 AND player_id = $2', [experienceId, playerId]);
    return (res.rowCount ?? 0) > 0;
  }

  async getExperiences(playerId: string): Promise<PlayerExperience[]> {
    const query = `
      SELECT * FROM player_experiences
      WHERE player_id = $1
      ORDER BY is_current DESC, COALESCE(end_year, start_year) DESC, start_year DESC;
    `;
    const res = await this.pool.query(query, [playerId]);
    return res.rows;
  }

  async addVideoLink(playerId: string, data: {
    title: string;
    provider: 'youtube' | 'vimeo' | 'google_drive';
    cleanUrl: string;
    videoId: string;
    isFeatured: boolean;
  }): Promise<VideoLink> {
    if (data.isFeatured) {
      await this.pool.query('UPDATE video_links SET is_featured = FALSE WHERE player_id = $1', [playerId]);
    }

    const countRes = await this.pool.query('SELECT COUNT(*) FROM video_links WHERE player_id = $1', [playerId]);
    const isFirst = parseInt(countRes.rows[0].count, 10) === 0;

    const query = `
      INSERT INTO video_links (player_id, title, provider, clean_url, video_id, is_featured)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *;
    `;
    const res = await this.pool.query(query, [
      playerId,
      data.title,
      data.provider,
      data.cleanUrl,
      data.videoId,
      data.isFeatured || isFirst,
    ]);
    return res.rows[0];
  }

  async deleteVideoLink(playerId: string, videoId: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM video_links WHERE id = $1 AND player_id = $2 RETURNING is_featured', [videoId, playerId]);
    if (!res.rows.length) return false;

    if (res.rows[0].is_featured) {
      await this.pool.query(`
        UPDATE video_links
        SET is_featured = TRUE
        WHERE id = (SELECT id FROM video_links WHERE player_id = $1 ORDER BY created_at DESC LIMIT 1)
      `, [playerId]);
    }
    return true;
  }

  async setFeaturedVideo(playerId: string, videoId: string): Promise<void> {
    await this.pool.query('UPDATE video_links SET is_featured = (id = $1) WHERE player_id = $2', [videoId, playerId]);
  }

  async getVideoLinks(playerId: string): Promise<VideoLink[]> {
    const res = await this.pool.query(
      'SELECT * FROM video_links WHERE player_id = $1 ORDER BY is_featured DESC, created_at DESC',
      [playerId]
    );
    return res.rows;
  }

  async getAllActiveProfiles(): Promise<PlayerProfile[]> {
    const res = await this.pool.query(`
      SELECT
        p.*,
        u.avatar_url,
        (SELECT COUNT(*)::int FROM player_experiences pe WHERE pe.player_id = p.id) AS experiences_count,
        (
          SELECT row_to_json(vl)
          FROM (
            SELECT * FROM video_links v
            WHERE v.player_id = p.id
            ORDER BY v.is_featured DESC, v.created_at DESC
            LIMIT 1
          ) vl
        ) AS featured_video
      FROM players p
      LEFT JOIN users u ON p.user_id = u.id
      WHERE p.is_active_search = TRUE AND COALESCE(p.consent_directory_visibility, TRUE) = TRUE
      ORDER BY
        CASE WHEN p.featured_until IS NOT NULL AND p.featured_until > NOW() THEN 0 ELSE 1 END ASC,
        p.featured_started_at DESC NULLS LAST,
        p.updated_at DESC
    `);
    return res.rows;
  }

  async setFeaturedUntil(
    playerId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<PlayerProfile | null> {
    const res = await this.pool.query(
      `UPDATE players
       SET featured_until = $2,
           featured_started_at = $3
       WHERE id = $1
       RETURNING *`,
      [playerId, featuredUntil, featuredStartedAt ?? (featuredUntil ? new Date() : null)]
    );
    return res.rows[0] || null;
  }

  async updatePlayerConsents(
    userId: string,
    consents: {
      consentDirectoryVisibility?: boolean;
      consentClubNotifications?: boolean;
      consentImageRights?: boolean;
      consentDirectWhatsapp?: boolean;
    }
  ): Promise<PlayerProfile | null> {
    const res = await this.pool.query(
      `UPDATE players
       SET consent_directory_visibility = COALESCE($2, consent_directory_visibility),
           consent_club_notifications = COALESCE($3, consent_club_notifications),
           consent_image_rights = COALESCE($4, consent_image_rights),
           consent_direct_whatsapp = COALESCE($5, consent_direct_whatsapp),
           consent_updated_at = NOW(),
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [
        userId,
        consents.consentDirectoryVisibility ?? null,
        consents.consentClubNotifications ?? null,
        consents.consentImageRights ?? null,
        consents.consentDirectWhatsapp ?? null,
      ]
    );
    return res.rows[0] || null;
  }

  async deletePlayerDataCascade(playerId: string): Promise<boolean> {
    await this.pool.query('DELETE FROM video_links WHERE player_id = $1', [playerId]);
    await this.pool.query('DELETE FROM player_experiences WHERE player_id = $1', [playerId]);
    const res = await this.pool.query('DELETE FROM players WHERE id = $1', [playerId]);
    return (res.rowCount ?? 0) > 0;
  }

  async recordPrivacyAuditLog(entry: {
    actorUserId?: string | null;
    targetUserId?: string | null;
    action: PrivacyAuditLog['action'];
    metadata?: Record<string, any>;
  }): Promise<PrivacyAuditLog> {
    const res = await this.pool.query(
      `INSERT INTO privacy_audit_logs (actor_user_id, target_user_id, action, metadata)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [entry.actorUserId || null, entry.targetUserId || null, entry.action, JSON.stringify(entry.metadata || {})]
    );
    return res.rows[0];
  }

  async getPrivacyAuditLogs(targetUserId: string): Promise<PrivacyAuditLog[]> {
    const res = await this.pool.query(
      'SELECT * FROM privacy_audit_logs WHERE target_user_id = $1 ORDER BY created_at DESC LIMIT 100',
      [targetUserId]
    );
    return res.rows;
  }
}

const pool = getDbPool();
export const defaultPlayerRepository: IPlayerRepository = pool
  ? new PgPlayerRepository(pool)
  : new MemoryPlayerRepository();
