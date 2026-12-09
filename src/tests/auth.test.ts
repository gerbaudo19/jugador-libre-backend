import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryUserRepository } from '../repositories/user.repository';
import { EmailService } from '../services/email.service';
import { AuthService } from '../services/auth.service';
import { AuthController } from '../controllers/auth.controller';
import { createAuthRouter } from '../routes/auth.routes';

describe('🏆 EPIC 01: Autenticación, Cuentas y Control de Roles', () => {
  let memoryUserRepo: MemoryUserRepository;
  let testEmailService: EmailService;
  let authService: AuthService;
  let app: any;

  beforeEach(() => {
    memoryUserRepo = new MemoryUserRepository();
    testEmailService = new EmailService();
    authService = new AuthService(memoryUserRepo, testEmailService);
    const authController = new AuthController(authService);
    const customAuthRouter = createAuthRouter(authController);
    app = createApp(customAuthRouter);
  });

  describe('US-1.1: Registro de Cuenta con Selección de Rol', () => {
    it('CA 1.1.1: Bloquea el envío si no se selecciona rol o es inválido', async () => {
      // Intento sin rol
      const resWithoutRole = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'jugador@futbol.com',
          password: 'Password123',
          firstName: 'Lionel',
          lastName: 'Pérez',
        });

      assert.strictEqual(resWithoutRole.status, 400);
      assert.strictEqual(resWithoutRole.body.success, false);
      assert.match(resWithoutRole.body.message, /Debe seleccionar un rol válido/i);

      // Intento con rol inválido
      const resWithInvalidRole = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'arbitro',
          email: 'arbitro@futbol.com',
          password: 'Password123',
          firstName: 'Juan',
          lastName: 'Árbitro',
        });

      assert.strictEqual(resWithInvalidRole.status, 400);
      assert.strictEqual(resWithInvalidRole.body.success, false);
      assert.match(resWithInvalidRole.body.message, /Debe seleccionar un rol válido/i);
    });

    it('CA 1.1.2: Valida campos mínimos y políticas de contraseña (mínimo 8 caracteres, 1 mayúscula, 1 número)', async () => {
      // Contraseña corta (< 8 caracteres)
      const resShortPass = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'jugador@futbol.com',
          password: 'Pass1',
          firstName: 'Carlos',
          lastName: 'Tevez',
        });
      assert.strictEqual(resShortPass.status, 400);
      assert.match(resShortPass.body.message, /al menos 8 caracteres/i);

      // Contraseña sin mayúscula
      const resNoUpper = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'jugador@futbol.com',
          password: 'password123',
          firstName: 'Carlos',
          lastName: 'Tevez',
        });
      assert.strictEqual(resNoUpper.status, 400);
      assert.match(resNoUpper.body.message, /1 letra mayúscula y 1 número/i);

      // Contraseña sin número
      const resNoNumber = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'jugador@futbol.com',
          password: 'PasswordSinNum',
          firstName: 'Carlos',
          lastName: 'Tevez',
        });
      assert.strictEqual(resNoNumber.status, 400);
      assert.match(resNoNumber.body.message, /1 letra mayúscula y 1 número/i);
    });

    it('CA 1.1.2: Registra usuario con estado activo y previene emails duplicados', async () => {
      // Registro exitoso de Jugador
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'lucas.delantero@test.com',
          password: 'Golazo2026',
          firstName: 'Lucas',
          lastName: 'Martínez',
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.user.email, 'lucas.delantero@test.com');
      assert.strictEqual(res.body.data.user.is_active, true);
      assert.strictEqual(res.body.data.user.role, 'player');
      assert.ok(res.body.data.token, 'Debe devolver un JWT');
      assert.strictEqual(res.body.data.user.password_hash, undefined, 'No debe filtrar el password_hash');

      // Intento de duplicado con el mismo correo
      const resDuplicate = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'lucas.delantero@test.com',
          password: 'OtroPassword99',
          firstName: 'Otro',
          lastName: 'Nombre',
        });

      assert.strictEqual(resDuplicate.status, 409);
      assert.strictEqual(resDuplicate.body.success, false);
      assert.match(resDuplicate.body.message, /ya se encuentra registrado/i);
    });

    it('CA 1.1.3: Redirección inicial según rol (Jugador -> Ficha Técnica, Club -> Perfil Institucional)', async () => {
      // Registro de Jugador
      const resPlayer = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'player.redirect@test.com',
          password: 'Password2026',
          firstName: 'Mateo',
          lastName: 'González',
        });

      assert.strictEqual(resPlayer.status, 201);
      assert.strictEqual(resPlayer.body.data.redirectTo, '/wizard/ficha-tecnica');

      // Registro de Club / Agente / Reclutador
      const resScout = await request(app)
        .post('/api/auth/register')
        .send({
          role: 'scout',
          email: 'club.boca@test.com',
          password: 'Password2026',
          organizationName: 'Boca Juniors Scouting',
        });

      assert.strictEqual(resScout.status, 201);
      assert.strictEqual(resScout.body.data.redirectTo, '/wizard/perfil-institucional');
    });
  });

  describe('US-1.2: Inicio de Sesión y Recuperación de Contraseña', () => {
    beforeEach(async () => {
      // Crear un usuario previo para pruebas de login
      await request(app)
        .post('/api/auth/register')
        .send({
          role: 'player',
          email: 'diego.armando@test.com',
          password: 'DiezCampeon10',
          firstName: 'Diego',
          lastName: 'Armando',
        });
    });

    it('CA 1.2.1: Autenticación exitosa genera JWT de sesión y carga datos', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'diego.armando@test.com',
          password: 'DiezCampeon10',
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.token, 'Debe devolver un JWT válido');
      assert.strictEqual(res.body.data.user.email, 'diego.armando@test.com');
      assert.strictEqual(res.body.data.user.role, 'player');

      // Validar acceso con el token al endpoint protegido /me
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${res.body.data.token}`);

      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.body.data.email, 'diego.armando@test.com');
    });

    it('CA 1.2.2: Credenciales inválidas devuelven mensaje genérico sin revelar existencia del email', async () => {
      // Contraseña incorrecta
      const resWrongPassword = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'diego.armando@test.com',
          password: 'PasswordIncorrecta99',
        });

      assert.strictEqual(resWrongPassword.status, 401);
      assert.strictEqual(resWrongPassword.body.message, 'Credenciales incorrectas');

      // Email inexistente
      const resNonExistentEmail = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'usuario.fantasma@test.com',
          password: 'CualquierClave1',
        });

      assert.strictEqual(resNonExistentEmail.status, 401);
      assert.strictEqual(resNonExistentEmail.body.message, 'Credenciales incorrectas');
    });

    it('CA 1.2.3: Recuperación por correo genera enlace temporal con expiración de 30 minutos y permite restablecer clave', async () => {
      // 1. Solicitar recuperación de contraseña
      const resForgot = await request(app)
        .post('/api/auth/forgot-password')
        .send({
          email: 'diego.armando@test.com',
        });

      assert.strictEqual(resForgot.status, 200);
      assert.strictEqual(resForgot.body.success, true);
      assert.match(resForgot.body.message, /30 minutos/i);

      // Verificar correo enviado por el servicio de emails
      const sentEmail = testEmailService.getLastSentEmail('diego.armando@test.com');
      assert.ok(sentEmail, 'Debe haberse generado y enviado el correo de recuperación');
      assert.strictEqual(sentEmail.expiresInMinutes, 30, 'La expiración debe ser estrictamente de 30 minutos');
      assert.ok(sentEmail.token, 'Debe incluir el token generado');
      assert.match(sentEmail.resetLink, new RegExp(`token=${sentEmail.token}`));

      // 2. Restablecer contraseña con el token
      const resReset = await request(app)
        .post('/api/auth/reset-password')
        .send({
          token: sentEmail.token,
          password: 'NuevaClave2026',
        });

      assert.strictEqual(resReset.status, 200);
      assert.strictEqual(resReset.body.success, true);
      assert.match(resReset.body.message, /restablecida exitosamente/i);

      // 3. Probar inicio de sesión con la clave vieja (debe fallar)
      const resOldLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'diego.armando@test.com',
          password: 'DiezCampeon10',
        });
      assert.strictEqual(resOldLogin.status, 401);
      assert.strictEqual(resOldLogin.body.message, 'Credenciales incorrectas');

      // 4. Probar inicio de sesión con la nueva clave (debe tener éxito)
      const resNewLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'diego.armando@test.com',
          password: 'NuevaClave2026',
        });
      assert.strictEqual(resNewLogin.status, 200);
      assert.ok(resNewLogin.body.data.token);

      // 5. Intentar reutilizar el mismo token (debe ser rechazado)
      const resReuseToken = await request(app)
        .post('/api/auth/reset-password')
        .send({
          token: sentEmail.token,
          password: 'OtraClaveMas2026',
        });
      assert.strictEqual(resReuseToken.status, 400);
      assert.match(resReuseToken.body.message, /ya ha sido utilizado/i);
    });

    it('CA 1.2.3: Rechaza token de recuperación si ha expirado (más de 30 minutos)', async () => {
      // Crear un usuario
      const user = await memoryUserRepo.create({
        email: 'expirado@test.com',
        password_hash: 'hash',
        role: 'player',
      });

      // Crear token expirado manualmente (hace 35 minutos)
      const expiredDate = new Date(Date.now() - 35 * 60 * 1000);
      const expiredToken = await memoryUserRepo.createResetToken(user.id, 'token_antiguo_1234567890', expiredDate);

      const res = await request(app)
        .post('/api/auth/reset-password')
        .send({
          token: expiredToken.token,
          password: 'NuevaClave2026',
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.match(res.body.message, /ha expirado/i);
    });
  });

  describe('Cambio de modo deportivo (Futbolista <-> Cuerpo Técnico / DT)', () => {
    it('Registra cuenta como staff y redirige a /wizard/staff, y permite alternar player <-> staff', async () => {
      const regStaff = await request(app).post('/api/auth/register').send({
        role: 'staff',
        firstName: 'Marcelo',
        lastName: 'Gallardo',
        email: 'dt.registro@test.com',
        password: 'Password123',
      });
      assert.strictEqual(regStaff.status, 201);
      assert.strictEqual(regStaff.body.data.user.role, 'staff');
      assert.strictEqual(regStaff.body.data.redirectTo, '/wizard/staff');

      // Crear jugador y alternar a staff
      const regPlayer = await request(app).post('/api/auth/register').send({
        role: 'player',
        firstName: 'Julián',
        lastName: 'Álvarez',
        email: 'player.switch@test.com',
        password: 'Password123',
      });
      assert.strictEqual(regPlayer.status, 201);
      const playerToken = regPlayer.body.data.token;

      const switchToStaff = await request(app)
        .patch('/api/auth/switch-profile-mode')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ role: 'staff' });
      assert.strictEqual(switchToStaff.status, 200);
      assert.strictEqual(switchToStaff.body.data.user.role, 'staff');
      assert.strictEqual(switchToStaff.body.data.redirectTo, '/wizard/staff');

      // Alternar de vuelta a player con el nuevo token
      const switchToPlayer = await request(app)
        .patch('/api/auth/switch-profile-mode')
        .set('Authorization', `Bearer ${switchToStaff.body.data.token}`)
        .send({ role: 'player' });
      assert.strictEqual(switchToPlayer.status, 200);
      assert.strictEqual(switchToPlayer.body.data.user.role, 'player');
      assert.strictEqual(switchToPlayer.body.data.redirectTo, '/wizard/ficha-tecnica');

      // Rechaza roles inválidos como admin
      const switchInvalid = await request(app)
        .patch('/api/auth/switch-profile-mode')
        .set('Authorization', `Bearer ${switchToPlayer.body.data.token}`)
        .send({ role: 'admin' });
      assert.strictEqual(switchInvalid.status, 400);
    });
  });
});
