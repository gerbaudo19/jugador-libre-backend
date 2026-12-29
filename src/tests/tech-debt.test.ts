import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Pool } from 'pg';
import { createApp } from '../app';
import { AuthService } from '../services/auth.service';
import { AuthController } from '../controllers/auth.controller';
import { createAuthRouter } from '../routes/auth.routes';
import { MemoryUserRepository, PgUserRepository } from '../repositories/user.repository';
import { MemoryPlayerRepository, PgPlayerRepository } from '../repositories/player.repository';
import { MemoryScoutRepository, PgScoutRepository } from '../repositories/scout.repository';
import { MemoryJobRepository, PgJobRepository } from '../repositories/job.repository';
import { MemoryApplicationRepository, PgApplicationRepository } from '../repositories/application.repository';
import { MemoryNotificationRepository } from '../repositories/notification.repository';
import { MemoryReportRepository } from '../repositories/report.repository';
import { ApplicationService } from '../services/application.service';
import { PlayerService } from '../services/player.service';
import { PlayerController } from '../controllers/player.controller';
import { createPlayerRouter } from '../routes/player.routes';
import { ApplicationController } from '../controllers/application.controller';
import { NotificationController } from '../controllers/notification.controller';
import { AdminController } from '../controllers/admin.controller';
import { createApplicationRouter } from '../routes/application.routes';
import { createNotificationRouter } from '../routes/notification.routes';
import { createAdminRouter } from '../routes/admin.routes';
import { EmailService } from '../services/email.service';
import { runMigrations } from '../db/migrate';
import { StructuredLogger, LogEntry } from '../utils/logger';
import { verifyVideoAvailability } from '../utils/video-validator';
import { savePlayerProfileSchema } from '../utils/player-validation';

