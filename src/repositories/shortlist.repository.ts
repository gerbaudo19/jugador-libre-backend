import crypto from 'crypto';
import { Pool } from 'pg';
import { getDbPool } from '../db/db';

export interface ScoutShortlist {
  id: string;
  user_id: string | null;
  slug: string;
  title: string;
  club_name: string | null;
  notes: string | null;
  player_ids: string[];
  created_at: Date;
  updated_at: Date;
}

export interface CreateShortlistDTO {
  userId?: string | null;
  title: string;
  clubName?: string | null;
  notes?: string | null;
  playerIds: string[];
}

export interface IShortlistRepository {
  create(data: CreateShortlistDTO): Promise<ScoutShortlist>;
  findBySlug(slug: string): Promise<ScoutShortlist | null>;
  findById(id: string): Promise<ScoutShortlist | null>;
  listByUserId(userId: string): Promise<ScoutShortlist[]>;
  deleteById(id: string): Promise<boolean>;
}

function buildShortlistSlug(title: string): string {
  const base = (title || 'carpeta')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${base || 'carpeta'}-${suffix}`;
}

function normalizePlayerIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      seen.add(item.trim());
      if (seen.size >= 20) break;
    }
  }
  return Array.from(seen);
}

export class MemoryShortlistRepository implements IShortlistRepository {
  private items: Map<string, ScoutShortlist> = new Map();

  async create(data: CreateShortlistDTO): Promise<ScoutShortlist> {
    const now = new Date();
    const record: ScoutShortlist = {
      id: crypto.randomUUID(),
      user_id: data.userId || null,
      slug: buildShortlistSlug(data.title),
      title: data.title.trim(),
      club_name: data.clubName?.trim() || null,
      notes: data.notes?.trim() || null,
      player_ids: normalizePlayerIds(data.playerIds),
      created_at: now,
      updated_at: now,
    };
    this.items.set(record.id, record);
    return { ...record };
  }

  async findBySlug(slug: string): Promise<ScoutShortlist | null> {
    for (const item of this.items.values()) {
      if (item.slug === slug) return { ...item };
    }
    return null;
  }

  async findById(id: string): Promise<ScoutShortlist | null> {
    const item = this.items.get(id);
    return item ? { ...item } : null;
  }

  async listByUserId(userId: string): Promise<ScoutShortlist[]> {
    return Array.from(this.items.values())
      .filter((i) => i.user_id === userId)
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }

  async deleteById(id: string): Promise<boolean> {
    return this.items.delete(id);
  }

  clear(): void {
    this.items.clear();
  }
}

export class PgShortlistRepository implements IShortlistRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar PostgreSQL para shortlists');
    }
    this.pool = p;
  }

  private mapRow(row: any): ScoutShortlist {
    return {
      id: row.id,
      user_id: row.user_id || null,
      slug: row.slug,
      title: row.title,
      club_name: row.club_name || null,
      notes: row.notes || null,
      player_ids: normalizePlayerIds(row.player_ids),
      created_at: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      updated_at: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
    };
  }

  async create(data: CreateShortlistDTO): Promise<ScoutShortlist> {
    const slug = buildShortlistSlug(data.title);
    const playerIds = normalizePlayerIds(data.playerIds);
    const res = await this.pool.query(
      `
      INSERT INTO public.scout_shortlists (
        user_id, slug, title, club_name, notes, player_ids, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
      RETURNING *
      `,
      [
        data.userId || null,
        slug,
        data.title.trim(),
        data.clubName?.trim() || null,
        data.notes?.trim() || null,
        JSON.stringify(playerIds),
      ]
    );
    return this.mapRow(res.rows[0]);
  }

  async findBySlug(slug: string): Promise<ScoutShortlist | null> {
    const res = await this.pool.query(
      'SELECT * FROM public.scout_shortlists WHERE slug = $1 LIMIT 1',
      [slug]
    );
    return res.rows.length ? this.mapRow(res.rows[0]) : null;
  }

  async findById(id: string): Promise<ScoutShortlist | null> {
    const res = await this.pool.query(
      'SELECT * FROM public.scout_shortlists WHERE id = $1 LIMIT 1',
      [id]
    );
    return res.rows.length ? this.mapRow(res.rows[0]) : null;
  }

  async listByUserId(userId: string): Promise<ScoutShortlist[]> {
    const res = await this.pool.query(
      'SELECT * FROM public.scout_shortlists WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [userId]
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async deleteById(id: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM public.scout_shortlists WHERE id = $1', [id]);
    return (res.rowCount || 0) > 0;
  }
}

const pool = getDbPool();
export const defaultShortlistRepository: IShortlistRepository = pool
  ? new PgShortlistRepository(pool)
  : new MemoryShortlistRepository();
