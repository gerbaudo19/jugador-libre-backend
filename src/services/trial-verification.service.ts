import { JobOffer } from '../types/job';

export function normalizeSearchText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericRootUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const hasMeaningfulQuery = Array.from(parsed.searchParams.keys()).length > 0;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return cleanPath === '' && !hasMeaningfulQuery;
  } catch {
    return true;
  }
}

export interface UrlVerificationResult {
  ok: boolean;
  statusCode: number | null;
  finalUrl: string;
  isGenericRoot: boolean;
  reason?: string;
}

export async function verifyPublicUrl(
  rawUrl: string,
  options?: {
    allowGenericRoot?: boolean;
    timeoutMs?: number;
    fetcher?: typeof fetch;
  }
): Promise<UrlVerificationResult> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return {
      ok: false,
      statusCode: null,
      finalUrl: trimmed,
      isGenericRoot: false,
      reason: 'URL inválida o sin protocolo http/https',
    };
  }

  const generic = isGenericRootUrl(trimmed);
  if (generic && !options?.allowGenericRoot) {
    return {
      ok: false,
      statusCode: null,
      finalUrl: trimmed,
      isGenericRoot: true,
      reason: 'Enlace genérico de portada prohibido; se requiere deep-link directo a la convocatoria.',
    };
  }

  const fetchImpl = options?.fetcher || fetch;
  const timeoutMs = options?.timeoutMs ?? 6000;

  const tryMethod = async (method: 'HEAD' | 'GET') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(trimmed, {
        method,
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'JugadorLibreTrialVerifier/1.0 (+https://jugadorlibre.com)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      return res;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await tryMethod('HEAD');
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await tryMethod('GET');
    }
    const finalUrl = res.url || trimmed;
    const finalGeneric = isGenericRootUrl(finalUrl);
    if (finalGeneric && !options?.allowGenericRoot) {
      return {
        ok: false,
        statusCode: res.status,
        finalUrl,
        isGenericRoot: true,
        reason: 'La URL redirige a una portada genérica sin detalle de convocatoria.',
      };
    }

    const ok = res.status >= 200 && res.status < 400;
    return {
      ok,
      statusCode: res.status,
      finalUrl,
      isGenericRoot: finalGeneric,
      reason: ok ? undefined : `Respuesta HTTP ${res.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      statusCode: null,
      finalUrl: trimmed,
      isGenericRoot: generic,
      reason: err?.message || 'Error de red al verificar URL',
    };
  }
}

export interface DuplicateCandidate {
  title: string;
  locationCountry: string;
  locationCity: string;
  minAge: number;
  maxAge: number;
  applicationUrl?: string | null;
}

export function findDuplicateActiveTrial(
  existingJobs: Array<
    Pick<
      JobOffer,
      | 'id'
      | 'title'
      | 'status'
      | 'location_country'
      | 'location_city'
      | 'min_age'
      | 'max_age'
      | 'application_url'
      | 'deadline'
    >
  >,
  candidate: DuplicateCandidate
): { isDuplicate: boolean; matchedJobId?: string; reason?: string } {
  const todayIso = new Date().toISOString().slice(0, 10);
  const candidateUrl = (candidate.applicationUrl || '').trim().replace(/\/+$/, '').toLowerCase();
  const candidateTitleTokens = normalizeSearchText(candidate.title)
    .split(' ')
    .filter((t) => t.length >= 3 && !['prueba', 'abierta', 'jugadores', 'club', 'para', 'con'].includes(t));
  const candidateCity = normalizeSearchText(candidate.locationCity);
  const candidateCountry = normalizeSearchText(candidate.locationCountry);

  for (const job of existingJobs) {
    if (job.status !== 'active') continue;
    if (job.deadline && String(job.deadline).slice(0, 10) < todayIso) continue;

    const existingUrl = (job.application_url || '').trim().replace(/\/+$/, '').toLowerCase();
    if (candidateUrl && existingUrl && candidateUrl === existingUrl) {
      return {
        isDuplicate: true,
        matchedJobId: job.id,
        reason: 'Ya existe una convocatoria activa con el mismo enlace oficial.',
      };
    }

    const sameCountry = normalizeSearchText(job.location_country) === candidateCountry;
    const sameCity = normalizeSearchText(job.location_city) === candidateCity;
    if (!sameCountry || !sameCity) continue;

    const agesOverlap = candidate.minAge <= job.max_age && candidate.maxAge >= job.min_age;
    if (!agesOverlap) continue;

    const existingTokens = new Set(
      normalizeSearchText(job.title)
        .split(' ')
        .filter((t) => t.length >= 3)
    );
    if (candidateTitleTokens.length === 0) continue;

    const overlapCount = candidateTitleTokens.filter((t) => existingTokens.has(t)).length;
    const similarity = overlapCount / candidateTitleTokens.length;
    if (similarity >= 0.7) {
      return {
        isDuplicate: true,
        matchedJobId: job.id,
        reason: 'Ya existe una convocatoria activa muy similar para la misma ciudad y edades.',
      };
    }
  }

  return { isDuplicate: false };
}
