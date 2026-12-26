export type AdPlacementTier = 'banner_premium' | 'feed_native';
export type AdTargetSection = 'all' | 'empleos' | 'jugadores' | 'profesionales' | 'articulos';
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

export const AD_SECTION_META: Record<
  AdTargetSection,
  { id: AdTargetSection; label: string; shortLabel: string; audienceHint: string }
> = {
  empleos: {
    id: 'empleos',
    label: 'Convocatorias y Pruebas',
    shortLabel: 'Convocatorias',
    audienceHint: 'Jugadores y familias buscando pruebas abiertas, visorías y vacantes activas.',
  },
  jugadores: {
    id: 'jugadores',
    label: 'Directorio de Futbolistas',
    shortLabel: 'Jugadores',
    audienceHint: 'Scouts, agentes, DTs y clubes explorando perfiles técnicos con video y QR.',
  },
  profesionales: {
    id: 'profesionales',
    label: 'Cuerpo Técnico y Staff',
    shortLabel: 'Cuerpo Técnico',
    audienceHint: 'Entrenadores, preparadores físicos, analistas, kinesiólogos y dirigentes.',
  },
  articulos: {
    id: 'articulos',
    label: 'Editorial y Guías Deportivas',
    shortLabel: 'Editorial',
    audienceHint: 'Tráfico orgánico de Google leyendo guías de captación, nutrición y reglamento.',
  },
  all: {
    id: 'all',
    label: 'Las 4 Secciones Juntas (Pack Completo)',
    shortLabel: '4 Secciones',
    audienceHint: 'Presencia simultánea en Convocatorias, Jugadores, Cuerpo Técnico y Editorial.',
  },
};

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
  pricesArs: {
    feed_native: number;
    feed_native_all: number;
    banner_premium: number;
  };
}

export const AD_PLANS: AdPlanOption[] = [
  {
    planId: '30d',
    durationDays: 30,
    label: '30 días',
    pricesArs: {
      feed_native: 15000,
      feed_native_all: 25000,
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
      feed_native_all: 65000,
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
      feed_native_all: 115000,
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
      feed_native_all: 200000,
      banner_premium: 280000,
    },
  },
];

export interface AdBuyerUserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

export interface DirectAdCampaign {
  id: string;
  userId: string | null;
  buyerUser?: AdBuyerUserSummary | null;
  accessCode: string;
  advertiserEmail: string;
  advertiserName: string;
  placementTier: AdPlacementTier;
  targetSection: AdTargetSection;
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
  planId: AdPlanDurationId,
  targetSection: AdTargetSection = 'all'
): { durationDays: 30 | 90 | 180 | 365; amountArs: number; label: string } | null {
  const plan = AD_PLANS.find((p) => p.planId === planId);
  if (!plan) return null;
  const amountArs =
    placementTier === 'banner_premium'
      ? plan.pricesArs.banner_premium
      : targetSection === 'all'
      ? plan.pricesArs.feed_native_all
      : plan.pricesArs.feed_native;
  if (!amountArs) return null;
  return {
    durationDays: plan.durationDays,
    amountArs,
    label: plan.label,
  };
}
