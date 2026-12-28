import crypto from 'crypto';
import { Pool } from 'pg';
import {
  CreateJobOfferDTO,
  JobOffer,
  JobOfferStatus,
  JobOfferType,
  JobOfferWithScout,
  ListActiveJobsFilters,
  UpdateJobOfferDTO,
} from '../types/job';
import { getDbPool } from '../db/db';
import { normalizeSearchText } from '../services/trial-verification.service';

const SEARCH_SYNONYMS: Record<string, string[]> = {
  arquero: ['arquero', 'portero', 'guardameta', 'goalkeeper', 'goleiro'],
  portero: ['portero', 'arquero', 'guardameta', 'goalkeeper', 'goleiro'],
  guardameta: ['guardameta', 'arquero', 'portero', 'goalkeeper', 'goleiro'],
  goalkeeper: ['goalkeeper', 'arquero', 'portero', 'guardameta', 'goleiro'],
  goleiro: ['goleiro', 'arquero', 'portero', 'goalkeeper'],
  delantero: ['delantero', 'striker', 'forward', 'atacante', 'centroavante'],
  striker: ['striker', 'delantero', 'forward', 'atacante'],
  forward: ['forward', 'delantero', 'striker', 'atacante'],
  atacante: ['atacante', 'delantero', 'striker', 'forward'],
  volante: ['volante', 'mediocampista', 'midfielder', 'enganche'],
  mediocampista: ['mediocampista', 'volante', 'midfielder'],
  midfielder: ['midfielder', 'volante', 'mediocampista'],
  defensor: ['defensor', 'central', 'marcador', 'defender', 'zagueiro'],
  central: ['central', 'defensor', 'marcador', 'zagueiro'],
  defender: ['defender', 'defensor', 'central', 'zagueiro'],
  zagueiro: ['zagueiro', 'defensor', 'central', 'defender'],
  dt: ['dt', 'director tecnico', 'entrenador', 'coach', 'manager', 'treinador'],
  entrenador: ['entrenador', 'director tecnico', 'dt', 'coach', 'treinador'],
  coach: ['coach', 'entrenador', 'director tecnico', 'manager'],
  pf: ['pf', 'preparador fisico', 'fitness coach'],
  spain: ['spain', 'espana'],
  espana: ['espana', 'spain'],
  mexico: ['mexico'],
  brazil: ['brazil', 'brasil'],
  brasil: ['brasil', 'brazil'],
  usa: ['usa', 'estados unidos', 'united states', 'eeuu'],
  uk: ['uk', 'reino unido', 'united kingdom', 'england', 'inglaterra'],
  england: ['england', 'reino unido', 'united kingdom', 'inglaterra'],
  germany: ['germany', 'alemania', 'deutschland'],
  alemania: ['alemania', 'germany'],
  italy: ['italy', 'italia'],
  italia: ['italia', 'italy'],
  france: ['france', 'francia'],
  francia: ['francia', 'france'],
};

const COUNTRY_ALIAS_GROUPS: string[][] = [
  ['espana', 'spain'],
  ['mexico'],
  ['brasil', 'brazil'],
  ['estados unidos', 'usa', 'united states', 'eeuu'],
  ['reino unido', 'uk', 'united kingdom', 'england', 'inglaterra'],
  ['alemania', 'germany', 'deutschland'],
  ['italia', 'italy'],
  ['francia', 'france'],
  ['peru'],
  ['argentina'],
  ['chile'],
  ['colombia'],
  ['uruguay'],
  ['portugal'],
  ['canada'],
];

const REGION_COUNTRIES: Record<string, string[]> = {
  latam: [
    'argentina',
    'mexico',
    'chile',
    'peru',
    'colombia',
    'uruguay',
    'brasil',
    'brazil',
    'ecuador',
    'paraguay',
    'bolivia',
    'venezuela',
    'costa rica',
    'panama',
  ],
  europe: [
    'espana',
    'spain',
    'reino unido',
    'uk',
    'united kingdom',
    'england',
    'inglaterra',
    'alemania',
    'germany',
    'italia',
    'italy',
    'francia',
    'france',
    'portugal',
  ],
  north_america: [
    'mexico',
    'estados unidos',
    'usa',
    'united states',
    'canada',
  ],
};

function expandSearchToken(rawToken: string): string[] {
  const norm = normalizeSearchText(rawToken);
  if (!norm) return [];
  return SEARCH_SYNONYMS[norm] || [norm];
}

function expandCountryAliases(rawCountry: string): string[] {
  const norm = normalizeSearchText(rawCountry);
  if (!norm) return [];
  const group = COUNTRY_ALIAS_GROUPS.find((g) => g.includes(norm));
  return group || [norm];
}

