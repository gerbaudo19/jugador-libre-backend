import crypto from 'crypto';
import { Pool } from 'pg';
import { User, UserRole, PasswordResetToken } from '../types/auth';
import { getDbPool } from '../db/db';

export interface IUserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  listAll?(): Promise<User[]>;
  create(userData: {
    email: string;
    password_hash: string;
    role: UserRole;
    first_name?: string | null;
    last_name?: string | null;
    organization_name?: string | null;
    is_active?: boolean;
    token_version?: number;
  }): Promise<User>;
  createResetToken(userId: string, token: string, expiresAt: Date): Promise<PasswordResetToken>;
  findResetToken(token: string): Promise<PasswordResetToken | null>;
  markResetTokenUsed(tokenId: string): Promise<void>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  incrementTokenVersion?(userId: string): Promise<void>;
  updateRole?(userId: string, role: UserRole): Promise<User>;
  updateAvatar(userId: string, avatarUrl: string): Promise<User>;
  deleteById?(userId: string): Promise<boolean>;
}

export class MemoryUserRepository implements IUserRepository {
  private users: Map<string, User> = new Map();
  private resetTokens: Map<string, PasswordResetToken> = new Map();

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.toLowerCase().trim();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return { ...user };
      }
    }
    return null;
  }

  async findById(id: string): Promise<User | null> {
    const user = this.users.get(id);
    return user ? { ...user } : null;
  }

  async listAll(): Promise<User[]> {
    return Array.from(this.users.values()).map((u) => ({ ...u }));
  }

  async create(userData: {
    email: string;
    password_hash: string;
    role: UserRole;
    first_name?: string | null;
    last_name?: string | null;
    organization_name?: string | null;
    is_active?: boolean;
    token_version?: number;
  }): Promise<User> {
    const id = crypto.randomUUID();
    const now = new Date();
    const newUser: User = {
      id,
      email: userData.email.toLowerCase().trim(),
      password_hash: userData.password_hash,
      role: userData.role,
      token_version: userData.token_version ?? 1,
      first_name: userData.first_name || null,
      last_name: userData.last_name || null,
      organization_name: userData.organization_name || null,
      avatar_url: null,
      is_active: userData.is_active !== undefined ? userData.is_active : true,
      created_at: now,
      updated_at: now,
    };
    this.users.set(id, newUser);
    return { ...newUser };
  }

  async createResetToken(userId: string, token: string, expiresAt: Date): Promise<PasswordResetToken> {
    const id = crypto.randomUUID();
    const resetToken: PasswordResetToken = {
      id,
      user_id: userId,
      token,
      expires_at: expiresAt,
      used_at: null,
      created_at: new Date(),
    };
    this.resetTokens.set(token, resetToken);
    return { ...resetToken };
  }

  async findResetToken(token: string): Promise<PasswordResetToken | null> {
    const resetToken = this.resetTokens.get(token);
    return resetToken ? { ...resetToken } : null;
  }

  async markResetTokenUsed(tokenId: string): Promise<void> {
    for (const [key, value] of this.resetTokens.entries()) {
      if (value.id === tokenId) {
        value.used_at = new Date();
        this.resetTokens.set(key, value);
        break;
      }
    }
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const user = this.users.get(userId);
    if (user) {
      user.password_hash = passwordHash;
      user.token_version = (user.token_version || 1) + 1;
      user.updated_at = new Date();
      this.users.set(userId, user);
    }
  }

  async incrementTokenVersion(userId: string): Promise<void> {
    const user = this.users.get(userId);
    if (user) {
      user.token_version = (user.token_version || 1) + 1;
      user.updated_at = new Date();
      this.users.set(userId, user);
    }
  }

  async updateRole(userId: string, role: UserRole): Promise<User> {
    const user = this.users.get(userId);
    if (!user) {
      throw new Error('Usuario no encontrado');
    }
    user.role = role;
    user.updated_at = new Date();
    this.users.set(userId, user);
    return { ...user };
  }

  async updateAvatar(userId: string, avatarUrl: string): Promise<User> {
    const user = this.users.get(userId);
    if (!user) {
      throw new Error('Usuario no encontrado');
    }
    user.avatar_url = avatarUrl;
    user.updated_at = new Date();
    this.users.set(userId, user);
    return { ...user };
  }

  async deleteById(userId: string): Promise<boolean> {
    for (const [tokenKey, tokenVal] of this.resetTokens.entries()) {
      if (tokenVal.user_id === userId) {
        this.resetTokens.delete(tokenKey);
      }
    }
    return this.users.delete(userId);
  }
}

