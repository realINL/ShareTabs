import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';

import { makeAuth } from './auth.js';
import { ApiError } from './errors.js';
import { migrate } from './migrate.js';
import { healthRoutes } from './routes/health.js';
import { listingRoutes } from './routes/listings.js';

export async function buildApp({
  pool,
  token,
  runMigrations = false,
  migrationsDir,
  logger = true,
}) {
  if (!token) throw new Error('API_TOKEN is required');
  if (runMigrations && !migrationsDir) throw new Error('migrationsDir is required');

  const app = Fastify({
    logger: logger ? { level: process.env.LOG_LEVEL || 'info' } : false,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'X-Author', 'Content-Type'],
    exposedHeaders: ['X-Total-Count', 'Content-Disposition'],
    maxAge: 600,
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  if (runMigrations) {
    await migrate(pool, migrationsDir);
  }

  app.setErrorHandler((error, request, reply) => {
    let statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    let code = 'internal';
    let message = 'Internal server error';
    let extra = {};

    if (error instanceof ApiError) {
      statusCode = error.statusCode;
      code = error.code;
      message = error.message;
      extra = error.extra || {};
    } else if (statusCode === 429) {
      code = 'rate_limited';
      message = 'Too many requests';
    } else if (statusCode >= 400 && statusCode < 500) {
      code = 'validation_error';
      message = 'Invalid request';
    }

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'request failed');
    }

    reply.code(statusCode).send({ error: { code, message }, ...extra });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: { code: 'not_found', message: 'Route not found' } });
  });

  await app.register(
    async (api) => {
      api.addHook('onRequest', makeAuth(token));
      await healthRoutes(api, { pool });
      await listingRoutes(api, { pool });
    },
    { prefix: '/api' },
  );

  return app;
}