describe('�x:�️ AUDITORÍA DE DEUDA T�0CNICA (DT-03 a DT-16)', () => {
  describe('DT-03: Migraciones Automáticas PostgreSQL y Repositorios SQL (Pg*Repository)', () => {
    it('Ejecuta migraciones pendientes en transacción y omite las ya aplicadas de forma idempotente', async () => {
      const executedQueries: string[] = [];
      const appliedRows: { version: string }[] = [];

      const mockClient = {
        query: async (sql: string, params?: any[]) => {
          executedQueries.push(sql.trim());
          if (sql.includes('INSERT INTO schema_migrations') && params) {
            appliedRows.push({ version: params[0] });
          }
          return { rows: [], rowCount: 1 };
        },
        release: () => {},
      };

      const mockPool = {
        query: async (sql: string) => {
          executedQueries.push(sql.trim());
          if (sql.includes('SELECT version FROM schema_migrations')) {
            return { rows: [...appliedRows] };
          }
          return { rows: [] };
        },
        connect: async () => mockClient,
      } as unknown as Pool;

      // Primera corrida: aplica 001..021
      const firstRun = await runMigrations(mockPool);
      assert.strictEqual(firstRun.applied.length, 21);
      assert.strictEqual(firstRun.applied[0], '001_initial_schema.sql');
      assert.strictEqual(firstRun.applied[1], '002_notifications_and_moderation.sql');
      assert.strictEqual(firstRun.applied[2], '003_advanced_search_indexes.sql');
      assert.strictEqual(firstRun.applied[3], '004_privacy_and_legal_compliance.sql');
      assert.strictEqual(firstRun.applied[4], '005_enable_rls_security.sql');
      assert.strictEqual(firstRun.applied[5], '006_expand_job_limits.sql');
      assert.strictEqual(firstRun.applied[19], '020_featured_boosts.sql');
      assert.strictEqual(firstRun.applied[20], '021_scout_shortlists.sql');
      assert.strictEqual(firstRun.skipped.length, 0);
      assert.ok(executedQueries.some((q) => q === 'BEGIN'));
      assert.ok(executedQueries.some((q) => q === 'COMMIT'));

      // Segunda corrida: detecta versiones 001..021 y las omite
      const secondRun = await runMigrations(mockPool);
      assert.strictEqual(secondRun.applied.length, 0);
      assert.strictEqual(secondRun.skipped.length, 21);
    });

    it('Hace ROLLBACK automático si ocurre un error SQL durante una migración', async () => {
      const clientQueries: string[] = [];
      const failingPool = {
        query: async (sql: string) => {
          if (sql.includes('SELECT version FROM schema_migrations')) {
            return { rows: [] };
          }
          return { rows: [] };
        },
        connect: async () => ({
          query: async (sql: string) => {
            clientQueries.push(sql.trim());
            if (sql.includes('CREATE TABLE')) {
              throw new Error('Simulated SQL syntax error');
            }
            return { rows: [] };
          },
          release: () => {},
        }),
      } as unknown as Pool;

      await assert.rejects(async () => {
        await runMigrations(failingPool);
      }, /Simulated SQL syntax error/);

      assert.ok(clientQueries.includes('BEGIN'));
      assert.ok(clientQueries.includes('ROLLBACK'));
    });

    it('Certifica consultas parametrizadas de PgUserRepository, PgPlayerRepository, PgScoutRepository, PgJobRepository y PgApplicationRepository', async () => {
      const queries: { sql: string; params?: any[] }[] = [];
      const now = new Date();

      const mockPool = {
        query: async (sql: string, params?: any[]) => {
          queries.push({ sql, params });
          if (sql.includes('COUNT(*)')) {
            return { rows: [{ count: 1 }] };
          }
          return {
            rowCount: 1,
            rows: [
              {
                id: 'uuid-1',
                user_id: 'user-1',
                player_id: 'player-1',
                scout_id: 'scout-1',
                job_offer_id: 'job-1',
                email: 'pg@test.com',
                role: 'player',
                first_name: 'Lionel',
                last_name: 'Messi',
                birth_date: '2002-06-24',
                primary_position: 'Delantero',
                preferred_foot: 'Izquierda',
                height_cm: 170,
                weight_kg: 72,
                nationality: 'Argentina',
                current_city: 'Rosario',
                current_country: 'Argentina',
                organization_name: 'CA Newell',
                scout_type: 'club',
                title: 'Buscamos 10',
                position_sought: 'Enganche',
                location_city: 'Rosario',
                location_country: 'Argentina',
                compensation_type: 'sueldo',
                status: 'recibido',
                is_featured: true,
                created_at: now,
                updated_at: now,
              },
            ],
          };
        },
      } as unknown as Pool;

      const userRepo = new PgUserRepository(mockPool);
      const createdUser = await userRepo.create({
        email: 'PG@test.com',
        password_hash: 'hash',
        role: 'player',
        first_name: 'Lionel',
        last_name: 'Messi',
      });
      assert.strictEqual(createdUser.email, 'pg@test.com');

      const playerRepo = new PgPlayerRepository(mockPool);
      const profile = await playerRepo.createOrUpdateProfile('user-1', {
        firstName: 'Lionel',
        lastName: 'Messi',
        birthDate: '2002-06-24',
        primaryPosition: 'Delantero',
        preferredFoot: 'Izquierda',
        heightCm: 170,
        weightKg: 72,
        nationality: 'Argentina',
        currentCity: 'Rosario',
        currentCountry: 'Argentina',
      });
      assert.strictEqual(profile.first_name, 'Lionel');

      const scoutRepo = new PgScoutRepository(mockPool);
      const scout = await scoutRepo.createOrUpdateProfile('user-2', {
        organizationName: 'CA Newell',
        scoutType: 'club',
        city: 'Rosario',
        country: 'Argentina',
      });
      assert.strictEqual(scout.organization_name, 'CA Newell');

      const jobRepo = new PgJobRepository(mockPool);
      const activeJobs = await jobRepo.listActive({ q: 'Enganche', playerAge: 21 });
      assert.strictEqual(activeJobs.total, 1);

      const appRepo = new PgApplicationRepository(mockPool, playerRepo, jobRepo);
      const candidates = await appRepo.listByJob('job-1', {
        status: 'recibido',
        preferredFoot: 'Izquierda',
        minHeight: 165,
      });
      assert.strictEqual(candidates.length, 1);
      assert.ok(queries.length >= 5);
    });
  });

  describe('DT-04: Sesiones Seguras con Cookies HttpOnly (Mitigación XSS)', () => {
    it('Emite cookie HttpOnly jl_token en registro y login, autentica /me por cookie y la limpia en /logout', async () => {
      const userRepo = new MemoryUserRepository();
      const emailService = new EmailService();
      const authService = new AuthService(userRepo, emailService);
      const authController = new AuthController(authService);
      const testApp = createApp(createAuthRouter(authController));

      // 1. Registro emite Set-Cookie con HttpOnly y SameSite=Lax
      const regRes = await request(testApp).post('/api/auth/register').send({
        email: 'cookie_player@test.com',
        password: 'Password2026',
        role: 'player',
        firstName: 'Julian',
        lastName: 'Alvarez',
      });

      assert.strictEqual(regRes.status, 201);
      const rawCookies = regRes.headers['set-cookie'];
      const setCookieHeader = Array.isArray(rawCookies) ? rawCookies.join('; ') : String(rawCookies || '');
      assert.match(setCookieHeader, /jl_token=/);
      assert.match(setCookieHeader, /HttpOnly/i);
      assert.match(setCookieHeader, /SameSite=Lax/i);

      // Extraer par jl_token=<jwt>
      const cookiePair = setCookieHeader.split(';')[0];

      // 2. Autenticar en /api/auth/me enviando �aNICAMENTE la cookie HttpOnly (sin header Authorization)
      const meRes = await request(testApp)
        .get('/api/auth/me')
        .set('Cookie', cookiePair);

      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.body.data.email, 'cookie_player@test.com');

      // 3. Logout limpia la cookie HttpOnly
      const logoutRes = await request(testApp).post('/api/auth/logout');
      assert.strictEqual(logoutRes.status, 200);
      const logoutCookies = logoutRes.headers['set-cookie'];
      const logoutCookieStr = Array.isArray(logoutCookies) ? logoutCookies.join('; ') : String(logoutCookies || '');
      assert.match(logoutCookieStr, /jl_token=;/);
    });
  });

  describe('DT-06: Verificación Asíncrona de Disponibilidad de Enlaces de Video', () => {
    it('Detecta cuando un video externo de YouTube está disponible (200 OK) o fue eliminado/privado (404)', async () => {
      const availableRes = await verifyVideoAvailability(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        {
          fetchImpl: (async () => ({
            ok: true,
            status: 200,
          })) as unknown as typeof fetch,
        }
      );
      assert.strictEqual(availableRes.available, true);
      assert.strictEqual(availableRes.provider, 'youtube');

      const deletedRes = await verifyVideoAvailability(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        {
          fetchImpl: (async () => ({
            ok: false,
            status: 404,
          })) as unknown as typeof fetch,
        }
      );
      assert.strictEqual(deletedRes.available, false);
      assert.strictEqual(deletedRes.statusCode, 404);
      assert.match(deletedRes.reason || '', /eliminado o es privado/);
    });
  });

  describe('DT-09: Sistema de Logging Estructurado JSON y Trazabilidad HTTP', () => {
    it('Genera entradas JSON estructuradas respetando niveles y cabeceras X-Request-Id', async () => {
      const captured: LogEntry[] = [];
      const customLogger = new StructuredLogger({
        level: 'info',
        sink: (entry) => captured.push(entry),
      });

      customLogger.debug('Mensaje debug ignorado');
      customLogger.info('Evento informativo', { userId: 'u-123' });
      customLogger.error('Fallo controlado', new Error('DB timeout'));

      assert.strictEqual(captured.length, 2);
      assert.strictEqual(captured[0].level, 'info');
      assert.strictEqual(captured[0].userId, 'u-123');
      assert.strictEqual(captured[1].level, 'error');
      assert.ok((captured[1].err as any).message === 'DB timeout');

      // Verificar que el middleware inyecta X-Request-Id en las respuestas HTTP
      const testApp = createApp();
      const healthRes = await request(testApp).get('/api/health');
      assert.strictEqual(healthRes.status, 200);
      assert.ok(healthRes.headers['x-request-id']);
    });
  });

  describe('DT-11, DT-12 y DT-16: Invitación Proactiva del Club, Notificaciones In-App y Emails HTML', () => {
    it('Permite a un Club invitar a un jugador libre, genera notificación In-App y envía Email HTML transaccional', async () => {
      const userRepo = new MemoryUserRepository();
      const playerRepo = new MemoryPlayerRepository();
      const scoutRepo = new MemoryScoutRepository((id) => userRepo.findById(id));
      const jobRepo = new MemoryJobRepository((id) => scoutRepo.getProfileById(id));
      const appRepo = new MemoryApplicationRepository(playerRepo, jobRepo);
      const notifRepo = new MemoryNotificationRepository();
      const emailService = new EmailService();

      const authService = new AuthService(userRepo, emailService);
      const playerReg = await authService.register({
        email: 'invitado@test.com',
        password: 'Password2026',
        role: 'player',
        firstName: 'Enzo',
        lastName: 'Fernandez',
      });
      const scoutReg = await authService.register({
        email: 'club_invitador@test.com',
        password: 'Password2026',
        role: 'scout',
        organizationName: 'CA River Plate',
      });

      const playerProfile = await playerRepo.createOrUpdateProfile(playerReg.user.id, {
        firstName: 'Enzo',
        lastName: 'Fernandez',
        birthDate: '2001-01-17',
        primaryPosition: 'Volante Mixto',
        preferredFoot: 'Derecha',
        heightCm: 178,
        weightKg: 76,
        nationality: 'Argentina',
        currentCity: 'Buenos Aires',
        currentCountry: 'Argentina',
      });

      const scoutProfile = await scoutRepo.createOrUpdateProfile(scoutReg.user.id, {
        organizationName: 'CA River Plate',
        scoutType: 'club',
        city: 'Buenos Aires',
        country: 'Argentina',
      });

      const job = await jobRepo.create(scoutProfile.id, {
        title: 'Prueba Oficial Volante Mixto',
        description: 'Convocatoria abierta para mediocampistas mixtos con proyección internacional.',
        positionSought: 'Volante Mixto',
        minAge: 18,
        maxAge: 26,
        preferredFoot: 'Indistinto',
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'sueldo',
      });

      const appService = new ApplicationService(
        appRepo,
        playerRepo,
        jobRepo,
        scoutRepo,
        notifRepo,
        emailService,
        userRepo
      );

      const testApp = createApp(
        createAuthRouter(new AuthController(authService)),
        undefined,
        undefined,
        undefined,
        createApplicationRouter(new ApplicationController(appService)),
        createNotificationRouter(new NotificationController(notifRepo))
      );

      // 1. El Club invita directamente al jugador desde su ficha
      const inviteRes = await request(testApp)
        .post('/api/applications/invite')
        .set('Authorization', `Bearer ${scoutReg.token}`)
        .send({
          playerId: playerProfile.id,
          jobOfferId: job.id,
          message: 'Vimos tus videos y te esperamos el martes a las 9:00 hs.',
        });

      assert.strictEqual(inviteRes.status, 201);
      assert.strictEqual(inviteRes.body.data.status, 'preseleccionado');

      // 2. El Jugador consulta su campana de notificaciones In-App (DT-12)
      const notifRes = await request(testApp)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${playerReg.token}`);

      assert.strictEqual(notifRes.status, 200);
      assert.strictEqual(notifRes.body.data.unreadCount, 1);
      assert.match(notifRes.body.data.items[0].title, /CA River Plate te invitó/);

      // 3. El Jugador marca la notificación como leída
      const readRes = await request(testApp)
        .patch(`/api/notifications/${notifRes.body.data.items[0].id}/read`)
        .set('Authorization', `Bearer ${playerReg.token}`);
      assert.strictEqual(readRes.status, 200);

      // 4. Verificar que EmailService generó correo con plantilla HTML enriquecida (DT-16)
      assert.ok(emailService.sentEmails.length >= 3); // 2 bienvenidas + 1 invitación
      const lastEmail = emailService.sentEmails[emailService.sentEmails.length - 1];
      assert.strictEqual(lastEmail.to, 'invitado@test.com');
      assert.match(lastEmail.html || '', /<!DOCTYPE html>/);
      assert.match(lastEmail.html || '', /CA River Plate/);
    });
  });

  describe('DT-13: Moderación, Reporte de Búsquedas y Verificación de Clubes (Backoffice Admin)', () => {
    it('Permite reportar una búsqueda sospechosa y que un Admin verifique clubes y modere reportes', async () => {
      const userRepo = new MemoryUserRepository();
      const playerRepo = new MemoryPlayerRepository();
      const scoutRepo = new MemoryScoutRepository((id) => userRepo.findById(id));
      const jobRepo = new MemoryJobRepository((id) => scoutRepo.getProfileById(id));
      const reportRepo = new MemoryReportRepository();
      const emailService = new EmailService();
      const authService = new AuthService(userRepo, emailService);

      const scoutReg = await authService.register({
        email: 'scout_pendiente@test.com',
        password: 'Password2026',
        role: 'scout',
        organizationName: 'Academia Dudosa FC',
      });
      const adminUser = await userRepo.create({
        email: 'admin_mod@test.com',
        password_hash: 'hash_admin',
        role: 'admin',
        first_name: 'Admin',
        last_name: 'Oficial',
      });
      const adminToken = authService.generateToken(adminUser);

      const scoutProfile = await scoutRepo.createOrUpdateProfile(scoutReg.user.id, {
        organizationName: 'Academia Dudosa FC',
        scoutType: 'academia',
        city: 'Córdoba',
        country: 'Argentina',
      });

      const job = await jobRepo.create(scoutProfile.id, {
        title: 'Prueba con costo de inscripción sospechoso',
        description: 'Descripción de la convocatoria bajo auditoría de moderadores.',
        positionSought: 'Arquero',
        minAge: 16,
        maxAge: 21,
        preferredFoot: 'Derecha',
        locationCity: 'Córdoba',
        locationCountry: 'Argentina',
        compensationType: 'amateur',
      });

      const adminController = new AdminController(userRepo, playerRepo, scoutRepo, jobRepo, reportRepo);
      const testApp = createApp(
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        createAdminRouter(adminController)
      );

      // 1. Reportar búsqueda sospechosa
      const reportRes = await request(testApp)
        .post(`/api/admin/jobs/${job.id}/report`)
        .send({ reason: 'Piden transferencia previa para asistir a la prueba.' });
      assert.strictEqual(reportRes.status, 201);

      // 2. Consultar panel de moderación con cuenta Admin y filtros (DT-19)
      const overviewRes = await request(testApp)
        .get('/api/admin/overview?reportStatus=pending&scoutVerified=unverified&jobStatus=active')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.strictEqual(overviewRes.status, 200);
      assert.strictEqual(overviewRes.body.data.stats.pendingReports, 1);
      assert.strictEqual(overviewRes.body.data.scouts.length, 1);
      assert.strictEqual(overviewRes.body.data.jobs.length, 1);

      // 3. Verificar u otorgar insignia oficial a un club
      const verifyRes = await request(testApp)
        .patch(`/api/admin/scouts/${scoutProfile.id}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isVerified: true });
      assert.strictEqual(verifyRes.status, 200);
      assert.strictEqual(verifyRes.body.data.is_verified, true);
    });
  });

  describe('DT-15: Cumplimiento Legal y Consentimiento Parental para Menores de Edad', () => {
    it('Exige declaración de autorización parental (guardianConsent) cuando el jugador es menor de 18 años', () => {
      const currentYear = new Date().getFullYear();
      const minorBirthDate = `${currentYear - 16}-05-10`;

      // Sin consentimiento parental explícito (false) debe ser rechazado
      const rejectedMinor = savePlayerProfileSchema.safeParse({
        firstName: 'Franco',
        lastName: 'Mastantuono',
        birthDate: minorBirthDate,
        primaryPosition: 'Enganche / Mediapunta',
        preferredFoot: 'Izquierda',
        heightCm: 177,
        weightKg: 71,
        nationality: 'Argentina',
        currentCity: 'Azul',
        currentCountry: 'Argentina',
        guardianConsent: false,
      });
      assert.strictEqual(rejectedMinor.success, false);

      // Con consentimiento parental explícito (true) es válido
      const approvedMinor = savePlayerProfileSchema.safeParse({
        firstName: 'Franco',
        lastName: 'Mastantuono',
        birthDate: minorBirthDate,
        primaryPosition: 'Enganche / Mediapunta',
        preferredFoot: 'Izquierda',
        heightCm: 177,
        weightKg: 71,
        nationality: 'Argentina',
        currentCity: 'Azul',
        currentCountry: 'Argentina',
        guardianConsent: true,
      });
      assert.strictEqual(approvedMinor.success, true);
    });

    it('Ley 25.326 (Art. 2 y 7): Bloquea datos médicos sensibles en biografía y valida DNI del tutor en menores de 16 años', () => {
      const currentYear = new Date().getFullYear();
      const under16BirthDate = `${currentYear - 14}-06-15`;

      // 1. Bloquea historia clínica / datos sensibles de salud
      const medicalRejected = savePlayerProfileSchema.safeParse({
        firstName: 'Tomás',
        lastName: 'Pérez',
        birthDate: `${currentYear - 20}-03-10`,
        primaryPosition: 'Defensor Central',
        preferredFoot: 'Derecha',
        heightCm: 184,
        weightKg: 78,
        nationality: 'Argentina',
        currentCity: 'Rosario',
        currentCountry: 'Argentina',
        bioSummary: 'Adjunto mi historia clínica completa y grupo sanguíneo 0+.',
      });
      assert.strictEqual(medicalRejected.success, false);

      // 2. Menor de 16 años con DNI de tutor inválido es rechazado
      const invalidTutorDni = savePlayerProfileSchema.safeParse({
        firstName: 'Santino',
        lastName: 'Barbi',
        birthDate: under16BirthDate,
        primaryPosition: 'Arquero',
        preferredFoot: 'Derecha',
        heightCm: 175,
        weightKg: 68,
        nationality: 'Argentina',
        currentCity: 'Córdoba',
        currentCountry: 'Argentina',
        guardianConsent: true,
        guardianName: 'Carlos Barbi',
        guardianDni: '12', // Inválido (< 6 caracteres)
      });
      assert.strictEqual(invalidTutorDni.success, false);
    });

    it('Ley 25.326 (Art. 14 y 16) y Convenio 108+: Permite Portabilidad JSON, Consentimiento Granular y Derecho al Olvido en cascada', async () => {
      const userRepo = new MemoryUserRepository();
      const playerRepo = new MemoryPlayerRepository();
      const scoutRepo = new MemoryScoutRepository((id) => userRepo.findById(id));
      const jobRepo = new MemoryJobRepository((id) => scoutRepo.getProfileById(id));
      const appRepo = new MemoryApplicationRepository(playerRepo, jobRepo);
      const emailService = new EmailService();
      const authService = new AuthService(userRepo, emailService);
      const playerService = new PlayerService(playerRepo, userRepo, appRepo);
      const testApp = createApp(
        createAuthRouter(new AuthController(authService)),
        createPlayerRouter(new PlayerController(playerService))
      );

      const regRes = await request(testApp).post('/api/auth/register').send({
        email: 'arco_player@test.com',
        password: 'Password123',
        role: 'player',
        firstName: 'Valentín',
        lastName: 'Carboni',
      });
      assert.strictEqual(regRes.status, 201);
      const token = regRes.body.data.token;

      // Guardar perfil con consentimiento granular (desactivando WhatsApp directo abierto)
      const saveRes = await request(testApp)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${token}`)
        .send({
          firstName: 'Valentín',
          lastName: 'Carboni',
          birthDate: '2005-03-05',
          primaryPosition: 'Enganche',
          preferredFoot: 'Izquierda',
          heightCm: 185,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
          phoneWhatsapp: '+5491144556677',
          consentDirectoryVisibility: true,
          consentClubNotifications: false,
          consentImageRights: true,
          consentDirectWhatsapp: false,
        });
      assert.strictEqual(saveRes.status, 200);
      const playerId = saveRes.body.data.id;

      // Verificar que un scout NO ve el WhatsApp directo si consentDirectWhatsapp === false
      const scoutReg = await request(testApp).post('/api/auth/register').send({
        email: 'scout_arco@test.com',
        password: 'Password123',
        role: 'scout',
        organizationName: 'Club Atlético Lanús',
      });
      const scoutToken = scoutReg.body.data.token;

      const publicViewRes = await request(testApp)
        .get(`/api/players/profile/${playerId}`)
        .set('Authorization', `Bearer ${scoutToken}`);
      assert.strictEqual(publicViewRes.status, 200);
      assert.strictEqual(publicViewRes.body.data.can_view_contact, false);
      assert.strictEqual(publicViewRes.body.data.phone_whatsapp, null);

      // Exportar datos en formato JSON
      const exportRes = await request(testApp)
        .get('/api/players/me/export-data')
        .set('Authorization', `Bearer ${token}`);
      assert.strictEqual(exportRes.status, 200);
      assert.strictEqual(exportRes.body.data.account.email, 'arco_player@test.com');
      assert.strictEqual(exportRes.body.data.consents.consent_direct_whatsapp, false);
      assert.ok(exportRes.body.data.metadata.legal_framework.includes('Privacidad'));

      // Ejercer eliminación de cuenta y datos
      const deleteRes = await request(testApp)
        .delete('/api/players/me/account')
        .set('Authorization', `Bearer ${token}`);
      assert.strictEqual(deleteRes.status, 200);
      assert.ok(deleteRes.body.data.referenceCode.startsWith('DEL-'));

      // Verificar que el perfil ya no existe
      const afterDeleteRes = await request(testApp).get(`/api/players/profile/${playerId}`);
      assert.strictEqual(afterDeleteRes.status, 404);
    });
  });
});

