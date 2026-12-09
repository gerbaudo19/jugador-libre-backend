import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { IUserRepository, defaultUserRepository } from '../repositories/user.repository';
import { IPlayerRepository, defaultPlayerRepository } from '../repositories/player.repository';
import { IScoutRepository, defaultScoutRepository } from '../repositories/scout.repository';
import { IJobRepository, defaultJobRepository } from '../repositories/job.repository';
import { IReportRepository, defaultReportRepository, ReportStatus } from '../repositories/report.repository';

export class AdminController {
  constructor(
    private userRepo: IUserRepository = defaultUserRepository,
    private playerRepo: IPlayerRepository = defaultPlayerRepository,
    private scoutRepo: IScoutRepository = defaultScoutRepository,
    private jobRepo: IJobRepository = defaultJobRepository,
    private reportRepo: IReportRepository = defaultReportRepository
  ) {}

  getOverview = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        reportStatus,
        reportQuery,
        scoutVerified,
        scoutType,
        scoutQuery,
        jobStatus,
        jobQuery,
        playerQuery,
        staffQuery,
        staffDepartment,
      } = req.query;

      const [users, allProfiles, allScouts, allJobs, allReports] = await Promise.all([
        this.userRepo.listAll ? this.userRepo.listAll() : Promise.resolve([]),
        this.playerRepo.listAllForAdmin
          ? this.playerRepo.listAllForAdmin()
          : this.playerRepo.getAllActiveProfiles(),
        this.scoutRepo.listAll ? this.scoutRepo.listAll() : Promise.resolve([]),
        this.jobRepo.listAllForAdmin
          ? this.jobRepo.listAllForAdmin()
          : this.jobRepo.listActive({ limit: 100 }).then((r) => r.items),
        this.reportRepo.listAll(),
      ]);

      const userMap = new Map<string, any>();
      users.forEach((u: any) => userMap.set(u.id, u));

      const enrichedProfiles = allProfiles.map((p: any) => {
        const u = userMap.get(p.user_id);
        return {
          ...p,
          email: p.email || u?.email || null,
          user_role: p.user_role || u?.role || (p.staff_department ? 'staff' : 'player'),
          avatar_url: p.avatar_url || u?.avatar_url || null,
          user_created_at: p.user_created_at || u?.created_at || p.created_at,
          user_is_active: p.user_is_active !== undefined ? p.user_is_active : (u?.is_active ?? true),
        };
      });

      // Separar Futbolistas y Staff Profesional
      const allPlayers = enrichedProfiles.filter(
        (p: any) => !p.staff_department && p.user_role !== 'staff'
      );
      const allStaff = enrichedProfiles.filter(
        (p: any) => !!p.staff_department || p.user_role === 'staff'
      );

      // Filtros de Futbolistas
      const playerGender = req.query.playerGender ? String(req.query.playerGender) : undefined;
      const players = allPlayers.filter((p: any) => {
        if (playerGender && playerGender !== 'all' && (p.gender || 'masculino') !== playerGender) {
          return false;
        }
        if (playerQuery && String(playerQuery).trim() !== '') {
          const q = String(playerQuery).trim().toLowerCase();
          const matchName = `${p.first_name || ''} ${p.last_name || ''}`.toLowerCase().includes(q);
          const matchPos = (p.primary_position || '').toLowerCase().includes(q);
          const matchLoc = `${p.current_city || ''} ${p.current_country || ''}`.toLowerCase().includes(q);
          const matchEmail = (p.email || '').toLowerCase().includes(q);
          if (!matchName && !matchPos && !matchLoc && !matchEmail) return false;
        }
        return true;
      });

      // Filtros de Staff Profesional
      const staff = allStaff.filter((s: any) => {
        if (staffDepartment && staffDepartment !== 'all' && s.staff_department !== staffDepartment) {
          return false;
        }
        if (staffQuery && String(staffQuery).trim() !== '') {
          const q = String(staffQuery).trim().toLowerCase();
          const matchName = `${s.first_name || ''} ${s.last_name || ''}`.toLowerCase().includes(q);
          const matchPos = (s.primary_position || '').toLowerCase().includes(q);
          const matchDept = (s.staff_department || '').toLowerCase().includes(q);
          const matchLic = (s.licenses_credentials || '').toLowerCase().includes(q);
          const matchLoc = `${s.current_city || ''} ${s.current_country || ''}`.toLowerCase().includes(q);
          const matchEmail = (s.email || '').toLowerCase().includes(q);
          if (!matchName && !matchPos && !matchDept && !matchLic && !matchLoc && !matchEmail) return false;
        }
        return true;
      });

      // DT-19: Aplicar filtros de moderación sobre Reportes
      const reports = allReports.filter((rep) => {
        if (reportStatus && reportStatus !== 'all' && rep.status !== reportStatus) {
          return false;
        }
        if (reportQuery && String(reportQuery).trim() !== '') {
          const q = String(reportQuery).trim().toLowerCase();
          if (
            !rep.reason.toLowerCase().includes(q) &&
            !rep.job_offer_id.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      });

      // DT-19: Aplicar filtros de moderación sobre Clubes y Reclutadores
      const scouts = allScouts.filter((s) => {
        if (scoutVerified === 'verified' && !s.is_verified) return false;
        if (scoutVerified === 'unverified' && s.is_verified) return false;
        if (scoutType && scoutType !== 'all' && s.scout_type !== scoutType) return false;
        if (scoutQuery && String(scoutQuery).trim() !== '') {
          const q = String(scoutQuery).trim().toLowerCase();
          const matchName = s.organization_name.toLowerCase().includes(q);
          const matchLoc = `${s.city} ${s.country}`.toLowerCase().includes(q);
          if (!matchName && !matchLoc) return false;
        }
        return true;
      });

      // DT-19: Aplicar filtros de moderación sobre Convocatorias
      const jobs = allJobs.filter((j) => {
        if (jobStatus && jobStatus !== 'all' && j.status !== jobStatus) return false;
        if (jobQuery && String(jobQuery).trim() !== '') {
          const q = String(jobQuery).trim().toLowerCase();
          const matchTitle = j.title.toLowerCase().includes(q);
          const matchPos = j.position_sought.toLowerCase().includes(q);
          const matchClub = (j.scout?.organization_name || '').toLowerCase().includes(q);
          const matchLoc = `${j.location_city} ${j.location_country}`.toLowerCase().includes(q);
          if (!matchTitle && !matchPos && !matchClub && !matchLoc) return false;
        }
        return true;
      });

      return res.status(200).json({
        success: true,
        data: {
          stats: {
            totalUsers: users.length,
            totalPlayers: allPlayers.length,
            totalStaff: allStaff.length,
            totalScouts: allScouts.length,
            totalActiveJobs: allJobs.filter((j) => j.status === 'active').length,
            pendingReports: allReports.filter((r) => r.status === 'pending').length,
          },
          scouts,
          jobs,
          reports,
          players,
          staff,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al obtener resumen de moderación',
      });
    }
  };

  toggleScoutVerification = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { isVerified } = req.body;
      const verified = isVerified !== undefined ? Boolean(isVerified) : true;

      const updated = this.scoutRepo.setVerifiedStatus
        ? await this.scoutRepo.setVerifiedStatus(id, verified)
        : await this.scoutRepo.verifyProfile(id);

      if (!updated) {
        return res.status(404).json({
          success: false,
          message: 'Perfil institucional no encontrado',
        });
      }

      return res.status(200).json({
        success: true,
        message: verified
          ? 'Club / Reclutador verificado oficialmente'
          : 'Verificación institucional revocada',
        data: updated,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al actualizar verificación',
      });
    }
  };

  moderateJobStatus = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      if (!['active', 'paused', 'closed'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Estado inválido. Use active, paused o closed.',
        });
      }

      const updated = await this.jobRepo.updateStatus(id, status);
      if (!updated) {
        return res.status(404).json({
          success: false,
          message: 'Convocatoria no encontrada',
        });
      }

      return res.status(200).json({
        success: true,
        message: `Estado de la convocatoria actualizado a ${status}`,
        data: updated,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al moderar convocatoria',
      });
    }
  };

  resolveReport = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { status, pauseJob } = req.body as { status: ReportStatus; pauseJob?: boolean };

      if (!['resolved', 'dismissed'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Estado de reporte inválido (resolved | dismissed)',
        });
      }

      const report = await this.reportRepo.updateStatus(id, status);
      if (!report) {
        return res.status(404).json({
          success: false,
          message: 'Reporte no encontrado',
        });
      }

      if (pauseJob && report.job_offer_id) {
        await this.jobRepo.updateStatus(report.job_offer_id, 'paused');
      }

      return res.status(200).json({
        success: true,
        message: 'Reporte de moderación actualizado',
        data: report,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al procesar reporte',
      });
    }
  };

  reportJobOffer = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;

      if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
        return res.status(400).json({
          success: false,
          message: 'Debe especificar un motivo válido para el reporte (mínimo 5 caracteres)',
        });
      }

      const job = await this.jobRepo.findById(id);
      if (!job) {
        return res.status(404).json({
          success: false,
          message: 'La convocatoria reportada no existe',
        });
      }

      const report = await this.reportRepo.create({
        jobOfferId: id,
        reporterUserId: req.user?.id || null,
        reason: reason.trim().slice(0, 300),
      });

      return res.status(201).json({
        success: true,
        message: 'Reporte registrado. El equipo de moderación revisará esta publicación.',
        data: report,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err.message || 'Error al registrar el reporte',
      });
    }
  };
}
