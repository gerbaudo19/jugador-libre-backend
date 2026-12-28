import { ENV } from '../config/env';
import { IJobRepository, defaultJobRepository, resolveJobOfferType } from '../repositories/job.repository';
import { IScoutRepository, defaultScoutRepository } from '../repositories/scout.repository';
import { extractTrialFromFlyerAndCaption } from './trial-extractor.service';
import { findDuplicateActiveTrial, verifyPublicUrl } from './trial-verification.service';
import { JobOfferWithScout } from '../types/job';
import { logger } from '../utils/logger';

export type GlobalHarvesterRegion = 'latam' | 'europe' | 'north_america' | 'brazil' | 'all';

export interface GlobalTrialSource {
  id: string;
  name: string;
  region: Exclude<GlobalHarvesterRegion, 'all'>;
  country: string;
  feedUrl: string;
  format: 'rss' | 'json';
  defaultLanguage: 'es' | 'en' | 'pt';
}

export const GLOBAL_TRIAL_SOURCES: GlobalTrialSource[] = [
  {
    id: 'ar-sabadogol',
    name: 'Sábado Gol — Pruebas AFA e Interior',
    region: 'latam',
    country: 'Argentina',
    feedUrl: 'https://www.sabadogol.com.ar/feed/',
    format: 'rss',
    defaultLanguage: 'es',
  },
  {
    id: 'mx-ligatdp-visorias',
    name: 'Visorías y Fuerzas Básicas México',
    region: 'north_america',
    country: 'México',
    feedUrl: 'https://ligatdp.mx/feed/',
    format: 'rss',
    defaultLanguage: 'es',
  },
  {
    id: 'es-futbol-captacion',
    name: 'Convocatorias y Cantera España',
    region: 'europe',
    country: 'España',
    feedUrl: 'https://www.futbolregionalmadrid.com/feed/',
    format: 'rss',
    defaultLanguage: 'es',
  },
  {
    id: 'uk-nonleague-trials',
    name: 'UK Open Football Trials & Non-League',
    region: 'europe',
    country: 'Reino Unido',
    feedUrl: 'https://www.nonleaguedaily.com/feed/',
    format: 'rss',
    defaultLanguage: 'en',
  },
  {
    id: 'br-peneiras-base',
    name: 'Peneiras e Avaliações de Base Brasil',
    region: 'brazil',
    country: 'Brasil',
    feedUrl: 'https://www.peneirasdefutebol.com.br/feed/',
    format: 'rss',
    defaultLanguage: 'pt',
  },
];

export interface ParsedFeedItem {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
}

const TRIAL_RELEVANCE_REGEX =
  /\b(prueba|pruebas|captaci[oó]n|visor[ií]a|veedur[ií]a|aspirantado|convocatoria|trial|trials|tryout|tryouts|id camp|showcase|peneira|avalia[çc][aã]o|seletiva|testes?|juveniles|inferiores|sub-?\d{2}|u-?\d{2}|director t[eé]cnico|entrenador|preparador f[ií]sico|head coach|goalkeeper)\b/i;

export function parseRssItems(xml: string, limit = 12): ParsedFeedItem[] {
  const items: ParsedFeedItem[] = [];
  const itemMatches = xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi);

  const decodeCdata = (raw: string) =>
    raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

  for (const match of itemMatches) {
    if (items.length >= limit) break;
    const block = match[1];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch =
      block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
      block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch =
      block.match(/<content:encoded\b[^>]*>([\s\S]*?)<\/content:encoded>/i) ||
      block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    const dateMatch =
      block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i) ||
      block.match(/<updated\b[^>]*>([\s\S]*?)<\/updated>/i);

    const title = titleMatch ? decodeCdata(titleMatch[1]) : '';
    const link = linkMatch ? decodeCdata(linkMatch[1]) : '';
    const description = descMatch ? decodeCdata(descMatch[1]) : '';

    if (title && link && /^https?:\/\//i.test(link)) {
      items.push({
        title,
        link,
        description,
        pubDate: dateMatch ? decodeCdata(dateMatch[1]) : undefined,
      });
    }
  }
  return items;
}

export interface GlobalCoverageStats {
  totalActive: number;
  totalExpiredActive: number;
  byCountry: Array<{ country: string; count: number }>;
  byBranch: { masculino: number; femenino: number; staff: number };
  sourcesCount: number;
}

