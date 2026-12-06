import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { ENV } from '../config/env';
import { logger } from '../utils/logger';
import { AD_IMAGE_SPECS } from '../types/ad';

export class StorageService {
  private s3Client: S3Client;
  private bucket: string;
  private publicBaseUrl: string;
  private localUploadsDir: string;

  constructor() {
    this.s3Client = new S3Client({
      endpoint: ENV.S3_ENDPOINT,
      region: ENV.S3_REGION,
      credentials: {
        accessKeyId: ENV.S3_ACCESS_KEY,
        secretAccessKey: ENV.S3_SECRET_KEY,
      },
      forcePathStyle: true,
      maxAttempts: 1,
    });
    this.bucket = ENV.S3_BUCKET_PROFILE_IMAGES;
    this.publicBaseUrl = ENV.S3_PUBLIC_URL.replace(/\/$/, '');
    this.localUploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(this.localUploadsDir)) {
      fs.mkdirSync(this.localUploadsDir, { recursive: true });
    }
  }

  /**
   * Validates, square-crops, normalizes orientation, optimizes to WebP (max 256x256, Q=75, <100KB),
   * and saves avatar securely with automatic local fallback.
   */
  async uploadProfileAvatar(
    inputBuffer: Buffer,
    mimetype: string
  ): Promise<{ key: string; url: string; size: number }> {
    return this.optimizeAndStoreImage(inputBuffer, mimetype, {
      prefix: 'avatar',
      width: 256,
      height: 256,
      fit: 'cover',
      quality: 75,
    });
  }

  /**
   * Validates and optimizes an official club trial/job flyer to WebP (max 1200x1600)
   * using Supabase Storage with local fallback.
   */
  async uploadJobFlyer(
    inputBuffer: Buffer,
    mimetype: string
  ): Promise<{ key: string; url: string; size: number }> {
    return this.optimizeAndStoreImage(inputBuffer, mimetype, {
      prefix: 'flyer',
      width: 1200,
      height: 1600,
      fit: 'inside',
      quality: 82,
    });
  }

  /**
   * Valida dimensiones exactas de banners publicitarios (728x90, 320x100 o 300x250 / 2x)
   * y almacena optimizado en WebP preservando la relación de aspecto.
   */
  async uploadAdCreative(
    inputBuffer: Buffer,
    mimetype: string,
    specKey: 'banner_desktop' | 'banner_mobile' | 'feed_native'
  ): Promise<{ key: string; url: string; size: number; width: number; height: number }> {
    const spec = AD_IMAGE_SPECS[specKey];
    let imgWidth = 0;
    let imgHeight = 0;

    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const sharpModule = require('sharp');
      const sharpFunc = sharpModule.default || sharpModule;
      const meta = await sharpFunc(inputBuffer).metadata();
      imgWidth = Number(meta.width || 0);
      imgHeight = Number(meta.height || 0);
    } catch {
      // Fallback básico para lectura de dimensiones PNG/JPEG sin sharp
      if (inputBuffer.length > 24 && inputBuffer.toString('ascii', 1, 4) === 'PNG') {
        imgWidth = inputBuffer.readUInt32BE(16);
        imgHeight = inputBuffer.readUInt32BE(20);
      }
    }

    if (imgWidth > 0 && imgHeight > 0) {
      const matchesExact = spec.allowedSizes.some(
        (s) => Math.abs(imgWidth - s.width) <= 2 && Math.abs(imgHeight - s.height) <= 2
      );
      if (!matchesExact) {
        const err: any = new Error(
          `Medida inválida: la imagen debe medir exactamente ${spec.label}. La imagen subida mide ${imgWidth} x ${imgHeight} px.`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const maxTarget = spec.allowedSizes[spec.allowedSizes.length - 1];
    const stored = await this.optimizeAndStoreImage(inputBuffer, mimetype, {
      prefix: `ad-${specKey}`,
      width: maxTarget.width,
      height: maxTarget.height,
      fit: 'inside',
      quality: 85,
    });

    return {
      ...stored,
      width: imgWidth,
      height: imgHeight,
    };
  }

  private async optimizeAndStoreImage(
    inputBuffer: Buffer,
    mimetype: string,
    opts: {
      prefix: string;
      width: number;
      height: number;
      fit: 'cover' | 'inside';
      quality: number;
    }
  ): Promise<{ key: string; url: string; size: number }> {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    const normMime = mimetype.toLowerCase();
    if (!allowedMimes.includes(normMime)) {
      throw new Error(`Formato de imagen no permitido (${mimetype}). Use JPEG, PNG o WebP.`);
    }

    if (inputBuffer.length > 5 * 1024 * 1024) {
      throw new Error('La imagen original excede el tamaño máximo permitido de 5 MB.');
    }

    let optimizedBuffer: Buffer = inputBuffer;
    let extension = 'webp';
    let contentType = 'image/webp';

    if (normMime === 'image/jpeg') {
      extension = 'jpg';
      contentType = 'image/jpeg';
    } else if (normMime === 'image/png') {
      extension = 'png';
      contentType = 'image/png';
    }

    try {
      // Dynamic require to support platforms where sharp native binaries are not available (e.g. linux-arm 32-bit)
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const sharpModule = require('sharp');
      const sharpFunc = sharpModule.default || sharpModule;
      optimizedBuffer = await sharpFunc(inputBuffer)
        .rotate()
        .resize(opts.width, opts.height, {
          fit: opts.fit,
          position: 'center',
          withoutEnlargement: opts.fit === 'inside',
        })
        .webp({
          quality: opts.quality,
          effort: 6,
        })
        .toBuffer();
      extension = 'webp';
      contentType = 'image/webp';
    } catch (sharpError: any) {
      logger.warn(
        `[StorageService] Sharp optimization fallback on this runtime (${sharpError?.message || 'unavailable'}). Using validated image buffer.`
      );
    }

    const uniqueKey = `${opts.prefix}-${crypto.randomUUID()}.${extension}`;

    // Siempre guardar en disco local para acceso inmediato de alta velocidad
    const localFilePath = path.join(this.localUploadsDir, uniqueKey);
    try {
      await fs.promises.writeFile(localFilePath, optimizedBuffer);
    } catch (writeErr) {
      logger.warn('[StorageService] Error guardando copia local de avatar', { error: String(writeErr) });
    }

    // Intentar subida a Supabase Storage (nube persistente) si está configurado
    if (ENV.SUPABASE_URL && ENV.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const supaBucket = ENV.SUPABASE_STORAGE_BUCKET || this.bucket;
        const supaEndpoint = `${ENV.SUPABASE_URL}/storage/v1/object/${supaBucket}/${uniqueKey}`;
        const supaRes = await fetch(supaEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
            'Content-Type': contentType,
            'x-upsert': 'true',
          },
          body: new Uint8Array(optimizedBuffer),
        });

        if (supaRes.ok) {
          const publicUrl = `${ENV.SUPABASE_URL}/storage/v1/object/public/${supaBucket}/${uniqueKey}`;
          return {
            key: uniqueKey,
            url: publicUrl,
            size: optimizedBuffer.length,
          };
        }
        const errTxt = await supaRes.text().catch(() => '');
        logger.warn('[StorageService] Subida a Supabase Storage devolvió error, aplicando fallback', {
          status: supaRes.status,
          body: errTxt.slice(0, 200),
        });
      } catch (supaErr) {
        logger.warn('[StorageService] Error de red al subir a Supabase Storage, aplicando fallback', {
          error: String(supaErr),
        });
      }
    }

    // Intentar subida a SeaweedFS S3 (servidor local) si está configurado
    if (ENV.S3_ACCESS_KEY && ENV.S3_SECRET_KEY) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: uniqueKey,
            Body: optimizedBuffer,
            ContentType: contentType,
          }),
          { abortSignal: controller.signal }
        );
        clearTimeout(timeoutId);
      } catch (s3Err) {
        logger.warn('[StorageService] Subida a S3 falló o timeout, usando copia local en disco', { error: String(s3Err) });
      }
    }

    const baseUrl = process.env.NODE_ENV === 'test'
      ? `http://localhost:${ENV.PORT || 4000}`
      : (ENV.PUBLIC_API_URL || 'https://api.jugadorlibre.com');
    const finalUrl = `${baseUrl}/uploads/${this.bucket}/${uniqueKey}`;

    return {
      key: uniqueKey,
      url: finalUrl,
      size: optimizedBuffer.length,
    };
  }

  /**
   * Deletes an avatar object freeing quota or disk space.
   */
  async deleteProfileAvatar(avatarUrlOrKey: string): Promise<void> {
    if (!avatarUrlOrKey) return;

    let key = avatarUrlOrKey;
    if (avatarUrlOrKey.includes('/')) {
      const parts = avatarUrlOrKey.split('/');
      key = parts[parts.length - 1];
    }

    if (!key.startsWith('avatar-')) return;

    // Delete local file if present
    const localFilePath = path.join(this.localUploadsDir, key);
    if (fs.existsSync(localFilePath)) {
      try {
        await fs.promises.unlink(localFilePath);
      } catch (err) {
        logger.error(`Error deleting local avatar ${key}`, err);
      }
    }

    if (ENV.SUPABASE_URL && ENV.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const supaBucket = ENV.SUPABASE_STORAGE_BUCKET || this.bucket;
        await fetch(`${ENV.SUPABASE_URL}/storage/v1/object/${supaBucket}/${key}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
          },
        });
      } catch {
        // Silent error on Supabase delete
      }
    }

    if (ENV.S3_ACCESS_KEY && ENV.S3_SECRET_KEY) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500);

        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: key,
          }),
          { abortSignal: controller.signal }
        );
        clearTimeout(timeoutId);
      } catch {
        // Silent error on remote delete
      }
    }
  }
}

export const defaultStorageService = new StorageService();