function resolveEffectiveAge(filters?: ListActiveJobsFilters): number | null {
  if (filters?.playerAge !== undefined && filters?.playerAge !== null && !Number.isNaN(filters.playerAge)) {
    return filters.playerAge;
  }
  if (filters?.birthYear !== undefined && filters?.birthYear !== null && !Number.isNaN(filters.birthYear)) {
    const currentYear = new Date().getFullYear();
    if (filters.birthYear >= 1975 && filters.birthYear <= currentYear - 10) {
      return currentYear - filters.birthYear;
    }
  }
  return null;
}

const PG_ACCENT_FROM = 'áéíóúàèìòùäëïöüâêîôûãõñç';
const PG_ACCENT_TO = 'aeiouaeiouaeiouaeiouaonc';
function pgUnaccent(sqlExpr: string): string {
  return `translate(LOWER(COALESCE(${sqlExpr}, '')), '${PG_ACCENT_FROM}', '${PG_ACCENT_TO}')`;
}

const STAFF_KEYWORDS = [
  'director técnico',
  'director tecnico',
  'entrenador principal',
  'ayudante de campo',
  'segundo entrenador',
  'preparador físico',
  'preparador fisico',
  'entrenador de arqueros',
  'analista de video',
  'analista táctico',
  'analista tactico',
  'director deportivo',
  'coordinador de inferiores',
  'coordinador de divisiones inferiores',
  'médico deportólogo',
  'medico deportologo',
  'traumatólogo',
  'kinesiólogo',
  'kinesiologo',
  'fisioterapeuta',
  'nutricionista',
  'psicólogo deportivo',
  'psicologo deportivo',
  'masajista',
  'utilero',
  'delegado de campo',
  'chofer de plantel',
  'greenkeeper',
  'mantenimiento de césped',
  'data scout',
  'analista de datos',
  'ojeador',
  'community manager',
  'jefe de prensa',
  'gerente de marketing',
  'abogado deportivo',
];

export function resolveJobOfferType(
  job: {
    offer_type?: string | null;
    position_sought?: string | null;
    description?: string | null;
    title?: string | null;
  },
  scoutOrgName?: string | null
): JobOfferType {
  if (job.offer_type === 'prueba' || job.offer_type === 'oferta_club' || job.offer_type === 'staff') {
    return job.offer_type;
  }
  const pos = (job.position_sought || '').trim().toLowerCase();
  if (STAFF_KEYWORDS.some((kw) => pos.includes(kw))) {
    return 'staff';
  }
  const org = (scoutOrgName || '').trim().toLowerCase();
  const desc = (job.description || '').trim().toLowerCase();
  if (
    org === 'jugador libre oficial' ||
    pos.includes('prueba abierta') ||
    desc.includes('radar de pruebas')
  ) {
    return 'prueba';
  }
  return 'oferta_club';
}

export interface IJobRepository {
  create(scoutId: string, data: CreateJobOfferDTO): Promise<JobOffer>;
  update(id: string, data: UpdateJobOfferDTO): Promise<JobOffer | null>;
  updateStatus(id: string, status: JobOfferStatus): Promise<JobOffer | null>;
  findById(id: string): Promise<JobOffer | null>;
  findWithScoutById(id: string): Promise<JobOfferWithScout | null>;
  findByScoutId(scoutId: string, status?: JobOfferStatus): Promise<JobOfferWithScout[]>;
  listActive(filters?: ListActiveJobsFilters): Promise<{ items: JobOfferWithScout[]; total: number }>;
  setFeaturedUntil?(
    jobId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<JobOffer | null>;
  listAllForAdmin?(): Promise<JobOfferWithScout[]>;
}

export class MemoryJobRepository implements IJobRepository {
  private jobs: Map<string, JobOffer> = new Map();
  private scoutGetter?: (scoutId: string) => Promise<any | null>;

  constructor(scoutGetter?: (scoutId: string) => Promise<any | null>) {
    this.scoutGetter = scoutGetter;
  }

  setScoutGetter(scoutGetter: (scoutId: string) => Promise<any | null>) {
    this.scoutGetter = scoutGetter;
  }

