import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildApp } from './app.js';
import { createPool } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '..', 'migrations');

const port = Number(process.env.PORT || 8080);
const databaseUrl = process.env.DATABASE_URL;
const token = process.env.API_TOKEN;

if (!databaseUrl) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
if (!token) {
  console.error('API_TOKEN is required');
  process.exit(1);
}

const pool = createPool(databaseUrl);
const app = await buildApp({
  pool,
  token,
  runMigrations: true,
  migrationsDir,
});

async function shutdown(signal) {
  app.log.info({ signal }, 'shutting down');
  try {
    await app.close();
  } finally {
    await pool.end();
    process.exit(0);
  }
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

try {
  await app.listen({ host: '0.0.0.0', port });
} catch (error) {
  app.log.error(error, 'failed to start');
  await pool.end();
  process.exit(1);
}
