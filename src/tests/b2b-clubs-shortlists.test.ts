import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryPlayerRepository } from '../repositories/player.repository';
import { MemoryShortlistRepository } from '../repositories/shortlist.repository';
import { ScoutService } from '../services/scout.service';
import { PlayerService } from '../services/player.service';
import { createShortlistRouter } from '../routes/shortlist.routes';

describe('🏟️ CRECIMIENTO B2B: DIRECTORIO DE CLUBES Y CARPETAS COMPARTIBLES (SHORTLISTS)', () => {
  it('MemoryScoutRepository.listPublicDirectory excluye agregador interno, filtra sin tildes y prioriza verificados', async () => {
    const userRepo = new MemoryUserRepository();
    const scoutRepo = new MemoryScoutRepository(async (uid) => userRepo.findById(uid));
    const scoutService = new ScoutService(scoutRepo, userRepo);

    await scoutRepo.createOrUpdateProfile('u-agg', {
      organizationName: 'Jugador Libre Oficial',
      scoutType: 'club',
      city: 'Buenos Aires',
      country: 'Argentina',
    });

    const bochum = await scoutRepo.createOrUpdateProfile('u-bochum', {
      organizationName: 'Bochum Football Academy',
      scoutType: 'academia',
      competitionCategory: 'Youth Bundesliga / International',
      city: 'Bochum',
      country: 'Alemania',
    });
    await scoutRepo.verifyProfile(bochum.id);

    await scoutRepo.createOrUpdateProfile('u-cordoba', {
      organizationName: 'Club Atlético Belgrano Juveniles',
      scoutType: 'club',
      competitionCategory: 'AFA',
      city: 'Córdoba',
      country: 'Argentina',
    });

    const all = await scoutService.listPublicDirectory({});
    assert.equal(all.total, 2, 'Debe excluir Jugador Libre Oficial');
    assert.equal(all.items[0].organizationName, 'Bochum Football Academy', 'Verificado primero');

    const byAccentless = await scoutService.listPublicDirectory({ q: 'atletico cordoba' });
    assert.equal(byAccentless.total, 1);
    assert.equal(byAccentless.items[0].city, 'Córdoba');

    const onlyVer = await scoutService.listPublicDirectory({ onlyVerified: true });
    assert.equal(onlyVer.total, 1);
    assert.equal(onlyVer.items[0].organizationName, 'Bochum Football Academy');
  });

  it('Shortlist API crea carpetas compartibles, hidrata perfiles respetando privacidad y protege borrado por dueño', async () => {
    const userRepo = new MemoryUserRepository();
    const playerRepo = new MemoryPlayerRepository();
    const scoutRepo = new MemoryScoutRepository(async (uid) => userRepo.findById(uid));
    const shortlistRepo = new MemoryShortlistRepository();
    const playerService = new PlayerService(playerRepo, userRepo);

    const scoutUser = await userRepo.create({
      email: 'dt@clubtest.com',
      password_hash: 'hash',
      role: 'scout',
      first_name: 'Carlos',
      last_name: 'Bianchi',
      organization_name: 'CA Vélez',
    });
    await scoutRepo.createOrUpdateProfile(scoutUser.id, {
      organizationName: 'CA Vélez Sarsfield',
      scoutType: 'club',
      city: 'Buenos Aires',
      country: 'Argentina',
    });

    const otherUser = await userRepo.create({
      email: 'otro@club.com',
      password_hash: 'hash',
      role: 'scout',
      first_name: 'Otro',
      last_name: 'Scout',
    });

    const p1User = await userRepo.create({
      email: 'arq1@player.com',
      password_hash: 'hash',
      role: 'player',
      first_name: 'Emiliano',
      last_name: 'Martínez',
    });
    const p1 = await playerService.saveProfile(p1User.id, {
      firstName: 'Emiliano',
      lastName: 'Martínez',
      birthDate: '2005-09-02',
      primaryPosition: 'Arquero',
      preferredFoot: 'Derecha',
      heightCm: 193,
      weightKg: 88,
      nationality: 'Argentina',
      currentCity: 'Mar del Plata',
      currentCountry: 'Argentina',
      hasEuPassport: true,
      canRelocate: true,
    });

    const pHiddenUser = await userRepo.create({
      email: 'hidden@player.com',
      password_hash: 'hash',
      role: 'player',
      first_name: 'Jugador',
      last_name: 'Oculto',
    });
    const pHidden = await playerService.saveProfile(pHiddenUser.id, {
      firstName: 'Jugador',
      lastName: 'Oculto',
      birthDate: '2006-04-10',
      primaryPosition: 'Delantero Centro',
      preferredFoot: 'Izquierda',
      heightCm: 180,
      weightKg: 75,
      nationality: 'Argentina',
      currentCity: 'Rosario',
      currentCountry: 'Argentina',
      consentDirectoryVisibility: false,
    });

    const app = express();
    app.use(express.json());
    app.use('/api/shortlists', createShortlistRouter({ shortlistRepo, playerService, scoutRepo }));

    const server = app.listen(0);
    const port = (server.address() as any).port;
    const base = `http://127.0.0.1:${port}/api/shortlists`;

    const scoutToken = jwt.sign(
      { id: scoutUser.id, email: scoutUser.email, role: scoutUser.role },
      ENV.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const otherToken = jwt.sign(
      { id: otherUser.id, email: otherUser.email, role: otherUser.role },
      ENV.JWT_SECRET,
      { expiresIn: '1h' }
    );

    try {
      // Crear carpeta autenticada (toma clubName de scoutRepo automáticamente)
      const createRes = await fetch(base, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${scoutToken}`,
        },
        body: JSON.stringify({
          title: 'Terna Arqueros Pretemporada 2027',
          notes: 'Prioridad altura > 1.90m y pasaporte UE',
          playerIds: [p1.id, p1.id, pHidden.id],
        }),
      });
      assert.equal(createRes.status, 201);
      const createdBody: any = await createRes.json();
      assert.equal(createdBody.success, true);
      assert.equal(createdBody.data.clubName, 'CA Vélez Sarsfield');
      assert.equal(createdBody.data.playersCount, 2);

      const slug = createdBody.data.slug;
      const shortlistId = createdBody.data.id;

      // Consultar carpeta pública por slug: hidrata p1 y filtra pHidden (consent_directory_visibility: false)
      const publicRes = await fetch(`${base}/${slug}`);
      assert.equal(publicRes.status, 200);
      const publicBody: any = await publicRes.json();
      assert.equal(publicBody.data.players.length, 1);
      assert.equal(publicBody.data.players[0].first_name, 'Emiliano');

      // Listar /mine
      const mineRes = await fetch(`${base}/mine`, {
        headers: { Authorization: `Bearer ${scoutToken}` },
      });
      assert.equal(mineRes.status, 200);
      const mineBody: any = await mineRes.json();
      assert.equal(mineBody.data.length, 1);

      // Otro usuario NO puede borrarla (403)
      const forbiddenDel = await fetch(`${base}/${shortlistId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${otherToken}` },
      });
      assert.equal(forbiddenDel.status, 403);

      // El dueño SÍ puede borrarla (200)
      const okDel = await fetch(`${base}/${shortlistId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${scoutToken}` },
      });
      assert.equal(okDel.status, 200);
    } finally {
      server.close();
    }
  });
});
