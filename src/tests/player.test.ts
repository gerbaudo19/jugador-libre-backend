import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryPlayerRepository } from '../repositories/player.repository';
import { AuthService } from '../services/auth.service';
import { PlayerService } from '../services/player.service';
import { AuthController } from '../controllers/auth.controller';
import { PlayerController } from '../controllers/player.controller';
import { createAuthRouter } from '../routes/auth.routes';
import { createPlayerRouter } from '../routes/player.routes';

describe('🏆 EPIC 02: Ficha Técnica Digital del Jugador (CV sin Archivos)', () => {
  let memoryUserRepo: MemoryUserRepository;
  let memoryPlayerRepo: MemoryPlayerRepository;
  let authService: AuthService;
  let playerService: PlayerService;
  let app: any;
  let playerToken: string;
  let playerId: string;

  beforeEach(async () => {
    memoryUserRepo = new MemoryUserRepository();
    memoryPlayerRepo = new MemoryPlayerRepository();
    authService = new AuthService(memoryUserRepo);
    playerService = new PlayerService(memoryPlayerRepo);

    const authController = new AuthController(authService);
    const playerController = new PlayerController(playerService);

    app = createApp(createAuthRouter(authController), createPlayerRouter(playerController));

    // Registrar jugador de prueba
    const authRes = await authService.register({
      role: 'player',
      email: 'enzo.fernandez@test.com',
      password: 'Campeon2026',
      firstName: 'Enzo',
      lastName: 'Fernández',
    });

    playerToken = authRes.token;
  });

  describe('US-2.1: Carga de Datos Físicos y Posición Deportiva', () => {
    it('CA 2.1.1: Guarda datos biométricos, calcula edad automáticamente y valida rangos', async () => {
      // 1. Altura fuera de rango (< 130 o > 220)
      const resLowHeight = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          preferredFoot: 'Derecha',
          heightCm: 120, // Inválido
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
        });
      assert.strictEqual(resLowHeight.status, 400);
      assert.match(resLowHeight.body.message, /altura mínima permitida es 130 cm/i);

      // 2. Peso fuera de rango (< 40 o > 130)
      const resHighWeight = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 135, // Inválido
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
        });
      assert.strictEqual(resHighWeight.status, 400);
      assert.match(resHighWeight.body.message, /peso máximo permitido es 130 kg/i);

      // 3. Posición secundaria idéntica a la principal (debe ser distinta)
      const resSamePosition = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          secondaryPosition: 'Volante Mixto', // Idéntica
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
        });
      assert.strictEqual(resSamePosition.status, 400);
      assert.match(resSamePosition.body.message, /posición secundaria no puede ser idéntica/i);

      // 4. Guardado válido completo
      const resValid = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          secondaryPosition: 'Volante Defensivo',
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
          hasEuPassport: true,
          canRelocate: true,
        });

      assert.strictEqual(resValid.status, 200);
      assert.strictEqual(resValid.body.success, true);
      assert.strictEqual(resValid.body.data.primary_position, 'Volante Mixto');
      assert.strictEqual(resValid.body.data.secondary_position, 'Volante Defensivo');
      assert.strictEqual(resValid.body.data.height_cm, 178);
      assert.strictEqual(resValid.body.data.weight_kg, 78);
      assert.strictEqual(resValid.body.data.has_eu_passport, true);
      assert.strictEqual(resValid.body.data.can_relocate, true);
      assert.ok(resValid.body.data.age > 20, 'La edad debe calcularse automáticamente');

      playerId = resValid.body.data.id;
    });
  });

  describe('US-2.2: Carga de Trayectoria y Clubes Anteriores', () => {
    beforeEach(async () => {
      // Guardar ficha básica
      await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
        });
    });

    it('CA 2.2.1: Agrega experiencias y las devuelve en orden cronológico inverso', async () => {
      // Experiencia 1: River Plate (2019 - 2022)
      await request(app)
        .post('/api/players/me/experiences')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'River Plate',
          divisionCategory: 'Primera División',
          startYear: 2019,
          endYear: 2022,
          isCurrent: false,
          achievementsNotes: 'Campeón Liga Profesional',
        });

      // Experiencia 2: Defensa y Justicia (2020 - 2021)
      await request(app)
        .post('/api/players/me/experiences')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'Defensa y Justicia',
          divisionCategory: 'Primera División',
          startYear: 2020,
          endYear: 2021,
          isCurrent: false,
          achievementsNotes: 'Campeón Copa Sudamericana',
        });

      // Experiencia 3: Chelsea FC (2023 - Actual)
      await request(app)
        .post('/api/players/me/experiences')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'Chelsea FC',
          divisionCategory: 'Premier League',
          startYear: 2023,
          isCurrent: true,
          achievementsNotes: 'Titular',
        });

      // Obtener perfil completo y verificar orden cronológico inverso
      const profileRes = await request(app)
        .get('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(profileRes.status, 200);
      const exps = profileRes.body.data.experiences;
      assert.strictEqual(exps.length, 3);
      // El actual (Chelsea) debe ir primero
      assert.strictEqual(exps[0].club_name, 'Chelsea FC');
      assert.strictEqual(exps[0].is_current, true);
      // El siguiente más reciente (River 2022)
      assert.strictEqual(exps[1].club_name, 'River Plate');
      // El más antiguo (Defensa 2021)
      assert.strictEqual(exps[2].club_name, 'Defensa y Justicia');
    });

    it('CA 2.2.2: Permite editar y eliminar registros de trayectoria', async () => {
      const createRes = await request(app)
        .post('/api/players/me/experiences')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'Club Formativo',
          divisionCategory: 'Juveniles',
          startYear: 2015,
          endYear: 2018,
        });

      const expId = createRes.body.data.id;

      // Editar
      const updateRes = await request(app)
        .put(`/api/players/me/experiences/${expId}`)
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'Club Formativo Actualizado',
          divisionCategory: 'Reserva',
          startYear: 2015,
          endYear: 2018,
          achievementsNotes: 'Goleador de categoría',
        });

      assert.strictEqual(updateRes.status, 200);
      assert.strictEqual(updateRes.body.data.club_name, 'Club Formativo Actualizado');

      // Eliminar
      const deleteRes = await request(app)
        .delete(`/api/players/me/experiences/${expId}`)
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(deleteRes.status, 200);

      // Verificar que ya no está en la lista
      const profileRes = await request(app)
        .get('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`);

      assert.strictEqual(profileRes.body.data.experiences.length, 0);
    });
  });

  describe('US-2.3: Vinculación de Videos por Enlaces Externos', () => {
    beforeEach(async () => {
      await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
        });
    });

    it('CA 2.3.2: Valida y sanitiza URLs de YouTube, Vimeo y Google Drive', async () => {
      // 1. URL no soportada
      const resInvalid = await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Video en web no autorizada',
          url: 'https://sitio-desconocido.com/video.mp4',
        });
      assert.strictEqual(resInvalid.status, 400);

      // 2. YouTube válido
      const resYt = await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Highlights Temporada 2024',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        });
      assert.strictEqual(resYt.status, 201);
      assert.strictEqual(resYt.body.data.provider, 'youtube');
      assert.strictEqual(resYt.body.data.video_id, 'dQw4w9WgXcQ');
      assert.strictEqual(resYt.body.data.is_featured, true, 'El primer video debe ser featured por defecto');

      // 3. Vimeo válido
      const resVimeo = await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Goles en Vimeo',
          url: 'https://vimeo.com/76979871',
        });
      assert.strictEqual(resVimeo.status, 201);
      assert.strictEqual(resVimeo.body.data.provider, 'vimeo');
      assert.strictEqual(resVimeo.body.data.video_id, '76979871');

      // 4. Google Drive válido
      const resDrive = await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Partido Completo en Drive',
          url: 'https://drive.google.com/file/d/1a2b3c4d5e6f7g8h9/view',
        });
      assert.strictEqual(resDrive.status, 201);
      assert.strictEqual(resDrive.body.data.provider, 'google_drive');
      assert.strictEqual(resDrive.body.data.video_id, '1a2b3c4d5e6f7g8h9');
    });

    it('CA 2.3.3: Permite cambiar video destacado principal y restringe a máximo 5 videos', async () => {
      // Añadir 5 videos
      const videoIds: string[] = [];
      for (let i = 1; i <= 5; i++) {
        const res = await request(app)
          .post('/api/players/me/videos')
          .set('Authorization', `Bearer ${playerToken}`)
          .send({
            title: `Jugadas Compilado ${i}`,
            url: `https://youtu.be/1234567890${i}`,
          });
        assert.strictEqual(res.status, 201);
        videoIds.push(res.body.data.id);
      }

      // Intentar añadir un 6to video (debe bloquearse)
      const resSixth = await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Video 6 excedido',
          url: 'https://youtu.be/12345678906',
        });
      assert.strictEqual(resSixth.status, 400);
      assert.match(resSixth.body.message, /límite máximo permitido de 5/i);

      // Cambiar video principal al 3ro
      const setFeaturedRes = await request(app)
        .patch(`/api/players/me/videos/${videoIds[2]}/featured`)
        .set('Authorization', `Bearer ${playerToken}`);
      assert.strictEqual(setFeaturedRes.status, 200);

      // Comprobar que en el perfil el video principal es el 3ro
      const profileRes = await request(app)
        .get('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`);
      assert.strictEqual(profileRes.body.data.featured_video.id, videoIds[2]);
    });
  });

  describe('US-2.4: Ficha Técnica Visual y Perfil Público', () => {
    it('CA 2.4.1: Retorna estructura de ficha completa con cabecera, video principal y trayectoria', async () => {
      // 1. Guardar ficha
      const profileRes = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Enzo',
          lastName: 'Fernández',
          birthDate: '2001-01-17',
          primaryPosition: 'Volante Mixto',
          preferredFoot: 'Derecha',
          heightCm: 178,
          weightKg: 78,
          nationality: 'Argentina',
          currentCity: 'San Martín',
          currentCountry: 'Argentina',
          hasEuPassport: true,
          canRelocate: true,
        });

      const pId = profileRes.body.data.id;

      // 2. Añadir video y trayectoria
      await request(app)
        .post('/api/players/me/videos')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          title: 'Highlights River',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          isFeatured: true,
        });

      await request(app)
        .post('/api/players/me/experiences')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          clubName: 'River Plate',
          divisionCategory: 'Primera División',
          startYear: 2021,
          endYear: 2022,
          isCurrent: false,
        });

      // 3. Consultar endpoint público por ID
      const publicRes = await request(app).get(`/api/players/profile/${pId}`);
      assert.strictEqual(publicRes.status, 200);
      assert.strictEqual(publicRes.body.success, true);
      assert.strictEqual(publicRes.body.data.first_name, 'Enzo');
      assert.strictEqual(publicRes.body.data.primary_position, 'Volante Mixto');
      assert.strictEqual(publicRes.body.data.has_eu_passport, true);
      assert.strictEqual(publicRes.body.data.featured_video.video_id, 'dQw4w9WgXcQ');
      assert.strictEqual(publicRes.body.data.experiences.length, 1);
    });
  });

  describe('DT-25: Redes Sociales y Perfiles Deportivos Externos con Privacidad Sub-18', () => {
    it('Valida enlaces https:// permitidos, rechaza http/javascript/acortadores y oculta redes personales en menores Sub-18 a anónimos', async () => {
      // 1. Rechaza URL insegura (http:// o dominio no permitido)
      const invalidRes = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Thiago',
          lastName: 'Almada',
          birthDate: '2001-04-26',
          primaryPosition: 'Enganche / Mediapunta',
          preferredFoot: 'Derecha',
          heightCm: 171,
          weightKg: 62,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
          instagramUrl: 'http://instagram.com/inseguro',
        });
      assert.strictEqual(invalidRes.status, 400);

      // 2. Rechaza acortadores
      const shortenerRes = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Thiago',
          lastName: 'Almada',
          birthDate: '2001-04-26',
          primaryPosition: 'Enganche / Mediapunta',
          preferredFoot: 'Derecha',
          heightCm: 171,
          weightKg: 62,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
          statsProfileUrl: 'https://bit.ly/fake',
        });
      assert.strictEqual(shortenerRes.status, 400);

      // 3. Guarda enlaces válidos en futbolista menor de 18 años con consentimiento parental
      const minorYear = new Date().getFullYear() - 16;
      const validMinorRes = await request(app)
        .put('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          firstName: 'Mateo',
          lastName: 'Juvenil',
          birthDate: `${minorYear}-05-10`,
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 174,
          weightKg: 66,
          nationality: 'Argentina',
          currentCity: 'Rosario',
          currentCountry: 'Argentina',
          guardianConsent: true,
          guardianName: 'Carlos Juvenil',
          guardianDni: '28123456',
          guardianRelationship: 'Padre',
          instagramUrl: 'https://www.instagram.com/mateo.futbol',
          tiktokUrl: 'https://www.tiktok.com/@mateo.futbol',
          youtubeUrl: 'https://www.youtube.com/@mateohighlights',
          xUrl: 'https://x.com/mateofutbol',
          statsProfileUrl: 'https://www.transfermarkt.com.ar/mateo/profil/spieler/12345',
        });
      assert.strictEqual(validMinorRes.status, 200);
      const pId = validMinorRes.body.data.id;

      // 4. Visitante anónimo NO ve redes personales (Instagram, TikTok, X) del menor Sub-18
      const anonRes = await request(app).get(`/api/players/profile/${pId}`);
      assert.strictEqual(anonRes.status, 200);
      assert.strictEqual(anonRes.body.data.instagram_url, null);
      assert.strictEqual(anonRes.body.data.tiktok_url, null);
      assert.strictEqual(anonRes.body.data.x_url, null);
      assert.strictEqual(
        anonRes.body.data.youtube_url,
        'https://www.youtube.com/@mateohighlights'
      );
      assert.strictEqual(
        anonRes.body.data.stats_profile_url,
        'https://www.transfermarkt.com.ar/mateo/profil/spieler/12345'
      );

      // 5. El dueño sí ve sus propios enlaces
      const ownerRes = await request(app)
        .get('/api/players/me')
        .set('Authorization', `Bearer ${playerToken}`);
      assert.strictEqual(ownerRes.status, 200);
      assert.strictEqual(
        ownerRes.body.data.instagram_url,
        'https://www.instagram.com/mateo.futbol'
      );
    });
  });
});
