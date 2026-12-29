import crypto from 'crypto';
import { Pool } from 'pg';
import {
  SaveScoutProfileDTO,
  ScoutDirectoryFilters,
  ScoutDirectoryItem,
  ScoutProfile,
} from '../types/scout';
import { getDbPool } from '../db/db';
import { normalizeSearchText } from '../services/trial-verification.service';

export interface IScoutRepository {
  createOrUpdateProfile(userId: string, data: SaveScoutProfileDTO): Promise<ScoutProfile>;
  getProfileByUserId(userId: string): Promise<ScoutProfile | null>;
  getProfileById(scoutId: string): Promise<ScoutProfile | null>;
  verifyProfile(scoutId: string): Promise<ScoutProfile | null>;
  setVerifiedStatus?(scoutId: string, isVerified: boolean): Promise<ScoutProfile | null>;
  listAll?(): Promise<ScoutProfile[]>;
  listPublicDirectory?(
    filters?: ScoutDirectoryFilters
  ): Promise<{ items: ScoutDirectoryItem[]; total: number }>;
}

export class MemoryScoutRepository implements IScoutRepository {
  private scouts: Map<string, ScoutProfile> = new Map();
  private userGetter?: (userId: string) => Promise<any | null>;

  constructor(userGetter?: (userId: string) => Promise<any | null>) {
    this.userGetter = userGetter;
  }

  setUserGetter(getter: (userId: string) => Promise<any | null>) {
    this.userGetter = getter;
  }

  async createOrUpdateProfile(userId: string, data: SaveScoutProfileDTO): Promise<ScoutProfile> {
    let existing = await this.getProfileByUserId(userId);
    const now = new Date();
    const user = this.userGetter ? await this.userGetter(userId) : null;
    const avatarUrl = user?.avatar_url || null;

    if (existing) {
      existing = {
        ...existing,
        organization_name: data.organizationName,
        scout_type: data.scoutType,
        competition_category: data.competitionCategory || null,
        city: data.city,
        country: data.country,
        website_or_social: data.websiteOrSocial || null,
        contact_phone: data.contactPhone || null,
        bio_summary: data.bioSummary || null,
        avatar_url: avatarUrl,
        updated_at: now,
      };
      this.scouts.set(existing.id, existing);
      return { ...existing };
    }

    const newScout: ScoutProfile = {
      id: crypto.randomUUID(),
      user_id: userId,
      organization_name: data.organizationName,
      scout_type: data.scoutType,
      competition_category: data.competitionCategory || null,
      city: data.city,
      country: data.country,
      website_or_social: data.websiteOrSocial || null,
      contact_phone: data.contactPhone || null,
      bio_summary: data.bioSummary || null,
      is_verified: false,
      avatar_url: avatarUrl,
      created_at: now,
      updated_at: now,
    };
    this.scouts.set(newScout.id, newScout);
    return { ...newScout };
  }

  async getProfileByUserId(userId: string): Promise<ScoutProfile | null> {
    for (const scout of this.scouts.values()) {
      if (scout.user_id === userId) {
        const user = this.userGetter ? await this.userGetter(userId) : null;
        return {
          ...scout,
          avatar_url: user?.avatar_url || scout.avatar_url || null,
        };
      }
    }
    return null;
  }

  async getProfileById(scoutId: string): Promise<ScoutProfile | null> {
    const s = this.scouts.get(scoutId);
    if (!s) return null;
    const user = this.userGetter ? await this.userGetter(s.user_id) : null;
    return {
      ...s,
      avatar_url: user?.avatar_url || s.avatar_url || null,
    };
  }

  async verifyProfile(scoutId: string): Promise<ScoutProfile | null> {
    return this.setVerifiedStatus(scoutId, true);
  }

  async setVerifiedStatus(scoutId: string, isVerified: boolean): Promise<ScoutProfile | null> {
    const s = this.scouts.get(scoutId);
    if (!s) return null;
    s.is_verified = isVerified;
    s.updated_at = new Date();
    this.scouts.set(scoutId, s);
    return { ...s };
  }

  async listAll(): Promise<ScoutProfile[]> {
    return Array.from(this.scouts.values()).map((s) => ({ ...s }));
  }

  async listPublicDirectory(
    filters?: ScoutDirectoryFilters
  ): Promise<{ items: ScoutDirectoryItem[]; total: number }> {
    const items: ScoutDirectoryItem[] = [];
    for (const s of this.scouts.values()) {
      const org = (s.organization_name || '').trim();
      if (!org || org === 'Jugador Libre Oficial') continue;

      if (filters?.onlyVerified && !s.is_verified) continue;
      if (filters?.scoutType && s.scout_type !== filters.scoutType) continue;
      if (
        filters?.country &&
        !normalizeSearchText(s.country).includes(normalizeSearchText(filters.country))
      ) {
        continue;
      }
      if (filters?.q && filters.q.trim()) {
        const haystack = normalizeSearchText(
          `${s.organization_name} ${s.city} ${s.country} ${s.competition_category || ''}`
        );
        const tokens = normalizeSearchText(filters.q).split(' ').filter(Boolean);
        if (!tokens.every((t) => haystack.includes(t))) continue;
      }

      const user = this.userGetter ? await this.userGetter(s.user_id) : null;
      items.push({
        ...s,
        avatar_url: user?.avatar_url || s.avatar_url || null,
        active_jobs_count: 0,
      });
    }

    items.sort((a, b) => {
      if (a.is_verified !== b.is_verified) return a.is_verified ? -1 : 1;
      return b.updated_at.getTime() - a.updated_at.getTime();
    });

    const total = items.length;
    const offset = filters?.offset || 0;
    const limit = filters?.limit || 24;
    return {
      items: items.slice(offset, offset + limit),
      total,
    };
  }

