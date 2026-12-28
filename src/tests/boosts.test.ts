import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { BoostRepository } from '../repositories/boost.repository';
import { createBoostRouter } from '../routes/boost.routes';
import { MemoryPlayerRepository } from '../repositories/player.repository';
import { MemoryJobRepository } from '../repositories/job.repository';
import { MemoryScoutRepository } from '../repositories/scout.repository';
import { MemoryUserRepository } from '../repositories/user.repository';
import { MemoryNotificationRepository } from '../repositories/notification.repository';
import { PlayerService } from '../services/player.service';
import { JobService } from '../services/job.service';
import { EmailService } from '../services/email.service';
import { ENV } from '../config/env';

describe('⭐ POSICIONAMIENTO TOP 15 EN PRIMERA PÁGINA (4 DIRECTORIOS: EMPLEOS, JUGADORES, JUGADORAS, STAFF)', () => {
  function setupTestContext() {
    const userRepo = new MemoryUserRepository();
    const playerRepo = new MemoryPlayerRepository();
    const scoutRepo = new MemoryScoutRepository();
    const jobRepo = new MemoryJobRepository(async (sid) => scoutRepo.getProfileById(sid));
    const notificationRepo = new MemoryNotificationRepository();
    const emailService = new EmailService();
    const boostRepo = new BoostRepository({
      forceMemory: true,
      playerRepo,
      jobRepo,
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/boosts',
      createBoostRouter({
        repo: boostRepo,
        playerRepo,
        jobRepo,
        scoutRepo,
        userRepo,
        notificationRepo,
        emailService,
      })
    );

    const playerService = new PlayerService(playerRepo, userRepo);
    const jobService = new JobService(jobRepo, scoutRepo, playerRepo);

    const signToken = (id: string, email: string, role: string) =>
      jwt.sign({ id, email, role }, ENV.JWT_SECRET, { expiresIn: '1h' });

    return {
      app,
      userRepo,
      playerRepo,
      scoutRepo,
      jobRepo,
      notificationRepo,
      boostRepo,
      playerService,
      jobService,
      signToken,
    };
  }

  it('Expone planes ($10.000 ARS / 30d y $6.000 ARS / 14d) y 15 plazas libres por cada uno de los 4 directorios', async () => {
    const { app } = setupTestContext();

    const res = await request(app).get('/api/boosts/plans');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.maxSlotsPerDirectory, 15);
    assert.equal(res.body.data.plans.length, 2);
    assert.equal(res.body.data.plans[0].amountArs, 10000);
    assert.equal(res.body.data.plans[0].durationDays, 30);
    assert.equal(res.body.data.plans[1].amountArs, 6000);
    assert.equal(res.body.data.plans[1].durationDays, 14);
    assert.equal(res.body.data.directories.empleos.availableSlots, 15);
    assert.equal(res.body.data.directories.jugadores.availableSlots, 15);
    assert.equal(res.body.data.directories.jugadoras.availableSlots, 15);
    assert.equal(res.body.data.directories.profesionales.availableSlots, 15);
  });

  it('Bloquea checkout si el futbolista no completó su ficha técnica o el club no eligió convocatoria activa', async () => {
    const { app, userRepo, signToken } = setupTestContext();

    const playerUser = await userRepo.create({
      email: 'sinficha@test.com',
      passwordHash: 'hash',
      role: 'player',
      firstName: 'Sin',
      lastName: 'Ficha',
    });
    const playerToken = signToken(playerUser.id, playerUser.email, 'player');

    const resPlayer = await request(app)
      .post('/api/boosts/checkout')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ planId: '30d' });
    assert.equal(resPlayer.status, 400);
    assert.match(resPlayer.body.message, /ficha técnica/i);

    const scoutUser = await userRepo.create({
      email: 'club@test.com',
      passwordHash: 'hash',
      role: 'scout',
      organizationName: 'Club Test',
    });
    const scoutToken = signToken(scoutUser.id, scoutUser.email, 'scout');

    const resScout = await request(app)
      .post('/api/boosts/checkout')
      .set('Authorization', `Bearer ${scoutToken}`)
      .send({ planId: '30d' });
    assert.equal(resScout.status, 400);
    assert.match(resScout.body.message, /convocatoria/i);
  });

  it('Posiciona perfiles destacados en las primeras filas de /jugadores, /jugadoras y /profesionales, y convocatorias en /empleos', async () => {
    const {
      app,
      userRepo,
      playerRepo,
      scoutRepo,
      jobRepo,
      playerService,
      jobService,
      signToken,
    } = setupTestContext();

    const adminToken = signToken('admin-1', 'admin@jugadorlibre.com', 'admin');

    // 1. Crear dos jugadores masculinos: uno viejo (que será destacado) y uno más reciente (normal)
    const uOld = await userRepo.create({
      email: 'viejo_destacado@test.com',
      passwordHash: 'hash',
      role: 'player',
      firstName: 'Lucas',
      lastName: 'Destacado',
    });
    await playerRepo.createOrUpdateProfile(uOld.id, {
      firstName: 'Lucas',
      lastName: 'Destacado',
      gender: 'masculino',
      birthDate: '2003-04-12',
      primaryPosition: 'Delantero Centro',
      nationality: 'Argentina',
      currentCity: 'Rosario',
      currentCountry: 'Argentina',
      isActiveSearch: true,
    });

    await new Promise((r) => setTimeout(r, 10));

    const uNew = await userRepo.create({
      email: 'nuevo_normal@test.com',
      passwordHash: 'hash',
      role: 'player',
      firstName: 'Mateo',
      lastName: 'Reciente',
    });
    await playerRepo.createOrUpdateProfile(uNew.id, {
      firstName: 'Mateo',
      lastName: 'Reciente',
      gender: 'masculino',
      birthDate: '2004-06-10',
      primaryPosition: 'Extremo Derecho',
      nationality: 'Argentina',
      currentCity: 'Córdoba',
      currentCountry: 'Argentina',
      isActiveSearch: true,
    });

    // Antes de destacar: Mateo Reciente sale primero
    const beforeDir = await playerService.searchDirectory({ isStaff: false, gender: 'masculino' });
    assert.equal(beforeDir.items[0].first_name, 'Mateo');
    assert.equal(beforeDir.items[0].is_featured, false);

    // Activar boost para Lucas Destacado
    const boostRes = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userEmail: 'viejo_destacado@test.com', planId: '30d' });
    assert.equal(boostRes.status, 201);
    assert.equal(boostRes.body.data.directoryType, 'jugadores');
    assert.equal(boostRes.body.data.paymentStatus, 'manual');

    // Después de destacar: Lucas Destacado sube al puesto #1 de la primera página!
    const afterDir = await playerService.searchDirectory({ isStaff: false, gender: 'masculino' });
    assert.equal(afterDir.items[0].first_name, 'Lucas');
    assert.equal(afterDir.items[0].is_featured, true);
    assert.ok(afterDir.items[0].featured_until);

    // 2. Jugadora femenina -> ocupa plaza en 'jugadoras' sin restar en 'jugadores'
    const uFem = await userRepo.create({
      email: 'camila@test.com',
      passwordHash: 'hash',
      role: 'player',
      firstName: 'Camila',
      lastName: 'Gómez',
    });
    await playerRepo.createOrUpdateProfile(uFem.id, {
      firstName: 'Camila',
      lastName: 'Gómez',
      gender: 'femenino',
      birthDate: '2002-09-15',
      primaryPosition: 'Volante Mixto',
      nationality: 'Argentina',
      currentCity: 'Buenos Aires',
      currentCountry: 'Argentina',
      isActiveSearch: true,
    });
    const femBoost = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userEmail: 'camila@test.com', planId: '14d' });
    assert.equal(femBoost.status, 201);
    assert.equal(femBoost.body.data.directoryType, 'jugadoras');

    // 3. Staff Técnico -> ocupa plaza en 'profesionales'
    const uStaff = await userRepo.create({
      email: 'dt@test.com',
      passwordHash: 'hash',
      role: 'staff',
      firstName: 'Diego',
      lastName: 'Entrenador',
    });
    await playerRepo.createOrUpdateProfile(uStaff.id, {
      firstName: 'Diego',
      lastName: 'Entrenador',
      birthDate: '1985-02-20',
      primaryPosition: 'Director Técnico',
      staffDepartment: 'Cuerpo Técnico y Dirección Deportiva',
      nationality: 'Argentina',
      currentCity: 'La Plata',
      currentCountry: 'Argentina',
      isActiveSearch: true,
    });
    const staffBoost = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userEmail: 'dt@test.com', planId: '30d' });
    assert.equal(staffBoost.status, 201);
    assert.equal(staffBoost.body.data.directoryType, 'profesionales');

    // 4. Convocatorias (/empleos): oferta vieja destacada sube por encima de oferta reciente
    const scoutUser = await userRepo.create({
      email: 'captacion@club.com',
      passwordHash: 'hash',
      role: 'scout',
      organizationName: 'Club Atlético Norte',
    });
    const scout = await scoutRepo.createOrUpdateProfile(scoutUser.id, {
      organizationName: 'Club Atlético Norte',
      scoutType: 'Club Oficial',
      competitionCategory: 'Primera Nacional',
      city: 'Buenos Aires',
      country: 'Argentina',
      contactPhone: '+5491144445555',
    });

    const oldJob = await jobRepo.create(scout.id, {
      title: 'Prueba Oficial Destacada 2027',
      description: 'Convocatoria oficial abierta para delanteros y extremos con pase libre.',
      positionSought: 'Delantero Centro',
      minAge: 17,
      maxAge: 23,
      locationCity: 'Buenos Aires',
      locationCountry: 'Argentina',
      compensationType: 'viaticos',
      offerType: 'prueba',
    });
    await new Promise((r) => setTimeout(r, 10));
    await jobRepo.create(scout.id, {
      title: 'Búsqueda Reciente Normal',
      description: 'Convocatoria reciente sin destacar para arqueros juveniles.',
      positionSought: 'Arquero',
      minAge: 16,
      maxAge: 20,
      locationCity: 'Buenos Aires',
      locationCountry: 'Argentina',
      compensationType: 'amateur',
      offerType: 'prueba',
    });

    const jobBoost = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ jobId: oldJob.id, planId: '30d' });
    assert.equal(jobBoost.status, 201);
    assert.equal(jobBoost.body.data.directoryType, 'empleos');

    const activeJobs = await jobService.listActiveJobs({ sortBy: 'recent' });
    assert.equal(activeJobs.items[0].id, oldJob.id);
    assert.equal(activeJobs.items[0].isFeatured, true);

    // Verificar conteo exacto de plazas libres (14 de 15 en cada uno de los 4 directorios)
    const plansRes = await request(app).get('/api/boosts/plans');
    assert.equal(plansRes.body.data.directories.jugadores.occupiedSlots, 1);
    assert.equal(plansRes.body.data.directories.jugadores.availableSlots, 14);
    assert.equal(plansRes.body.data.directories.jugadoras.occupiedSlots, 1);
    assert.equal(plansRes.body.data.directories.profesionales.occupiedSlots, 1);
    assert.equal(plansRes.body.data.directories.empleos.occupiedSlots, 1);
  });

  it('Impone el tope estricto de 15 plazas por directorio (HTTP 409 en el jugador #16) pero permite renovar a quien ya ocupa plaza', async () => {
    const { app, userRepo, playerRepo, signToken } = setupTestContext();
    const adminToken = signToken('admin-1', 'admin@jugadorlibre.com', 'admin');

    for (let i = 1; i <= 15; i++) {
      const u = await userRepo.create({
        email: `top${i}@test.com`,
        passwordHash: 'hash',
        role: 'player',
        firstName: `Jugador${i}`,
        lastName: 'Top',
      });
      await playerRepo.createOrUpdateProfile(u.id, {
        firstName: `Jugador${i}`,
        lastName: 'Top',
        gender: 'masculino',
        birthDate: '2001-05-05',
        primaryPosition: 'Mediocampista Central',
        nationality: 'Argentina',
        currentCity: 'Buenos Aires',
        currentCountry: 'Argentina',
        isActiveSearch: true,
      });

      const r = await request(app)
        .post('/api/boosts/admin/manual')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userEmail: `top${i}@test.com`, planId: '30d' });
      assert.equal(r.status, 201);
    }

    // Jugador #16 intenta entrar cuando las 15 plazas de /jugadores están llenas -> 409 Conflict
    const u16 = await userRepo.create({
      email: 'top16@test.com',
      passwordHash: 'hash',
      role: 'player',
      firstName: 'Jugador16',
      lastName: 'Espera',
    });
    await playerRepo.createOrUpdateProfile(u16.id, {
      firstName: 'Jugador16',
      lastName: 'Espera',
      gender: 'masculino',
      birthDate: '2001-05-05',
      primaryPosition: 'Defensor Central',
      nationality: 'Argentina',
      currentCity: 'Buenos Aires',
      currentCountry: 'Argentina',
      isActiveSearch: true,
    });

    const blockedRes = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userEmail: 'top16@test.com', planId: '30d' });
    assert.equal(blockedRes.status, 409);

    // Pero Jugador #1 (que ya ocupa una de las 15 plazas) SÍ puede extender su vigencia
    const renewRes = await request(app)
      .post('/api/boosts/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userEmail: 'top1@test.com', planId: '14d' });
    assert.equal(renewRes.status, 201);
  });
});