  async create(scoutId: string, data: CreateJobOfferDTO): Promise<JobOffer> {
    const now = new Date();
    const posLower = (data.positionSought || '').toLowerCase();
    const defaultType: JobOfferType =
      data.offerType ||
      (STAFF_KEYWORDS.some((kw) => posLower.includes(kw))
        ? 'staff'
        : posLower.includes('prueba abierta')
        ? 'prueba'
        : 'oferta_club');
    const newJob: JobOffer = {
      id: crypto.randomUUID(),
      scout_id: scoutId,
      title: data.title,
      description: data.description,
      position_sought: data.positionSought,
      min_age: data.minAge,
      max_age: data.maxAge,
      preferred_foot: data.preferredFoot || 'Cualquiera',
      location_city: data.locationCity,
      location_country: data.locationCountry,
      location_state: data.locationState || null,
      location_address: data.locationAddress || null,
      compensation_type: data.compensationType,
      offer_type: defaultType,
      staff_department: data.staffDepartment || null,
      target_gender: data.targetGender || (defaultType === 'staff' ? 'mixto' : 'masculino'),
      application_type: data.applicationType || 'in_app',
      application_url: data.applicationUrl || null,
      contact_whatsapp: data.contactWhatsapp || null,
      contact_email: data.contactEmail || null,
      flyer_image_url: data.flyerImageUrl || null,
      status: 'active',
      deadline: data.deadline || null,
      created_at: now,
      updated_at: now,
    };
    this.jobs.set(newJob.id, newJob);
    return { ...newJob };
  }

  async update(id: string, data: UpdateJobOfferDTO): Promise<JobOffer | null> {
    const job = this.jobs.get(id);
    if (!job) return null;

    const updated: JobOffer = {
      ...job,
      title: data.title !== undefined ? data.title : job.title,
      description: data.description !== undefined ? data.description : job.description,
      position_sought: data.positionSought !== undefined ? data.positionSought : job.position_sought,
      min_age: data.minAge !== undefined ? data.minAge : job.min_age,
      max_age: data.maxAge !== undefined ? data.maxAge : job.max_age,
      preferred_foot: data.preferredFoot !== undefined ? data.preferredFoot : job.preferred_foot,
      location_city: data.locationCity !== undefined ? data.locationCity : job.location_city,
      location_country: data.locationCountry !== undefined ? data.locationCountry : job.location_country,
      location_state: data.locationState !== undefined ? data.locationState : job.location_state,
      location_address: data.locationAddress !== undefined ? data.locationAddress : job.location_address,
      compensation_type: data.compensationType !== undefined ? data.compensationType : job.compensation_type,
      offer_type: data.offerType !== undefined ? data.offerType : job.offer_type,
      staff_department: data.staffDepartment !== undefined ? data.staffDepartment : job.staff_department,
      target_gender: data.targetGender !== undefined ? data.targetGender : (job.target_gender ?? 'masculino'),
      application_type: data.applicationType !== undefined ? data.applicationType : job.application_type,
      application_url: data.applicationUrl !== undefined ? data.applicationUrl : job.application_url,
      contact_whatsapp: data.contactWhatsapp !== undefined ? data.contactWhatsapp : job.contact_whatsapp,
      contact_email: data.contactEmail !== undefined ? data.contactEmail : job.contact_email,
      flyer_image_url: data.flyerImageUrl !== undefined ? data.flyerImageUrl : job.flyer_image_url,
      status: data.status !== undefined ? data.status : job.status,
      deadline: data.deadline !== undefined ? data.deadline : job.deadline,
      updated_at: new Date(),
    };
    this.jobs.set(id, updated);
    return { ...updated };
  }

  async updateStatus(id: string, status: JobOfferStatus): Promise<JobOffer | null> {
    return this.update(id, { status });
  }

  async findById(id: string): Promise<JobOffer | null> {
    const job = this.jobs.get(id);
    return job ? { ...job } : null;
  }

  async findWithScoutById(id: string): Promise<JobOfferWithScout | null> {
    const job = this.jobs.get(id);
    if (!job) return null;

    let scoutData = this.scoutGetter ? await this.scoutGetter(job.scout_id) : null;
    if (!scoutData) {
      scoutData = {
        id: job.scout_id,
        organization_name: 'Club / Entidad Deportiva',
        scout_type: 'club',
        city: job.location_city,
        country: job.location_country,
        website_or_social: null,
        contact_phone: null,
        is_verified: true,
      };
    }

    return {
      ...job,
      offer_type: resolveJobOfferType(job, scoutData?.organization_name),
      scout: scoutData,
      applications_count: 0,
    };
  }

  async findByScoutId(scoutId: string, status?: JobOfferStatus): Promise<JobOfferWithScout[]> {
    const results: JobOfferWithScout[] = [];
    const scoutData = this.scoutGetter ? await this.scoutGetter(scoutId) : null;

    for (const job of this.jobs.values()) {
      if (job.scout_id === scoutId) {
        if (!status || job.status === status) {
          const resolvedScout = scoutData || {
            id: scoutId,
            organization_name: 'Mi Club / Entidad',
            scout_type: 'club',
            city: job.location_city,
            country: job.location_country,
            website_or_social: null,
            contact_phone: null,
            is_verified: true,
          };
          results.push({
            ...job,
            offer_type: resolveJobOfferType(job, resolvedScout.organization_name),
            scout: resolvedScout,
            applications_count: 0,
          });
        }
      }
    }

    return results.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }

