import crypto from 'crypto';
import { Pool } from 'pg';
import { getDbPool } from '../db/db';

export type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export interface JobReport {
  id: string;
  job_offer_id: string;
  reporter_user_id?: string | null;
  reason: string;
  status: ReportStatus;
  created_at: Date;
}

export interface IReportRepository {
  create(data: {
    jobOfferId: string;
    reporterUserId?: string | null;
    reason: string;
  }): Promise<JobReport>;
  listAll(status?: ReportStatus): Promise<JobReport[]>;
  updateStatus(id: string, status: ReportStatus): Promise<JobReport | null>;
}

export class MemoryReportRepository implements IReportRepository {
  private reports: Map<string, JobReport> = new Map();

  async create(data: {
    jobOfferId: string;
    reporterUserId?: string | null;
    reason: string;
  }): Promise<JobReport> {
    const report: JobReport = {
      id: crypto.randomUUID(),
      job_offer_id: data.jobOfferId,
      reporter_user_id: data.reporterUserId || null,
      reason: data.reason.trim(),
      status: 'pending',
      created_at: new Date(),
    };
    this.reports.set(report.id, report);
    return { ...report };
  }

  async listAll(status?: ReportStatus): Promise<JobReport[]> {
    const list: JobReport[] = [];
    for (const r of this.reports.values()) {
      if (!status || r.status === status) {
        list.push({ ...r });
      }
    }
    return list.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }

  async updateStatus(id: string, status: ReportStatus): Promise<JobReport | null> {
    const r = this.reports.get(id);
    if (!r) return null;
    r.status = status;
    this.reports.set(id, r);
    return { ...r };
  }

  clear(): void {
    this.reports.clear();
  }
}

export class PgReportRepository implements IReportRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar la conexión con PostgreSQL para ReportRepository');
    }
    this.pool = p;
  }

  async create(data: {
    jobOfferId: string;
    reporterUserId?: string | null;
    reason: string;
  }): Promise<JobReport> {
    const sql = `
      INSERT INTO job_reports (job_offer_id, reporter_user_id, reason, status)
      VALUES ($1, $2, $3, 'pending')
      RETURNING *
    `;
    const res = await this.pool.query(sql, [
      data.jobOfferId,
      data.reporterUserId || null,
      data.reason.trim(),
    ]);
    return res.rows[0];
  }

  async listAll(status?: ReportStatus): Promise<JobReport[]> {
    const sql = status
      ? 'SELECT * FROM job_reports WHERE status = $1 ORDER BY created_at DESC'
      : 'SELECT * FROM job_reports ORDER BY created_at DESC';
    const res = await this.pool.query(sql, status ? [status] : []);
    return res.rows;
  }

  async updateStatus(id: string, status: ReportStatus): Promise<JobReport | null> {
    const sql = `
      UPDATE job_reports
      SET status = $1
      WHERE id = $2
      RETURNING *
    `;
    const res = await this.pool.query(sql, [status, id]);
    return res.rows[0] || null;
  }
}

const pool = getDbPool();
export const defaultReportRepository: IReportRepository = pool
  ? new PgReportRepository(pool)
  : new MemoryReportRepository();
