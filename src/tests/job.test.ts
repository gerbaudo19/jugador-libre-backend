import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { MemoryJobRepository, PgJobRepository } from '../repositories/job.repository';
import { AuthService } from '../services/auth.service';
import { ScoutService } from '../services/scout.service';
import { JobService } from '../services/job.service';
import { AuthController } from '../controllers/auth.controller';
import { ScoutController } from '../controllers/scout.controller';
import { JobController } from '../controllers/job.controller';
import { createAuthRouter } from '../routes/auth.routes';
import { createScoutRouter } from '../routes/scout.routes';
import { createJobRouter } from '../routes/job.routes';

describe('🏆 EPIC 04: Publicación y Ciclo de Vida de Convocatorias / Empleos', () => {
  let app: any;
  let userRepo: MemoryUserRepository;
  let scoutRepo: MemoryScoutRepository;
  let jobRepo: MemoryJobRepository;
  let authService: AuthService;
  let scoutService: ScoutService;
  let jobService: JobService;

  let scoutToken: string;
  let scoutUserId: string;
  let playerToken: string;

  beforeEach(async () => {
    userRepo = new MemoryUserRepository();
    scoutRepo = new MemoryScoutRepository();
    jobRepo = new MemoryJobRepository();

    // Configure scout getter in memory job repo
    jobRepo.setScoutGetter(async (scoutId: string) => {
      const s = await scoutRepo.getProfileById(scoutId);
      return s;
    });

    authService = new AuthService(userRepo);
    scoutService = new ScoutService(scoutRepo, userRepo);
    jobService = new JobService(jobRepo, scoutRepo);

    const authController = new AuthController(authService);
    const scoutController = new ScoutController(scoutService);
    const jobController = new JobController(jobService);

    const authRouter = createAuthRouter(authController);
    const scoutRouter = createScoutRouter(scoutController);
    const jobRouter = createJobRouter(jobController);

    app = createApp(authRouter, undefined, scoutRouter, jobRouter);

    // Register scout
    const scoutReg = await authService.register({
      email: 'captacion@bocajuniors.com.ar',
      password: 'Password2026',
      role: 'scout',
      organizationName: 'Club Atlético Boca Juniors',
    });
    scoutToken = scoutReg.token;
    scoutUserId = scoutReg.user.id;

    // Save scout institutional profile
    await scoutService.saveProfile(scoutUserId, {
      scoutType: 'club',
      organizationName: 'Club Atlético Boca Juniors',
      competitionCategory: 'Primera División / Reserva AFA',
      city: 'Buenos Aires',
      country: 'Argentina',
      websiteOrSocial: 'https://bocajuniors.com.ar',
      contactPhone: '+54 11 4309 4700',
      bioSummary: 'Captación de talentos y pruebas formativas juveniles.',
    });

    // Register player
    const playerReg = await authService.register({
      email: 'postulante@futbol.com',
      password: 'Password2026',
      role: 'player',
      firstName: 'Mateo',
      lastName: 'Retegui',
    });
    playerToken = playerReg.token;
  });

  describe('US-4.1: Creación de Búsqueda / Convocatoria de Jugadores', () => {
    it('CA 4.1.1: Permite publicar oferta con todos los campos obligatorios en estado activa', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Prueba de Volante Central Categorías 2005/2006',
          description:
            'Buscamos volante central de marca con buen pase entre líneas para incorporar a la 4ta división de AFA con proyección de Reserva.',
          positionSought: 'Volante Central',
          minAge: 18,
          maxAge: 20,
          preferredFoot: 'Derecha',
          locationCity: 'Buenos Aires',
          locationCountry: 'Argentina',
          compensationType: 'viaticos',
          deadline: '2026-12-15',
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, 'active');
      assert.strictEqual(res.body.data.title, 'Prueba de Volante Central Categorías 2005/2006');
      assert.strictEqual(res.body.data.compensationType, 'viaticos');
      assert.strictEqual(res.body.data.scout.organizationName, 'Club Atlético Boca Juniors');
    });

    it('CA 4.1.1: Valida que la edad máxima sea mayor o igual a la mínima', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Convocatoria Inválida de Edades',
          description: 'Descripción detallada con longitud suficiente para superar la validación.',
          positionSought: 'Delantero Centro',
          minAge: 22,
          maxAge: 18, // Invalido: menor a minAge
          locationCity: 'Rosario',
          locationCountry: 'Argentina',
          compensationType: 'sueldo',
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errors.some((e: any) => e.field === 'maxAge'), true);
    });

    it('CA 4.1.1: Permite publicar convocatorias de fútbol formativo e infantil (ej: 12 años)', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Prueba de Fútbol Infantil Categoría 2012/2013',
          description: 'Pruebas abiertas de captación de talentos infantiles para divisiones formativas de AFA.',
          positionSought: 'Todas las posiciones (Prueba abierta)',
          minAge: 12,
          maxAge: 13,
          locationCity: 'Buenos Aires',
          locationCountry: 'Argentina',
          compensationType: 'amateur',
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.minAge, 12);
      assert.strictEqual(res.body.data.maxAge, 13);
    });

    it('CA 4.1.1: Rechaza tipos de compensación económica no autorizados', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Convocatoria de Delanteros',
          description: 'Descripción detallada con longitud suficiente para superar la validación.',
          positionSought: 'Delantero Centro',
          minAge: 18,
          maxAge: 22,
          locationCity: 'Córdoba',
          locationCountry: 'Argentina',
          compensationType: 'pago_en_bitcoins', // Inválido
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.errors.some((e: any) => e.field === 'compensationType'), true);
    });

    it('CA 4.1.1: Bloquea creación si el usuario tiene rol de jugador (403)', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Intento de Jugador Publicando Oferta',
          description: 'Descripción de prueba con caracteres mínimos requeridos.',
          positionSought: 'Arquero',
          minAge: 18,
          maxAge: 22,
          locationCity: 'Mendoza',
          locationCountry: 'Argentina',
          compensationType: 'amateur',
        });

      assert.strictEqual(res.status, 403);
    });
  });

  describe('US-4.2: Gestión del Estado de Convocatorias (Activa, Pausada, Cerrada)', () => {
    let createdJobId: string;

    beforeEach(async () => {
      const created = await jobService.createJobOffer(scoutUserId, {
        title: 'Búsqueda de Lateral Izquierdo Juvenil',
        description: 'Búsqueda activa para cubrir lateral zurdo en categorías competitivas.',
        positionSought: 'Lateral Izquierdo',
        minAge: 17,
        maxAge: 19,
        preferredFoot: 'Izquierda',
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'hospedaje',
      });
      createdJobId = created.id;
    });

    it('CA 4.2.1: Permite pausar y cerrar una convocatoria activa', async () => {
      // 1. Pausar
      const pauseRes = await request(app)
        .patch(`/api/jobs/${createdJobId}/status`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({ status: 'paused' });

      assert.strictEqual(pauseRes.status, 200);
      assert.strictEqual(pauseRes.body.data.status, 'paused');

      // 2. Cerrar
      const closeRes = await request(app)
        .patch(`/api/jobs/${createdJobId}/status`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({ status: 'closed' });

      assert.strictEqual(closeRes.status, 200);
      assert.strictEqual(closeRes.body.data.status, 'closed');
    });

    it('CA 4.2.2: Permite al club listar sus propias convocatorias en /api/jobs/my/offers', async () => {
      const res = await request(app)
        .get('/api/jobs/my/offers')
        .set('Authorization', `Bearer ${scoutToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].id, createdJobId);
    });

    it('CA 4.2.1: Una convocatoria cerrada deja de aparecer en el feed activo público', async () => {
      // Cerrar la oferta
      await jobService.updateJobStatus(scoutUserId, createdJobId, 'closed');

      const listRes = await request(app).get('/api/jobs');
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.body.data.some((j: any) => j.id === createdJobId), false);
    });
  });

  describe('US-4.3: Detalle Público y Membrete en Convocatorias', () => {
    it('CA 4.3.1: Retorna detalle completo con membrete institucional del club', async () => {
      const created = await jobService.createJobOffer(scoutUserId, {
        title: 'Captación de Extremos Picantes y Rápidos',
        description: 'Búsqueda para torneo de Verano 2026. Prioridad extremos con desborde 1 vs 1.',
        positionSought: 'Extremo Derecho',
        minAge: 19,
        maxAge: 23,
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'sueldo',
      });

      const res = await request(app).get(`/api/jobs/${created.id}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.title, 'Captación de Extremos Picantes y Rápidos');
      assert.strictEqual(res.body.data.scout.organizationName, 'Club Atlético Boca Juniors');
      assert.strictEqual(res.body.data.scout.scoutType, 'club');
      assert.strictEqual(res.body.data.scout.websiteOrSocial, 'https://bocajuniors.com.ar');
    });
  });

  describe('US-4.4: Modalidad Staff y Paridad SQL PostgreSQL (Prevención bind message mismatch)', () => {
    it('Permite publicar y filtrar una Búsqueda de Staff y Profesionales conservando staffDepartment y cargo', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Búsqueda de Kinesiólogo Deportivo para Plantel Profesional y Reserva',
          description:
            'Se incorpora Kinesiólogo matriculado con disponibilidad de lunes a sábados en predio deportivo y viajes de competencia oficial.',
          positionSought: 'Kinesiólogo / Fisioterapeuta',
          minAge: 24,
          maxAge: 55,
          preferredFoot: 'Cualquiera',
          locationCity: 'Buenos Aires',
          locationState: 'Buenos Aires',
          locationCountry: 'Argentina',
          locationAddress: 'Predio Ezeiza, Autopista Riccheri',
          compensationType: 'sueldo',
          offerType: 'staff',
          staffDepartment: 'Departamento Médico y Rendimiento (Cuerpo Médico)',
          deadline: '2027-02-15',
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.offerType, 'staff');
      assert.strictEqual(
        res.body.data.staffDepartment,
        'Departamento Médico y Rendimiento (Cuerpo Médico)'
      );
      assert.strictEqual(res.body.data.positionSought, 'Kinesiólogo / Fisioterapeuta');
      assert.strictEqual(res.body.data.preferredFoot, 'Cualquiera');
      assert.strictEqual(res.body.data.locationState, 'Buenos Aires');
      assert.strictEqual(res.body.data.locationAddress, 'Predio Ezeiza, Autopista Riccheri');

      const staffListRes = await request(app).get(
        '/api/jobs?offerType=staff&staffDepartment=Cuerpo%20M%C3%A9dico'
      );
      assert.strictEqual(staffListRes.status, 200);
      assert.strictEqual(staffListRes.body.data.length, 1);
      assert.strictEqual(staffListRes.body.data[0].id, res.body.data.id);
    });

    it('Mantiene compatibilidad total con Oferta Directa de Club (oferta_club) y Convocatoria de Prueba (prueba)', async () => {
      const clubOfferRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Oferta Directa: Marcador Central Zurdo para Torneo 2027',
          description:
            'Buscamos marcador central zurdo con pase libre en mano y experiencia comprobable en torneos federales o reserva.',
          positionSought: 'Marcador Central',
          minAge: 19,
          maxAge: 25,
          preferredFoot: 'Izquierda',
          locationCity: 'Córdoba',
          locationState: 'Córdoba',
          locationCountry: 'Argentina',
          locationAddress: 'Predio Deportivo Oficial',
          compensationType: 'sueldo',
          offerType: 'oferta_club',
        });

      assert.strictEqual(clubOfferRes.status, 201);
      assert.strictEqual(clubOfferRes.body.data.offerType, 'oferta_club');
      assert.strictEqual(clubOfferRes.body.data.staffDepartment, null);

      const openTrialRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Prueba Abierta Juveniles AFA Categorías 2008 a 2011',
          description:
            'Jornada de captación abierta en cancha sintética. Presentarse con DNI físico, apto médico vigente y ropa neutra.',
          positionSought: 'Todas las posiciones (Prueba abierta)',
          minAge: 14,
          maxAge: 18,
          preferredFoot: 'Cualquiera',
          locationCity: 'Rosario',
          locationCountry: 'Argentina',
          locationAddress: 'Ciudad Deportiva',
          compensationType: 'amateur',
          offerType: 'prueba',
        });

      assert.strictEqual(openTrialRes.status, 201);
      assert.strictEqual(openTrialRes.body.data.offerType, 'prueba');
      assert.strictEqual(openTrialRes.body.data.staffDepartment, null);
    });

    it('PgJobRepository valida exactamente la cantidad y orden de parámetros SQL ($1..$N) en create, update y listActive', async () => {
      const executedQueries: Array<{ sql: string; values: any[] }> = [];

      const mockPool: any = {
        async query(sql: string, values: any[] = []) {
          executedQueries.push({ sql, values });

          // Simula la validación estricta del protocolo PostgreSQL (prepared statement bind check)
          const matches = Array.from(sql.matchAll(/\$(\d+)/g)).map((m) => parseInt(m[1], 10));
          const uniquePlaceholders = Array.from(new Set(matches)).sort((a, b) => a - b);
          const expectedCount = uniquePlaceholders.length > 0 ? Math.max(...uniquePlaceholders) : 0;

          assert.strictEqual(
            values.length,
            expectedCount,
            `Desajuste SQL PostgreSQL: bind message supplies ${values.length} parameters, but prepared statement requires ${expectedCount}`
          );
          for (let i = 1; i <= expectedCount; i++) {
            assert.ok(
              uniquePlaceholders.includes(i),
              `Falta el placeholder $${i} en la consulta SQL`
            );
          }

          if (/INSERT\s+INTO\s+job_offers/i.test(sql)) {
            const colsMatch = sql.match(/INSERT\s+INTO\s+job_offers\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/i);
            assert.ok(colsMatch, 'Estructura INSERT INTO job_offers inválida');
            const cols = colsMatch[1].split(',').map((c) => c.trim()).filter(Boolean);
            const vals = colsMatch[2].split(',').map((v) => v.trim()).filter(Boolean);
            assert.strictEqual(
              cols.length,
              vals.length,
              `Cantidad de columnas (${cols.length}) distinta a cantidad de valores (${vals.length})`
            );

            // Construye fila simulada mapeando cada columna con su parámetro real
            const row: Record<string, any> = {
              id: 'job-pg-test-1',
              created_at: new Date(),
              updated_at: new Date(),
            };
            cols.forEach((col, idx) => {
              const token = vals[idx];
              if (token.startsWith('$')) {
                const paramIdx = parseInt(token.slice(1), 10) - 1;
                row[col] = values[paramIdx];
              } else {
                row[col] = token.replace(/^'|'$/g, '');
              }
            });
            return { rows: [row] };
          }

          if (/SELECT\s+\*\s+FROM\s+job_offers\s+WHERE\s+id/i.test(sql)) {
            return { rows: [{ id: values[0], scout_id: 'scout-1', status: 'active' }] };
          }

          if (/SELECT\s+COUNT/i.test(sql)) {
            return { rows: [{ count: 1 }] };
          }

          return { rows: [{ id: values[values.length - 1] || 'job-pg-test-1' }] };
        },
      };

      const pgRepo = new PgJobRepository(mockPool);

      // 1. Crear búsqueda de Staff
      const createdStaff = await pgRepo.create('scout-uuid-1', {
        title: 'Búsqueda de Utilero para Primera División',
        description: 'Experiencia comprobable en utilería profesional y logística de viajes.',
        positionSought: 'Utilero / Encargado de Material',
        minAge: 25,
        maxAge: 58,
        preferredFoot: 'Cualquiera',
        locationCity: 'Avellaneda',
        locationState: 'Buenos Aires',
        locationCountry: 'Argentina',
        locationAddress: 'Estadio Principal',
        compensationType: 'sueldo',
        offerType: 'staff',
        staffDepartment: 'Logística y Soporte Operativo',
        deadline: '2027-01-20',
      });

      assert.strictEqual(createdStaff.scout_id, 'scout-uuid-1');
      assert.strictEqual(createdStaff.offer_type, 'staff');
      assert.strictEqual(createdStaff.staff_department, 'Logística y Soporte Operativo');
      assert.strictEqual(createdStaff.position_sought, 'Utilero / Encargado de Material');
      assert.strictEqual(createdStaff.status, 'active');
      assert.strictEqual(createdStaff.deadline, '2027-01-20');

      // 2. Crear oferta de jugador sin campos de staff
      const createdPlayerJob = await pgRepo.create('scout-uuid-1', {
        title: 'Búsqueda de Arquero Categoría 2006',
        description: 'Arquero de más de 1.85m con buen juego aéreo.',
        positionSought: 'Arquero',
        minAge: 18,
        maxAge: 21,
        preferredFoot: 'Derecha',
        locationCity: 'La Plata',
        locationCountry: 'Argentina',
        compensationType: 'viaticos',
        offerType: 'oferta_club',
      });
      assert.strictEqual(createdPlayerJob.offer_type, 'oferta_club');
      assert.strictEqual(createdPlayerJob.staff_department, null);
      assert.strictEqual(createdPlayerJob.deadline, null);

      // 3. Actualizar oferta verificando paridad de parámetros en UPDATE
      const updated = await pgRepo.update('job-pg-test-1', {
        title: 'Búsqueda de Utilero Principal',
        staffDepartment: 'Logística y Soporte Operativo',
        status: 'paused',
      });
      assert.ok(updated);
      assert.strictEqual(updated.id, 'job-pg-test-1');

      // 4. Listar activas filtrando por offerType='staff' y staffDepartment
      const activeList = await pgRepo.listActive({
        offerType: 'staff',
        staffDepartment: 'Logística',
        city: 'Avellaneda',
        country: 'Argentina',
      });
      assert.strictEqual(activeList.total, 1);
      assert.ok(executedQueries.length >= 5);
    });

    it('Valida URLs seguras, canales directos (whatsapp/email/google_form/flyer) y edición PUT limpiando campos opcionales', async () => {
      const invalidUrlRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Convocatoria con URL insegura',
          description: 'Descripción válida de prueba para testear sanitización de URLs.',
          positionSought: 'Delantero Centro',
          minAge: 18,
          maxAge: 23,
          locationCity: 'Buenos Aires',
          locationCountry: 'Argentina',
          compensationType: 'sueldo',
          applicationType: 'google_form',
          applicationUrl: 'javascript:alert(1)',
        });
      assert.strictEqual(invalidUrlRes.status, 400);

      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Prueba Oficial con Flyer y Canales Híbridos',
          description: 'Convocatoria de club con recepción in_app más WhatsApp, Email y Flyer oficial.',
          positionSought: 'Volante Mixto',
          minAge: 17,
          maxAge: 21,
          locationCity: 'Rosario',
          locationCountry: 'Argentina',
          compensationType: 'viaticos',
          offerType: 'oferta_club',
          applicationType: 'in_app',
          contactWhatsapp: '+5493415551111',
          contactEmail: 'captacion@clubrosario.com',
          applicationUrl: 'https://clubrosario.com/pruebas',
          flyerImageUrl: 'https://clubrosario.com/flyer.webp',
        });

      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.body.data.applicationType, 'in_app');
      assert.strictEqual(createRes.body.data.contactWhatsapp, '+5493415551111');
      assert.strictEqual(createRes.body.data.flyerImageUrl, 'https://clubrosario.com/flyer.webp');

      const updateRes = await request(app)
        .put(`/api/jobs/${createRes.body.data.id}`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          applicationType: 'whatsapp',
          contactEmail: '',
          applicationUrl: '',
        });

      assert.strictEqual(updateRes.status, 200);
      assert.strictEqual(updateRes.body.data.applicationType, 'whatsapp');
      assert.strictEqual(updateRes.body.data.contactEmail, null);
      assert.strictEqual(updateRes.body.data.applicationUrl, null);
    });
  });

  describe('US-4.6: Segmentación por Género (Fútbol Masculino, Femenino y Staff Mixto)', () => {
    it('Permite publicar convocatoria femenina y filtrar targetGender respetando vacantes staff mixtas', async () => {
      const femRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Prueba Oficial Fútbol Femenino Sub-20',
          description: 'Convocatoria exclusiva para jugadoras Sub-20 de fútbol femenino en Buenos Aires.',
          positionSought: 'Todas las posiciones (Prueba abierta)',
          minAge: 16,
          maxAge: 20,
          locationCity: 'Buenos Aires',
          locationCountry: 'Argentina',
          compensationType: 'amateur',
          offerType: 'prueba',
          targetGender: 'femenino',
        });

      assert.strictEqual(femRes.status, 201);
      assert.strictEqual(femRes.body.data.targetGender, 'femenino');

      const staffRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          title: 'Preparador/a Físico Plantel Superior',
          description: 'Búsqueda de preparador o preparadora física con experiencia en fútbol formativo y superior.',
          positionSought: 'Preparador Físico',
          minAge: 22,
          maxAge: 55,
          locationCity: 'Buenos Aires',
          locationCountry: 'Argentina',
          compensationType: 'sueldo',
          offerType: 'staff',
          staffDepartment: 'Cuerpo Técnico y Dirección Deportiva',
        });

      assert.strictEqual(staffRes.status, 201);
      assert.strictEqual(staffRes.body.data.targetGender, 'mixto');

      // Filtrado para jugadora femenina: ve femenino + mixto (staff), NO ve pruebas masculinas
      const listFem = await request(app).get('/api/jobs?targetGender=femenino');
      assert.strictEqual(listFem.status, 200);
      assert.strictEqual(
        listFem.body.data.some((j: any) => j.id === femRes.body.data.id),
        true
      );
      assert.strictEqual(
        listFem.body.data.some((j: any) => j.id === staffRes.body.data.id),
        true
      );

      // Filtrado para jugador masculino: ve masculino + mixto (staff), NO ve femenino
      const listMasc = await request(app).get('/api/jobs?targetGender=masculino');
      assert.strictEqual(listMasc.status, 200);
      assert.strictEqual(
        listMasc.body.data.some((j: any) => j.id === femRes.body.data.id),
        false
      );
      assert.strictEqual(
        listMasc.body.data.some((j: any) => j.id === staffRes.body.data.id),
        true
      );
    });
  });
});
