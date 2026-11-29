import crypto from 'crypto';
import { Pool } from 'pg';
import { getDbPool } from '../db/db';

export type NotificationType =
  | 'application_received'
  | 'application_status_changed'
  | 'club_invitation'
  | 'system_alert';

export interface NotificationItem {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
  is_read: boolean;
  created_at: Date;
}

export interface CreateNotificationDTO {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
}

export interface INotificationRepository {
  create(data: CreateNotificationDTO): Promise<NotificationItem>;
  listByUser(userId: string, limit?: number): Promise<NotificationItem[]>;
  countUnread(userId: string): Promise<number>;
  markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null>;
  markAllAsRead(userId: string): Promise<number>;
}

export class MemoryNotificationRepository implements INotificationRepository {
  private items: Map<string, NotificationItem> = new Map();

  async create(data: CreateNotificationDTO): Promise<NotificationItem> {
    const item: NotificationItem = {
      id: crypto.randomUUID(),
      user_id: data.userId,
      type: data.type,
      title: data.title,
      message: data.message,
      link: data.link || null,
      is_read: false,
      created_at: new Date(),
    };
    this.items.set(item.id, item);
    return { ...item };
  }

  async listByUser(userId: string, limit = 30): Promise<NotificationItem[]> {
    const list: NotificationItem[] = [];
    for (const item of this.items.values()) {
      if (item.user_id === userId) {
        list.push({ ...item });
      }
    }
    return list
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
      .slice(0, limit);
  }

  async countUnread(userId: string): Promise<number> {
    let count = 0;
    for (const item of this.items.values()) {
      if (item.user_id === userId && !item.is_read) {
        count++;
      }
    }
    return count;
  }

  async markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null> {
    const existing = this.items.get(notificationId);
    if (!existing || existing.user_id !== userId) {
      return null;
    }
    existing.is_read = true;
    this.items.set(notificationId, existing);
    return { ...existing };
  }

  async markAllAsRead(userId: string): Promise<number> {
    let updated = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.user_id === userId && !item.is_read) {
        item.is_read = true;
        this.items.set(id, item);
        updated++;
      }
    }
    return updated;
  }

  clear(): void {
    this.items.clear();
  }
}

export class PgNotificationRepository implements INotificationRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    const p = pool || getDbPool();
    if (!p) {
      throw new Error('No se pudo inicializar la conexión con PostgreSQL para NotificationRepository');
    }
    this.pool = p;
  }

  async create(data: CreateNotificationDTO): Promise<NotificationItem> {
    const sql = `
      INSERT INTO notifications (user_id, type, title, message, link)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    const res = await this.pool.query(sql, [
      data.userId,
      data.type,
      data.title,
      data.message,
      data.link || null,
    ]);
    return res.rows[0];
  }

  async listByUser(userId: string, limit = 30): Promise<NotificationItem[]> {
    const sql = `
      SELECT * FROM notifications
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT $2
    `;
    const res = await this.pool.query(sql, [userId, limit]);
    return res.rows;
  }

  async countUnread(userId: string): Promise<number> {
    const sql = `
      SELECT COUNT(*)::int AS count
      FROM notifications
      WHERE user_id = $1 AND is_read = FALSE
    `;
    const res = await this.pool.query(sql, [userId]);
    return res.rows[0]?.count || 0;
  }

  async markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null> {
    const sql = `
      UPDATE notifications
      SET is_read = TRUE
      WHERE id = $1 AND user_id = $2
      RETURNING *
    `;
    const res = await this.pool.query(sql, [notificationId, userId]);
    return res.rows[0] || null;
  }

  async markAllAsRead(userId: string): Promise<number> {
    const sql = `
      UPDATE notifications
      SET is_read = TRUE
      WHERE user_id = $1 AND is_read = FALSE
    `;
    const res = await this.pool.query(sql, [userId]);
    return res.rowCount || 0;
  }
}

const pool = getDbPool();
export const defaultNotificationRepository: INotificationRepository = pool
  ? new PgNotificationRepository(pool)
  : new MemoryNotificationRepository();