  async listActive(filters?: ListActiveJobsFilters): Promise<{ items: JobOfferWithScout[]; total: number }> {
    const todayIso = new Date().toISOString().slice(0, 10);
    const effectiveAge = resolveEffectiveAge(filters);
    const candidates: JobOfferWithScout[] = [];
    for (const job of this.jobs.values()) {
      if (job.status === 'active') {
        if (job.deadline && String(job.deadline).slice(0, 10) < todayIso) {
          continue;
        }
        const withScout = await this.findWithScoutById(job.id);
        if (!withScout) continue;

        if (filters?.q && filters.q.trim().length > 0) {
          const haystack = normalizeSearchText(
            [
              withScout.title,
              withScout.position_sought,
              withScout.location_city,
              withScout.location_state || '',
              withScout.location_country,
              withScout.location_address || '',
              withScout.description,
              withScout.scout?.organization_name || '',
            ].join(' ')
          );
          const tokens = normalizeSearchText(filters.q)
            .split(' ')
            .filter((t) => t.length > 0);
          const allTokensMatched = tokens.every((token) => {
            const variants = expandSearchToken(token);
            return variants.some((v) => haystack.includes(v));
          });
          if (!allTokensMatched) {
            continue;
          }
        }

        if (
          filters?.offerType === 'prueba' ||
          filters?.offerType === 'oferta_club' ||
          filters?.offerType === 'staff'
        ) {
          const resolvedType = resolveJobOfferType(withScout, withScout.scout?.organization_name);
          if (resolvedType !== filters.offerType) {
            continue;
          }
        }

        if (filters?.staffDepartment) {
          const dept = filters.staffDepartment.toLowerCase();
          const jobDept = (withScout.staff_department || '').toLowerCase();
          const jobPos = (withScout.position_sought || '').toLowerCase();
          const jobDesc = (withScout.description || '').toLowerCase();
          if (!jobDept.includes(dept) && !jobPos.includes(dept) && !jobDesc.includes(dept)) {
            continue;
          }
        }

        if (filters?.targetGender === 'masculino' || filters?.targetGender === 'femenino') {
          const resolvedType = resolveJobOfferType(withScout, withScout.scout?.organization_name);
          const resolvedTargetGender =
            withScout.target_gender || (resolvedType === 'staff' ? 'mixto' : 'masculino');
          if (resolvedTargetGender !== 'mixto' && resolvedTargetGender !== filters.targetGender) {
            continue;
          }
        }

        if (filters?.position) {
          const filterPos = filters.position.toLowerCase();
          const jobPos = withScout.position_sought.toLowerCase();
          const isAllPositions = jobPos.includes('todas');
          if (!jobPos.includes(filterPos) && !isAllPositions) {
            continue;
          }
        }

        if (filters?.compensationType && withScout.compensation_type !== filters.compensationType) {
          continue;
        }

        if (filters?.city && !normalizeSearchText(withScout.location_city).includes(normalizeSearchText(filters.city))) {
          continue;
        }
        if (filters?.country && filters.country.trim().length > 0) {
          const jobCountryNorm = normalizeSearchText(withScout.location_country);
          const aliases = expandCountryAliases(filters.country);
          if (!aliases.some((alias) => jobCountryNorm.includes(alias))) {
            continue;
          }
        }
        if (filters?.region && REGION_COUNTRIES[filters.region]) {
          const jobCountryNorm = normalizeSearchText(withScout.location_country);
          const regionList = REGION_COUNTRIES[filters.region];
          if (!regionList.some((c) => jobCountryNorm.includes(c))) {
            continue;
          }
        }

        if (effectiveAge !== null) {
          if (effectiveAge < withScout.min_age || effectiveAge > withScout.max_age) {
            continue;
          }
        }

        if (filters?.scoutType && withScout.scout?.scout_type !== filters.scoutType) {
          continue;
        }

        if (filters?.onlyVerified && !withScout.scout?.is_verified) {
          continue;
        }

        if (filters?.closingSoon && !withScout.deadline) {
          continue;
        }

        candidates.push(withScout);
      }
    }

    if (filters?.sortBy === 'closing_soon') {
      candidates.sort((a, b) => {
        if (!a.deadline && !b.deadline) return b.created_at.getTime() - a.created_at.getTime();
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      });
    } else {
      const nowMs = Date.now();
      candidates.sort((a, b) => {
        const aFeat = a.featured_until && new Date(a.featured_until).getTime() > nowMs ? 1 : 0;
        const bFeat = b.featured_until && new Date(b.featured_until).getTime() > nowMs ? 1 : 0;
        if (aFeat !== bFeat) return bFeat - aFeat;
        if (aFeat && bFeat) {
          const aStart = a.featured_started_at ? new Date(a.featured_started_at).getTime() : 0;
          const bStart = b.featured_started_at ? new Date(b.featured_started_at).getTime() : 0;
          if (aStart !== bStart) return bStart - aStart;
        }
        return b.created_at.getTime() - a.created_at.getTime();
      });
    }

    const total = candidates.length;
    const offset = filters?.offset || 0;
    const limit = filters?.limit || 15;
    const items = candidates.slice(offset, offset + limit);

    return { items, total };
  }