export function computeGlobalCoverageStats(jobs: JobOfferWithScout[]): GlobalCoverageStats {
  const todayIso = new Date().toISOString().slice(0, 10);
  const countryMap = new Map<string, number>();
  const byBranch = { masculino: 0, femenino: 0, staff: 0 };
  let totalActive = 0;
  let totalExpiredActive = 0;

  for (const job of jobs) {
    if (job.status !== 'active') continue;
    const isExpired = Boolean(job.deadline && String(job.deadline).slice(0, 10) < todayIso);
    if (isExpired) {
      totalExpiredActive++;
      continue;
    }

    totalActive++;
    const country = (job.location_country || 'Internacional').trim() || 'Internacional';
    countryMap.set(country, (countryMap.get(country) || 0) + 1);

    const offerType = resolveJobOfferType(job, job.scout?.organization_name);
    if (offerType === 'staff') {
      byBranch.staff++;
    } else if (job.target_gender === 'femenino') {
      byBranch.femenino++;
    } else {
      byBranch.masculino++;
    }
  }

  const byCountry = Array.from(countryMap.entries())
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalActive,
    totalExpiredActive,
    byCountry,
    byBranch,
    sourcesCount: GLOBAL_TRIAL_SOURCES.length,
  };
}

export interface MaintenanceSummary {
  checkedActive: number;
  closedExpired: number;
  closedBrokenLinks: number;
  closedIds: string[];
}

export interface HarvestSummary {
  region: GlobalHarvesterRegion;
  sourcesChecked: number;
  candidatesEvaluated: number;
  createdCount: number;
  skippedDuplicate: number;
  skippedInvalidUrl: number;
  skippedIrrelevant: number;
  createdTitles: string[];
  errors: Array<{ sourceId: string; message: string }>;
}

export class TrialHarvesterService {
  private jobRepo: IJobRepository;
  private scoutRepo: IScoutRepository;
  private fetcher: typeof fetch;

  constructor(
    jobRepo?: IJobRepository,
    scoutRepo?: IScoutRepository,
    fetcher?: typeof fetch
  ) {
    this.jobRepo = jobRepo || defaultJobRepository;
    this.scoutRepo = scoutRepo || defaultScoutRepository;
    this.fetcher = fetcher || fetch;
  }

  async getCoverageStats(): Promise<GlobalCoverageStats> {
    const allJobs = this.jobRepo.listAllForAdmin
      ? await this.jobRepo.listAllForAdmin()
      : (await this.jobRepo.listActive({ limit: 500 })).items;
    return computeGlobalCoverageStats(allJobs);
  }

  async runMaintenance(options?: { verifyLinks?: boolean }): Promise<MaintenanceSummary> {
    const verifyLinks = options?.verifyLinks ?? true;
    const todayIso = new Date().toISOString().slice(0, 10);
    const allJobs = this.jobRepo.listAllForAdmin
      ? await this.jobRepo.listAllForAdmin()
      : (await this.jobRepo.listActive({ limit: 500 })).items;

    let checkedActive = 0;
    let closedExpired = 0;
    let closedBrokenLinks = 0;
    const closedIds: string[] = [];

    for (const job of allJobs) {
      if (job.status !== 'active') continue;
      checkedActive++;

      const isExpired = Boolean(job.deadline && String(job.deadline).slice(0, 10) < todayIso);
      if (isExpired) {
        await this.jobRepo.updateStatus(job.id, 'closed');
        closedExpired++;
        closedIds.push(job.id);
        continue;
      }

      const isAggregator =
        job.scout?.organization_name === 'Jugador Libre Oficial' ||
        resolveJobOfferType(job, job.scout?.organization_name) === 'prueba';

      if (verifyLinks && isAggregator && job.application_url && /^https?:\/\//i.test(job.application_url)) {
        const check = await verifyPublicUrl(job.application_url, {
          allowGenericRoot: false,
          timeoutMs: 4500,
          fetcher: this.fetcher,
        });
        if (!check.ok) {
          await this.jobRepo.updateStatus(job.id, 'closed');
          closedBrokenLinks++;
          closedIds.push(job.id);
        }
      }
    }

    return {
      checkedActive,
      closedExpired,
      closedBrokenLinks,
      closedIds,
    };
  }

  private async resolveAggregatorScoutId(fallbackUserId?: string): Promise<string | null> {
    const allJobs = this.jobRepo.listAllForAdmin
      ? await this.jobRepo.listAllForAdmin()
      : [];
    const officialJob = allJobs.find((j) => j.scout?.organization_name === 'Jugador Libre Oficial');
    if (officialJob?.scout_id) return officialJob.scout_id;

    if (fallbackUserId) {
      const myScout = await this.scoutRepo.getProfileByUserId(fallbackUserId);
      if (myScout) return myScout.id;
    }

    const firstScout = allJobs.find((j) => j.scout_id);
    return firstScout?.scout_id || null;
  }

