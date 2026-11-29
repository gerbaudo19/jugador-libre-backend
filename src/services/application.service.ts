import { IApplicationRepository } from '../repositories/application.repository';
import { IPlayerRepository } from '../repositories/player.repository';
import { IJobRepository } from '../repositories/job.repository';
import { isStaffJob } from '../types/job';
import { IScoutRepository } from '../repositories/scout.repository';
import {
  INotificationRepository,
  defaultNotificationRepository,
} from '../repositories/notification.repository';
import { IEmailService, defaultEmailService } from './email.service';
import { IUserRepository, defaultUserRepository } from '../repositories/user.repository';
import {
  Application,
  ApplicationStatus,
  ApplicationWithDetails,
  CandidateFilterQuery,
  CreateApplicationDTO,
  PlayerApplicationItem,
} from '../types/application';

export class ApplicationService {
  constructor(
    private appRepo: IApplicationRepository,
    private playerRepo: IPlayerRepository,
    private jobRepo: IJobRepository,
    private scoutRepo?: IScoutRepository,
    private notificationRepo: INotificationRepository = defaultNotificationRepository,
    private emailService: IEmailService = defaultEmailService,
    private userRepo: IUserRepository = defaultUserRepository
  ) {}

  /**
   * US-6.1: Postulación con Ficha Técnica (1-Click Apply)
   */
  async applyToJob(userId: string, data: CreateApplicationDTO): Promise<Application> {
    // 1. Obtener perfil de jugador
    const player = await this.playerRepo.getProfileByUserId(userId);
    if (!player) {
      throw new Error('Debes completar los datos básicos de tu ficha técnica antes de postularte');
    }

    // CA 6.1.2: Validación de datos biométricos mínimos obligatorios (edad/birth_date, posición, pierna hábil)
    const isStaff = !!player.staff_department;
    if (!player.birth_date || !player.primary_position || (!isStaff && !player.preferred_foot)) {
      throw new Error('Debes completar los datos básicos de tu ficha técnica antes de postularte');
    }

    // CA 6.1.1: Comprobar que la oferta exista y esté activa
    const job = await this.jobRepo.findById(data.jobOfferId);
    if (!job) {
      throw new Error('La convocatoria no existe');
    }
    if (job.status !== 'active') {
      throw new Error('Esta convocatoria no está activa y no acepta postulaciones');
    }

    // Restricción cruzada: Jugadores a puestos de jugador, Staff a puestos de staff
    const isStaffOpportunity = isStaffJob(job);
    if (isStaffOpportunity && !isStaff) {
      throw new Error(
        'Esta búsqueda es exclusiva para Staff Técnico y Profesionales. Si integras un cuerpo técnico, completa tu Ficha de Staff para postularte.'
      );
    }
    if (!isStaffOpportunity && isStaff) {
      throw new Error(
        'Esta convocatoria deportiva es exclusiva para Futbolistas. Para postularte a pruebas deportivas, accede con un perfil de Jugador.'
      );
    }

    // CA 6.1.1: Campo opcional para mensaje breve de máx. 300 caracteres
    if (data.coverMessage && data.coverMessage.trim().length > 300) {
      throw new Error('El mensaje de postulación no puede exceder los 300 caracteres');
    }

    // CA 6.1.3: Prevención de postulaciones duplicadas
    const existing = await this.appRepo.findByJobAndPlayer(data.jobOfferId, player.id);
    if (existing) {
      throw new Error('Ya te has postulado a esta búsqueda');
    }

    const created = await this.appRepo.create(player.id, {
      jobOfferId: data.jobOfferId,
      coverMessage: data.coverMessage?.trim() || undefined,
    });

    // DT-12: Emitir notificación interna al club/reclutador dueño de la búsqueda
    try {
      if (this.scoutRepo) {
        const scout = await this.scoutRepo.getProfileById(job.scout_id);
        if (scout) {
          await this.notificationRepo.create({
            userId: scout.user_id,
            type: 'application_received',
            title: `Nuevo postulante: ${player.first_name} ${player.last_name}`,
            message: `Se postuló como ${player.primary_position} a tu búsqueda "${job.title}".`,
            link: `/club/candidatos/${job.id}`,
          });
        }
      }
    } catch {
      // No interrumpir flujo principal si falla notificación secundaria
    }

    return created;
  }

  /**
   * Verificar estado de postulación de un jugador a un empleo
   */
  async getApplicationStatusForJob(
    userId: string,
    jobOfferId: string
  ): Promise<{ hasApplied: boolean; application: Application | null }> {
    const player = await this.playerRepo.getProfileByUserId(userId);
    if (!player) {
      return { hasApplied: false, application: null };
    }

    const app = await this.appRepo.findByJobAndPlayer(jobOfferId, player.id);
    return {
      hasApplied: !!app,
      application: app,
    };
  }

  /**
   * US-6.3: Seguimiento de Solicitudes del Jugador ("Mis Solicitudes")
   */
  async getPlayerApplications(userId: string): Promise<PlayerApplicationItem[]> {
    const player = await this.playerRepo.getProfileByUserId(userId);
    if (!player) {
      return [];
    }

    return this.appRepo.listByPlayer(player.id);
  }

  /**
   * US-6.2: Panel de Gestión de Candidatos para el Club / Agente
   */
  async getJobCandidates(
    scoutUserId: string,
    jobOfferId: string,
    filters?: CandidateFilterQuery
  ): Promise<ApplicationWithDetails[]> {
    // Verificar que la búsqueda pertenezca a este reclutador
    const job = await this.jobRepo.findById(jobOfferId);
    if (!job) {
      throw new Error('Convocatoria no encontrada');
    }

    if (this.scoutRepo) {
      const scout = await this.scoutRepo.getProfileByUserId(scoutUserId);
      if (!scout || job.scout_id !== scout.id) {
        throw new Error('No tienes permisos para ver los candidatos de esta convocatoria');
      }
    }

    return this.appRepo.listByJob(jobOfferId, filters);
  }

