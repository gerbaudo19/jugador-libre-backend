import crypto from 'crypto';
import {
  CompletePlayerProfile,
  PlayerDataExportBundle,
  PlayerExperience,
  PlayerProfile,
  SaveExperienceDTO,
  SavePlayerProfileDTO,
  SaveVideoLinkDTO,
  VideoLink,
} from '../types/player';
import { IPlayerRepository, defaultPlayerRepository } from '../repositories/player.repository';
import { IUserRepository, defaultUserRepository } from '../repositories/user.repository';
import { IApplicationRepository, defaultApplicationRepository } from '../repositories/application.repository';
import {
  saveExperienceSchema,
  savePlayerProfileSchema,
  saveVideoLinkSchema,
} from '../utils/player-validation';
import { validateAndCleanVideoUrl } from '../utils/video-validator';

export class PlayerService {
  private playerRepo: IPlayerRepository;
  private userRepo: IUserRepository;
  private appRepo: IApplicationRepository;

  constructor(
    playerRepo?: IPlayerRepository,
    userRepo?: IUserRepository,
    appRepo?: IApplicationRepository
  ) {
    this.playerRepo = playerRepo || defaultPlayerRepository;
    this.userRepo = userRepo || defaultUserRepository;
    this.appRepo = appRepo || defaultApplicationRepository;
  }

  calculateAge(birthDateStr: string): number {
    const raw = String(birthDateStr || '').trim();
    const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const birthYear = ymdMatch ? parseInt(ymdMatch[1], 10) : new Date(raw).getFullYear();
    const birthMonth = ymdMatch ? parseInt(ymdMatch[2], 10) - 1 : new Date(raw).getMonth();
    const birthDay = ymdMatch ? parseInt(ymdMatch[3], 10) : new Date(raw).getDate();

    const today = new Date();
    let age = today.getFullYear() - birthYear;
    const m = today.getMonth() - birthMonth;
    if (m < 0 || (m === 0 && today.getDate() < birthDay)) {
      age--;
    }
    return age;
  }

  private isProfileCurrentlyFeatured(profile: PlayerProfile): boolean {
    if (!profile.featured_until) return false;
    const ms = new Date(profile.featured_until).getTime();
    return !Number.isNaN(ms) && ms > Date.now();
  }

  private async buildCompleteProfile(profile: PlayerProfile): Promise<CompletePlayerProfile> {
    const experiences = await this.playerRepo.getExperiences(profile.id);
    const videos = await this.playerRepo.getVideoLinks(profile.id);
    const featured_video = videos.find((v) => v.is_featured) || (videos.length > 0 ? videos[0] : null);
    const age = this.calculateAge(profile.birth_date);
    const is_featured = this.isProfileCurrentlyFeatured(profile);

    return {
      ...profile,
      age,
      experiences,
      videos,
      featured_video,
      is_featured,
      featured_until: is_featured && profile.featured_until ? new Date(profile.featured_until).toISOString() : null,
    };
  }

  /**
   * US-2.1: Guardar o actualizar datos biométricos, posición y consentimientos (Ley 25.326)
   */
  async saveProfile(userId: string, data: SavePlayerProfileDTO): Promise<CompletePlayerProfile> {
    const validated = savePlayerProfileSchema.parse(data);
    const profile = await this.playerRepo.createOrUpdateProfile(userId, validated as any);

    // Mantener sincronizado el rol del usuario ('player' <-> 'staff') al guardar ficha de DT/Staff o Jugador
    if (this.userRepo.updateRole) {
      try {
        const currentUser = await this.userRepo.findById(userId);
        if (currentUser && (currentUser.role === 'player' || currentUser.role === 'staff')) {
          const desiredRole = validated.staffDepartment ? 'staff' : 'player';
          if (currentUser.role !== desiredRole) {
            await this.userRepo.updateRole(userId, desiredRole);
          }
        }
      } catch {
        // No bloquear el guardado del perfil si falla la sincronización auxiliar del rol
      }
    }

    if (this.playerRepo.recordPrivacyAuditLog) {
      await this.playerRepo.recordPrivacyAuditLog({
        actorUserId: userId,
        targetUserId: userId,
        action: 'CONSENT_UPDATED',
        metadata: {
          consent_directory_visibility: profile.consent_directory_visibility ?? true,
          consent_club_notifications: profile.consent_club_notifications ?? true,
          consent_image_rights: profile.consent_image_rights ?? true,
          consent_direct_whatsapp: profile.consent_direct_whatsapp ?? true,
          has_guardian_data: Boolean(profile.guardian_name || profile.guardian_dni),
        },
      });
    }

    return this.buildCompleteProfile(profile);
  }

