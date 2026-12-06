export type AdPlacementTier = 'banner_premium' | 'feed_native';
export type AdPlanDurationId = '30d' | '90d' | '180d' | '365d';
export type AdPaymentStatus = 'pending' | 'approved' | 'rejected' | 'refunded' | 'manual';
export type AdCampaignStatus =
  | 'pending_payment'
  | 'awaiting_creative'
  | 'pending_approval'
  | 'active'
  | 'paused'
  | 'rejected'
  | 'expired';

export interface AdDimensionSpec {
  allowedSizes: Array<{ width: number; height: number }>;
  label: string;
}

export const AD_IMAGE_SPECS: Record<'banner_desktop' | 'banner_mobile' | 'feed_native', AdDimensionSpec> = {
  banner_desktop: {
    allowedSizes: [
      { width: 728, height: 90 },
      { width: 1456, height: 180 },
    ],
    label: '728 x 90 px (o 1456 x 180 px)',
  },
  banner_mobile: {
    allowedSizes: [
      { width: 320, height: 100 },
      { width: 640, height: 200 },
    ],
    label: '320 x 100 px (o 640 x 200 px)',
  },
  feed_native: {
    allowedSizes: [
      { width: 300, height: 250 },
      { width: 600, height: 500 },
    ],
    label: '300 x 250 px (o 600 x 500 px)',
  },
};

export interface AdPlanOption {
  planId: AdPlanDurationId;
  durationDays: 30 | 90 | 180 | 365;
  label: string;
  discountBadge?: string;
  pricesArs: Record<AdPlacementTier, number>;
}

export const AD_PLANS: AdPlanOption[] = [
  {
    planId: '30d',
    durationDays: 30,
    label: '30 días',
    pricesArs: {
      feed_native: 15000,
      banner_premium: 35000,
    },
  },
  {
    planId: '90d',
    durationDays: 90,
    label: '90 días',
    discountBadge: '15% OFF',
    pricesArs: {
      feed_native: 38000,
      banner_premium: 90000,
    },
  },
  {
    planId: '180d',
    durationDays: 180,
    label: '180 días',
    discountBadge: '24% OFF',
    pricesArs: {
      feed_native: 68000,
      banner_premium: 160000,
    },
  },
  {
    planId: '365d',
    durationDays: 365,
    label: '365 días (Todo el año)',
    discountBadge: '33% OFF',
    pricesArs: {
      feed_native: 120000,
      banner_premium: 280000,
    },
  },
];

export interface DirectAdCampaign {
  id: string;
  accessCode: string;
  advertiserEmail: string;
  advertiserName: string;
  placementTier: AdPlacementTier;
  planId: AdPlanDurationId;
  durationDays: 30 | 90 | 180 | 365;
  amountArs: number;
  paymentStatus: AdPaymentStatus;
  mpPreferenceId: string | null;
  mpPaymentId: string | null;
  paidAt: string | null;
  adTitle: string | null;
  adDescription: string | null;
  adCtaLabel: string | null;
  adTargetUrl: string | null;
  adImageDesktopUrl: string | null;
  adImageMobileUrl: string | null;
  status: AdCampaignStatus;
  moderationNote: string | null;
  reviewedAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  impressionsCount: number;
  clicksCount: number;
  createdAt: string;
  updatedAt: string;
}

export function getAdPlanMeta(
  placementTier: AdPlacementTier,
  planId: AdPlanDurationId
): { durationDays: 30 | 90 | 180 | 365; amountArs: number; label: string } | null {
  const plan = AD_PLANS.find((p) => p.planId === planId);
  if (!plan) return null;
  const amountArs = plan.pricesArs[placementTier];
  if (!amountArs) return null;
  return {
    durationDays: plan.durationDays,
    amountArs,
    label: plan.label,
  };
}
