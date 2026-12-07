import crypto from 'crypto';
import { ENV } from '../config/env';
import { logger } from '../utils/logger';

export interface Ga4DailyPoint {
  date: string;
  label: string;
  activeUsers: number;
  pageViews: number;
}

export interface Ga4TrafficStats {
  propertyId: string;
  periodLabel: string;
  activeUsers30d: number;
  sessions30d: number;
  pageViews30d: number;
  sectionViews30d: {
    empleos: number;
    jugadores: number;
    profesionales: number;
    articulos: number;
  };
  dailySeries14d: Ga4DailyPoint[];
  updatedAt: string;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
}

let cachedStats: { expiresAt: number; data: Ga4TrafficStats } | null = null;
let cachedAccessToken: { expiresAt: number; token: string } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function parseServiceAccount(raw: string): ServiceAccountCreds | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.client_email && parsed?.private_key) {
      return {
        client_email: String(parsed.client_email),
        private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
      };
    }
  } catch {
    // Ignorar JSON inválido
  }
  return null;
}

async function getGoogleAccessToken(creds: ServiceAccountCreds): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/analytics.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const unsignedJwt = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`OAuth token error (${tokenRes.status}): ${errText.slice(0, 200)}`);
  }

  const tokenJson: any = await tokenRes.json();
  const accessToken = String(tokenJson.access_token || '');
  const expiresIn = Number(tokenJson.expires_in || 3600);
  cachedAccessToken = {
    token: accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
  };
  return accessToken;
}

export async function getGa4TrafficStats(): Promise<Ga4TrafficStats | null> {
  if (!ENV.GA4_PROPERTY_ID || !ENV.GA4_SERVICE_ACCOUNT_JSON) {
    return null;
  }

  if (cachedStats && cachedStats.expiresAt > Date.now()) {
    return cachedStats.data;
  }

  const creds = parseServiceAccount(ENV.GA4_SERVICE_ACCOUNT_JSON);
  if (!creds) {
    return null;
  }

  try {
    const token = await getGoogleAccessToken(creds);
    const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${ENV.GA4_PROPERTY_ID}:runReport`;

    const [totalsRes, sectionsRes, dailyRes] = await Promise.all([
      fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
          metrics: [
            { name: 'activeUsers' },
            { name: 'sessions' },
            { name: 'screenPageViews' },
          ],
        }),
      }),
      fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
          dimensions: [{ name: 'pagePath' }],
          metrics: [{ name: 'screenPageViews' }],
          limit: 500,
        }),
      }),
      fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: '13daysAgo', endDate: 'today' }],
          dimensions: [{ name: 'date' }],
          metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
          orderBys: [{ dimension: { dimensionName: 'date' } }],
        }),
      }),
    ]);

    if (!totalsRes.ok) {
      const txt = await totalsRes.text().catch(() => '');
      logger.warn('[GA4] Error consultando totales GA4', { status: totalsRes.status, body: txt.slice(0, 200) });
      return cachedStats?.data || null;
    }

    const totalsJson: any = await totalsRes.json();
    const rowVals = totalsJson?.rows?.[0]?.metricValues || [];
    const activeUsers30d = Number(rowVals[0]?.value || 0);
    const sessions30d = Number(rowVals[1]?.value || 0);
    const pageViews30d = Number(rowVals[2]?.value || 0);

    const sectionViews30d = {
      empleos: 0,
      jugadores: 0,
      profesionales: 0,
      articulos: 0,
    };

    if (sectionsRes.ok) {
      const secJson: any = await sectionsRes.json();
      for (const row of secJson?.rows || []) {
        const p = String(row?.dimensionValues?.[0]?.value || '');
        const views = Number(row?.metricValues?.[0]?.value || 0);
        if (p.includes('/empleos')) sectionViews30d.empleos += views;
        else if (p.includes('/jugadores')) sectionViews30d.jugadores += views;
        else if (p.includes('/profesionales')) sectionViews30d.profesionales += views;
        else if (p.includes('/articulos')) sectionViews30d.articulos += views;
      }
    }

    const dailySeries14d: Ga4DailyPoint[] = [];
    if (dailyRes.ok) {
      const dailyJson: any = await dailyRes.json();
      for (const row of dailyJson?.rows || []) {
        const rawDate = String(row?.dimensionValues?.[0]?.value || '');
        const label =
          rawDate.length === 8 ? `${rawDate.slice(6, 8)}/${rawDate.slice(4, 6)}` : rawDate;
        dailySeries14d.push({
          date: rawDate,
          label,
          activeUsers: Number(row?.metricValues?.[0]?.value || 0),
          pageViews: Number(row?.metricValues?.[1]?.value || 0),
        });
      }
    }

    const result: Ga4TrafficStats = {
      propertyId: ENV.GA4_PROPERTY_ID,
      periodLabel: 'Últimos 30 días',
      activeUsers30d,
      sessions30d,
      pageViews30d,
      sectionViews30d,
      dailySeries14d,
      updatedAt: new Date().toISOString(),
    };

    cachedStats = {
      data: result,
      expiresAt: Date.now() + 60 * 60 * 1000, // 1 hora de caché
    };
    return result;
  } catch (err: any) {
    logger.warn('[GA4] No se pudo obtener reporte de Google Analytics', { error: err?.message });
    return cachedStats?.data || null;
  }
}