  /**
   * Obtener perfil del usuario autenticado
   */
  async getMyProfile(userId: string): Promise<CompletePlayerProfile | null> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) return null;
    return this.buildCompleteProfile(profile);
  }

  /**
   * Actualizar preferencias de privacidad y consentimientos del jugador
   */
  async updateMyConsents(
    userId: string,
    consents: {
      consentDirectoryVisibility?: boolean;
      consentClubNotifications?: boolean;
      consentImageRights?: boolean;
      consentDirectWhatsapp?: boolean;
    }
  ): Promise<{
    consent_directory_visibility: boolean;
    consent_club_notifications: boolean;
    consent_image_rights: boolean;
    consent_direct_whatsapp: boolean;
    consent_updated_at: string;
  }> {
    let updated: PlayerProfile | null = null;
    if (this.playerRepo.updatePlayerConsents) {
      updated = await this.playerRepo.updatePlayerConsents(userId, consents);
    }

    const result = {
      consent_directory_visibility:
        updated?.consent_directory_visibility ?? consents.consentDirectoryVisibility ?? true,
      consent_club_notifications:
        updated?.consent_club_notifications ?? consents.consentClubNotifications ?? true,
      consent_image_rights:
        updated?.consent_image_rights ?? consents.consentImageRights ?? true,
      consent_direct_whatsapp:
        updated?.consent_direct_whatsapp ?? consents.consentDirectWhatsapp ?? true,
      consent_updated_at: new Date().toISOString(),
    };

    if (this.playerRepo.recordPrivacyAuditLog) {
      await this.playerRepo.recordPrivacyAuditLog({
        actorUserId: userId,
        targetUserId: userId,
        action: 'CONSENT_UPDATED',
        metadata: result,
      });
    }

    return result;
  }

  /**
   * Generar enlace de contacto directo de WhatsApp (CA 7.2.1)
   */
  generateWhatsAppLink(phone: string, playerName: string, jobTitle?: string, scoutClubName?: string): string {
    const cleanPhone = phone.replace(/[^\d]/g, '');
    let text = `Hola ${playerName}, vimos tu perfil en Jugador Libre`;
    if (jobTitle) {
      text += ` para la búsqueda ${jobTitle}`;
    }
    if (scoutClubName) {
      text += ` de ${scoutClubName}`;
    }
    text += ' y nos gustaría coordinar una prueba deportiva.';

    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
  }

  /**
   * US-2.4 & US-7.1: Ficha Técnica Visual - Perfil público por ID o UserID con protección de privacidad (CA 7.1.2 y OWASP BOPLA)
   */
  async getPublicProfile(
    id: string,
    viewerUser?: { id: string; role: string }
  ): Promise<CompletePlayerProfile> {
    let profile = await this.playerRepo.getProfileById(id);
    if (!profile) {
      profile = await this.playerRepo.getProfileByUserId(id);
    }

    if (!profile) {
      const error: any = new Error('Ficha técnica de jugador no encontrada');
      error.statusCode = 404;
      throw error;
    }

    const complete = await this.buildCompleteProfile(profile);

    // Control de acceso RBAC + ABAC al teléfono de contacto (Resolución AAIP 47/2018 y OWASP API3:2023 BOPLA)
    const isOwner = Boolean(viewerUser && viewerUser.id === profile.user_id);
    const isAdmin = Boolean(viewerUser && viewerUser.role === 'admin');
    const isScout = Boolean(viewerUser && viewerUser.role === 'scout');

    // El jugador puede decidir si permite contacto directo de cualquier club o solo tras postulación
    const allowsDirectClubWhatsapp = profile.consent_direct_whatsapp ?? true;
    const canViewContact = Boolean(isOwner || isAdmin || (isScout && allowsDirectClubWhatsapp));

    if (isScout && canViewContact && this.playerRepo.recordPrivacyAuditLog) {
      await this.playerRepo.recordPrivacyAuditLog({
        actorUserId: viewerUser?.id || null,
        targetUserId: profile.user_id,
        action: 'CONTACT_VIEWED',
        metadata: { player_id: profile.id },
      });
    }

    // Control de acceso a redes personales para menores Sub-18 (oculto para visitantes anónimos)
    const isUnder18 = complete.age < 18;
    const canViewPersonalSocial = !isUnder18 || canViewContact;
    const canViewSportsLinks = !isUnder18 || Boolean(complete.guardian_name || canViewContact);

    return {
      ...complete,
      can_view_contact: canViewContact,
      phone_whatsapp: canViewContact ? complete.phone_whatsapp : null,
      guardian_dni: isOwner || isAdmin ? complete.guardian_dni : null,
      instagram_url: canViewPersonalSocial ? (complete.instagram_url || null) : null,
      tiktok_url: canViewPersonalSocial ? (complete.tiktok_url || null) : null,
      x_url: canViewPersonalSocial ? (complete.x_url || null) : null,
      youtube_url: canViewSportsLinks ? (complete.youtube_url || null) : null,
      stats_profile_url: canViewSportsLinks ? (complete.stats_profile_url || null) : null,
    };
  }

  /**
   * US-7.1: Directorio público de talentos con filtros avanzados (CA 7.1.1)
   */
  async searchDirectory(
    filters: import('../types/player').PlayerDirectoryFilters,
    viewerUser?: { id: string; role: string }
  ): Promise<{ items: import('../types/player').DirectoryPlayerItem[]; total: number }> {
    const allProfiles = await this.playerRepo.getAllActiveProfiles();

    const isAdmin = Boolean(viewerUser && viewerUser.role === 'admin');
    const isScout = Boolean(viewerUser && viewerUser.role === 'scout');

    const filtered = [];

    for (const profile of allProfiles) {
      const age = this.calculateAge(profile.birth_date);

      if (filters.q && filters.q.trim() !== '') {
        const qTerm = filters.q.trim().toLowerCase();
        const fullName = `${profile.first_name} ${profile.last_name}`.toLowerCase();
        const pCity = (profile.current_city || '').toLowerCase();
        const pState = (profile.current_state || '').toLowerCase();
        const pAddr = (profile.current_address || '').toLowerCase();
        const pBio = (profile.bio_summary || '').toLowerCase();
        const pPos = (profile.primary_position || '').toLowerCase();
        if (
          !fullName.includes(qTerm) &&
          !pCity.includes(qTerm) &&
          !pState.includes(qTerm) &&
          !pAddr.includes(qTerm) &&
          !pBio.includes(qTerm) &&
          !pPos.includes(qTerm)
        ) {
          continue;
        }
      }

      if (filters.primaryPosition && filters.primaryPosition.trim() !== '') {
        const targetPos = filters.primaryPosition.trim().toLowerCase();
        const pPos = (profile.primary_position || '').toLowerCase();
        const sPos = (profile.secondary_position || '').toLowerCase();
        if (!pPos.includes(targetPos) && !sPos.includes(targetPos)) {
          continue;
        }
      }

      if (filters.preferredFoot && filters.preferredFoot.trim() !== '') {
        if (profile.preferred_foot !== filters.preferredFoot) {
          continue;
        }
      }

      if (filters.isStaff === true && !profile.staff_department) {
        continue;
      }
      if (filters.isStaff === false && Boolean(profile.staff_department)) {
        continue;
      }
      if (filters.gender && (profile.gender || 'masculino') !== filters.gender) {
        continue;
      }
      if (filters.staffDepartment && filters.staffDepartment.trim() !== '') {
        const targetDept = filters.staffDepartment.trim().toLowerCase();
        const pDept = (profile.staff_department || '').toLowerCase();
        if (!pDept.includes(targetDept)) {
          continue;
        }
      }

      if (filters.minAge !== undefined && age < filters.minAge) {
        continue;
      }
      if (filters.maxAge !== undefined && age > filters.maxAge) {
        continue;
      }

      if (filters.minHeight !== undefined && (profile.height_cm == null || profile.height_cm < filters.minHeight)) {
        continue;
      }
      if (filters.maxHeight !== undefined && (profile.height_cm == null || profile.height_cm > filters.maxHeight)) {
        continue;
      }

      if (filters.minWeight !== undefined && (profile.weight_kg == null || profile.weight_kg < filters.minWeight)) {
        continue;
      }
      if (filters.maxWeight !== undefined && (profile.weight_kg == null || profile.weight_kg > filters.maxWeight)) {
        continue;
      }

      if (filters.nationality && filters.nationality.trim() !== '') {
        const searchNat = filters.nationality.trim().toLowerCase();
        const pNat = (profile.nationality || '').toLowerCase();
        if (!pNat.includes(searchNat)) {
          continue;
        }
      }

      if (filters.country && filters.country.trim() !== '') {
        const searchCountry = filters.country.trim().toLowerCase();
        const pCountry = (profile.current_country || '').toLowerCase();
        const pAddr = (profile.current_address || '').toLowerCase();
        if (!pCountry.includes(searchCountry) && !pAddr.includes(searchCountry)) {
          continue;
        }
      }
      if (filters.state && filters.state.trim() !== '') {
        const rawState = filters.state.trim().toLowerCase();
        const cleanState = rawState.replace(/\([^)]*\)/g, '').trim();
        const pState = (profile.current_state || '').toLowerCase();
        const pCity = (profile.current_city || '').toLowerCase();
        const pAddr = (profile.current_address || '').toLowerCase();
        const isCaba = rawState.includes('caba') || rawState.includes('ciudad autónoma');
        const matchesState = isCaba
          ? pState.includes('caba') || pState.includes('ciudad autónoma') || pCity.includes('caba') || pCity.includes('buenos aires') || pAddr.includes('caba')
          : pState.includes(cleanState || rawState) || pCity.includes(cleanState || rawState) || pAddr.includes(cleanState || rawState);
        if (!matchesState) {
          continue;
        }
      }
      if (filters.city && filters.city.trim() !== '') {
        const rawCity = filters.city.trim().toLowerCase();
        const cleanCity = rawCity.replace(/\([^)]*\)/g, '').trim();
        const pCity = (profile.current_city || '').toLowerCase();
        const pAddr = (profile.current_address || '').toLowerCase();
        if (!pCity.includes(cleanCity || rawCity) && !pAddr.includes(cleanCity || rawCity)) {
          continue;
        }
      }

      if (filters.hasEuPassport !== undefined && profile.has_eu_passport !== filters.hasEuPassport) {
        continue;
      }

      if (filters.canRelocate !== undefined && profile.can_relocate !== filters.canRelocate) {
        continue;
      }

      const isOwner = Boolean(viewerUser && viewerUser.id === profile.user_id);
      const allowsDirectClubWhatsapp = profile.consent_direct_whatsapp ?? true;
      const canViewContact = Boolean(isOwner || isAdmin || (isScout && allowsDirectClubWhatsapp));

      let featuredVideo = (profile as any).featured_video;
      let experiencesCount = (profile as any).experiences_count;
      if (featuredVideo === undefined || experiencesCount === undefined) {
        const videos = await this.playerRepo.getVideoLinks(profile.id);
        const experiences = await this.playerRepo.getExperiences(profile.id);
        featuredVideo = videos.find((v) => v.is_featured) || (videos.length > 0 ? videos[0] : null);
        experiencesCount = experiences.length;
      }

      if (filters.hasVideo !== undefined) {
        if (filters.hasVideo && !featuredVideo) continue;
        if (!filters.hasVideo && featuredVideo) continue;
      }

      const isFeat = this.isProfileCurrentlyFeatured(profile);
      const item: import('../types/player').DirectoryPlayerItem = {
        id: profile.id,
        user_id: profile.user_id,
        first_name: profile.first_name,
        last_name: profile.last_name,
        birth_date: profile.birth_date,
        age,
        gender: profile.gender || 'masculino',
        primary_position: profile.primary_position,
        secondary_position: profile.secondary_position,
        preferred_foot: profile.preferred_foot,
        height_cm: profile.height_cm,
        weight_kg: profile.weight_kg,
        nationality: profile.nationality,
        current_city: profile.current_city,
        current_state: profile.current_state || null,
        current_country: profile.current_country,
        current_address: profile.current_address || null,
        has_eu_passport: profile.has_eu_passport,
        can_relocate: profile.can_relocate,
        phone_whatsapp: canViewContact ? profile.phone_whatsapp : null,
        can_view_contact: canViewContact,
        bio_summary: profile.bio_summary,
        avatar_url: profile.avatar_url || null,
        featured_video: featuredVideo,
        experiences_count: experiencesCount,
        is_featured: isFeat,
        featured_until:
          isFeat && profile.featured_until ? new Date(profile.featured_until).toISOString() : null,
        staff_department: profile.staff_department || null,
        licenses_credentials: profile.licenses_credentials || null,
        tools_software: profile.tools_software || null,
        linkedin_url: profile.linkedin_url || null,
        website_url: profile.website_url || null,
        portfolio_url: profile.portfolio_url || null,
        instagram_url: age >= 18 || canViewContact ? (profile.instagram_url || null) : null,
        tiktok_url: age >= 18 || canViewContact ? (profile.tiktok_url || null) : null,
        x_url: age >= 18 || canViewContact ? (profile.x_url || null) : null,
        youtube_url: age >= 18 || Boolean(profile.guardian_name || canViewContact) ? (profile.youtube_url || null) : null,
        stats_profile_url: age >= 18 || Boolean(profile.guardian_name || canViewContact) ? (profile.stats_profile_url || null) : null,
      };

      filtered.push(item);
    }

    if (filters.sortBy === 'age_asc') {
      filtered.sort((a, b) => a.age - b.age);
    } else if (filters.sortBy === 'age_desc') {
      filtered.sort((a, b) => b.age - a.age);
    } else if (filters.sortBy === 'height_desc') {
      filtered.sort((a, b) => (b.height_cm || 0) - (a.height_cm || 0));
    }

    const total = filtered.length;
    const offset = filters.offset || 0;
    const limit = filters.limit || 15;
    const paginated = filtered.slice(offset, offset + limit);

    return { items: paginated, total };
  }

  /**
   * US-2.2: Agregar experiencia
   */
  async addExperience(userId: string, data: SaveExperienceDTO): Promise<PlayerExperience> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Primero debes completar los datos básicos de tu ficha técnica.');
      err.statusCode = 400;
      throw err;
    }

    const validated = saveExperienceSchema.parse(data);
    return this.playerRepo.addExperience(profile.id, validated as any);
  }

  /**
   * US-2.2: Actualizar experiencia
   */
  async updateExperience(
    userId: string,
    experienceId: string,
    data: SaveExperienceDTO
  ): Promise<PlayerExperience> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Perfil no encontrado');
      err.statusCode = 404;
      throw err;
    }

    const validated = saveExperienceSchema.parse(data);
    const updated = await this.playerRepo.updateExperience(profile.id, experienceId, validated as any);
    if (!updated) {
      const err: any = new Error('Registro de trayectoria no encontrado');
      err.statusCode = 404;
      throw err;
    }

    return updated;
  }

  /**
   * US-2.2: Eliminar experiencia
   */
  async deleteExperience(userId: string, experienceId: string): Promise<void> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Perfil no encontrado');
      err.statusCode = 404;
      throw err;
    }

    const deleted = await this.playerRepo.deleteExperience(profile.id, experienceId);
    if (!deleted) {
      const err: any = new Error('Registro de trayectoria no encontrado');
      err.statusCode = 404;
      throw err;
    }
  }

  /**
   * US-2.3: Vincular video por enlace externo (Máximo 5 enlaces)
   */
  async addVideoLink(userId: string, data: SaveVideoLinkDTO): Promise<VideoLink> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Primero debes completar los datos básicos de tu ficha técnica.');
      err.statusCode = 400;
      throw err;
    }

    const currentVideos = await this.playerRepo.getVideoLinks(profile.id);
    if (currentVideos.length >= 5) {
      const err: any = new Error('Has alcanzado el límite máximo permitido de 5 enlaces de video.');
      err.statusCode = 400;
      throw err;
    }

    const validated = saveVideoLinkSchema.parse(data);
    const cleaned = validateAndCleanVideoUrl(validated.url);

    return this.playerRepo.addVideoLink(profile.id, {
      title: validated.title,
      provider: cleaned.provider,
      cleanUrl: cleaned.cleanUrl,
      videoId: cleaned.videoId,
      isFeatured: validated.isFeatured ?? false,
    });
  }

  /**
   * US-2.3: Eliminar enlace de video
   */
  async deleteVideoLink(userId: string, videoId: string): Promise<void> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Perfil no encontrado');
      err.statusCode = 404;
      throw err;
    }

    const deleted = await this.playerRepo.deleteVideoLink(profile.id, videoId);
    if (!deleted) {
      const err: any = new Error('Video no encontrado');
      err.statusCode = 404;
      throw err;
    }
  }

  /**
   * US-2.3: Establecer video destacado principal
   */
  async setFeaturedVideo(userId: string, videoId: string): Promise<void> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile) {
      const err: any = new Error('Perfil no encontrado');
      err.statusCode = 404;
      throw err;
    }

    await this.playerRepo.setFeaturedVideo(profile.id, videoId);
  }

  /**
   * Ley N° 25.326 (Art. 14) y Convenio 108+ (Ley 27.483):
   * Derecho de Acceso y Portabilidad de Datos en formato estructurado JSON
   */
  async exportPlayerData(userId: string): Promise<PlayerDataExportBundle> {
    const user = await this.userRepo.findById(userId);
    const profile = await this.getMyProfile(userId);
    const applications = profile ? await this.appRepo.listByPlayer(profile.id) : [];

    if (this.playerRepo.recordPrivacyAuditLog) {
      await this.playerRepo.recordPrivacyAuditLog({
        actorUserId: userId,
        targetUserId: userId,
        action: 'DATA_EXPORTED',
        metadata: { format: 'json', exported_at: new Date().toISOString() },
      });
    }

    return {
      metadata: {
        exported_at: new Date().toISOString(),
        platform: 'Jugador Libre',
        legal_framework: 'Política de Privacidad y Protección de Datos Personales',
        supervisory_authority: 'Equipo de Privacidad y Seguridad de Jugador Libre',
      },
      account: user
        ? {
            id: user.id,
            email: user.email,
            role: user.role,
            created_at: user.created_at,
          }
        : null,
      profile,
      consents: {
        consent_directory_visibility: profile?.consent_directory_visibility ?? true,
        consent_club_notifications: profile?.consent_club_notifications ?? true,
        consent_image_rights: profile?.consent_image_rights ?? true,
        consent_direct_whatsapp: profile?.consent_direct_whatsapp ?? true,
        guardian_name: profile?.guardian_name || null,
        guardian_dni: profile?.guardian_dni || null,
        guardian_relationship: profile?.guardian_relationship || null,
        consent_updated_at: profile?.consent_updated_at || null,
      },
      applications,
    };
  }

  /**
   * Ley N° 25.326 (Art. 16 inc. 2):
   * Derecho de Supresión ("Derecho al Olvido") con ejecución inmediata en cascada (< 5 días hábiles)
   */
  async deletePlayerAccount(userId: string): Promise<{ deletedAt: string; referenceCode: string }> {
    const profile = await this.playerRepo.getProfileByUserId(userId);

    if (profile) {
      if (this.appRepo.deleteByPlayerId) {
        await this.appRepo.deleteByPlayerId(profile.id);
      }
      if (this.playerRepo.deletePlayerDataCascade) {
        await this.playerRepo.deletePlayerDataCascade(profile.id);
      }
    }

    if (this.userRepo.deleteById) {
      await this.userRepo.deleteById(userId);
    }

    const referenceCode = `DEL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (this.playerRepo.recordPrivacyAuditLog) {
      await this.playerRepo.recordPrivacyAuditLog({
        actorUserId: userId,
        targetUserId: userId,
        action: 'ACCOUNT_DELETED_ARCO',
        metadata: { referenceCode, legalBasis: 'Solicitud voluntaria de baja de cuenta' },
      });
    }

    return {
      deletedAt: new Date().toISOString(),
      referenceCode,
    };
  }

  async getMyStats(userId: string): Promise<{
    totalViews: number;
    weeklyViews: number;
    recentScoutViews: Array<{ organizationName: string; isVerified: boolean; viewedAt: Date }>;
  }> {
    const profile = await this.playerRepo.getProfileByUserId(userId);
    if (!profile || !this.playerRepo.getPlayerStats) {
      return { totalViews: 0, weeklyViews: 0, recentScoutViews: [] };
    }
    return await this.playerRepo.getPlayerStats(profile.id);
  }
}
