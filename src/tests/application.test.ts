import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryApplicationRepository } from '../repositories/application.repository';
import { MemoryPlayerRepository } from '../repositories/player.repository';
import { MemoryJobRepository } from '../repositories/job.repository';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { MemoryUserRepository } from '../repositories/user.repository';
import { ApplicationService } from '../services/application.service';
import { createApplicationRouter } from '../routes/application.routes';
import { ApplicationController } from '../controllers/application.controller';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';

describe('🏆 EPIC 06: Postulaciones y Embudo de Candidatos (ATS Deportivo)', () => {
  let playerRepo: MemoryPlayerRepository;
  let jobRepo: MemoryJobRepository;
  let scoutRepo: MemoryScoutRepository;
  let appRepo: MemoryApplicationRepository;
  let appService: ApplicationService;
  let app: any;

  // Tokens y fixtures
  let playerToken: string;
  let playerUserId = 'user-player-1';
  let playerId = 'player-1';

  let incompletePlayerToken: string;
  let incompletePlayerUserId = 'user-player-incomplete';

  let scoutToken: string;
  let scoutUserId = 'user-scout-1';
  let scoutId = 'scout-1';

  let otherScoutToken: string;
  let otherScoutUserId = 'user-scout-2';

  let activeJobId: string;
  let closedJobId: string;

  beforeEach(async () => {
    playerRepo = new MemoryPlayerRepository();
    jobRepo = new MemoryJobRepository();
    scoutRepo = new MemoryScoutRepository();
    jobRepo.setScoutGetter(async (scoutId: string) => {
      const s = await scoutRepo.getProfileById(scoutId);
      return s;
    });
    appRepo = new MemoryApplicationRepository(playerRepo, jobRepo);

    appService = new ApplicationService(appRepo, playerRepo, jobRepo, scoutRepo);
    const appController = new ApplicationController(appService);
    const appRouter = createApplicationRouter(appController);

    app = createApp(undefined, undefined, undefined, undefined, appRouter);

    // Tokens
    playerToken = jwt.sign(
      { id: playerUserId, email: 'crack@futbol.com', role: 'player' },
      ENV.JWT_SECRET
    );

    incompletePlayerToken = jwt.sign(
      { id: incompletePlayerUserId, email: 'incompleto@futbol.com', role: 'player' },
      ENV.JWT_SECRET
    );

    scoutToken = jwt.sign(
      { id: scoutUserId, email: 'dt@club.com', role: 'scout' },
      ENV.JWT_SECRET
    );

    otherScoutToken = jwt.sign(
      { id: otherScoutUserId, email: 'visor@otro.com', role: 'scout' },
      ENV.JWT_SECRET
    );

    // 1. Crear perfil de scout
    await scoutRepo.createOrUpdateProfile(scoutUserId, {
      organizationName: 'Club Atlético Boca',
      scoutType: 'club',
      competitionCategory: 'Primera División',
      city: 'Buenos Aires',
      country: 'Argentina',
      websiteOrSocial: 'https://bocajuniors.com.ar',
    });
    const sProfile = await scoutRepo.getProfileByUserId(scoutUserId);
    scoutId = sProfile!.id;

    // 2. Crear convocatoria activa y convocatoria cerrada
    const job1 = await jobRepo.create(scoutId, {
      title: 'Delantero Centro con Potencia',
      description: 'Prueba oficial en predio de Ezeiza',
      positionSought: 'Delantero Centro',
      minAge: 18,
      maxAge: 21,
      locationCity: 'Ezeiza',
      locationCountry: 'Argentina',
      compensationType: 'sueldo',
    });
    activeJobId = job1.id;

    const job2 = await jobRepo.create(scoutId, {
      title: 'Lateral Derecho Cerrada',
      description: 'Cupo completado',
      positionSought: 'Lateral Derecho',
      minAge: 18,
      maxAge: 22,
      locationCity: 'Ezeiza',
      locationCountry: 'Argentina',
      compensationType: 'viaticos',
    });
    await jobRepo.updateStatus(job2.id, 'closed');
    closedJobId = job2.id;

    // 3. Crear perfil completo de jugador
    const p1 = await playerRepo.createOrUpdateProfile(playerUserId, {
      firstName: 'Mateo',
      lastName: 'Retegui',
      birthDate: '2004-04-29',
      primaryPosition: 'Delantero Centro',
      secondaryPosition: 'Extremo Derecho',
      preferredFoot: 'Derecha',
      heightCm: 186,
      weightKg: 81,
      nationality: 'Argentina',
      currentCity: 'San Fernando',
      currentCountry: 'Argentina',
      phoneWhatsapp: '+5491133445566',
    });
    playerId = p1.id;

    // Agregar experiencia y video a Mateo
    await playerRepo.addExperience(playerId, {
      clubName: 'Tigre',
      divisionCategory: 'Primera División',
      startYear: 2023,
      isCurrent: true,
    });
    await playerRepo.addVideoLink(playerId, {
      title: 'Goles y Jugadas 2024',
      provider: 'youtube',
      cleanUrl: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      videoId: 'dQw4w9WgXcQ',
      isFeatured: true,
    });
  });

  describe('US-6.1: Postulación con Ficha Técnica (1-Click Apply)', () => {
    it('CA 6.1.1: Permite postularse a una oferta activa con mensaje opcional breve', async () => {
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          jobOfferId: activeJobId,
          coverMessage: 'Disponible para comenzar de inmediato las pruebas.',
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.job_offer_id, activeJobId);
      assert.strictEqual(res.body.data.status, 'recibido');
      assert.strictEqual(res.body.data.cover_message, 'Disponible para comenzar de inmediato las pruebas.');
    });

    it('CA 6.1.1: Rechaza postulación si el mensaje supera los 300 caracteres', async () => {
      const longMessage = 'A'.repeat(301);
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          jobOfferId: activeJobId,
          coverMessage: longMessage,
        });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('300 caracteres'));
    });

    it('CA 6.1.2: Bloquea postulación si el jugador no completó su ficha técnica básica', async () => {
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${incompletePlayerToken}`)
        .send({
          jobOfferId: activeJobId,
        });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('Debes completar los datos básicos'));
    });

    it('CA 6.1.3: Previene postulaciones duplicadas (impide postularse 2 veces a la misma oferta)', async () => {
      // 1ra postulación
      await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: activeJobId });

      // 2da postulación duplicada
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: activeJobId });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('Ya te has postulado a esta búsqueda'));
    });

    it('CA 6.1.1: Bloquea postulación a convocatorias cerradas o inactivas', async () => {
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: closedJobId });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('no está activa'));
    });

    it('CA 6.1.4: Bloquea que un futbolista se postule a vacantes de Staff Técnico', async () => {
      // Crear vacante de staff
      const staffJob = await jobRepo.create(scoutId, {
        title: 'Preparador Físico Plantel Superior',
        description: 'Buscamos PF recibido para pretemporada',
        positionSought: 'Preparador Físico (PF)',
        minAge: 25,
        maxAge: 50,
        locationCity: 'Córdoba',
        locationCountry: 'Argentina',
        compensationType: 'sueldo',
        offerType: 'staff',
      });

      // El jugador intenta postularse a la vacante de staff
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: staffJob.id });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.message.includes('exclusiva para Staff Técnico y Profesionales'));
    });

    it('CA 6.1.5: Bloquea que un Staff se postule a pruebas de Jugador, pero le permite postularse a vacantes de Staff', async () => {
      // Crear perfil de Staff
      const staffUserId = 'user-staff-test';
      const staffToken = jwt.sign(
        { id: staffUserId, email: 'dt.test@futbol.com', role: 'staff' },
        ENV.JWT_SECRET
      );
      await playerRepo.createOrUpdateProfile(staffUserId, {
        firstName: 'Carlos',
        lastName: 'Bianchi',
        birthDate: '1975-04-26',
        primaryPosition: 'Director Técnico (DT)',
        nationality: 'Argentina',
        currentCity: 'Buenos Aires',
        currentCountry: 'Argentina',
        hasEuPassport: false,
        canRelocate: true,
        staffDepartment: 'Cuerpo Técnico y Dirección Deportiva',
      });

      // Intento 1: Staff intenta postularse a la búsqueda deportiva de futbolistas (activeJobId)
      const resPlayerJob = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ jobOfferId: activeJobId });

      assert.strictEqual(resPlayerJob.status, 400);
      assert.ok(resPlayerJob.body.message.includes('exclusiva para Futbolistas'));

      // Intento 2: Staff se postula a vacante de Staff
      const staffJob = await jobRepo.create(scoutId, {
        title: 'Director Técnico Reserva',
        description: 'Buscamos DT con licencia PRO',
        positionSought: 'Director Técnico (DT) / Entrenador Principal',
        minAge: 30,
        maxAge: 60,
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'sueldo',
        offerType: 'staff',
      });

      const resStaffJob = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ jobOfferId: staffJob.id });

      if (resStaffJob.status !== 201) {
        console.error('DEBUG resStaffJob:', resStaffJob.status, resStaffJob.body);
      }
      assert.strictEqual(resStaffJob.status, 201);
      assert.strictEqual(resStaffJob.body.success, true);
    });

        it('CA 6.1.3: Permite consultar si el jugador ya se postuló mediante check/:jobOfferId', async () => {
      // Antes de postular
      const res1 = await request(app)
        .get(`/api/applications/check/${activeJobId}`)
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(res1.body.data.hasApplied, false);

      // Postular
      await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: activeJobId });

      // Después de postular
      const res2 = await request(app)
        .get(`/api/applications/check/${activeJobId}`)
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(res2.body.data.hasApplied, true);
      assert.strictEqual(res2.body.data.application.status, 'recibido');
    });
  });

  describe('US-6.2: Panel de Gestión de Candidatos para el Club / Agente (ATS Deportivo)', () => {
    let secondPlayerToken: string;
    let secondPlayerUserId = 'user-player-2';

    beforeEach(async () => {
      // Registrar un segundo jugador zurdo de menor estatura
      secondPlayerToken = jwt.sign(
        { id: secondPlayerUserId, email: 'zurdo@futbol.com', role: 'player' },
        ENV.JWT_SECRET
      );

      const p2 = await playerRepo.createOrUpdateProfile(secondPlayerUserId, {
        firstName: 'Franco',
        lastName: 'Zapiola',
        birthDate: '2005-02-10',
        primaryPosition: 'Extremo Izquierdo',
        preferredFoot: 'Izquierda',
        heightCm: 172,
        weightKg: 68,
        nationality: 'Argentina',
        currentCity: 'La Plata',
        currentCountry: 'Argentina',
      });

      // Postular a ambos a activeJobId
      await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: activeJobId, coverMessage: 'Postulación 1' });

      await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${secondPlayerToken}`)
        .send({ jobOfferId: activeJobId, coverMessage: 'Postulación 2' });
    });

    it('CA 6.2.1: Permite al club ver la lista completa de candidatos y transicionar estados en el embudo', async () => {
      // Listar candidatos
      const resList = await request(app)
        .get(`/api/applications/job/${activeJobId}/candidates`)
        .set('Authorization', `Bearer ${scoutToken}`);

      if (resList.status !== 200) {
        console.error('getCandidates failed:', resList.status, resList.body);
      }
      assert.strictEqual(resList.status, 200);
      assert.strictEqual(resList.body.data.length, 2);

      const firstCand = resList.body.data[0];
      assert.strictEqual(firstCand.status, 'recibido');

      // Transición 1: 'revision'
      const resRev = await request(app)
        .patch(`/api/applications/${firstCand.id}/status`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({ status: 'revision' });

      assert.strictEqual(resRev.status, 200);
      assert.strictEqual(resRev.body.data.status, 'revision');

      // Transición 2: 'preseleccionado'
      const resPre = await request(app)
        .patch(`/api/applications/${firstCand.id}/status`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({ status: 'preseleccionado' });

      assert.strictEqual(resPre.status, 200);
      assert.strictEqual(resPre.body.data.status, 'preseleccionado');

      // Transición 3: 'descartado'
      const resDesc = await request(app)
        .patch(`/api/applications/${firstCand.id}/status`)
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({ status: 'descartado' });

      assert.strictEqual(resDesc.status, 200);
      assert.strictEqual(resDesc.body.data.status, 'descartado');
    });

    it('CA 6.2.2: Cada candidato incluye su ficha técnica digital completa con video embebido', async () => {
      const resList = await request(app)
        .get(`/api/applications/job/${activeJobId}/candidates`)
        .set('Authorization', `Bearer ${scoutToken}`);

      const mateoCand = resList.body.data.find((c: any) => c.player.first_name === 'Mateo');
      assert.ok(mateoCand, 'Debe incluir candidato Mateo');
      assert.strictEqual(mateoCand.player.first_name, 'Mateo');
      assert.strictEqual(mateoCand.player.preferred_foot, 'Derecha');
      assert.strictEqual(mateoCand.player.height_cm, 186);
      assert.ok(mateoCand.player.videos.length > 0);
      assert.strictEqual(mateoCand.player.featured_video.clean_url, 'https://youtube.com/watch?v=dQw4w9WgXcQ');
    });

    it('CA 6.2.3: Filtra candidatos por pierna hábil y altura mínima', async () => {
      // Filtrar por zurdos
      const resZurdos = await request(app)
        .get(`/api/applications/job/${activeJobId}/candidates?preferredFoot=Izquierda`)
        .set('Authorization', `Bearer ${scoutToken}`);

      assert.strictEqual(resZurdos.body.data.length, 1);
      assert.strictEqual(resZurdos.body.data[0].player.first_name, 'Franco');

      // Filtrar por altura mínima > 180 cm
      const resAltos = await request(app)
        .get(`/api/applications/job/${activeJobId}/candidates?minHeight=180`)
        .set('Authorization', `Bearer ${scoutToken}`);

      assert.strictEqual(resAltos.body.data.length, 1);
      assert.strictEqual(resAltos.body.data[0].player.first_name, 'Mateo');
    });

    it('Seguridad: Impide que otro club acceda o modifique candidatos de una convocatoria ajena', async () => {
      const resList = await request(app)
        .get(`/api/applications/job/${activeJobId}/candidates`)
        .set('Authorization', `Bearer ${otherScoutToken}`);

      assert.strictEqual(resList.status, 403);
    });
  });

  describe('US-6.3: Seguimiento de Solicitudes del Jugador (Mis Solicitudes)', () => {
    it('CA 6.3.1: Lista las postulaciones del jugador con club, fecha y estado', async () => {
      // Postular a la oferta activa
      await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ jobOfferId: activeJobId, coverMessage: 'Muchas ganas de sumarme' });

      const res = await request(app)
        .get('/api/applications/my')
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.length, 1);

      const appItem = res.body.data[0];
      assert.strictEqual(appItem.job_offer_id, activeJobId);
      assert.strictEqual(appItem.status, 'recibido');
      assert.ok(appItem.job.title.includes('Delantero Centro'));
      assert.strictEqual(appItem.job.club_name, 'Club Atlético Boca');
      assert.strictEqual(appItem.cover_message, 'Muchas ganas de sumarme');
    });
  });
});
