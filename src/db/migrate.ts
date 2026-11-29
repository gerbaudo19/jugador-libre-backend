import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { getDbPool, closeDbPool } from './db';
import { logger } from '../utils/logger';

export interface MigrationRecord {
  version: string;
  name: string;
  applied_at: Date;
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  customPool?: Pool | null,
  migrationsDir?: string
): Promise<MigrationResult> {
  const pool = customPool !== undefined ? customPool : getDbPool();
  if (!pool) {
    logger.info('DATABASE_URL no configurada; omitiendo migraciones PostgreSQL (modo en memoria activo)');
    return { applied: [], skipped: [] };
  }

  const defaultDir = fs.existsSync(path.join(__dirname, 'migrations'))
    ? path.join(__dirname, 'migrations')
    : path.join(process.cwd(), 'src', 'db', 'migrations');
  const dir = migrationsDir || defaultDir;
  if (!fs.existsSync(dir)) {
    logger.warn('Directorio de migraciones no encontrado', { dir });
    return { applied: [], skipped: [] };
  }

  // 1. Asegurar tabla de control de migraciones
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);

  // 2. Consultar migraciones ya aplicadas
  const appliedRes = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC'
  );
  const appliedVersions = new Set(appliedRes.rows.map((r) => r.version));

  // 3. Leer archivos .sql ordenados alfabéticamente
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const version = file.split('_')[0] || file;
    if (appliedVersions.has(version)) {
      skipped.push(file);
      continue;
    }

    const filePath = path.join(dir, file);
    const sql = fs.readFileSync(filePath, 'utf-8');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
        [version, file]
      );
      await client.query('COMMIT');
      applied.push(file);
      logger.info('Migración PostgreSQL aplicada exitosamente', { version, file });
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error aplicando migración PostgreSQL', error);
      throw error;
    } finally {
      client.release();
    }
  }

  return { applied, skipped };
}

// Ejecución directa desde CLI: npm run migrate
if (require.main === module) {
  runMigrations()
    .then((res) => {
      logger.info('Proceso de migración finalizado', {
        appliedCount: res.applied.length,
        skippedCount: res.skipped.length,
      });
      return closeDbPool();
    })
    .catch((err) => {
      logger.error('Fallo crítico en migración CLI', err);
      process.exit(1);
    });
}
