import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { AuthService } from '../services/auth.service';
import { ScoutService } from '../services/scout.service';
import { AuthController } from '../controllers/auth.controller';
import { ScoutController } from '../controllers/scout.controller';
import { createAuthRouter } from '../routes/auth.routes';
import { createScoutRouter } from '../routes/scout.routes';
import { ScoutType } from '../types/scout';

describe('🏆 EPIC 03: Perfil de Club, Agente y Reclutador', () => {
  let app: any;
  let userRepo: MemoryUserRepository;
  let scoutRepo: MemoryScoutRepository;
  let authService: AuthService;
  let scoutService: ScoutService;

  let scoutToken: string;
  let scoutUserId: string;
  let playerToken: string;
  let playerUserId: string;

  beforeEach(async () => {
    userRepo = new MemoryUserRepository();
    scoutRepo = new MemoryScoutRepository();

    authService = new AuthService(userRepo);
    scoutService = new ScoutService(scoutRepo, userRepo);

    const authController = new AuthController(authService);
    const scoutController = new ScoutController(scoutService);

    const authRouter = createAuthRouter(authController);
    const scoutRouter = createScoutRouter(scoutController);

    app = createApp(authRouter, undefined, scoutRouter);

    // Register a Scout
    const scoutReg = await authService.register({
      email: 'scout@boca.com',
      password: 'Password2026',
      role: 'scout',
      organizationName: 'Boca Juniors Scouting',
    });
    scoutToken = scoutReg.token;
    scoutUserId = scoutReg.user.id;

    // Register a Player for role-authorization testing
    const playerReg = await authService.register({
      email: 'jugador@futbol.com',
      password: 'Password2026',
      role: 'player',
      firstName: 'Carlos',
      lastName: 'Tevez',
    });
    playerToken = playerReg.token;
    playerUserId = playerReg.user.id;
  });

  describe('CA 3.1.1: Selección Obligatoria de Tipo de Reclutador', () => {
    it('debe permitir crear/actualizar perfil con tipo "club"', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'club',
          organizationName: 'Club Atlético Boca Juniors',
          competitionCategory: 'Primera División / Reserva',
          country: 'Argentina',
          city: 'Buenos Aires',
          websiteOrSocial: 'https://bocajuniors.com.ar',
          contactPhone: '+54 11 4309 4700',
          bioSummary: 'Área de captación y scouting juvenil del Club Atlético Boca Juniors.',
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.scoutType, 'club');
      assert.strictEqual(res.body.data.organizationName, 'Club Atlético Boca Juniors');
      assert.strictEqual(res.body.data.competitionCategory, 'Primera División / Reserva');
    });

    it('debe permitir crear perfiles con los 4 tipos permitidos: agente, academia e independiente', async () => {
      const types: ScoutType[] = ['agente', 'academia', 'independiente'];

      for (const st of types) {
        const res = await request(app)
          .put('/api/scouts/me')
          .set('Authorization', `Bearer ${scoutToken}`)
          .send({
            scoutType: st,
            organizationName: `Entidad ${st}`,
            country: 'Argentina',
            city: 'Rosario',
            websiteOrSocial: 'https://instagram.com/scout_oficial',
          });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.data.scoutType, st);
      }
    });

    it('debe rechazar un tipo de reclutador inválido con código 400', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'representante_trucho',
          organizationName: 'Entidad Fake',
          country: 'Argentina',
          city: 'Buenos Aires',
          websiteOrSocial: 'https://test.com',
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errors.some((e: any) => e.field === 'scoutType'), true);
    });

    it('debe rechazar si falta el tipo de reclutador', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          organizationName: 'Sin Tipo',
          country: 'Argentina',
          city: 'Buenos Aires',
          websiteOrSocial: 'https://test.com',
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.errors.some((e: any) => e.field === 'scoutType'), true);
    });
  });

  describe('CA 3.1.2: Información de Verificación Pública', () => {
    it('debe exigir nombre de organización, país y ciudad como obligatorios', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'club',
          // Missing organizationName, country, city
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      const fields = res.body.errors.map((e: any) => e.field);
      assert.strictEqual(fields.includes('organizationName'), true);
      assert.strictEqual(fields.includes('country'), true);
      assert.strictEqual(fields.includes('city'), true);
      assert.strictEqual(fields.includes('websiteOrSocial'), false);
    });

    it('debe permitir guardar el perfil sin sitio web ni red social (opcional)', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'club',
          organizationName: 'Club Social y Deportivo Barrio Norte',
          country: 'Argentina',
          city: 'Morón',
          websiteOrSocial: '',
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.organizationName, 'Club Social y Deportivo Barrio Norte');
    });

    it('debe rechazar websiteOrSocial que no tenga formato de URL válida', async () => {
      const res = await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'agente',
          organizationName: 'Agencia Top',
          country: 'Argentina',
          city: 'Córdoba',
          websiteOrSocial: 'no-es-una-url',
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.errors.some((e: any) => e.field === 'websiteOrSocial'), true);
    });

    it('debe permitir consultar el propio perfil en GET /api/scouts/me', async () => {
      await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'academia',
          organizationName: 'Academia Formativa 2026',
          competitionCategory: 'Liga Metropolitana / Juveniles',
          country: 'Argentina',
          city: 'La Plata',
          websiteOrSocial: 'https://academia2026.com.ar',
          contactPhone: '+54 221 555 1234',
          bioSummary: 'Formando promesas con metodología europea.',
        });

      const getRes = await request(app)
        .get('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`);

      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.body.success, true);
      assert.strictEqual(getRes.body.data.scoutType, 'academia');
      assert.strictEqual(getRes.body.data.organizationName, 'Academia Formativa 2026');
      assert.strictEqual(getRes.body.data.competitionCategory, 'Liga Metropolitana / Juveniles');
      assert.strictEqual(getRes.body.data.contactPhone, '+54 221 555 1234');
      assert.match(getRes.body.data.bioSummary, /metodología europea/);
    });

    it('debe permitir consultar públicamente el perfil en GET /api/scouts/profile/:id', async () => {
      await request(app)
        .put('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          scoutType: 'club',
          organizationName: 'Racing Club de Avellaneda',
          competitionCategory: 'Liga Profesional AFA',
          country: 'Argentina',
          city: 'Avellaneda',
          websiteOrSocial: 'https://racingclub.com.ar',
          contactPhone: '+54 11 4229 9500',
          bioSummary: 'Captación oficial juvenil e infantil de La Academia.',
        });

      const publicRes = await request(app)
        .get(`/api/scouts/profile/${scoutUserId}`);

      assert.strictEqual(publicRes.status, 200);
      assert.strictEqual(publicRes.body.success, true);
      assert.strictEqual(publicRes.body.data.organizationName, 'Racing Club de Avellaneda');
      assert.strictEqual(publicRes.body.data.scoutType, 'club');
      assert.strictEqual(publicRes.body.data.user.organizationName, 'Boca Juniors Scouting');
    });

    it('debe rechazar acceso a /api/scouts/me si el rol es PLAYER (403)', async () => {
      const res = await request(app)
        .get('/api/scouts/me')
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(res.status, 403);
    });

    it('debe devolver 404 para un perfil inexistente', async () => {
      const res = await request(app)
        .get('/api/scouts/profile/00000000-0000-0000-0000-000000000000');

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
    });

    it('debe verificar el perfil institucional con Google Pay', async () => {
      const res = await request(app)
        .post('/api/scouts/verify-google-pay')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({
          paymentToken: 'test_gpay_token_valid_123',
          amount: 500,
          currency: 'ARS',
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isVerified, true);

      // Verificar que GET /api/scouts/me ahora refleja isVerified: true
      const meRes = await request(app)
        .get('/api/scouts/me')
        .set('Authorization', `Bearer ${scoutToken}`);

      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.body.data.isVerified, true);
    });

    it('debe rechazar verificación con Google Pay si falta el token de pago (400)', async () => {
      const res = await request(app)
        .post('/api/scouts/verify-google-pay')
        .set('Authorization', `Bearer ${scoutToken}`)
        .send({});

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
    });
  });
});
