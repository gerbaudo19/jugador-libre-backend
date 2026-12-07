import dotenv from 'dotenv';
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const rawJwtSecret = process.env.JWT_SECRET;
const INSECURE_DEFAULT_SECRETS = new Set([
  'super_secreto_para_firmar_tokens_jwt_min_32_chars',
  'super_secret_jwt_key_change_in_production',
  'secret',
  'default_secret',
  'change_me',
]);

if (isProduction) {
  if (!rawJwtSecret || rawJwtSecret.trim().length < 32 || INSECURE_DEFAULT_SECRETS.has(rawJwtSecret.trim())) {
    const errorMsg = 'FATAL SECURITY ERROR: JWT_SECRET must be configured with a cryptographically secure key (minimum 32 characters) in production!';
    console.error(errorMsg);
    throw new Error(errorMsg);
  }
}

export const ENV = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 4000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || '',
  JWT_SECRET: rawJwtSecret || 'super_secreto_para_firmar_tokens_jwt_min_32_chars',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
  JWT_EXPIRES_IN: '7d',
  PASSWORD_RESET_TOKEN_EXPIRATION_MINUTES: 30,
  PUBLIC_API_URL: process.env.PUBLIC_API_URL || 'https://api.jugadorlibre.com',
  S3_ENDPOINT: process.env.S3_ENDPOINT || 'http://localhost:9000',
  S3_REGION: process.env.S3_REGION || 'us-east-1',
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY || '',
  S3_SECRET_KEY: process.env.S3_SECRET_KEY || '',
  S3_BUCKET_PROFILE_IMAGES: process.env.S3_BUCKET_PROFILE_IMAGES || 'profile-images',
  S3_PUBLIC_URL: process.env.S3_PUBLIC_URL || 'http://localhost:9000',
  MERCADOPAGO_ACCESS_TOKEN: process.env.MERCADOPAGO_ACCESS_TOKEN || process.env.MP_ACCESS_TOKEN || '',
  MERCADOPAGO_PUBLIC_KEY: process.env.MERCADOPAGO_PUBLIC_KEY || '',
  MERCADOPAGO_DONATION_ALIAS: process.env.MERCADOPAGO_DONATION_ALIAS || 'jugadorlibre.mp',
  SUPABASE_URL: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'profile-images',
  CRON_SECRET: process.env.CRON_SECRET || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  AD_MAX_ACTIVE_PREMIUM: process.env.AD_MAX_ACTIVE_PREMIUM ? parseInt(process.env.AD_MAX_ACTIVE_PREMIUM, 10) : 2,
  AD_MAX_ACTIVE_FEED: process.env.AD_MAX_ACTIVE_FEED ? parseInt(process.env.AD_MAX_ACTIVE_FEED, 10) : 4,
  GA4_PROPERTY_ID: (process.env.GA4_PROPERTY_ID || '').trim(),
  GA4_SERVICE_ACCOUNT_JSON: process.env.GA4_SERVICE_ACCOUNT_JSON || '',
};
