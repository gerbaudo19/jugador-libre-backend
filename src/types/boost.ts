export type BoostDirectoryType = 'empleos' | 'jugadores' | 'jugadoras' | 'profesionales';
export type BoostTargetType = 'player' | 'job';
export type BoostPlanId = '14d' | '30d';
export type BoostPaymentStatus = 'pending' | 'approved' | 'rejected' | 'refunded' | 'manual';

export const BOOST_MAX_SLOTS_PER_DIRECTORY = 15;

export interface BoostPlanOption {
  planId: BoostPlanId;
  durationDays: 14 | 30;
  label: string;
  amountArs: number;
  badge?: string;
}

export const BOOST_PLANS: BoostPlanOption[] = [
  {
    planId: '30d',
    durationDays: 30,
    label: '30 días en 1.ª página',
    amountArs: 10000,
    badge: 'Más elegido',
  },
  {
    planId: '14d',
    durationDays: 14,
    label: '14 días en 1.ª página',
    amountArs: 6000,
  },
];

export const BOOST_DIRECTORY_META: Record<
  BoostDirectoryType,
  {
    id: BoostDirectoryType;
    label: string;
    shortLabel: string;
    path: string;
    targetType: BoostTargetType;
    description: string;
  }
> = {
  empleos: {
    id: 'empleos',
    label: 'Convocatorias y Pruebas (/empleos)',
    shortLabel: 'Convocatorias',
    path: '/empleos',
    targetType: 'job',
    description: 'Posiciona tu prueba o búsqueda en las primeras 15 plazas de Convocatorias.',
  },
  jugadores: {
    id: 'jugadores',
    label: 'Directorio de Jugadores (/jugadores)',
    shortLabel: 'Jugadores',
    path: '/jugadores',
    targetType: 'player',
    description: 'Posiciona tu ficha técnica en las primeras 15 plazas de Jugadores Libres.',
  },
  jugadoras: {
    id: 'jugadoras',
    label: 'Directorio de Jugadoras (/jugadoras)',
    shortLabel: 'Jugadoras',
    path: '/jugadoras',
    targetType: 'player',
    description: 'Posiciona tu ficha femenina en las primeras 15 plazas de Jugadoras.',
  },
  profesionales: {
    id: 'profesionales',
    label: 'Cuerpo Técnico y Staff (/profesionales)',
    shortLabel: 'Cuerpo Técnico',
    path: '/profesionales',
    targetType: 'player',
    description: 'Posiciona tu perfil profesional en las primeras 15 plazas de Cuerpo Técnico y Staff.',
  },
};

export interface BoostDirectorySlotStatus {
  directoryType: BoostDirectoryType;
  maxSlots: number;
  occupiedSlots: number;
  availableSlots: number;
  nextAvailableAt: string | null;
}

export interface BoostBuyerUserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

export interface FeaturedBoostOrder {
  id: string;
  accessCode: string;
  userId: string;
  buyerUser?: BoostBuyerUserSummary | null;
  targetType: BoostTargetType;
  playerId: string | null;
  jobId: string | null;
  directoryType: BoostDirectoryType;
  targetLabel: string;
  buyerEmail: string;
  buyerName: string;
  planId: BoostPlanId;
  durationDays: 14 | 30;
  amountArs: number;
  paymentStatus: BoostPaymentStatus;
  mpPreferenceId: string | null;
  mpPaymentId: string | null;
  paidAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getBoostPlanMeta(planId: string): BoostPlanOption | null {
  return BOOST_PLANS.find((p) => p.planId === planId) || null;
}

export function resolvePlayerBoostDirectory(profile: {
  staff_department?: string | null;
  gender?: string | null;
}): BoostDirectoryType {
  if (profile.staff_department && String(profile.staff_department).trim() !== '') {
    return 'profesionales';
  }
  if (String(profile.gender || '').toLowerCase() === 'femenino') {
    return 'jugadoras';
  }
  return 'jugadores';
}
