import { CreateJobOfferDTO, JobOfferStatus, UpdateJobOfferDTO } from '../types/job';
import { IJobRepository, defaultJobRepository, resolveJobOfferType } from '../repositories/job.repository';
import { IScoutRepository, defaultScoutRepository } from '../repositories/scout.repository';
import { IPlayerRepository, defaultPlayerRepository } from '../repositories/player.repository';
import { getDbPool } from '../db/db';
import { createJobOfferSchema, updateJobOfferSchema } from '../utils/job-validation';

export class JobService {
  private jobRepo: IJobRepository;
  private scoutRepo: IScoutRepository;
  private playerRepo: IPlayerRepository;

  constructor(jobRepo?: IJobRepository, scoutRepo?: IScoutRepository, playerRepo?: IPlayerRepository) {
    this.jobRepo = jobRepo || defaultJobRepository;
    this.scoutRepo = scoutRepo || defaultScoutRepository;
    this.playerRepo = playerRepo || defaultPlayerRepository;
  }

  private formatJobOffer(job: any, scout?: any): any {
    const resolvedScout =
      scout ||
      (job.scout
        ? {
            id: job.scout.id,
            organizationName: job.scout.organization_name,
            scoutType: job.scout.scout_type,
            competitionCategory: job.scout.competition_category,
            city: job.scout.city,
            country: job.scout.country,
            websiteOrSocial: job.scout.website_or_social,
            contactPhone: job.scout.contact_phone,
            isVerified: job.scout.is_verified,
            avatar_url: job.scout.avatar_url || null,
          }
        : undefined);

    return {
      id: job.id,
      scoutId: job.scout_id,
      title: job.title,
      description: job.description,
      positionSought: job.position_sought,
      minAge: job.min_age,
      maxAge: job.max_age,
      preferredFoot: job.preferred_foot,
      locationCity: job.location_city,
      locationCountry: job.location_country,
      locationState: job.location_state || null,
      locationAddress: job.location_address || null,
      compensationType: job.compensation_type,
      offerType: resolveJobOfferType(job, resolvedScout?.organizationName),
      staffDepartment: job.staff_department || null,
      targetGender:
        job.target_gender ||
        (resolveJobOfferType(job, resolvedScout?.organizationName) === 'staff' ? 'mixto' : 'masculino'),
      applicationType: job.application_type || 'in_app',
      applicationUrl: job.application_url || null,
      contactWhatsapp: job.contact_whatsapp || null,
      contactEmail: job.contact_email || null,
      flyerImageUrl: job.flyer_image_url || null,
      status: job.status,
      deadline: job.deadline
        ? job.deadline instanceof Date
          ? job.deadline.toISOString().split('T')[0]
          : String(job.deadline).split('T')[0]
        : null,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
      isFeatured: Boolean(
        job.featured_until && new Date(job.featured_until).getTime() > Date.now()
      ),
      featuredUntil:
        job.featured_until && new Date(job.featured_until).getTime() > Date.now()
          ? new Date(job.featured_until).toISOString()
          : null,
      applicationsCount: job.applications_count || 0,
      scout: resolvedScout,
    };
  }

  /**
   * US-4.1: Publicar nueva búsqueda de jugadores
   */
  async createJobOffer(userId: string, data: CreateJobOfferDTO): Promise<any> {
    const scout = await this.scoutRepo.getProfileByUserId(userId);
    if (!scout) {
      const error: any = new Error(
        'Debes completar tu perfil institucional de club/agente antes de publicar convocatorias.'
      );
      error.statusCode = 400;
      throw error;
    }

    const validated = createJobOfferSchema.parse(data);
    const job = await this.jobRepo.create(scout.id, validated as any);

    return this.formatJobOffer(job, {
      id: scout.id,
      organizationName: scout.organization_name,
      scoutType: scout.scout_type,
      competitionCategory: scout.competition_category,
      city: scout.city,
      country: scout.country,
      websiteOrSocial: scout.website_or_social,
      contactPhone: scout.contact_phone,
      isVerified: scout.is_verified,
      avatar_url: scout.avatar_url || null,
    });
  }

  /**
   * US-4.2: Gestionar estado de convocatorias (active, paused, closed)
   */
  async updateJobStatus(userId: string, jobId: string, status: JobOfferStatus): Promise<any> {
    const scout = await this.scoutRepo.getProfileByUserId(userId);
    if (!scout) {
      const error: any = new Error('No posees permisos para modificar esta búsqueda.');
      error.statusCode = 403;
      throw error;
    }

    const existing = await this.jobRepo.findById(jobId);
    if (!existing) {
      const error: any = new Error('Convocatoria no encontrada.');
      error.statusCode = 404;
      throw error;
    }

    if (existing.scout_id !== scout.id) {
      const error: any = new Error('No tienes autorización para modificar una convocatoria de otra institución.');
      error.statusCode = 403;
      throw error;
    }

    const updated = await this.jobRepo.updateStatus(jobId, status);
    return this.formatJobOffer(updated);
  }

  /**
   * Actualizar datos de la oferta
   */
  async updateJobOffer(userId: string, jobId: string, data: UpdateJobOfferDTO): Promise<any> {
    const scout = await this.scoutRepo.getProfileByUserId(userId);
    if (!scout) {
      const error: any = new Error('No posees permisos para modificar esta búsqueda.');
      error.statusCode = 403;
      throw error;
    }

    const existing = await this.jobRepo.findById(jobId);
    if (!existing) {
      const error: any = new Error('Convocatoria no encontrada.');
      error.statusCode = 404;
      throw error;
    }

    if (existing.scout_id !== scout.id) {
      const error: any = new Error('No tienes autorización para editar esta convocatoria.');
      error.statusCode = 403;
      throw error;
    }

    const validated = updateJobOfferSchema.parse(data);
    const updated = await this.jobRepo.update(jobId, validated as any);
    return this.formatJobOffer(updated);
  }

  /**
   * US-4.2: Listar mis búsquedas (para el club autenticado)
   */
  async getMyJobOffers(userId: string, status?: JobOfferStatus): Promise<any[]> {
    const scout = await this.scoutRepo.getProfileByUserId(userId);
    if (!scout) return [];

    const jobs = await this.jobRepo.findByScoutId(scout.id, status);
    return jobs.map((j) => this.formatJobOffer(j));
  }

  /**
   * Obtener detalle público de una convocatoria (US-4.3 & US-5.1)
   */
  async getJobOfferById(id: string): Promise<any> {
    const job = await this.jobRepo.findWithScoutById(id);
    if (!job) {
      const error: any = new Error('Convocatoria no encontrada.');
      error.statusCode = 404;
      throw error;
    }
    return this.formatJobOffer(job);
  }

  /**
   * Listar ofertas activas para el feed público de empleos
   */
  async listActiveJobs(filters?: any): Promise<{ items: any[]; total: number }> {
    const { items, total } = await this.jobRepo.listActive(filters);
    return {
      items: items.map((j) => this.formatJobOffer(j)),
      total,
    };
  }
}
