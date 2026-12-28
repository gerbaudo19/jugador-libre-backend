import { Response } from 'express';
import { ZodError } from 'zod';
import { JobService } from '../services/job.service';
import { StorageService } from '../services/storage.service';
import { extractTrialFromFlyerAndCaption } from '../services/trial-extractor.service';
import {
  defaultTrialHarvesterService,
  GlobalHarvesterRegion,
  TrialHarvesterService,
} from '../services/trial-harvester.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

export class JobController {
  private jobService: JobService;
  private storageService: StorageService;
  private harvesterService: TrialHarvesterService;

  constructor(
    jobService?: JobService,
    storageService?: StorageService,
    harvesterService?: TrialHarvesterService
  ) {
    this.jobService = jobService || new JobService();
    this.storageService = storageService || new StorageService();
    this.harvesterService = harvesterService || defaultTrialHarvesterService;
  }

  private handleError(res: Response, error: any) {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message);
      const errors = error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return res.status(400).json({
        success: false,
        message: messages[0] || 'Error de validación en la convocatoria',
        errors,
      });
    }

    const statusCode = error.statusCode || 500;
    const message = error.message || 'Error interno del servidor';

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }

  // Public: List active jobs
  listActive = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        q,
        position,
        compensationType,
        offerType,
        staffDepartment,
        targetGender,
        city,
        state,
        country,
        region,
        playerAge,
        birthYear,
        scoutType,
        onlyVerified,
        closingSoon,
        sortBy,
        limit,
        offset,
      } = req.query;
      const data = await this.jobService.listActiveJobs({
        q: q as string,
        position: position as string,
        compensationType: compensationType as string,
        offerType: offerType ? String(offerType) : undefined,
        staffDepartment: staffDepartment ? String(staffDepartment) : undefined,
        targetGender: targetGender ? String(targetGender) : undefined,
        city: city as string,
        state: state as string,
        country: country as string,
        region: region ? String(region) : undefined,
        playerAge: playerAge ? parseInt(playerAge as string, 10) : undefined,
        birthYear: birthYear ? parseInt(birthYear as string, 10) : undefined,
        scoutType: scoutType ? String(scoutType) : undefined,
        onlyVerified: onlyVerified !== undefined ? onlyVerified === 'true' : undefined,
        closingSoon: closingSoon !== undefined ? closingSoon === 'true' : undefined,
        sortBy: sortBy ? (String(sortBy) as any) : undefined,
        limit: limit ? parseInt(limit as string, 10) : 15,
        offset: offset ? parseInt(offset as string, 10) : 0,
      });
      return res.status(200).json({
        success: true,
        data: data.items,
        total: data.total,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Public: Get job details
  getJobById = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const job = await this.jobService.getJobOfferById(id);
      return res.status(200).json({
        success: true,
        data: job,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout: Create new job offer
  createJob = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const job = await this.jobService.createJobOffer(req.user.id, req.body);
      return res.status(201).json({
        success: true,
        message: 'Convocatoria creada exitosamente',
        data: job,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout: Get my jobs list
  getMyJobs = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { status } = req.query;
      const jobs = await this.jobService.getMyJobOffers(req.user.id, status as any);
      return res.status(200).json({
        success: true,
        data: jobs,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout: Change status (pause/close/activate)
  updateStatus = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      const { status } = req.body;
      const updated = await this.jobService.updateJobStatus(req.user.id, id, status);
      return res.status(200).json({
        success: true,
        message: `Estado de la convocatoria actualizado a ${status}`,
        data: updated,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout: Update job details
  updateJob = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { id } = req.params;
      const updated = await this.jobService.updateJobOffer(req.user.id, id, req.body);
      return res.status(200).json({
        success: true,
        message: 'Convocatoria actualizada con éxito',
        data: updated,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout: Upload official trial/vacancy flyer image
  uploadFlyer = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const file = (req as any).file;
      if (!file || !file.buffer) {
        return res.status(400).json({
          success: false,
          message: 'Debe seleccionar una imagen (JPEG, PNG o WebP) para el flyer oficial.',
        });
      }
      const uploaded = await this.storageService.uploadJobFlyer(file.buffer, file.mimetype);
      return res.status(200).json({
        success: true,
        message: 'Flyer cargado correctamente',
        data: uploaded,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Scout / Admin: Extract structured trial fields from flyer image + Instagram/social caption
  extractFromFlyer = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const file = (req as any).file;
      const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
      const sourceUrl = typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : '';

      const [extracted, uploadedFlyer] = await Promise.all([
        extractTrialFromFlyerAndCaption({
          caption,
          imageBase64: file?.buffer ? file.buffer.toString('base64') : undefined,
          imageMimeType: file?.mimetype || undefined,
          sourceUrl: sourceUrl || undefined,
        }),
        file?.buffer ? this.storageService.uploadJobFlyer(file.buffer, file.mimetype) : Promise.resolve(null),
      ]);

      return res.status(200).json({
        success: true,
        message: 'Datos extraídos correctamente',
        data: {
          extracted,
          flyerUrl: uploadedFlyer?.url || null,
        },
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Admin: Global coverage stats across countries & branches
  getGlobalCoverage = async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const stats = await this.harvesterService.getCoverageStats();
      return res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Admin: Run expired & broken link cleanup
  runMaintenance = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const verifyLinks = req.body?.verifyLinks !== false;
      const summary = await this.harvesterService.runMaintenance({ verifyLinks });
      return res.status(200).json({
        success: true,
        message: `Mantenimiento completado: ${summary.closedExpired} vencidas y ${summary.closedBrokenLinks} enlaces rotos cerrados.`,
        data: summary,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };

  // Admin: Run multi-country harvester
  runHarvest = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const region = (req.body?.region || 'all') as GlobalHarvesterRegion;
      const dryRun = Boolean(req.body?.dryRun);
      const summary = await this.harvesterService.runHarvest({
        region,
        userId: req.user?.id,
        dryRun,
      });
      return res.status(200).json({
        success: true,
        message: `Recolección finalizada (${region}): ${summary.createdCount} convocatorias nuevas publicadas.`,
        data: summary,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  };
}
