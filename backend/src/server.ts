import { buildApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/client.js';
import { startReservationSweeper } from './modules/orders/reservations.js';
import { redis } from './shared/redis.js';

const app = await buildApp();
const stopSweeper = startReservationSweeper(app.log);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 10_000).unref();
  try {
    await app.close(); // stop accepting requests, drain in-flight ones
    await stopSweeper();
    await Promise.allSettled([pool.end(), redis.quit()]);
    clearTimeout(force);
    process.exit(0);
  } catch (err) {
    app.log.error({ err }, 'error during shutdown');
    process.exit(1);
  }
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => app.log.error({ err }, 'unhandled rejection'));

try {
  await app.listen({ host: env.HOST, port: env.PORT });
  app.log.info(`API docs at http://localhost:${env.PORT}/docs`);
} catch (err) {
  app.log.fatal({ err }, 'failed to start');
  process.exit(1);
}