export class UserRepository implements IUserRepository {
  private pool: Pool;

  constructor(pool?: Pool) {
    this.pool = pool || getDbPool()!;
  }

  async findByEmail(email: string): Promise<User | null> {
    const query = 'SELECT * FROM users WHERE LOWER(email) = LOWER($1)';
    const res = await this.pool.query(query, [email.trim()]);
    return (res.rows[0] as User) || null;
  }

  async findById(id: string): Promise<User | null> {
    const query = 'SELECT * FROM users WHERE id = $1';
    const res = await this.pool.query(query, [id]);
    return (res.rows[0] as User) || null;
  }

  async listAll(): Promise<User[]> {
    const query = 'SELECT * FROM users ORDER BY created_at DESC';
    const res = await this.pool.query(query);
    return res.rows as User[];
  }

  async create(userData: {
    email: string;
    password_hash: string;
    role: UserRole;
    first_name?: string | null;
    last_name?: string | null;
    organization_name?: string | null;
    is_active?: boolean;
    token_version?: number;
  }): Promise<User> {
    const query = `
      INSERT INTO users (email, password_hash, role, first_name, last_name, organization_name, is_active, token_version)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;
    const values = [
      userData.email.toLowerCase().trim(),
      userData.password_hash,
      userData.role,
      userData.first_name || null,
      userData.last_name || null,
      userData.organization_name || null,
      userData.is_active !== undefined ? userData.is_active : true,
      userData.token_version ?? 1,
    ];
    const res = await this.pool.query(query, values);
    return res.rows[0] as User;
  }

  async createResetToken(userId: string, token: string, expiresAt: Date): Promise<PasswordResetToken> {
    const query = `
      INSERT INTO password_reset_tokens (user_id, token, expires_at)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const res = await this.pool.query(query, [userId, token, expiresAt]);
    return res.rows[0] as PasswordResetToken;
  }

  async findResetToken(token: string): Promise<PasswordResetToken | null> {
    const query = 'SELECT * FROM password_reset_tokens WHERE token = $1';
    const res = await this.pool.query(query, [token]);
    return (res.rows[0] as PasswordResetToken) || null;
  }

  async markResetTokenUsed(tokenId: string): Promise<void> {
    const query = 'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1';
    await this.pool.query(query, [tokenId]);
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const query = 'UPDATE users SET password_hash = $1, token_version = COALESCE(token_version, 1) + 1, updated_at = NOW() WHERE id = $2';
    await this.pool.query(query, [passwordHash, userId]);
  }

  async incrementTokenVersion(userId: string): Promise<void> {
    const query = 'UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = NOW() WHERE id = $1';
    await this.pool.query(query, [userId]);
  }

  async updateRole(userId: string, role: UserRole): Promise<User> {
    const query = 'UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING *';
    const res = await this.pool.query(query, [role, userId]);
    if (res.rows.length === 0) {
      throw new Error('Usuario no encontrado');
    }
    return res.rows[0] as User;
  }

  async updateAvatar(userId: string, avatarUrl: string): Promise<User> {
    const query = 'UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2 RETURNING *';
    const res = await this.pool.query(query, [avatarUrl, userId]);
    if (res.rows.length === 0) {
      throw new Error('Usuario no encontrado');
    }
    return res.rows[0] as User;
  }

  async deleteById(userId: string): Promise<boolean> {
    await this.pool.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);
    try {
      await this.pool.query('DELETE FROM job_alerts WHERE user_id = $1', [userId]);
    } catch {
      // Ignorar si la tabla aún no existe en algún entorno
    }
    const res = await this.pool.query('DELETE FROM users WHERE id = $1', [userId]);
    return (res.rowCount ?? 0) > 0;
  }
}


export const PgUserRepository = UserRepository;
export const defaultUserRepository: IUserRepository = getDbPool()
  ? new UserRepository()
  : new MemoryUserRepository();
