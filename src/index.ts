import { app } from './app';
import { ENV } from './config/env';
import { seedDemoDataIfEmpty } from './db/seed-demo';
import { runMigrations } from './db/migrate';
import { logger } from './utils/logger';

const server = app.listen(ENV.PORT, async () => {
  logger.info(`Servidor de Jugador Libre API corriendo en http://localhost:${ENV.PORT}`, {
    port: ENV.PORT,
    env: ENV.NODE_ENV,
  });
  try {
    await runMigrations();
    await seedDemoDataIfEmpty();
  } catch (err) {
    logger.error('Error inicializando base de datos / seed demo', err);
  }
});

export default server;
