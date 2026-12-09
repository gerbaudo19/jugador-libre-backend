import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerService } from '../services/player.service';
import { MemoryPlayerRepository } from '../repositories/player.repository';
import { savePlayerProfileSchema } from '../utils/player-validation';

describe('🏆 EPIC 07: Búsqueda Inversa y Contacto Directo', () => {
  let playerRepo: MemoryPlayerRepository;
  let playerService: PlayerService;

  beforeEach(() => {
    playerRepo = new MemoryPlayerRepository();
    playerService = new PlayerService(playerRepo);
  });

  describe('US-7.2: Contacto Rápido vía WhatsApp ($0 Costo de Mensajería)', () => {
    describe('CA 7.2.2: Validación de teléfono internacional en formato E.164', () => {
      it('debe aceptar números válidos en formato E.164 (+[1-9] seguido de 6 a 14 dígitos)', () => {
        const validNumbers = [
          '+5491112345678', // Argentina
          '+34612345678',   // España
          '+5511999998888', // Brasil
          '+12025550123',   // EE.UU.
          '+525512345678',  // México
        ];

        for (const num of validNumbers) {
          const res = savePlayerProfileSchema.safeParse({
            firstName: 'Juan',
            lastName: 'Pérez',
            birthDate: '2000-01-01',
            primaryPosition: 'Delantero Centro',
            preferredFoot: 'Derecha',
            heightCm: 182,
            weightKg: 77,
            nationality: 'Argentina',
            currentCity: 'Rosario',
            currentCountry: 'Argentina',
            phoneWhatsapp: num,
          });
          assert.equal(res.success, true);
        }
      });

      it('debe rechazar números que no cumplan el formato internacional E.164', () => {
        const invalidNumbers = [
          '1112345678',      // Falta el + y código de país
          '011-1234-5678',   // Formato local con guiones
          '+0123456789',     // Comienza con +0 (inválido según E.164)
          '+54',             // Demasiado corto (menos de 7 dígitos en total)
          'telefono',        // Letras
        ];

        for (const num of invalidNumbers) {
          const res = savePlayerProfileSchema.safeParse({
            firstName: 'Juan',
            lastName: 'Pérez',
            birthDate: '2000-01-01',
            primaryPosition: 'Delantero Centro',
            preferredFoot: 'Derecha',
            heightCm: 182,
            weightKg: 77,
            nationality: 'Argentina',
            currentCity: 'Rosario',
            currentCountry: 'Argentina',
            phoneWhatsapp: num,
          });
          assert.equal(res.success, false);
          if (!res.success) {
            assert.ok(res.error.issues[0].message.includes('+5491112345678'));
          }
        }
      });

      it('debe permitir campo de teléfono vacío o nulo', () => {
        const resNull = savePlayerProfileSchema.safeParse({
          firstName: 'Juan',
          lastName: 'Pérez',
          birthDate: '2000-01-01',
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 182,
          weightKg: 77,
          nationality: 'Argentina',
          currentCity: 'Rosario',
          currentCountry: 'Argentina',
          phoneWhatsapp: null,
        });
        assert.equal(resNull.success, true);

        const resEmpty = savePlayerProfileSchema.safeParse({
          firstName: 'Juan',
          lastName: 'Pérez',
          birthDate: '2000-01-01',
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 182,
          weightKg: 77,
          nationality: 'Argentina',
          currentCity: 'Rosario',
          currentCountry: 'Argentina',
          phoneWhatsapp: '',
        });
        assert.equal(resEmpty.success, true);
      });
    });

    describe('CA 7.2.1: Generación de enlace wa.me preconfigurado', () => {
      it('debe generar el enlace con wa.me, número limpio y texto predeterminado', () => {
        const link = playerService.generateWhatsAppLink(
          '+54 9 11 1234-5678',
          'Mateo Retegui'
        );
        assert.ok(link.includes('https://wa.me/5491112345678?text='));
        assert.ok(decodeURIComponent(link).includes('Hola Mateo Retegui, vimos tu perfil en Jugador Libre'));
      });

      it('debe incluir título de oferta y nombre de club si están disponibles', () => {
        const link = playerService.generateWhatsAppLink(
          '+34612345678',
          'Enzo Fernández',
          'Delantero Sub-23',
          'Club Atlético Tigre'
        );
        const decoded = decodeURIComponent(link);
        assert.ok(link.includes('https://wa.me/34612345678?text='));
        assert.ok(decoded.includes('vimos tu perfil en Jugador Libre para la búsqueda Delantero Sub-23 de Club Atlético Tigre'));
      });
    });
  });

  describe('US-7.1: Explorador de Jugadores Libres (Scouting Proactivo)', () => {
    describe('CA 7.1.2: Privacidad de datos personales (WhatsApp oculto para anónimos)', () => {
      it('debe ocultar el teléfono si el visitante es anónimo o no es scout/admin', async () => {
        const profile = await playerService.saveProfile('user-player-1', {
          firstName: 'Julián',
          lastName: 'Álvarez',
          birthDate: '2000-01-31',
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 170,
          weightKg: 71,
          nationality: 'Argentina',
          currentCity: 'Calchín',
          currentCountry: 'Argentina',
          phoneWhatsapp: '+5491199887766',
        });

        // Visitante anónimo
        const publicAnonymous = await playerService.getPublicProfile(profile.id, undefined);
        assert.equal(publicAnonymous.can_view_contact, false);
        assert.equal(publicAnonymous.phone_whatsapp, null);

        // Visitante jugador de otro perfil
        const otherPlayer = await playerService.getPublicProfile(profile.id, {
          id: 'user-other-player',
          role: 'player',
        });
        assert.equal(otherPlayer.can_view_contact, false);
        assert.equal(otherPlayer.phone_whatsapp, null);
      });

      it('debe mostrar el teléfono si el visitante es un scout registrado o admin', async () => {
        const profile = await playerService.saveProfile('user-player-1', {
          firstName: 'Julián',
          lastName: 'Álvarez',
          birthDate: '2000-01-31',
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 170,
          weightKg: 71,
          nationality: 'Argentina',
          currentCity: 'Calchín',
          currentCountry: 'Argentina',
          phoneWhatsapp: '+5491199887766',
        });

        // Visitante scout
        const scoutView = await playerService.getPublicProfile(profile.id, {
          id: 'user-scout-1',
          role: 'scout',
        });
        assert.equal(scoutView.can_view_contact, true);
        assert.equal(scoutView.phone_whatsapp, '+5491199887766');

        // Dueño del perfil
        const ownerView = await playerService.getPublicProfile(profile.id, {
          id: 'user-player-1',
          role: 'player',
        });
        assert.equal(ownerView.can_view_contact, true);
        assert.equal(ownerView.phone_whatsapp, '+5491199887766');
      });
    });

    describe('CA 7.1.1: Directorio público de talentos con filtros', () => {
      beforeEach(async () => {
        // Registrar varios futbolistas para probar filtros
        await playerService.saveProfile('p1', {
          firstName: 'Lucas',
          lastName: 'Zurdo',
          birthDate: '2004-05-10', // 20-22 años
          primaryPosition: 'Lateral Izquierdo',
          preferredFoot: 'Izquierda',
          heightCm: 176,
          weightKg: 70,
          nationality: 'Argentina',
          currentCity: 'Rosario',
          currentCountry: 'Argentina',
          hasEuPassport: true,
          canRelocate: true,
          phoneWhatsapp: '+5491122334455',
        });

        await playerService.saveProfile('p2', {
          firstName: 'Gabriel',
          lastName: 'Torre',
          birthDate: '1998-03-15', // 26-28 años
          primaryPosition: 'Defensa Central',
          preferredFoot: 'Derecha',
          heightCm: 192,
          weightKg: 85,
          nationality: 'Uruguay',
          currentCity: 'Montevideo',
          currentCountry: 'Uruguay',
          hasEuPassport: false,
          canRelocate: true,
          phoneWhatsapp: '+59899123456',
        });

        await playerService.saveProfile('p3', {
          firstName: 'Tomás',
          lastName: 'Enganche',
          birthDate: '2006-08-20', // 18-20 años
          primaryPosition: 'Mediocentro Ofensivo',
          preferredFoot: 'Ambidiestro',
          heightCm: 172,
          weightKg: 65,
          nationality: 'Argentina',
          currentCity: 'Córdoba',
          currentCountry: 'Argentina',
          hasEuPassport: false,
          canRelocate: false,
          phoneWhatsapp: '+5493511234567',
        });
      });

      it('debe filtrar por posición', async () => {
        const res = await playerService.searchDirectory({ primaryPosition: 'Lateral' });
        assert.equal(res.total, 1);
        assert.equal(res.items[0].first_name, 'Lucas');
      });

      it('debe filtrar por pierna hábil', async () => {
        const resLeft = await playerService.searchDirectory({ preferredFoot: 'Izquierda' });
        assert.equal(resLeft.total, 1);
        assert.equal(resLeft.items[0].first_name, 'Lucas');

        const resAmbi = await playerService.searchDirectory({ preferredFoot: 'Ambidiestro' });
        assert.equal(resAmbi.total, 1);
        assert.equal(resAmbi.items[0].first_name, 'Tomás');
      });

      it('debe filtrar por altura mínima', async () => {
        const resTall = await playerService.searchDirectory({ minHeight: 185 });
        assert.equal(resTall.total, 1);
        assert.equal(resTall.items[0].first_name, 'Gabriel');
      });

      it('debe filtrar por rango de edad', async () => {
        // Joven Sub-21
        const resYoung = await playerService.searchDirectory({ maxAge: 20 });
        assert.equal(resYoung.total, 1);
        assert.equal(resYoung.items[0].first_name, 'Tomás');

        // Mayor de 24
        const resOlder = await playerService.searchDirectory({ minAge: 24 });
        assert.equal(resOlder.total, 1);
        assert.equal(resOlder.items[0].first_name, 'Gabriel');
      });

      it('debe filtrar por ubicación geográfica', async () => {
        const resUru = await playerService.searchDirectory({ country: 'Uruguay' });
        assert.equal(resUru.total, 1);
        assert.equal(resUru.items[0].first_name, 'Gabriel');

        const resRosario = await playerService.searchDirectory({ city: 'Rosario' });
        assert.equal(resRosario.total, 1);
        assert.equal(resRosario.items[0].first_name, 'Lucas');
      });

      it('debe aplicar la política de privacidad de teléfono en los resultados del directorio', async () => {
        // Anónimo: teléfono oculto
        const anonRes = await playerService.searchDirectory({});
        assert.equal(anonRes.total, 3);
        for (const item of anonRes.items) {
          assert.equal(item.can_view_contact, false);
          assert.equal(item.phone_whatsapp, null);
        }

        // Scout: teléfono visible
        const scoutRes = await playerService.searchDirectory({}, { id: 'scout-1', role: 'scout' });
        assert.equal(scoutRes.total, 3);
        for (const item of scoutRes.items) {
          assert.equal(item.can_view_contact, true);
          assert.notEqual(item.phone_whatsapp, null);
        }
      });

      it('debe filtrar estrictamente por rama masculina y femenina (DT-27)', async () => {
        await playerService.saveProfile('p4-fem', {
          firstName: 'Camila',
          lastName: 'Gómez',
          birthDate: '2003-04-12',
          gender: 'femenino',
          primaryPosition: 'Delantero Centro',
          preferredFoot: 'Derecha',
          heightCm: 168,
          weightKg: 60,
          nationality: 'Argentina',
          currentCity: 'Buenos Aires',
          currentCountry: 'Argentina',
          phoneWhatsapp: '+5491199887766',
        });

        const femRes = await playerService.searchDirectory({ gender: 'femenino' });
        assert.equal(femRes.total, 1);
        assert.equal(femRes.items[0].first_name, 'Camila');
        assert.equal(femRes.items[0].gender, 'femenino');

        const mascRes = await playerService.searchDirectory({ gender: 'masculino' });
        assert.equal(mascRes.total, 3);
        assert.equal(mascRes.items.some((p) => p.first_name === 'Camila'), false);
      });
    });
  });
});