  clear(): void {
    this.scouts.clear();
  }
}

export class PgScoutRepository implements IScoutRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar la conexión con PostgreSQL para scouts');
    }
    this.pool = p;
  }

  async createOrUpdateProfile(userId: string, data: SaveScoutProfileDTO): Promise<ScoutProfile> {
    const query = `
      INSERT INTO scouts (
        user_id, organization_name, scout_type, competition_category,
        city, country, website_or_social, contact_phone, bio_summary, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        organization_name = EXCLUDED.organization_name,
        scout_type = EXCLUDED.scout_type,
        competition_category = EXCLUDED.competition_category,
        city = EXCLUDED.city,
        country = EXCLUDED.country,
        website_or_social = EXCLUDED.website_or_social,
        contact_phone = EXCLUDED.contact_phone,
        bio_summary = EXCLUDED.bio_summary,
        updated_at = NOW()
      RETURNING *;
    `;
    const values = [
      userId,
      data.organizationName,
      data.scoutType,
      data.competitionCategory || null,
      data.city,
      data.country,
      data.websiteOrSocial || null,
      data.contactPhone || null,
      data.bioSummary || null,
    ];
    const res = await this.pool.query(query, values);
    return res.rows[0];
  }

  async getProfileByUserId(userId: string): Promise<ScoutProfile | null> {
    const query = `
      SELECT s.*, u.avatar_url 
      FROM scouts s 
      LEFT JOIN users u ON s.user_id = u.id 
      WHERE s.user_id = $1 
      LIMIT 1
    `;
    const res = await this.pool.query(query, [userId]);
    return res.rows.length ? res.rows[0] : null;
  }

  async getProfileById(scoutId: string): Promise<ScoutProfile | null> {
    const query = `
      SELECT s.*, u.avatar_url 
      FROM scouts s 
      LEFT JOIN users u ON s.user_id = u.id 
      WHERE s.id = $1 
      LIMIT 1
    `;
    const res = await this.pool.query(query, [scoutId]);
    return res.rows.length ? res.rows[0] : null;
  }

  async verifyProfile(scoutId: string): Promise<ScoutProfile | null> {
    return this.setVerifiedStatus(scoutId, true);
  }

  async setVerifiedStatus(scoutId: string, isVerified: boolean): Promise<ScoutProfile | null> {
    const res = await this.pool.query(
      'UPDATE scouts SET is_verified = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [isVerified, scoutId]
    );
    return res.rows.length ? res.rows[0] : null;
  }

  async listAll(): Promise<ScoutProfile[]> {
    const res = await this.pool.query('SELECT * FROM scouts ORDER BY created_at DESC');
    return res.rows;
  }

  async listPublicDirectory(
    filters?: ScoutDirectoryFilters
  ): Promise<{ items: ScoutDirectoryItem[]; total: number }> {
    const where: string[] = [
      "TRIM(COALESCE(s.organization_name, '')) <> ''",
      "s.organization_name <> 'Jugador Libre Oficial'",
    ];
    const values: any[] = [];
    let idx = 1;

    const unaccent = (expr: string) =>
      `translate(LOWER(COALESCE(${expr}, '')), 'áéíóúàèìòùäëïöüâêîôûãõñç', 'aeiouaeiouaeiouaeiouaonc')`;

    if (filters?.onlyVerified) {
      where.push('s.is_verified = TRUE');
    }
    if (filters?.scoutType && filters.scoutType.trim()) {
      where.push(`s.scout_type = $${idx++}`);
      values.push(filters.scoutType.trim());
    }
    if (filters?.country && filters.country.trim()) {
      where.push(`${unaccent('s.country')} LIKE $${idx++}`);
      values.push(`%${normalizeSearchText(filters.country)}%`);
    }
    if (filters?.q && filters.q.trim()) {
      const tokens = normalizeSearchText(filters.q).split(' ').filter(Boolean).slice(0, 6);
      const haystack = unaccent(
        "COALESCE(s.organization_name, '') || ' ' || COALESCE(s.city, '') || ' ' || COALESCE(s.country, '') || ' ' || COALESCE(s.competition_category, '')"
      );
      for (const token of tokens) {
        where.push(`${haystack} LIKE $${idx++}`);
        values.push(`%${token}%`);
      }
    }

    const whereClause = `WHERE ${where.join(' AND ')}`;
    const countRes = await this.pool.query(
      `SELECT COUNT(*)::int AS count FROM scouts s ${whereClause}`,
      values
    );
    const total = countRes.rows[0]?.count || 0;

    const limit = Math.min(100, Math.max(1, filters?.limit || 24));
    const offset = Math.max(0, filters?.offset || 0);

    const dataRes = await this.pool.query(
      `
      SELECT
        s.*,
        u.avatar_url,
        (
          SELECT COUNT(*)::int
          FROM job_offers j
          WHERE j.scout_id = s.id
            AND j.status = 'active'
            AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)
        ) AS active_jobs_count
      FROM scouts s
      LEFT JOIN users u ON s.user_id = u.id
      ${whereClause}
      ORDER BY s.is_verified DESC, active_jobs_count DESC, s.updated_at DESC
      LIMIT $${idx++} OFFSET $${idx++}
      `,
      [...values, limit, offset]
    );

    return {
      items: dataRes.rows,
      total,
    };
  }
}

import { defaultUserRepository } from './user.repository';

const pool = getDbPool();
export const defaultScoutRepository: IScoutRepository = pool
  ? new PgScoutRepository(pool)
  : new MemoryScoutRepository(async (userId: string) => defaultUserRepository.findById(userId));