  async setFeaturedUntil(
    jobId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<JobOffer | null> {
    const existing = this.jobs.get(jobId);
    if (!existing) return null;
    existing.featured_until = featuredUntil;
    existing.featured_started_at = featuredStartedAt ?? (featuredUntil ? new Date() : null);
    this.jobs.set(jobId, existing);
    return { ...existing };
  }

  async listAllForAdmin(): Promise<JobOfferWithScout[]> {
    const results: JobOfferWithScout[] = [];
    for (const job of this.jobs.values()) {
      const withScout = await this.findWithScoutById(job.id);
      if (withScout) results.push(withScout);
    }
    return results.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }

  clear(): void {
    this.jobs.clear();
  }
}

export class PgJobRepository implements IJobRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) throw new Error('No se pudo inicializar la conexión con PostgreSQL para JobRepository');
    this.pool = p;
  }

  async create(scoutId: string, data: CreateJobOfferDTO): Promise<JobOffer> {
    const posLower = (data.positionSought || '').toLowerCase();
    const resolvedType: JobOfferType =
      data.offerType ||
      (STAFF_KEYWORDS.some((kw) => posLower.includes(kw))
        ? 'staff'
        : posLower.includes('prueba abierta')
        ? 'prueba'
        : 'oferta_club');
    const resolvedStaffDepartment =
      resolvedType === 'staff' ? data.staffDepartment || null : data.staffDepartment || null;

    const query = `
      INSERT INTO job_offers (
        scout_id,
        title,
        description,
        position_sought,
        min_age,
        max_age,
        preferred_foot,
        location_city,
        location_country,
        location_state,
        location_address,
        compensation_type,
        offer_type,
        staff_department,
        target_gender,
        application_type,
        application_url,
        contact_whatsapp,
        contact_email,
        flyer_image_url,
        status,
        deadline
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 'active', $21
      )
      RETURNING *
    `;
    const resolvedTargetGender =
      data.targetGender || (resolvedType === 'staff' ? 'mixto' : 'masculino');
    const values = [
      scoutId,
      data.title,
      data.description,
      data.positionSought,
      data.minAge,
      data.maxAge,
      data.preferredFoot || 'Cualquiera',
      data.locationCity,
      data.locationCountry,
      data.locationState || null,
      data.locationAddress || null,
      data.compensationType,
      resolvedType,
      resolvedStaffDepartment,
      resolvedTargetGender,
      data.applicationType || 'in_app',
      data.applicationUrl || null,
      data.contactWhatsapp || null,
      data.contactEmail || null,
      data.flyerImageUrl || null,
      data.deadline || null,
    ];
    const res = await this.pool.query(query, values);
    return res.rows[0];
  }

  async update(id: string, data: UpdateJobOfferDTO): Promise<JobOffer | null> {
    const current = await this.findById(id);
    if (!current) return null;

    const query = `
      UPDATE job_offers SET
        title = $1,
        description = $2,
        position_sought = $3,
        min_age = $4,
        max_age = $5,
        preferred_foot = $6,
        location_city = $7,
        location_country = $8,
        location_state = $9,
        location_address = $10,
        compensation_type = $11,
        offer_type = $12,
        staff_department = $13,
        target_gender = $14,
        application_type = $15,
        application_url = $16,
        contact_whatsapp = $17,
        contact_email = $18,
        flyer_image_url = $19,
        status = $20,
        deadline = $21,
        updated_at = NOW()
      WHERE id = $22
      RETURNING *
    `;
    const values = [
      data.title !== undefined ? data.title : current.title,
      data.description !== undefined ? data.description : current.description,
      data.positionSought !== undefined ? data.positionSought : current.position_sought,
      data.minAge !== undefined ? data.minAge : current.min_age,
      data.maxAge !== undefined ? data.maxAge : current.max_age,
      data.preferredFoot !== undefined ? data.preferredFoot : current.preferred_foot,
      data.locationCity !== undefined ? data.locationCity : current.location_city,
      data.locationCountry !== undefined ? data.locationCountry : current.location_country,
      data.locationState !== undefined ? (data.locationState || null) : (current.location_state ?? null),
      data.locationAddress !== undefined ? (data.locationAddress || null) : (current.location_address ?? null),
      data.compensationType !== undefined ? data.compensationType : current.compensation_type,
      data.offerType !== undefined ? data.offerType : (current.offer_type ?? null),
      data.staffDepartment !== undefined ? (data.staffDepartment || null) : (current.staff_department ?? null),
      data.targetGender !== undefined ? data.targetGender : (current.target_gender ?? (current.offer_type === 'staff' ? 'mixto' : 'masculino')),
      data.applicationType !== undefined ? data.applicationType : (current.application_type ?? 'in_app'),
      data.applicationUrl !== undefined ? (data.applicationUrl || null) : (current.application_url ?? null),
      data.contactWhatsapp !== undefined ? (data.contactWhatsapp || null) : (current.contact_whatsapp ?? null),
      data.contactEmail !== undefined ? (data.contactEmail || null) : (current.contact_email ?? null),
      data.flyerImageUrl !== undefined ? (data.flyerImageUrl || null) : (current.flyer_image_url ?? null),
      data.status !== undefined ? data.status : current.status,
      data.deadline !== undefined ? (data.deadline || null) : (current.deadline ?? null),
      id,
    ];
    const res = await this.pool.query(query, values);
    return res.rows.length ? res.rows[0] : null;
  }

  async updateStatus(id: string, status: JobOfferStatus): Promise<JobOffer | null> {
    const query = 'UPDATE job_offers SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *';
    const res = await this.pool.query(query, [status, id]);
    return res.rows.length ? res.rows[0] : null;
  }

  async findById(id: string): Promise<JobOffer | null> {
    const res = await this.pool.query('SELECT * FROM job_offers WHERE id = $1 LIMIT 1', [id]);
    return res.rows.length ? res.rows[0] : null;
  }

  async findWithScoutById(id: string): Promise<JobOfferWithScout | null> {
    const query = `
      SELECT 
        j.*,
        json_build_object(
          'id', s.id,
          'organization_name', s.organization_name,
          'scout_type', s.scout_type,
          'competition_category', s.competition_category,
          'city', s.city,
          'country', s.country,
          'website_or_social', s.website_or_social,
          'contact_phone', s.contact_phone,
          'is_verified', s.is_verified,
          'avatar_url', u.avatar_url
        ) AS scout,
        (SELECT COUNT(*)::int FROM applications a WHERE a.job_offer_id = j.id) AS applications_count
      FROM job_offers j
      JOIN scouts s ON j.scout_id = s.id
      LEFT JOIN users u ON s.user_id = u.id
      WHERE j.id = $1
      LIMIT 1
    `;
    const res = await this.pool.query(query, [id]);
    return res.rows.length ? res.rows[0] : null;
  }

  async findByScoutId(scoutId: string, status?: JobOfferStatus): Promise<JobOfferWithScout[]> {
    let query = `
      SELECT 
        j.*,
        json_build_object(
          'id', s.id,
          'organization_name', s.organization_name,
          'scout_type', s.scout_type,
          'competition_category', s.competition_category,
          'city', s.city,
          'country', s.country,
          'website_or_social', s.website_or_social,
          'contact_phone', s.contact_phone,
          'is_verified', s.is_verified,
          'avatar_url', u.avatar_url
        ) AS scout,
        (SELECT COUNT(*)::int FROM applications a WHERE a.job_offer_id = j.id) AS applications_count
      FROM job_offers j
      JOIN scouts s ON j.scout_id = s.id
      LEFT JOIN users u ON s.user_id = u.id
      WHERE j.scout_id = $1
    `;
    const values: any[] = [scoutId];

    if (status) {
      query += ' AND j.status = $2';
      values.push(status);
    }

    query += ' ORDER BY j.created_at DESC';
    const res = await this.pool.query(query, values);
    return res.rows;
  }

  async listActive(filters?: ListActiveJobsFilters): Promise<{ items: JobOfferWithScout[]; total: number }> {
    const where = [
      "j.status = 'active'",
      '(j.deadline IS NULL OR j.deadline >= CURRENT_DATE)',
    ];
    const values: any[] = [];
    let idx = 1;

    if (filters?.q && filters.q.trim().length > 0) {
      const tokens = normalizeSearchText(filters.q)
        .split(' ')
        .filter((t) => t.length > 0)
        .slice(0, 8);
      if (tokens.length > 0) {
        const haystackExpr = pgUnaccent(
          "COALESCE(j.title, '') || ' ' || COALESCE(j.position_sought, '') || ' ' || COALESCE(j.location_city, '') || ' ' || COALESCE(j.location_state, '') || ' ' || COALESCE(j.location_country, '') || ' ' || COALESCE(j.location_address, '') || ' ' || COALESCE(j.description, '') || ' ' || COALESCE(s.organization_name, '')"
        );
        for (const token of tokens) {
          const variants = expandSearchToken(token);
          const orClauses = variants.map((variant) => {
            values.push(`%${variant}%`);
            return `${haystackExpr} LIKE $${idx++}`;
          });
          where.push(`(${orClauses.join(' OR ')})`);
        }
      }
    }

    // DT-24 + Bolsa de Staff: Filtro por Tipo de Publicación ('prueba' | 'oferta_club' | 'staff')
    if (
      filters?.offerType === 'prueba' ||
      filters?.offerType === 'oferta_club' ||
      filters?.offerType === 'staff'
    ) {
      where.push(
        `COALESCE(j.offer_type, CASE WHEN j.position_sought ILIKE '%director técnico%' OR j.position_sought ILIKE '%preparador físico%' OR j.position_sought ILIKE '%analista de video%' OR j.position_sought ILIKE '%kinesiólogo%' OR j.position_sought ILIKE '%utilero%' OR j.position_sought ILIKE '%entrenador de arqueros%' OR j.position_sought ILIKE '%ayudante de campo%' THEN 'staff' WHEN s.organization_name = 'Jugador Libre Oficial' OR j.position_sought ILIKE '%prueba abierta%' OR j.description ILIKE '%RADAR DE PRUEBAS%' THEN 'prueba' ELSE 'oferta_club' END) = $${idx++}`
      );
      values.push(filters.offerType);
    }

    if (filters?.staffDepartment && filters.staffDepartment.trim().length > 0) {
      where.push(
        `(COALESCE(j.staff_department, '') ILIKE $${idx} OR j.position_sought ILIKE $${idx} OR j.description ILIKE $${idx})`
      );
      values.push(`%${filters.staffDepartment.trim()}%`);
      idx++;
    }

    if (filters?.targetGender === 'masculino' || filters?.targetGender === 'femenino') {
      where.push(
        `COALESCE(j.target_gender, CASE WHEN j.offer_type = 'staff' THEN 'mixto' ELSE 'masculino' END) IN ($${idx++}, 'mixto')`
      );
      values.push(filters.targetGender);
    }

    if (filters?.position) {
      where.push(`(j.position_sought ILIKE $${idx} OR j.position_sought ILIKE '%todas%')`);
      values.push(`%${filters.position}%`);
      idx++;
    }

    if (filters?.compensationType) {
      where.push(`j.compensation_type = $${idx++}`);
      values.push(filters.compensationType);
    }

    if (filters?.state && filters.state.trim().length > 0) {
      const rawState = filters.state.trim();
      const cleanState = rawState.replace(/\([^)]*\)/g, '').trim();
      if (rawState.toLowerCase().includes('caba') || rawState.toLowerCase().includes('ciudad autónoma')) {
        where.push(`(j.location_state ILIKE $${idx} OR j.location_city ILIKE $${idx} OR j.location_state ILIKE '%CABA%' OR j.location_city ILIKE '%CABA%')`);
        values.push(`%${cleanState || 'Buenos Aires'}%`);
        idx++;
      } else {
        where.push(`(j.location_state ILIKE $${idx} OR j.location_city ILIKE $${idx})`);
        values.push(`%${cleanState || rawState}%`);
        idx++;
      }
    }
    if (filters?.city && filters.city.trim().length > 0) {
      const rawCity = filters.city.trim();
      const cleanCity = rawCity.replace(/\([^)]*\)/g, '').trim();
      where.push(`(j.location_city ILIKE $${idx} OR COALESCE(j.location_address, '') ILIKE $${idx})`);
      values.push(`%${cleanCity || rawCity}%`);
      idx++;
    }
    if (filters?.country && filters.country.trim().length > 0) {
      const aliases = expandCountryAliases(filters.country);
      const countryExpr = pgUnaccent('j.location_country');
      const clauses = aliases.map((alias) => {
        values.push(`%${alias}%`);
        return `${countryExpr} LIKE $${idx++}`;
      });
      where.push(`(${clauses.join(' OR ')})`);
    }
    if (filters?.region && REGION_COUNTRIES[filters.region]) {
      const countryExpr = pgUnaccent('j.location_country');
      const regionClauses = REGION_COUNTRIES[filters.region].map((countryName) => {
        values.push(`%${countryName}%`);
        return `${countryExpr} LIKE $${idx++}`;
      });
      where.push(`(${regionClauses.join(' OR ')})`);
    }

    const effectiveAge = resolveEffectiveAge(filters);
    if (effectiveAge !== null) {
      where.push(`j.min_age <= $${idx} AND j.max_age >= $${idx}`);
      values.push(effectiveAge);
      idx++;
    }

    if (filters?.scoutType) {
      if (filters.scoutType === 'agencia') {
        where.push(`s.scout_type IN ('agencia', 'agente', 'independiente')`);
      } else if (filters.scoutType === 'club') {
        where.push(`(s.scout_type = 'club' OR s.organization_name = 'Jugador Libre Oficial')`);
      } else {
        where.push(`s.scout_type = $${idx++}`);
        values.push(filters.scoutType);
      }
    }
    if (filters?.onlyVerified) {
      where.push(`s.is_verified = TRUE`);
    }
    if (filters?.closingSoon) {
      where.push(`j.deadline IS NOT NULL`);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const countRes = await this.pool.query(
      `SELECT COUNT(*)::int as count FROM job_offers j JOIN scouts s ON j.scout_id = s.id ${whereClause}`,
      values
    );
    const total = countRes.rows[0].count;

    const limit = filters?.limit || 15;
    const offset = filters?.offset || 0;
    const orderBy =
      filters?.sortBy === 'closing_soon'
        ? 'j.deadline ASC NULLS LAST, j.created_at DESC'
        : 'CASE WHEN j.featured_until IS NOT NULL AND j.featured_until > NOW() THEN 0 ELSE 1 END ASC, j.featured_started_at DESC NULLS LAST, j.created_at DESC';

    const dataQuery = `
      SELECT 
        j.*,
        json_build_object(
          'id', s.id,
          'organization_name', s.organization_name,
          'scout_type', s.scout_type,
          'competition_category', s.competition_category,
          'city', s.city,
          'country', s.country,
          'website_or_social', s.website_or_social,
          'contact_phone', s.contact_phone,
          'is_verified', s.is_verified,
          'avatar_url', u.avatar_url
        ) AS scout,
        (SELECT COUNT(*)::int FROM applications a WHERE a.job_offer_id = j.id) AS applications_count
      FROM job_offers j
      JOIN scouts s ON j.scout_id = s.id
      LEFT JOIN users u ON s.user_id = u.id
      ${whereClause}
      ORDER BY ${orderBy}
      LIMIT $${idx++} OFFSET $${idx++}
    `;
    values.push(limit, offset);

    const res = await this.pool.query(dataQuery, values);
    return { items: res.rows, total };
  }

  async listAllForAdmin(): Promise<JobOfferWithScout[]> {
    const query = `
      SELECT 
        j.*,
        json_build_object(
          'id', s.id,
          'organization_name', s.organization_name,
          'scout_type', s.scout_type,
          'competition_category', s.competition_category,
          'city', s.city,
          'country', s.country,
          'website_or_social', s.website_or_social,
          'contact_phone', s.contact_phone,
          'is_verified', s.is_verified,
          'avatar_url', u.avatar_url
        ) AS scout,
        (SELECT COUNT(*)::int FROM applications a WHERE a.job_offer_id = j.id) AS applications_count
      FROM job_offers j
      JOIN scouts s ON j.scout_id = s.id
      LEFT JOIN users u ON s.user_id = u.id
      ORDER BY j.created_at DESC
    `;
    const res = await this.pool.query(query);
    return res.rows;
  }

  async setFeaturedUntil(
    jobId: string,
    featuredUntil: Date | null,
    featuredStartedAt?: Date | null
  ): Promise<JobOffer | null> {
    const res = await this.pool.query(
      `UPDATE job_offers
       SET featured_until = $2,
           featured_started_at = $3
       WHERE id = $1
       RETURNING *`,
      [jobId, featuredUntil, featuredStartedAt ?? (featuredUntil ? new Date() : null)]
    );
    return res.rows[0] || null;
  }
}

import { defaultScoutRepository } from './scout.repository';

const pool = getDbPool();
export const defaultJobRepository: IJobRepository = pool
  ? new PgJobRepository(pool)
  : new MemoryJobRepository(async (scoutId: string) => defaultScoutRepository.getProfileById(scoutId));
