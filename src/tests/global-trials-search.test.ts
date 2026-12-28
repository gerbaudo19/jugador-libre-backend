import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectDeadlineFromText,
  extractTrialDeterministically,
} from '../services/trial-extractor.service';
import {
  findDuplicateActiveTrial,
  isGenericRootUrl,
  verifyPublicUrl,
} from '../services/trial-verification.service';
import { MemoryJobRepository } from '../repositories/job.repository';
import {
  parseRssItems,
  TrialHarvesterService,
} from '../services/trial-harvester.service';

describe('🌍 RECOLECCIÓN GLOBAL MULTI-PAÍS Y BÚSQUEDA INTELIGENTE DE CONVOCATORIAS', () => {
  it('Extractor determinista separa ciudades argentinas e infiere países e idiomas globales sin sesgo local', () => {
    const mdp = extractTrialDeterministically(
      'Club Alvarado - Prueba abierta categorías 2008 y 2009 en Mar del Plata hasta el 20/03/2027',
      'https://alvarado.com.ar/captacion/2027'
    );
    assert.equal(mdp.locationCity, 'Mar del Plata');
    assert.equal(mdp.locationCountry, 'Argentina');
    assert.equal(mdp.deadline, '2027-03-20');

    const uk = extractTrialDeterministically(
      'Open Football Trials in London for Goalkeeper U19. Register at https://londonfc.co.uk/trials/open-2027 before Jan 25, 2027. WhatsApp +44 7700 900123',
      'https://londonfc.co.uk/trials/open-2027'
    );
    assert.equal(uk.locationCountry, 'Reino Unido');
    assert.equal(uk.locationCity, 'Londres');
    assert.equal(uk.positionSought, 'Arquero');
    assert.equal(uk.deadline, '2027-01-25');
    assert.equal(uk.contactPhone, '+447700900123');

    const br = extractTrialDeterministically(
      'Peneira oficial categorias de base 2007 e 2008 em São Paulo com alojamento gratuito. Inscrições https://clubesp.com.br/peneira/2027',
      'https://clubesp.com.br/peneira/2027'
    );
    assert.equal(br.locationCountry, 'Brasil');
    assert.equal(br.locationCity, 'São Paulo');
    assert.equal(br.compensationType, 'hospedaje');

    const mx = extractTrialDeterministically(
      'Visorías Club Guadalajara Fuerzas Básicas Cat. 2009. Informes al 3312345678',
      'https://chivas.mx/visorias/2027'
    );
    assert.equal(mx.locationCountry, 'México');
    assert.equal(mx.locationCity, 'Guadalajara');
    assert.match(mx.contactPhone, /^\+52/);
  });

  it('detectDeadlineFromText parsea fechas reales en español e inglés', () => {
    assert.equal(detectDeadlineFromText('Cierre el 18/05/2027'), '2027-05-18');
    assert.match(detectDeadlineFromText('Prueba hasta el 15 de marzo de 2027'), /^2027-03-15$/);
    assert.match(detectDeadlineFromText('Deadline: Feb 10, 2027'), /^2027-02-10$/);
  });

  it('verifyPublicUrl rechaza portadas genéricas y valida HTTP 200 en deep-links', async () => {
    assert.equal(isGenericRootUrl('https://club.com/'), true);
    assert.equal(isGenericRootUrl('https://club.com/pruebas/2027'), false);

    const genericCheck = await verifyPublicUrl('https://club.com/');
    assert.equal(genericCheck.ok, false);
    assert.equal(genericCheck.isGenericRoot, true);

    const mockFetchOk = (async (url: string) =>
      ({
        status: 200,
        url,
      } as Response)) as unknown as typeof fetch;

    const okRes = await verifyPublicUrl('https://club.com/pruebas/sub-18', {
      fetcher: mockFetchOk,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.statusCode, 200);

    const mockFetch404 = (async (url: string) =>
      ({
        status: 404,
        url,
      } as Response)) as unknown as typeof fetch;

    const failRes = await verifyPublicUrl('https://club.com/pruebas/caida', {
      fetcher: mockFetch404,
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.statusCode, 404);
  });

  it('findDuplicateActiveTrial detecta enlaces idénticos y títulos similares en misma ciudad/edad', () => {
    const existing = [
      {
        id: 'job-1',
        title: 'Prueba de jugadores – Club Lanús (Cat. 2008 · Lanús)',
        status: 'active' as const,
        location_country: 'Argentina',
        location_city: 'Lanús',
        min_age: 17,
        max_age: 19,
        application_url: 'https://clublanus.com/pruebas/2027',
        deadline: '2027-12-31',
      },
    ];

    const dupByUrl = findDuplicateActiveTrial(existing, {
      title: 'Otra prueba',
      locationCountry: 'Argentina',
      locationCity: 'Lanús',
      minAge: 18,
      maxAge: 20,
      applicationUrl: 'https://clublanus.com/pruebas/2027/',
    });
    assert.equal(dupByUrl.isDuplicate, true);

    const dupBySimilarity = findDuplicateActiveTrial(existing, {
      title: 'Prueba jugadores Club Lanús Cat 2008',
      locationCountry: 'Argentina',
      locationCity: 'Lanús',
      minAge: 18,
      maxAge: 19,
      applicationUrl: 'https://otra-fuente.com/nota-2',
    });
    assert.equal(dupBySimilarity.isDuplicate, true);

    const distinct = findDuplicateActiveTrial(existing, {
      title: 'Open Trials Madrid FC',
      locationCountry: 'España',
      locationCity: 'Madrid',
      minAge: 18,
      maxAge: 22,
      applicationUrl: 'https://madridfc.es/trials',
    });
    assert.equal(distinct.isDuplicate, false);
  });

  it('MemoryJobRepository.listActive soporta búsqueda multi-token sin tildes, sinónimos internacionales, birthYear, region y excluye vencidas', async () => {
    const repo = new MemoryJobRepository(async (scoutId) => ({
      id: scoutId,
      organization_name: scoutId === 's-bochum' ? 'Bochum Football Academy' : 'Jugador Libre Oficial',
      scout_type: 'club',
      city: 'Madrid',
      country: 'España',
      is_verified: true,
    }));

    await repo.create('s-1', {
      title: 'Pruebas de acceso Arquero en Córdoba',
      description: 'Convocatoria abierta portero',
      positionSought: 'Arquero',
      minAge: 17,
      maxAge: 20,
      locationCity: 'Córdoba',
      locationCountry: 'Argentina',
      compensationType: 'amateur',
      deadline: '2027-12-30',
    });

    await repo.create('s-bochum', {
      title: 'Open Trial Midfielder',
      description: 'Academy showcase in Bochum',
      positionSought: 'Volante Mixto',
      minAge: 18,
      maxAge: 22,
      locationCity: 'Berlín',
      locationCountry: 'Alemania',
      compensationType: 'hospedaje',
      deadline: '2027-12-30',
    });

    await repo.create('s-1', {
      title: 'Prueba vieja vencida',
      description: 'Esta prueba ya venció',
      positionSought: 'Delantero Centro',
      minAge: 16,
      maxAge: 20,
      locationCity: 'Rosario',
      locationCountry: 'Argentina',
      compensationType: 'amateur',
      deadline: '2024-01-01',
    });

    // Multi-token + sin tilde + sinónimo portero -> Arquero en Córdoba
    const res1 = await repo.listActive({ q: 'portero cordoba' });
    assert.equal(res1.total, 1);
    assert.match(res1.items[0].title, /Córdoba/);

    // Búsqueda por nombre del club (organization_name) + sinónimo inglés
    const res2 = await repo.listActive({ q: 'bochum' });
    assert.equal(res2.total, 1);
    assert.equal(res2.items[0].location_country, 'Alemania');

    // Excluye vencidas automáticamente
    const resAll = await repo.listActive({});
    assert.equal(resAll.total, 2);

    // Filtro por región Europa + alias de país
    const resEu = await repo.listActive({ region: 'europe' });
    assert.equal(resEu.total, 1);
    assert.equal(resEu.items[0].location_country, 'Alemania');

    // Filtro por birthYear
    const currentYear = new Date().getFullYear();
    const resYear = await repo.listActive({ birthYear: currentYear - 19 });
    assert.equal(resYear.total, 2);
  });

  it('TrialHarvesterService parsea RSS, verifica URLs, evita duplicados y cierra vencidas en mantenimiento', async () => {
    const repo = new MemoryJobRepository(async () => ({
      id: 'official-scout',
      organization_name: 'Jugador Libre Oficial',
      scout_type: 'club',
      city: 'Buenos Aires',
      country: 'Argentina',
      is_verified: true,
    }));

    // Seed 1 expired + 1 broken link
    await repo.create('official-scout', {
      title: 'Prueba expirada',
      description: 'Vencida',
      positionSought: 'Todas las posiciones',
      minAge: 16,
      maxAge: 20,
      locationCity: 'Lima',
      locationCountry: 'Perú',
      compensationType: 'amateur',
      applicationUrl: 'https://peruclub.pe/pruebas/2024',
      deadline: '2024-02-01',
    });

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Open Football Trials Madrid 2027 – Juveniles 2008 y 2009</title>
          <link>https://madridclub.es/captacion/pruebas-2027</link>
          <description>Pruebas abiertas en Madrid hasta el 30/06/2027 para futbolistas juveniles.</description>
        </item>
        <item>
          <title>Resumen de la fecha del domingo</title>
          <link>https://madridclub.es/noticias/domingo</link>
          <description>Crónica del partido del fin de semana en el estadio local.</description>
        </item>
        <item>
          <title>Convocatoria en portada genérica</title>
          <link>https://madridclub.es/</link>
          <description>Prueba abierta en portada.</description>
        </item>
      </channel></rss>`;

    const parsed = parseRssItems(rssXml, 5);
    assert.equal(parsed.length, 3);

    const mockFetch = (async (url: string) => {
      if (url.includes('feed.xml')) {
        return { ok: true, status: 200, text: async () => rssXml } as unknown as Response;
      }
      if (url.includes('pruebas-2027')) {
        return { ok: true, status: 200, url } as unknown as Response;
      }
      return { ok: false, status: 404, url } as unknown as Response;
    }) as unknown as typeof fetch;

    const harvester = new TrialHarvesterService(repo, undefined, mockFetch);

    // Maintenance closes the expired trial
    const maint = await harvester.runMaintenance({ verifyLinks: false });
    assert.equal(maint.closedExpired, 1);

    // Harvest creates 1 valid trial, skips 1 irrelevant and 1 generic root URL
    const harvest1 = await harvester.runHarvest({
      region: 'europe',
      customSources: [
        {
          id: 'test-es',
          name: 'Test ES',
          region: 'europe',
          country: 'España',
          feedUrl: 'https://madridclub.es/feed.xml',
          format: 'rss',
          defaultLanguage: 'es',
        },
      ],
    });

    assert.equal(harvest1.createdCount, 1);
    assert.equal(harvest1.skippedIrrelevant, 1);
    assert.equal(harvest1.skippedInvalidUrl, 1);

    // Second run deduplicates
    const harvest2 = await harvester.runHarvest({
      region: 'europe',
      customSources: [
        {
          id: 'test-es',
          name: 'Test ES',
          region: 'europe',
          country: 'España',
          feedUrl: 'https://madridclub.es/feed.xml',
          format: 'rss',
          defaultLanguage: 'es',
        },
      ],
    });
    assert.equal(harvest2.createdCount, 0);
    assert.equal(harvest2.skippedDuplicate, 1);
  });
});
