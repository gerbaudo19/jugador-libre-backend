import crypto from 'crypto';
import { Pool } from 'pg';
import { getDbPool } from '../db/db';
import {
  BOOST_MAX_SLOTS_PER_DIRECTORY,
  BoostDirectorySlotStatus,
  BoostDirectoryType,
  BoostPaymentStatus,
  BoostPlanId,
  BoostTargetType,
  FeaturedBoostOrder,
  resolvePlayerBoostDirectory,
} from '../types/boost';
import { IPlayerRepository, defaultPlayerRepository } from './player.repository';
import { IJobRepository, defaultJobRepository } from './job.repository';

function generateBoostCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `JL-TOP-${suffix}`;
}

function mapBoostRow(row: any): FeaturedBoostOrder {
  return {
    id: row.id,
    accessCode: row.access_code,
    userId: row.user_id,
    ...(row.buyer_user_email
      ? {
          buyerUser: {
            id: row.user_id,
            email: row.buyer_user_email,
            firstName: row.buyer_first_name || '',
            lastName: row.buyer_last_name || '',
            role: row.buyer_user_role || '',
          },
        }
      : {}),
    targetType: row.target_type as BoostTargetType,
    playerId: row.player_id || null,
    jobId: row.job_id || null,
    directoryType: row.directory_type as BoostDirectoryType,
    targetLabel: row.target_label || '',
    buyerEmail: row.buyer_email,
    buyerName: row.buyer_name || '',
    planId: row.plan_id as BoostPlanId,
    durationDays: Number(row.duration_days) as 14 | 30,
    amountArs: Number(row.amount_ars),
    paymentStatus: row.payment_status as BoostPaymentStatus,
    mpPreferenceId: row.mp_preference_id || null,
    mpPaymentId: row.mp_payment_id || null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : null,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class BoostRepository {
  private memoryStore: Map<string, FeaturedBoostOrder> = new Map();
  private pool: Pool | null;
  private playerRepo: IPlayerRepository;
  private jobRepo: IJobRepository;
  private forceMemory: boolean;

  constructor(opts?: {
    pool?: Pool | null;
    playerRepo?: IPlayerRepository;
    jobRepo?: IJobRepository;
    forceMemory?: boolean;
  }) {
    this.forceMemory = Boolean(opts?.forceMemory);
    this.pool = this.forceMemory ? null : opts?.pool !== undefined ? opts.pool : getDbPool();
    this.playerRepo = opts?.playerRepo || defaultPlayerRepository;
    this.jobRepo = opts?.jobRepo || defaultJobRepository;
  }

  async getSlotAvailability(directoryType: BoostDirectoryType): Promise<BoostDirectorySlotStatus> {
    const maxSlots = BOOST_MAX_SLOTS_PER_DIRECTORY;

    if (!this.pool) {
      const nowMs = Date.now();
      const activeExpiries: number[] = [];

      if (directoryType === 'empleos') {
        const activeJobs = await this.jobRepo.listActive({ limit: 500, offset: 0 });
        for (const j of activeJobs.items) {
          if (j.featured_until) {
            const ms = new Date(j.featured_until).getTime();
            if (ms > nowMs) activeExpiries.push(ms);
          }
        }
      } else {
        const profiles = await this.playerRepo.getAllActiveProfiles();
        for (const p of profiles) {
          if (resolvePlayerBoostDirectory(p) !== directoryType) continue;
          if (p.featured_until) {
            const ms = new Date(p.featured_until).getTime();
            if (ms > nowMs) activeExpiries.push(ms);
          }
        }
      }

      activeExpiries.sort((a, b) => a - b);
      const occupiedSlots = Math.min(maxSlots, activeExpiries.length);
      return {
        directoryType,
        maxSlots,
        occupiedSlots,
        availableSlots: Math.max(0, maxSlots - activeExpiries.length),
        nextAvailableAt:
          activeExpiries.length >= maxSlots ? new Date(activeExpiries[0]).toISOString() : null,
      };
    }

    let res: { rows: Array<{ cnt: number; next_available: Date | null }> };
    if (directoryType === 'empleos') {
      res = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt,
                MIN(featured_until) AS next_available
         FROM public.job_offers
         WHERE status = 'active'
           AND featured_until IS NOT NULL
           AND featured_until > NOW()`
      );
    } else if (directoryType === 'profesionales') {
      res = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt,
                MIN(featured_until) AS next_available
         FROM public.players
         WHERE is_active_search = TRUE
           AND COALESCE(consent_directory_visibility, TRUE) = TRUE
           AND staff_department IS NOT NULL
           AND TRIM(staff_department) <> ''
           AND featured_until IS NOT NULL
           AND featured_until > NOW()`
      );
    } else if (directoryType === 'jugadoras') {
      res = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt,
                MIN(featured_until) AS next_available
         FROM public.players
         WHERE is_active_search = TRUE
           AND COALESCE(consent_directory_visibility, TRUE) = TRUE
           AND (staff_department IS NULL OR TRIM(staff_department) = '')
           AND COALESCE(gender, 'masculino') = 'femenino'
           AND featured_until IS NOT NULL
           AND featured_until > NOW()`
      );
    } else {
      res = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt,
                MIN(featured_until) AS next_available
         FROM public.players
         WHERE is_active_search = TRUE
           AND COALESCE(consent_directory_visibility, TRUE) = TRUE
           AND (staff_department IS NULL OR TRIM(staff_department) = '')
           AND COALESCE(gender, 'masculino') <> 'femenino'
           AND featured_until IS NOT NULL
           AND featured_until > NOW()`
      );
    }

    const rawCount = Number(res.rows[0]?.cnt || 0);
    const nextAvail = res.rows[0]?.next_available;
    return {
      directoryType,
      maxSlots,
      occupiedSlots: Math.min(maxSlots, rawCount),
      availableSlots: Math.max(0, maxSlots - rawCount),
      nextAvailableAt:
        rawCount >= maxSlots && nextAvail ? new Date(nextAvail).toISOString() : null,
    };
  }

  async getAllDirectoriesAvailability(): Promise<Record<BoostDirectoryType, BoostDirectorySlotStatus>> {
    const [empleos, jugadores, jugadoras, profesionales] = await Promise.all([
      this.getSlotAvailability('empleos'),
      this.getSlotAvailability('jugadores'),
      this.getSlotAvailability('jugadoras'),
      this.getSlotAvailability('profesionales'),
    ]);
    return { empleos, jugadores, jugadoras, profesionales };
  }

  async createOrder(input: {
    userId: string;
    targetType: BoostTargetType;
    playerId?: string | null;
    jobId?: string | null;
    directoryType: BoostDirectoryType;
    targetLabel: string;
    buyerEmail: string;
    buyerName: string;
    planId: BoostPlanId;
    durationDays: 14 | 30;
    amountArs: number;
    paymentStatus?: BoostPaymentStatus;
  }): Promise<FeaturedBoostOrder> {
    const accessCode = generateBoostCode();
    const nowIso = new Date().toISOString();

    if (!this.pool) {
      const order: FeaturedBoostOrder = {
        id: crypto.randomUUID(),
        accessCode,
        userId: input.userId,
        targetType: input.targetType,
        playerId: input.playerId || null,
        jobId: input.jobId || null,
        directoryType: input.directoryType,
        targetLabel: input.targetLabel.trim().slice(0, 160),
        buyerEmail: input.buyerEmail.trim().toLowerCase(),
        buyerName: input.buyerName.trim().slice(0, 160),
        planId: input.planId,
        durationDays: input.durationDays,
        amountArs: input.amountArs,
        paymentStatus: input.paymentStatus || 'pending',
        mpPreferenceId: null,
        mpPaymentId: null,
        paidAt: null,
        startsAt: null,
        expiresAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.memoryStore.set(order.id, order);
      return { ...order };
    }

    const res = await this.pool.query(
      `INSERT INTO public.featured_boost_orders (
        access_code, user_id, target_type, player_id, job_id,
        directory_type, target_label, buyer_email, buyer_name,
        plan_id, duration_days, amount_ars, payment_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *`,
      [
        accessCode,
        input.userId,
        input.targetType,
        input.playerId || null,
        input.jobId || null,
        input.directoryType,
        input.targetLabel.trim().slice(0, 160),
        input.buyerEmail.trim().toLowerCase(),
        input.buyerName.trim().slice(0, 160),
        input.planId,
        input.durationDays,
        input.amountArs,
        input.paymentStatus || 'pending',
      ]
    );
    return mapBoostRow(res.rows[0]);
  }

  async attachPreferenceId(orderId: string, mpPreferenceId: string): Promise<void> {
    if (!this.pool) {
      const existing = this.memoryStore.get(orderId);
      if (existing) {
        existing.mpPreferenceId = mpPreferenceId;
        existing.updatedAt = new Date().toISOString();
      }
      return;
    }

    await this.pool.query(
      `UPDATE public.featured_boost_orders
       SET mp_preference_id = $2, updated_at = NOW()
       WHERE id = $1`,
      [orderId, mpPreferenceId]
    );
  }

  async findById(orderId: string): Promise<FeaturedBoostOrder | null> {
    if (!this.pool) {
      const item = this.memoryStore.get(orderId);
      return item ? { ...item } : null;
    }
    const res = await this.pool.query(
      `SELECT o.*,
              u.email AS buyer_user_email,
              u.first_name AS buyer_first_name,
              u.last_name AS buyer_last_name,
              u.role AS buyer_user_role
       FROM public.featured_boost_orders o
       LEFT JOIN public.users u ON u.id = o.user_id
       WHERE o.id = $1
       LIMIT 1`,
      [orderId]
    );
    return res.rows[0] ? mapBoostRow(res.rows[0]) : null;
  }

  async listByUser(userId: string): Promise<FeaturedBoostOrder[]> {
    if (!this.pool) {
      return Array.from(this.memoryStore.values())
        .filter((o) => o.userId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    const res = await this.pool.query(
      `SELECT * FROM public.featured_boost_orders
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );
    return res.rows.map(mapBoostRow);
  }

  async listAllForAdmin(): Promise<FeaturedBoostOrder[]> {
    if (!this.pool) {
      return Array.from(this.memoryStore.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    const res = await this.pool.query(
      `SELECT o.*,
              u.email AS buyer_user_email,
              u.first_name AS buyer_first_name,
              u.last_name AS buyer_last_name,
              u.role AS buyer_user_role
       FROM public.featured_boost_orders o
       LEFT JOIN public.users u ON u.id = o.user_id
       ORDER BY o.created_at DESC`
    );
    return res.rows.map(mapBoostRow);
  }

  /**
   * Activa de forma idempotente una orden aprobada o manual, extendiendo `featured_until`
   * en `players` o `job_offers` para posicionarla inmediatamente en el Top 15.
   */
  async activateBoostOrder(
    orderId: string,
    paymentStatus: 'approved' | 'manual',
    mpPaymentId?: string
  ): Promise<FeaturedBoostOrder | null> {
    const order = await this.findById(orderId);
    if (!order) return null;

    // Idempotencia: si ya fue activada previamente con fecha de expiración, no duplicar días
    if (
      (order.paymentStatus === 'approved' || order.paymentStatus === 'manual') &&
      order.expiresAt
    ) {
      return order;
    }

    const now = new Date();
    let baseStart = now;

    if (!this.pool) {
      if (order.targetType === 'player' && order.playerId) {
        const profile = await this.playerRepo.getProfileById(order.playerId);
        if (profile?.featured_until && new Date(profile.featured_until).getTime() > now.getTime()) {
          baseStart = new Date(profile.featured_until);
        }
        const expiresAt = new Date(baseStart.getTime() + order.durationDays * 24 * 60 * 60 * 1000);
        if (this.playerRepo.setFeaturedUntil) {
          await this.playerRepo.setFeaturedUntil(order.playerId, expiresAt, now);
        }
        const stored = this.memoryStore.get(orderId)!;
        stored.paymentStatus = paymentStatus;
        stored.mpPaymentId = mpPaymentId || stored.mpPaymentId;
        stored.paidAt = now.toISOString();
        stored.startsAt = now.toISOString();
        stored.expiresAt = expiresAt.toISOString();
        stored.updatedAt = now.toISOString();
        return { ...stored };
      }

      if (order.targetType === 'job' && order.jobId) {
        const job = await this.jobRepo.findById(order.jobId);
        if (job?.featured_until && new Date(job.featured_until).getTime() > now.getTime()) {
          baseStart = new Date(job.featured_until);
        }
        const expiresAt = new Date(baseStart.getTime() + order.durationDays * 24 * 60 * 60 * 1000);
        if (this.jobRepo.setFeaturedUntil) {
          await this.jobRepo.setFeaturedUntil(order.jobId, expiresAt, now);
        }
        const stored = this.memoryStore.get(orderId)!;
        stored.paymentStatus = paymentStatus;
        stored.mpPaymentId = mpPaymentId || stored.mpPaymentId;
        stored.paidAt = now.toISOString();
        stored.startsAt = now.toISOString();
        stored.expiresAt = expiresAt.toISOString();
        stored.updatedAt = now.toISOString();
        return { ...stored };
      }

      return null;
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const lockedRes = await client.query(
        `SELECT * FROM public.featured_boost_orders WHERE id = $1 FOR UPDATE`,
        [orderId]
      );
      const row = lockedRes.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      if ((row.payment_status === 'approved' || row.payment_status === 'manual') && row.expires_at) {
        await client.query('COMMIT');
        return mapBoostRow(row);
      }

      let expiresAt: Date;

      if (row.target_type === 'player' && row.player_id) {
        const pRes = await client.query(
          `UPDATE public.players
           SET featured_started_at = NOW(),
               featured_until = GREATEST(COALESCE(featured_until, NOW()), NOW()) + ($2 || ' days')::interval
           WHERE id = $1
           RETURNING featured_until`,
          [row.player_id, String(row.duration_days)]
        );
        expiresAt = pRes.rows[0]?.featured_until
          ? new Date(pRes.rows[0].featured_until)
          : new Date(now.getTime() + Number(row.duration_days) * 24 * 60 * 60 * 1000);
      } else if (row.target_type === 'job' && row.job_id) {
        const jRes = await client.query(
          `UPDATE public.job_offers
           SET featured_started_at = NOW(),
               featured_until = GREATEST(COALESCE(featured_until, NOW()), NOW()) + ($2 || ' days')::interval
           WHERE id = $1
           RETURNING featured_until`,
          [row.job_id, String(row.duration_days)]
        );
        expiresAt = jRes.rows[0]?.featured_until
          ? new Date(jRes.rows[0].featured_until)
          : new Date(now.getTime() + Number(row.duration_days) * 24 * 60 * 60 * 1000);
      } else {
        expiresAt = new Date(now.getTime() + Number(row.duration_days) * 24 * 60 * 60 * 1000);
      }

      const updRes = await client.query(
        `UPDATE public.featured_boost_orders
         SET payment_status = $2,
             mp_payment_id = COALESCE($3, mp_payment_id),
             paid_at = NOW(),
             starts_at = NOW(),
             expires_at = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [orderId, paymentStatus, mpPaymentId || null, expiresAt]
      );

      await client.query('COMMIT');
      return mapBoostRow(updRes.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
