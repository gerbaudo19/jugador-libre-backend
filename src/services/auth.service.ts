import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import {
  AuthResponse,
  ForgotPasswordDTO,
  LoginDTO,
  RegisterDTO,
  ResetPasswordDTO,
  SafeUser,
  User,
} from '../types/auth';
import { IUserRepository, MemoryUserRepository, PgUserRepository, defaultUserRepository } from '../repositories/user.repository';
import { IEmailService, defaultEmailService } from './email.service';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '../utils/validation';
import { ENV } from '../config/env';
import { getDbPool } from '../db/db';

export class AuthService {
  private userRepo: IUserRepository;
  private emailService: IEmailService;

  constructor(userRepo?: IUserRepository, emailService?: IEmailService) {
    this.userRepo = userRepo || defaultUserRepository;
    this.emailService = emailService || defaultEmailService;
  }

  private toSafeUser(user: User): SafeUser {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      token_version: user.token_version ?? 1,
      first_name: user.first_name,
      last_name: user.last_name,
      organization_name: user.organization_name,
      avatar_url: user.avatar_url || null,
      is_active: user.is_active,
      created_at: user.created_at,
    };
  }

  private generateToken(user: User): string {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        token_version: user.token_version ?? 1,
      },
      ENV.JWT_SECRET,
      { expiresIn: '7d' }
    );
  }

  private getRedirectPath(role: 'player' | 'scout' | 'admin' | 'staff' | 'advertiser' | 'curator'): string {
    switch (role) {
      case 'player':
        return '/wizard/ficha-tecnica';
      case 'staff':
        return '/wizard/staff';
      case 'scout':
        return '/wizard/perfil-institucional';
      case 'curator':
        return '/empleos/nueva';
      case 'advertiser':
        return '/publicitar?tab=panel';
      case 'admin':
        return '/admin';
      default:
        return '/';
    }
  }

  /**
   * US-1.1: Registro de Cuenta con Selección de Rol
   */
  async register(data: RegisterDTO): Promise<AuthResponse> {
    // Validación con Zod (CA 1.1.1 y CA 1.1.2)
    const validated = registerSchema.parse(data);

    // Validar unicidad de correo
    const existing = await this.userRepo.findByEmail(validated.email);
    if (existing) {
      const error: any = new Error('El correo electrónico ya se encuentra registrado');
      error.statusCode = 409;
      throw error;
    }

    // Hashear contraseña
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(validated.password, saltRounds);

    // Guardar usuario con is_active = true
    const user = await this.userRepo.create({
      email: validated.email,
      password_hash: passwordHash,
      role: validated.role,
      first_name: validated.firstName,
      last_name: validated.lastName,
      organization_name: validated.organizationName,
      is_active: true,
    });

    const token = this.generateToken(user);
    const redirectTo = this.getRedirectPath(user.role);

    if (this.emailService.sendWelcomeVerificationEmail) {
      const displayName = user.first_name || user.organization_name || user.email.split('@')[0];
      await this.emailService.sendWelcomeVerificationEmail(user.email, displayName);
    }

    return {
      token,
      user: this.toSafeUser(user),
      redirectTo,
    };
  }

  /**
   * US-1.2: Inicio de Sesión
   */
  async login(data: LoginDTO): Promise<AuthResponse> {
    const validated = loginSchema.parse(data);

    // CA 1.2.2: Mensaje genérico "Credenciales incorrectas" sin revelar si el correo existe
    const genericAuthError: any = new Error('Credenciales incorrectas');
    genericAuthError.statusCode = 401;

    const user = await this.userRepo.findByEmail(validated.email);
    if (!user) {
      throw genericAuthError;
    }

    const isMatch = await bcrypt.compare(validated.password, user.password_hash);
    if (!isMatch) {
      throw genericAuthError;
    }

    if (!user.is_active) {
      const inactiveError: any = new Error('La cuenta se encuentra inactiva');
      inactiveError.statusCode = 403;
      throw inactiveError;
    }

    const token = this.generateToken(user);
    const redirectTo = this.getRedirectPath(user.role);

    return {
      token,
      user: this.toSafeUser(user),
      redirectTo,
    };
  }

  /**
   * US-1.2 (CA 1.2.3): Solicitud de Recuperación de Contraseña
   */
  async forgotPassword(data: ForgotPasswordDTO): Promise<{ message: string; tokenSent?: string }> {
    const validated = forgotPasswordSchema.parse(data);

    const user = await this.userRepo.findByEmail(validated.email);
    let tokenValue: string | undefined = undefined;

    if (user && user.is_active) {
      // Generar token seguro
      tokenValue = crypto.randomBytes(32).toString('hex');
      // Expira en 30 minutos (CA 1.2.3)
      const expiresAt = new Date(Date.now() + ENV.PASSWORD_RESET_TOKEN_EXPIRATION_MINUTES * 60 * 1000);

      await this.userRepo.createResetToken(user.id, tokenValue, expiresAt);
      await this.emailService.sendPasswordResetEmail(user.email, tokenValue);
    }

    return {
      message: 'Si el correo electrónico está registrado, recibirás un enlace válido por 30 minutos.',
      tokenSent: ENV.NODE_ENV === 'test' ? tokenValue : undefined,
    };
  }

  /**
   * US-1.2: Restablecer Contraseña con Token
   */
  async resetPassword(data: ResetPasswordDTO): Promise<{ message: string }> {
    const validated = resetPasswordSchema.parse(data);

    const resetToken = await this.userRepo.findResetToken(validated.token);
    if (!resetToken) {
      const err: any = new Error('El enlace de recuperación es inválido o no existe');
      err.statusCode = 400;
      throw err;
    }

    if (resetToken.used_at) {
      const err: any = new Error('El enlace de recuperación ya ha sido utilizado');
      err.statusCode = 400;
      throw err;
    }

    const now = new Date();
    if (now > new Date(resetToken.expires_at)) {
      const err: any = new Error('El enlace de recuperación ha expirado (límite de 30 minutos)');
      err.statusCode = 400;
      throw err;
    }

    // Hashear y actualizar contraseña
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(validated.password, saltRounds);

    await this.userRepo.updatePassword(resetToken.user_id, passwordHash);
    await this.userRepo.markResetTokenUsed(resetToken.id);

    return {
      message: 'Tu contraseña ha sido restablecida exitosamente. Ya puedes iniciar sesión.',
    };
  }

  /**
   * Obtener perfil del usuario autenticado
   */
  async revokeUserTokens(userId: string): Promise<void> {
    await this.userRepo.incrementTokenVersion?.(userId);
  }

  async getCurrentUser(userId: string): Promise<SafeUser> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      const err: any = new Error('Usuario no encontrado');
      err.statusCode = 404;
      throw err;
    }
    return this.toSafeUser(user);
  }

  /**
   * Alternar el modo de perfil deportivo entre Futbolista ('player') y Cuerpo Técnico ('staff')
   */
  async switchProfileMode(userId: string, targetRole: 'player' | 'staff'): Promise<AuthResponse> {
    if (targetRole !== 'player' && targetRole !== 'staff') {
      const err: any = new Error('Modo de perfil inválido. Solo se permite cambiar entre Futbolista y Cuerpo Técnico.');
      err.statusCode = 400;
      throw err;
    }

    const user = await this.userRepo.findById(userId);
    if (!user) {
      const err: any = new Error('Usuario no encontrado');
      err.statusCode = 404;
      throw err;
    }

    if (user.role !== 'player' && user.role !== 'staff') {
      const err: any = new Error('Solo las cuentas de Futbolista o Cuerpo Técnico pueden cambiar este modo.');
      err.statusCode = 403;
      throw err;
    }

    const updatedUser =
      user.role === targetRole || !this.userRepo.updateRole
        ? user
        : await this.userRepo.updateRole(userId, targetRole);

    const token = this.generateToken(updatedUser);
    const redirectTo = this.getRedirectPath(updatedUser.role);

    return {
      token,
      user: this.toSafeUser(updatedUser),
      redirectTo,
    };
  }

  /**
   * Actualizar foto de perfil del usuario en S3
   */
  async updateAvatar(userId: string, fileBuffer: Buffer, mimetype: string): Promise<SafeUser> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      const err: any = new Error('Usuario no encontrado');
      err.statusCode = 404;
      throw err;
    }

    // Si ya tenía avatar previo en S3, eliminar el anterior para no desperdiciar espacio
    if (user.avatar_url) {
      try {
        const { defaultStorageService } = await import('./storage.service');
        await defaultStorageService.deleteProfileAvatar(user.avatar_url);
      } catch (e) {
        const { logger } = await import('../utils/logger');
        logger.error('Error al intentar limpiar avatar antiguo', e);
      }
    }

    const { defaultStorageService } = await import('./storage.service');
    const uploadResult = await defaultStorageService.uploadProfileAvatar(fileBuffer, mimetype);

    const updatedUser = await this.userRepo.updateAvatar(userId, uploadResult.url);
    return this.toSafeUser(updatedUser);
  }

  /**
   * Eliminar foto de perfil del usuario
   */
  async removeAvatar(userId: string): Promise<SafeUser> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      const err: any = new Error('Usuario no encontrado');
      err.statusCode = 404;
      throw err;
    }

    if (user.avatar_url) {
      const { defaultStorageService } = await import('./storage.service');
      await defaultStorageService.deleteProfileAvatar(user.avatar_url);
    }

    const updatedUser = await this.userRepo.updateAvatar(userId, '');
    return this.toSafeUser(updatedUser);
  }
}
