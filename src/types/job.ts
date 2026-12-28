export function isStaffJob(job: { offer_type?: JobOfferType | null; position_sought?: string | null }): boolean {
  if (job.offer_type === 'staff') return true;
  if (!job.position_sought) return false;
  const p = job.position_sought.toLowerCase();
  return (
    p.includes('director técnico') ||
    p.includes('director tecnico') ||
    p.includes('dt') ||
    p.includes('ayudante de campo') ||
    p.includes('segundo entrenador') ||
    p.includes('preparador físico') ||
    p.includes('preparador fisico') ||
    p.includes('entrenador de arqueros') ||
    p.includes('analista de video') ||
    p.includes('analista táctico') ||
    p.includes('analista tactico') ||
    p.includes('director deportivo') ||
    p.includes('coordinador de inferiores') ||
    p.includes('kinesiólogo') ||
    p.includes('kinesiologo') ||
    p.includes('fisioterapeuta') ||
    p.includes('nutricionista') ||
    p.includes('psicólogo') ||
    p.includes('psicologo') ||
    p.includes('masajista') ||
    p.includes('utilero') ||
    p.includes('delegado') ||
    p.includes('scout') ||
    p.includes('ojeador') ||
    p.includes('community manager') ||
    p.includes('abogado deportivo')
  );
}

export type CompensationType = 'sueldo' | 'viaticos' | 'hospedaje' | 'amateur';
export type JobOfferStatus = 'active' | 'paused' | 'closed';
export type JobOfferType = 'prueba' | 'oferta_club' | 'staff';
export type JobTargetGender = 'masculino' | 'femenino' | 'mixto';
export type ApplicationActionType = 'in_app' | 'google_form' | 'whatsapp' | 'email' | 'in_person';

export interface JobOffer {
  id: string;
  scout_id: string;
  title: string;
  description: string;
  position_sought: string;
  min_age: number;
  max_age: number;
  preferred_foot: 'Cualquiera' | 'Derecha' | 'Izquierda' | 'Ambidiestro';
  location_city: string;
  location_country: string;
  location_state?: string | null;
  location_address?: string | null;
  compensation_type: CompensationType;
  offer_type?: JobOfferType | null;
  target_gender?: JobTargetGender | null;
  staff_department?: string | null;
  application_type?: ApplicationActionType | null;
  application_url?: string | null;
  contact_whatsapp?: string | null;
  contact_email?: string | null;
  flyer_image_url?: string | null;
  status: JobOfferStatus;
  deadline?: string | null;
  featured_until?: Date | string | null;
  featured_started_at?: Date | string | null;
  created_at: Date;
  updated_at: Date;
}

export interface JobOfferWithScout extends JobOffer {
  scout: {
    id: string;
    organization_name: string;
    scout_type: string;
    competition_category?: string | null;
    city: string;
    country: string;
    website_or_social?: string | null;
    contact_phone?: string | null;
    is_verified: boolean;
    avatar_url?: string | null;
  };
  applications_count?: number;
}

export interface CreateJobOfferDTO {
  title: string;
  description: string;
  positionSought: string;
  minAge: number;
  maxAge: number;
  preferredFoot?: 'Cualquiera' | 'Derecha' | 'Izquierda' | 'Ambidiestro';
  locationCity: string;
  locationCountry: string;
  locationState?: string;
  locationAddress?: string;
  compensationType: CompensationType;
  offerType?: JobOfferType;
  targetGender?: JobTargetGender;
  staffDepartment?: string;
  applicationType?: ApplicationActionType;
  applicationUrl?: string;
  contactWhatsapp?: string;
  contactEmail?: string;
  flyerImageUrl?: string;
  deadline?: string;
}

export interface UpdateJobOfferDTO extends Partial<CreateJobOfferDTO> {
  status?: JobOfferStatus;
}

export interface ListActiveJobsFilters {
  q?: string;
  position?: string;
  compensationType?: string;
  offerType?: JobOfferType | string;
  targetGender?: JobTargetGender | string;
  staffDepartment?: string;
  city?: string;
  state?: string;
  country?: string;
  region?: string;
  playerAge?: number;
  birthYear?: number;
  scoutType?: string;
  onlyVerified?: boolean;
  closingSoon?: boolean;
  sortBy?: 'recent' | 'closing_soon';
  limit?: number;
  offset?: number;
}
