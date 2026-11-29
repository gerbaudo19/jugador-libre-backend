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

describe('🏆 EPIC 05: Motor de Búsqueda y Filtros de Empleo', () => {
  let app: any;
  let userRepo: MemoryUserRepository;
  let scoutRepo: MemoryScoutRepository;
  let jobRepo: MemoryJobRepository;
  let authService: AuthService;
  let scoutService: ScoutService;
  let jobService: JobService;

  beforeEach(async () => {
    userRepo = new MemoryUserRepository();
    scoutRepo = new MemoryScoutRepository();
    jobRepo = new MemoryJobRepository();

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

    // Register 2 scouts
    const scout1 = await authService.register({
      email: 'boca@club.com',
      password: 'Password2026',
      role: 'scout',
      organizationName: 'Club Atlético Boca Juniors',
    });
    const s1Profile = await scoutService.saveProfile(scout1.user.id, {
      organizationName: 'Club Atlético Boca Juniors',
      scoutType: 'club',
      competitionCategory: 'Primera División AFA',
      city: 'Buenos Aires',
      country: 'Argentina',
      websiteOrSocial: 'https://bocajuniors.com.ar',
    });

    const scout2 = await authService.register({
      email: 'talleres@club.com',
      password: 'Password2026',
      role: 'scout',
      organizationName: 'Club Atlético Talleres',
    });
    const s2Profile = await scoutService.saveProfile(scout2.user.id, {
      organizationName: 'Club Atlético Talleres',
      scoutType: 'club',
      competitionCategory: 'Reserva AFA',
      city: 'Córdoba',
      country: 'Argentina',
      websiteOrSocial: 'https://clubtalleres.com.ar',
    });

    // Populate jobs in memory with distinct timestamps
    const j1 = await jobRepo.create(s1Profile.id, {
      title: 'Prueba para Delantero Centro Categoría 2005/2006',
      description: 'Convocatoria con viáticos y sueldo para 4ta de AFA en Casa Amarilla.',
      positionSought: 'Delantero Centro',
      minAge: 18,
      maxAge: 21,
      preferredFoot: 'Derecha',
      locationCity: 'Buenos Aires',
      locationCountry: 'Argentina',
      compensationType: 'sueldo',
    });
    const item1 = await jobRepo.findById(j1.id);
    if (item1) {
      item1.created_at = new Date(Date.now() - 30000);
      // @ts-ignore
      jobRepo.jobs.set(item1.id, item1);
    }

    const j2 = await jobRepo.create(s2Profile.id, {
      title: 'Captación de Arquero para Pensión Deportiva',
      description: 'Pruebas en el predio Amadeo Nuccetelli con alojamiento cubierto.',
      positionSought: 'Arquero',
      minAge: 16,
      maxAge: 19,
      preferredFoot: 'Cualquiera',
      locationCity: 'Córdoba',
      locationCountry: 'Argentina',
      compensationType: 'hospedaje',
    });
    const item2 = await jobRepo.findById(j2.id);
    if (item2) {
      item2.created_at = new Date(Date.now() - 20000);
      // @ts-ignore
      jobRepo.jobs.set(item2.id, item2);
    }

    const j3 = await jobRepo.create(s1Profile.id, {
      title: 'Selectivo Juvenil Volante Central',
      description: 'Prueba abierta sin remuneración económica.',
      positionSought: 'Volante Central',
      minAge: 17,
      maxAge: 20,
      preferredFoot: 'Izquierda',
      locationCity: 'Buenos Aires',
      locationCountry: 'Argentina',
      compensationType: 'amateur',
    });
    const item3 = await jobRepo.findById(j3.id);
    if (item3) {
      item3.created_at = new Date(Date.now() - 10000);
      // @ts-ignore
      jobRepo.jobs.set(item3.id, item3);
    }
  });

  describe('US-5.1: Listado Público y Búsqueda por Texto', () => {
    it('CA 5.1.1: Lista convocatorias activas ordenadas por fecha reciente con paginación de 15', async () => {
      const res = await request(app).get('/api/jobs');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.length, 3);
      assert.strictEqual(res.body.total, 3);
      // Las más recientes primero
      assert.strictEqual(res.body.data[0].title, 'Selectivo Juvenil Volante Central');
    });

    it('CA 5.1.2: Filtra por término de búsqueda libre coincidiendo en título, posición o ciudad', async () => {
      // Búsqueda por posición en texto libre
      const resPosition = await request(app).get('/api/jobs?q=Arquero');
      assert.strictEqual(resPosition.status, 200);
      assert.strictEqual(resPosition.body.data.length, 1);
      assert.strictEqual(resPosition.body.data[0].positionSought, 'Arquero');

      // Búsqueda por ciudad en texto libre
      const resCity = await request(app).get('/api/jobs?q=Córdoba');
      assert.strictEqual(resCity.status, 200);
      assert.strictEqual(resCity.body.data.length, 1);
      assert.strictEqual(resCity.body.data[0].locationCity, 'Córdoba');

      // Búsqueda por palabra clave en título
      const resTitle = await request(app).get('/api/jobs?q=Delantero');
      assert.strictEqual(resTitle.status, 200);
      assert.strictEqual(resTitle.body.data.length, 1);
      assert.strictEqual(resTitle.body.data[0].positionSought, 'Delantero Centro');
    });
  });

  describe('US-5.2: Filtros Específicos de Fútbol', () => {
    it('CA 5.2.1: Filtra específicamente por posición deportiva requerida', async () => {
      const res = await request(app).get('/api/jobs?position=Volante Central');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].positionSought, 'Volante Central');
    });

    it('CA 5.2.2: Filtra por condición económica (sueldo, hospedaje, viáticos, amateur)', async () => {
      const resSueldo = await request(app).get('/api/jobs?compensationType=sueldo');
      assert.strictEqual(resSueldo.status, 200);
      assert.strictEqual(resSueldo.body.data.length, 1);
      assert.strictEqual(resSueldo.body.data[0].compensationType, 'sueldo');

      const resHospedaje = await request(app).get('/api/jobs?compensationType=hospedaje');
      assert.strictEqual(resHospedaje.status, 200);
      assert.strictEqual(resHospedaje.body.data.length, 1);
      assert.strictEqual(resHospedaje.body.data[0].compensationType, 'hospedaje');
    });

    it('CA 5.2.3: Filtra convocatorias aptas para la edad exacta del jugador', async () => {
      // Jugador de 16 años: Solo califica para la oferta 2 (16-19)
      const res16 = await request(app).get('/api/jobs?playerAge=16');
      assert.strictEqual(res16.status, 200);
      assert.strictEqual(res16.body.data.length, 1);
      assert.strictEqual(res16.body.data[0].positionSought, 'Arquero');

      // Jugador de 18 años: Califica para las 3 ofertas (18-21, 16-19, 17-20)
      const res18 = await request(app).get('/api/jobs?playerAge=18');
      assert.strictEqual(res18.status, 200);
      assert.strictEqual(res18.body.data.length, 3);

      // Jugador de 21 años: Solo califica para la oferta 1 (18-21)
      const res21 = await request(app).get('/api/jobs?playerAge=21');
      assert.strictEqual(res21.status, 200);
      assert.strictEqual(res21.body.data.length, 1);
      assert.strictEqual(res21.body.data[0].positionSought, 'Delantero Centro');

      // Jugador de 25 años: No califica para ninguna
      const res25 = await request(app).get('/api/jobs?playerAge=25');
      assert.strictEqual(res25.status, 200);
      assert.strictEqual(res25.body.data.length, 0);
    });

    it('DT-24: Filtra separando Convocatorias de Pruebas (prueba) de Ofertas Directas de Clubes (oferta_club)', async () => {
      // Crear una convocatoria de prueba abierta
      await jobRepo.create('scout-prueba', {
        title: 'Prueba abierta masiva de juveniles AFA',
        description: 'Pruebas libres en predio deportivo con apto médico obligatorio.',
        positionSought: 'Todas las posiciones (Prueba abierta)',
        minAge: 15,
        maxAge: 20,
        preferredFoot: 'Cualquiera',
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'amateur',
        offerType: 'prueba',
      });

      const resPruebas = await request(app).get('/api/jobs?offerType=prueba');
      assert.strictEqual(resPruebas.status, 200);
      assert.strictEqual(resPruebas.body.data.length, 1);
      assert.strictEqual(resPruebas.body.data[0].offerType, 'prueba');

      const resOfertasClub = await request(app).get('/api/jobs?offerType=oferta_club');
      assert.strictEqual(resOfertasClub.status, 200);
      assert.strictEqual(resOfertasClub.body.data.length, 3);
      assert.ok(resOfertasClub.body.data.every((j: any) => j.offerType === 'oferta_club'));
    });
  });
});