  /**
   * CA 6.2.1: Embudo de estados del candidato
   * (recibido -> revision -> preseleccionado -> descartado)
   */
  async updateCandidateStatus(
    scoutUserId: string,
    applicationId: string,
    status: ApplicationStatus
  ): Promise<Application> {
    const validStatuses: ApplicationStatus[] = ['recibido', 'revision', 'preseleccionado', 'descartado'];
    if (!validStatuses.includes(status)) {
      throw new Error('Estado de postulación inválido');
    }

    const application = await this.appRepo.findById(applicationId);
    if (!application) {
      throw new Error('Postulación no encontrada');
    }

    const job = await this.jobRepo.findById(application.job_offer_id);
    if (!job) {
      throw new Error('Convocatoria no encontrada');
    }

    if (this.scoutRepo) {
      const scout = await this.scoutRepo.getProfileByUserId(scoutUserId);
      if (!scout || job.scout_id !== scout.id) {
        throw new Error('No tienes permisos para gestionar este candidato');
      }
    }

    const updated = await this.appRepo.updateStatus(applicationId, status);
    if (!updated) {
      throw new Error('No se pudo actualizar el estado');
    }

    // DT-12 & DT-16: Notificar al jugador in-app y por correo transaccional
    try {
      const player = await this.playerRepo.getProfileById(application.player_id);
      const scout = this.scoutRepo ? await this.scoutRepo.getProfileById(job.scout_id) : null;
      const clubName = scout?.organization_name || 'El Club / Entidad';

      if (player) {
        const statusText: Record<ApplicationStatus, string> = {
          recibido: 'Recibida',
          revision: 'En Revisión por el Cuerpo Técnico',
          preseleccionado: '¡Preseleccionado para Prueba Deportiva!',
          descartado: 'Proceso finalizado',
        };
        await this.notificationRepo.create({
          userId: player.user_id,
          type: 'application_status_changed',
          title: `Estado actualizado: ${statusText[status]}`,
          message: `${clubName} actualizó tu postulación en "${job.title}" a: ${statusText[status]}.`,
          link: '/mis-solicitudes',
        });

        const playerUser = await this.userRepo.findById(player.user_id);
        if (playerUser?.email && this.emailService.sendApplicationStatusEmail) {
          await this.emailService.sendApplicationStatusEmail({
            to: playerUser.email,
            playerName: `${player.first_name} ${player.last_name}`,
            jobTitle: job.title,
            clubName,
            status,
          });
        }
      }
    } catch {
      // No interrumpir si falla notificación secundaria
    }

    return updated;
  }

  /**
   * DT-11 (RF-18): Solicitud Directa Club ➔ Jugador ("Invitación a Prueba")
   */
  async invitePlayerToJob(
    scoutUserId: string,
    data: { playerId: string; jobOfferId: string; message?: string }
  ): Promise<Application> {
    const player =
      (await this.playerRepo.getProfileById(data.playerId)) ||
      (await this.playerRepo.getProfileByUserId(data.playerId));
    if (!player) {
      throw new Error('Jugador no encontrado');
    }

    if (player.consent_club_notifications === false) {
      throw new Error(
        'El futbolista ha desactivado la recepción de invitaciones directas en sus preferencias de privacidad'
      );
    }

    const job = await this.jobRepo.findById(data.jobOfferId);
    if (!job) {
      throw new Error('La convocatoria seleccionada no existe');
    }
    if (job.status !== 'active') {
      throw new Error('Solo puedes invitar jugadores a convocatorias activas');
    }

    let clubName = 'Club / Reclutador Verificado';
    if (this.scoutRepo) {
      const scout = await this.scoutRepo.getProfileByUserId(scoutUserId);
      if (!scout || job.scout_id !== scout.id) {
        throw new Error('No tienes permisos para invitar a esta convocatoria');
      }
      clubName = scout.organization_name;
    }

    const existing = await this.appRepo.findByJobAndPlayer(job.id, player.id);
    if (existing) {
      throw new Error('El jugador ya está postulado o invitado a esta convocatoria');
    }

    const customNote = data.message?.trim()
      ? `[INVITACIÓN DIRECTA DE ${clubName.toUpperCase()}]: ${data.message.trim().slice(0, 220)}`
      : `[INVITACIÓN DIRECTA DE ${clubName.toUpperCase()}] Has sido invitado a presentarte a esta prueba.`;

    const created = await this.appRepo.create(player.id, {
      jobOfferId: job.id,
      coverMessage: customNote,
    });

    // Promover automáticamente a 'preseleccionado' por tratarse de invitación directa del club
    const promoted = (await this.appRepo.updateStatus(created.id, 'preseleccionado')) || created;

    // DT-12 & DT-16: Emitir notificación in-app y correo de invitación
    try {
      await this.notificationRepo.create({
        userId: player.user_id,
        type: 'club_invitation',
        title: `¡${clubName} te invitó a una prueba!`,
        message: `Fuiste invitado directamente a la convocatoria "${job.title}".`,
        link: '/mis-solicitudes',
      });

      const playerUser = await this.userRepo.findById(player.user_id);
      if (playerUser?.email && this.emailService.sendClubInvitationEmail) {
        await this.emailService.sendClubInvitationEmail({
          to: playerUser.email,
          playerName: `${player.first_name} ${player.last_name}`,
          jobTitle: job.title,
          clubName,
          message: data.message,
        });
      }
    } catch {
      // No interrumpir flujo principal
    }

    return promoted;
  }
}