  async runHarvest(options: {
    region?: GlobalHarvesterRegion;
    userId?: string;
    customSources?: GlobalTrialSource[];
    dryRun?: boolean;
  }): Promise<HarvestSummary> {
    const region = options.region || 'all';
    const baseSources = options.customSources || GLOBAL_TRIAL_SOURCES;
    const targetSources =
      region === 'all' ? baseSources : baseSources.filter((s) => s.region === region);

    const summary: HarvestSummary = {
      region,
      sourcesChecked: targetSources.length,
      candidatesEvaluated: 0,
      createdCount: 0,
      skippedDuplicate: 0,
      skippedInvalidUrl: 0,
      skippedIrrelevant: 0,
      createdTitles: [],
      errors: [],
    };

    const scoutId = await this.resolveAggregatorScoutId(options.userId);
    if (!scoutId && !options.dryRun) {
      summary.errors.push({
        sourceId: 'system',
        message: 'No se encontró un perfil institucional (Scout/Admin) para asociar las convocatorias.',
      });
      return summary;
    }

    const existingJobs = this.jobRepo.listAllForAdmin
      ? await this.jobRepo.listAllForAdmin()
      : (await this.jobRepo.listActive({ limit: 500 })).items;

    for (const source of targetSources) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        let rawFeed = '';
        try {
          const res = await this.fetcher(source.feedUrl, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              'User-Agent': 'JugadorLibreHarvester/1.0 (+https://jugadorlibre.com)',
              Accept: 'application/rss+xml, application/xml, text/xml, application/json',
            },
          });
          if (!res.ok) {
            summary.errors.push({ sourceId: source.id, message: `HTTP ${res.status}` });
            continue;
          }
          rawFeed = await res.text();
        } finally {
          clearTimeout(timer);
        }

        const feedItems =
          source.format === 'json'
            ? (JSON.parse(rawFeed) as ParsedFeedItem[])
            : parseRssItems(rawFeed, 8);

        for (const item of feedItems) {
          summary.candidatesEvaluated++;
          const combinedText = `${item.title}\n${item.description}`;
          if (!TRIAL_RELEVANCE_REGEX.test(combinedText)) {
            summary.skippedIrrelevant++;
            continue;
          }

          const urlCheck = await verifyPublicUrl(item.link, {
            allowGenericRoot: false,
            timeoutMs: 4500,
            fetcher: this.fetcher,
          });
          if (!urlCheck.ok) {
            summary.skippedInvalidUrl++;
            continue;
          }

          const extracted = await extractTrialFromFlyerAndCaption({
            caption: `${item.title}\n${item.description}\nPaís referencia: ${source.country}`,
            sourceUrl: urlCheck.finalUrl,
          });

          const resolvedCountry =
            extracted.locationCountry && extracted.locationCountry !== 'Internacional'
              ? extracted.locationCountry
              : source.country;

          const dedup = findDuplicateActiveTrial(existingJobs, {
            title: extracted.title,
            locationCountry: resolvedCountry,
            locationCity: extracted.locationCity,
            minAge: extracted.minAge,
            maxAge: extracted.maxAge,
            applicationUrl: urlCheck.finalUrl,
          });

          if (dedup.isDuplicate) {
            summary.skippedDuplicate++;
            continue;
          }

          if (!options.dryRun && scoutId) {
            const created = await this.jobRepo.create(scoutId, {
              title: extracted.title,
              description: `${extracted.description}\n\nFuente oficial verificada: ${urlCheck.finalUrl}`,
              positionSought: extracted.positionSought,
              minAge: extracted.minAge,
              maxAge: extracted.maxAge,
              preferredFoot: extracted.preferredFoot,
              locationCity: extracted.locationCity,
              locationState: extracted.locationState || undefined,
              locationCountry: resolvedCountry,
              locationAddress: extracted.locationAddress || undefined,
              compensationType: extracted.compensationType,
              offerType: extracted.offerType === 'staff' ? 'staff' : 'prueba',
              staffDepartment: extracted.staffDepartment || undefined,
              targetGender: extracted.targetGender,
              applicationType:
                extracted.applicationType === 'in_app'
                  ? 'google_form'
                  : extracted.applicationType,
              applicationUrl: urlCheck.finalUrl,
              contactWhatsapp: extracted.contactPhone || undefined,
              contactEmail: extracted.contactEmail || undefined,
              deadline: extracted.deadline,
            });
            existingJobs.push({
              ...created,
              scout: {
                id: scoutId,
                organization_name: 'Jugador Libre Oficial',
                scout_type: 'club',
                city: extracted.locationCity,
                country: resolvedCountry,
                is_verified: true,
              },
            });
          }

          summary.createdCount++;
          summary.createdTitles.push(extracted.title);
        }
      } catch (err: any) {
        logger.warn('[TrialHarvester] Error procesando fuente', {
          sourceId: source.id,
          error: err?.message || String(err),
        });
        summary.errors.push({
          sourceId: source.id,
          message: err?.message || 'Error procesando fuente',
        });
      }
    }

    return summary;
  }
}

export const defaultTrialHarvesterService = new TrialHarvesterService();
export const isGeminiHarvestAvailable = () => Boolean(ENV.GEMINI_API_KEY);
