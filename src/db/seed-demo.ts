import bcrypt from 'bcrypt';
import { defaultUserRepository } from '../repositories/user.repository';
import { defaultPlayerRepository } from '../repositories/player.repository';
import { defaultScoutRepository } from '../repositories/scout.repository';
import { defaultJobRepository } from '../repositories/job.repository';
import { logger } from '../utils/logger';

export async function seedDemoDataIfEmpty(): Promise<void> {
  const existingPlayer = await defaultUserRepository.findByEmail('jugador@test.com');
  const existingScout = await defaultUserRepository.findByEmail('club@test.com');
  const existingAdmin = await defaultUserRepository.findByEmail('admin@test.com');

  const passwordHash = await bcrypt.hash('Password2026', 10);

  if (!existingAdmin) {
    const adminUser = await defaultUserRepository.create({
      email: 'admin@test.com',
      password_hash: passwordHash,
      role: 'admin',
      first_name: 'Admin',
      last_name: 'Moderador',
      organization_name: 'Jugador Libre Oficial',
      is_active: true,
    });
    logger.info('[SEED] Usuario Administrador creado', { email: 'admin@test.com', userId: adminUser.id });
  }

  // 1. Seed Demo Player (Carlos Tevez Jr. / Ficha Completa)
  if (!existingPlayer) {
    const playerUser = await defaultUserRepository.create({
      email: 'jugador@test.com',
      password_hash: passwordHash,
      role: 'player',
      first_name: 'Carlos',
      last_name: 'Tevez',
      is_active: true,
    });

    const playerProfile = await defaultPlayerRepository.createOrUpdateProfile(playerUser.id, {
      firstName: 'Carlos',
      lastName: 'Tevez',
      birthDate: '2001-05-20',
      primaryPosition: 'Delantero Centro',
      secondaryPosition: 'Segundo Delantero',
      preferredFoot: 'Derecha',
      heightCm: 176,
      weightKg: 75,
      nationality: 'Argentina',
      currentCity: 'Buenos Aires',
      currentCountry: 'Argentina',
      hasEuPassport: true,
      canRelocate: true,
      phoneWhatsapp: '+54 9 11 5555 1234',
      bioSummary: 'Delantero potente con gran juego de espaldas y definición en el área.',
      isActiveSearch: true,
    });

    await defaultPlayerRepository.addExperience(playerProfile.id, {
      clubName: 'Club Atlético Boca Juniors',
      divisionCategory: 'Reserva AFA',
      startYear: 2022,
      endYear: 2024,
      isCurrent: false,
      achievementsNotes: 'Goleador del torneo de reserva con 14 goles.',
    });

    await defaultPlayerRepository.addExperience(playerProfile.id, {
      clubName: 'All Boys',
      divisionCategory: 'Juveniles B Nacional',
      startYear: 2018,
      endYear: 2021,
      isCurrent: false,
      achievementsNotes: 'Capitán de 5ta división.',
    });

    await defaultPlayerRepository.addVideoLink(playerProfile.id, {
      title: 'Compilado Mejores Goles y Jugadas 2024',
      provider: 'youtube',
      cleanUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      videoId: 'dQw4w9WgXcQ',
      isFeatured: true,
    });

    logger.info('[SEED] Usuario Jugador creado', { email: 'jugador@test.com', userId: playerUser.id });
  }

  // 2. Seed Demo Club/Scout (Boca Juniors Scouting / Membrete Oficial)
  let scoutUserId: string;
  if (!existingScout) {
    const scoutUser = await defaultUserRepository.create({
      email: 'club@test.com',
      password_hash: passwordHash,
      role: 'scout',
      organization_name: 'Club Atlético Boca Juniors',
      is_active: true,
    });
    scoutUserId = scoutUser.id;
    logger.info('[SEED] Usuario Club/Scout creado', { email: 'club@test.com', userId: scoutUser.id });
  } else {
    scoutUserId = existingScout.id;
  }

  // Ensure Scout Profile with Membrete is created
  let scoutProfile = await defaultScoutRepository.getProfileByUserId(scoutUserId);
  if (!scoutProfile) {
    scoutProfile = await defaultScoutRepository.createOrUpdateProfile(scoutUserId, {
      organizationName: 'Club Atlético Boca Juniors',
      scoutType: 'club',
      competitionCategory: 'Primera División / Reserva AFA',
      city: 'Buenos Aires',
      country: 'Argentina',
      websiteOrSocial: 'https://www.bocajuniors.com.ar',
      contactPhone: '+54 11 4309-4700',
      bioSummary:
        'Departamento oficial de Captación y Detección de Talentos del Club Atlético Boca Juniors. Búsqueda activa de categorías 2004 a 2010 con proyección profesional.',
    });
    logger.info('[SEED] Membrete institucional oficial creado para Boca Juniors');
  }

  // 3. Seed Demo Job Offer (Convocatoria Activa de Boca Juniors)
  if (scoutProfile) {
    const myJobs = await defaultJobRepository.findByScoutId(scoutProfile.id);
    if (myJobs.length === 0) {
      const demoJob = await defaultJobRepository.create(scoutProfile.id, {
        title: 'Búsqueda de Volante Central con marca y pase (Categorías 2004/2005)',
        description:
          'El Club Atlético Boca Juniors abre convocatoria oficial de visorías para volantes defensivos/mixtos con experiencia en juveniles de AFA o torneos federales. Se requiere buen pase de salida, lectura táctica y agresividad en la recuperación. Presentarse con apto médico y ficha técnica completa.',
        positionSought: 'Volante Central / Defensivo',
        minAge: 19,
        maxAge: 21,
        preferredFoot: 'Derecha',
        locationCity: 'Buenos Aires',
        locationCountry: 'Argentina',
        compensationType: 'viaticos',
        deadline: '2026-12-20',
      });
      logger.info('[SEED] Convocatoria demo creada', { title: demoJob.title, jobId: demoJob.id });
    }
  }
}

