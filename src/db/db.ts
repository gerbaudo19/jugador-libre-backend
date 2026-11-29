import { Pool, types } from 'pg';
import { ENV } from '../config/env';
import { logger } from '../utils/logger';

// OID 1082 corresponde a columnas DATE en PostgreSQL: devolver 'YYYY-MM-DD' puro sin convertir a Date UTC
types.setTypeParser(1082, (val: string) => val);

let pool: Pool | null = null;

export function getDbPool(): Pool | null {
  if (process.env.NODE_TEST_CONTEXT) {
    return null;
  }

  if (!pool && ENV.DATABASE_URL) {
    const cleanUrl = ENV.DATABASE_URL.replace(/[?&]sslmode=[^&]+/g, '');
    const useSsl =
      ENV.DATABASE_URL.includes('sslmode=require') ||
      ENV.DATABASE_URL.includes('supabase.com') ||
      ENV.DATABASE_URL.includes('supabase.co');

    pool = new Pool({
      connectionString: cleanUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });

    pool.on('error', (err) => {
      logger.error('Error inesperado en el pool de PostgreSQL', err);
    });
  }
  return pool;
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
