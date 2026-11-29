import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { MemoryJobRepository } from '../repositories/job.repository';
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
});
