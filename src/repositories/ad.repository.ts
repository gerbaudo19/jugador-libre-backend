import crypto from 'crypto';
import { getDbPool } from '../db/db';
import {
  AdCampaignStatus,
  AdPaymentStatus,
  AdPlacementTier,
  AdPlanDurationId,
  DirectAdCampaign,
} from '../types/ad';

export interface AudienceStats {
  totalPlayers: number;
  totalClubsAndScouts: number;
  activeOpportunities: number;
  totalProfileViews: number;
}

function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `JL-AD-${suffix}`;
}

function mapRow(row: any): DirectAdCampaign {
  return {
    id: row.id,
    accessCode: row.access_code,
    advertiserEmail: row.advertiser_email,
    advertiserName: row.advertiser_name,
    placementTier: row.placement_tier,
    planId: row.plan_id,
    durationDays: Number(row.duration_days) as 30 | 90 | 180 | 365,
    amountArs: Number(row.amount_ars),
    paymentStatus: row.payment_status,
    mpPreferenceId: row.mp_preference_id || null,
    mpPaymentId: row.mp_payment_id || null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    adTitle: row.ad_title || null,
    adDescription: row.ad_description || null,
    adCtaLabel: row.ad_cta_label || null,
    adTargetUrl: row.ad_target_url || null,
    adImageDesktopUrl: row.ad_image_desktop_url || null,
    adImageMobileUrl: row.ad_image_mobile_url || null,
    status: row.status,
    moderationNote: row.moderation_note || null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : null,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    impressionsCount: Number(row.impressions_count || 0),
    clicksCount: Number(row.clicks_count || 0),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class AdRepository {
  private memoryStore: Map<string, DirectAdCampaign> = new Map();

  async countOccupiedSlots(placementTier: AdPlacementTier): Promise<{ occupied: number; nextAvailableAt: string | null }> {
    const pool = getDbPool();
    if (!pool) {
      const now = Date.now();
      const occupied = Array.from(this.memoryStore.values()).filter(
        (c) =>
          c.placementTier === placementTier &&
          (c.status === 'active' || c.status === 'pending_approval' || c.status === 'awaiting_creative') &&
          (!c.expiresAt || new Date(c.expiresAt).getTime() > now)
      );
      const expiring = occupied
        .filter((c) => c.expiresAt)
        .sort((a, b) => new Date(a.expiresAt!).getTime() - new Date(b.expiresAt!).getTime());
      return {
        occupied: occupied.length,
        nextAvailableAt: expiring[0]?.expiresAt || null,
      };
    }

    const res = await pool.query(
      `SELECT COUNT(*)::int AS cnt, MIN(expires_at) AS next_exp
       FROM public.direct_ad_campaigns
       WHERE placement_tier = $1
         AND status IN ('active', 'pending_approval', 'awaiting_creative')
         AND (expires_at IS NULL OR expires_at > NOW())`,
      [placementTier]
    );

    return {
      occupied: Number(res.rows[0]?.cnt || 0),
      nextAvailableAt: res.rows[0]?.next_exp ? new Date(res.rows[0].next_exp).toISOString() : null,
    };
  }

  async createCampaign(input: {
    advertiserEmail: string;
    advertiserName: string;
    placementTier: AdPlacementTier;
    planId: AdPlanDurationId;
    durationDays: 30 | 90 | 180 | 365;
    amountArs: number;
    paymentStatus?: AdPaymentStatus;
    status?: AdCampaignStatus;
  }): Promise<DirectAdCampaign> {
    const id = crypto.randomUUID();
    const accessCode = generateAccessCode();
    const nowIso = new Date().toISOString();
    const paymentStatus = input.paymentStatus || 'pending';
    const status = input.status || 'pending_payment';

    const pool = getDbPool();
    if (!pool) {
      const item: DirectAdCampaign = {
        id,
        accessCode,
        advertiserEmail: input.advertiserEmail.toLowerCase().trim(),
        advertiserName: input.advertiserName.trim(),
        placementTier: input.placementTier,
        planId: input.planId,
        durationDays: input.durationDays,
        amountArs: input.amountArs,
        paymentStatus,
        mpPreferenceId: null,
        mpPaymentId: null,
        paidAt: paymentStatus === 'manual' || paymentStatus === 'approved' ? nowIso : null,
        adTitle: null,
        adDescription: null,
        adCtaLabel: null,
        adTargetUrl: null,
        adImageDesktopUrl: null,
        adImageMobileUrl: null,
        status,
        moderationNote: null,
        reviewedAt: null,
        startsAt: null,
        expiresAt: null,
        impressionsCount: 0,
        clicksCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.memoryStore.set(id, item);
      return item;
    }

    const res = await pool.query(
      `INSERT INTO public.direct_ad_campaigns (
        id, access_code, advertiser_email, advertiser_name,
        placement_tier, plan_id, duration_days, amount_ars,
        payment_status, paid_at, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        id,
        accessCode,
        input.advertiserEmail.toLowerCase().trim(),
        input.advertiserName.trim(),
        input.placementTier,
        input.planId,
        input.durationDays,
        input.amountArs,
        paymentStatus,
        paymentStatus === 'manual' || paymentStatus === 'approved' ? new Date() : null,
        status,
      ]
    );

    return mapRow(res.rows[0]);
  }

  async attachPreferenceId(campaignId: string, preferenceId: string): Promise<void> {
    const pool = getDbPool();
    if (!pool) {
      const existing = this.memoryStore.get(campaignId);
      if (existing) {
        existing.mpPreferenceId = preferenceId;
        existing.updatedAt = new Date().toISOString();
      }
      return;
    }

    await pool.query(
      `UPDATE public.direct_ad_campaigns SET mp_preference_id = $2, updated_at = NOW() WHERE id = $1`,
      [campaignId, preferenceId]
    );
  }

  async findById(id: string): Promise<DirectAdCampaign | null> {
    const pool = getDbPool();
    if (!pool) {
      return this.memoryStore.get(id) || null;
    }

    const res = await pool.query(`SELECT * FROM public.direct_ad_campaigns WHERE id = $1 LIMIT 1`, [id]);
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  async findByAccessCode(code: string, email?: string): Promise<DirectAdCampaign | null> {
    const cleanCode = code.trim().toUpperCase();
    const cleanEmail = email?.trim().toLowerCase();

    const pool = getDbPool();
    if (!pool) {
      for (const item of this.memoryStore.values()) {
        if (item.accessCode.toUpperCase() === cleanCode) {
          if (cleanEmail && item.advertiserEmail.toLowerCase() !== cleanEmail) return null;
          return item;
        }
      }
      return null;
    }

    const res = cleanEmail
      ? await pool.query(
          `SELECT * FROM public.direct_ad_campaigns WHERE UPPER(access_code) = $1 AND LOWER(advertiser_email) = $2 LIMIT 1`,
          [cleanCode, cleanEmail]
        )
      : await pool.query(
          `SELECT * FROM public.direct_ad_campaigns WHERE UPPER(access_code) = $1 LIMIT 1`,
          [cleanCode]
        );

    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  async markPaymentApproved(campaignId: string, mpPaymentId: string): Promise<DirectAdCampaign | null> {
    const pool = getDbPool();
    if (!pool) {
      const existing = this.memoryStore.get(campaignId);
      if (!existing) return null;
      existing.paymentStatus = 'approved';
      existing.mpPaymentId = mpPaymentId;
      existing.paidAt = existing.paidAt || new Date().toISOString();
      if (existing.status === 'pending_payment') {
        existing.status = 'awaiting_creative';
      }
      existing.updatedAt = new Date().toISOString();
      return existing;
    }

    const res = await pool.query(
      `UPDATE public.direct_ad_campaigns
       SET payment_status = 'approved',
           mp_payment_id = $2,
           paid_at = COALESCE(paid_at, NOW()),
           status = CASE WHEN status = 'pending_payment' THEN 'awaiting_creative' ELSE status END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [campaignId, mpPaymentId]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  async saveCreativeForApproval(
    campaignId: string,
    creative: {
      adTitle: string;
      adDescription: string;
      adCtaLabel: string;
      adTargetUrl: string;
      adImageDesktopUrl?: string | null;
      adImageMobileUrl?: string | null;
    }
  ): Promise<DirectAdCampaign | null> {
    const pool = getDbPool();
    if (!pool) {
      const existing = this.memoryStore.get(campaignId);
      if (!existing) return null;
      existing.adTitle = creative.adTitle;
      existing.adDescription = creative.adDescription;
      existing.adCtaLabel = creative.adCtaLabel;
      existing.adTargetUrl = creative.adTargetUrl;
      if (creative.adImageDesktopUrl) existing.adImageDesktopUrl = creative.adImageDesktopUrl;
      if (creative.adImageMobileUrl) existing.adImageMobileUrl = creative.adImageMobileUrl;
      existing.status = 'pending_approval';
      existing.moderationNote = null;
      existing.updatedAt = new Date().toISOString();
      return existing;
    }

    const res = await pool.query(
      `UPDATE public.direct_ad_campaigns
       SET ad_title = $2,
           ad_description = $3,
           ad_cta_label = $4,
           ad_target_url = $5,
           ad_image_desktop_url = COALESCE($6, ad_image_desktop_url),
           ad_image_mobile_url = COALESCE($7, ad_image_mobile_url),
           status = 'pending_approval',
           moderation_note = NULL,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        campaignId,
        creative.adTitle,
        creative.adDescription,
        creative.adCtaLabel,
        creative.adTargetUrl,
        creative.adImageDesktopUrl || null,
        creative.adImageMobileUrl || null,
      ]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  async moderateCampaign(
    campaignId: string,
    action: 'approve' | 'reject' | 'pause' | 'resume',
    note?: string
  ): Promise<DirectAdCampaign | null> {
    const existing = await this.findById(campaignId);
    if (!existing) return null;

    const pool = getDbPool();
    if (!pool) {
      const now = new Date();
      if (action === 'approve') {
        existing.status = 'active';
        existing.reviewedAt = now.toISOString();
        existing.moderationNote = note || null;
        if (!existing.startsAt || !existing.expiresAt) {
          existing.startsAt = now.toISOString();
          existing.expiresAt = new Date(
            now.getTime() + existing.durationDays * 24 * 60 * 60 * 1000
          ).toISOString();
        }
      } else if (action === 'reject') {
        existing.status = 'rejected';
        existing.reviewedAt = now.toISOString();
        existing.moderationNote = note || 'No cumple con las políticas de publicación.';
      } else if (action === 'pause') {
        existing.status = 'paused';
        existing.moderationNote = note || existing.moderationNote;
      } else if (action === 'resume') {
        existing.status = 'active';
      }
      existing.updatedAt = now.toISOString();
      return existing;
    }

    if (action === 'approve') {
      const res = await pool.query(
        `UPDATE public.direct_ad_campaigns
         SET status = 'active',
             reviewed_at = NOW(),
             moderation_note = $2,
             starts_at = COALESCE(starts_at, NOW()),
             expires_at = COALESCE(expires_at, NOW() + (duration_days || ' days')::interval),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [campaignId, note || null]
      );
      return res.rows[0] ? mapRow(res.rows[0]) : null;
    }

    if (action === 'reject') {
      const res = await pool.query(
        `UPDATE public.direct_ad_campaigns
         SET status = 'rejected',
             reviewed_at = NOW(),
             moderation_note = $2,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [campaignId, note || 'La creatividad no cumple con las políticas de Jugador Libre.']
      );
      return res.rows[0] ? mapRow(res.rows[0]) : null;
    }

    const nextStatus = action === 'pause' ? 'paused' : 'active';
    const res = await pool.query(
      `UPDATE public.direct_ad_campaigns
       SET status = $2,
           moderation_note = COALESCE($3, moderation_note),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [campaignId, nextStatus, note || null]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  async getActiveCampaigns(): Promise<DirectAdCampaign[]> {
    const pool = getDbPool();
    if (!pool) {
      const now = Date.now();
      return Array.from(this.memoryStore.values()).filter(
        (c) => c.status === 'active' && (!c.expiresAt || new Date(c.expiresAt).getTime() > now)
      );
    }

    const res = await pool.query(
      `SELECT * FROM public.direct_ad_campaigns
       WHERE status = 'active'
         AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY created_at ASC`
    );
    return res.rows.map(mapRow);
  }

  async listAllForAdmin(): Promise<DirectAdCampaign[]> {
    const pool = getDbPool();
    if (!pool) {
      return Array.from(this.memoryStore.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    const res = await pool.query(
      `SELECT * FROM public.direct_ad_campaigns
       ORDER BY
         CASE WHEN status = 'pending_approval' THEN 0
              WHEN status = 'active' THEN 1
              ELSE 2 END,
         created_at DESC`
    );
    return res.rows.map(mapRow);
  }

  async incrementMetric(campaignId: string, field: 'impressions' | 'clicks'): Promise<void> {
    const pool = getDbPool();
    if (!pool) {
      const existing = this.memoryStore.get(campaignId);
      if (!existing) return;
      if (field === 'impressions') existing.impressionsCount += 1;
      else existing.clicksCount += 1;
      return;
    }

    const col = field === 'impressions' ? 'impressions_count' : 'clicks_count';
    await pool.query(
      `UPDATE public.direct_ad_campaigns SET ${col} = ${col} + 1 WHERE id = $1 AND status = 'active'`,
      [campaignId]
    );
  }

  async getAudienceStats(): Promise<AudienceStats> {
    const pool = getDbPool();
    if (!pool) {
      return {
        totalPlayers: 120,
        totalClubsAndScouts: 18,
        activeOpportunities: 25,
        totalProfileViews: 1450,
      };
    }

    const [playersRes, scoutsRes, jobsRes, viewsRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.player_profiles`).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.scout_profiles`).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.job_offers WHERE status = 'active'`).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.player_profile_views`).catch(() => ({ rows: [{ cnt: 0 }] })),
    ]);

    return {
      totalPlayers: Number(playersRes.rows[0]?.cnt || 0),
      totalClubsAndScouts: Number(scoutsRes.rows[0]?.cnt || 0),
      activeOpportunities: Number(jobsRes.rows[0]?.cnt || 0),
      totalProfileViews: Number(viewsRes.rows[0]?.cnt || 0),
    };
  }
}
