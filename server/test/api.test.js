import assert from 'node:assert/strict';
import test from 'node:test';

import { buildApp } from '../src/app.js';
import { createPool } from '../src/db.js';

const connectionString = process.env.TEST_DATABASE_URL;
const skip = connectionString ? false : 'TEST_DATABASE_URL is not set';

test('api integration', { skip }, async (t) => {
  const pool = createPool(connectionString);
  const app = await buildApp({
    pool,
    token: 'test-token',
    runMigrations: true,
    migrationsDir: new URL('../migrations', import.meta.url).pathname,
    logger: false,
  });

  const auth = { authorization: 'Bearer test-token' };
  const writeHeaders = { ...auth, 'x-author': 'Вася' };

  t.after(async () => {
    await pool.query("delete from listings where external_id like 'test-%'");
    await app.close();
    await pool.end();
  });

  await t.test('rejects missing token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, 'unauthorized');
  });

  await t.test('health works with token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health', headers: auth });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true, db: true });
  });

  await t.test('seen is idempotent and does not overwrite', async () => {
    const payload = {
      site: 'avito',
      external_id: 'test-1',
      url: 'https://www.avito.ru/items/test-1',
      title: 'Test listing',
    };
    const first = await app.inject({
      method: 'POST',
      url: '/api/listings/seen',
      headers: writeHeaders,
      payload,
    });
    assert.equal(first.statusCode, 200);
    assert.equal(first.json().created, true);
    assert.equal(first.json().listing.status, 'seen');

    const updated = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-1',
      headers: writeHeaders,
      payload: {
        url: payload.url,
        title: payload.title,
        status: 'interesting',
        comment: 'торг',
        base_updated_at: first.json().listing.updated_at,
      },
    });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().status, 'interesting');

    const second = await app.inject({
      method: 'POST',
      url: '/api/listings/seen',
      headers: writeHeaders,
      payload,
    });
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().created, false);
    assert.equal(second.json().listing.status, 'interesting');
  });

  await t.test('lookup returns only existing records', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/listings/lookup',
      headers: auth,
      payload: {
        items: [
          { site: 'avito', external_id: 'test-1' },
          { site: 'avito', external_id: 'test-missing' },
        ],
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items.length, 1);
    assert.equal(res.json().items[0].external_id, 'test-1');
  });

  await t.test('stale base_updated_at produces 409 with current listing', async () => {
    const current = await app.inject({
      method: 'GET',
      url: '/api/listings/avito/test-1',
      headers: auth,
    });
    const res = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-1',
      headers: { ...writeHeaders, 'x-author': 'Петя' },
      payload: {
        url: 'https://www.avito.ru/items/test-1',
        title: 'Test listing',
        status: 'rejected',
        comment: null,
        base_updated_at: '2020-01-01T00:00:00.000Z',
      },
    });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'conflict');
    assert.equal(res.json().listing.status, current.json().status);
  });

  await t.test('create with base null conflicts when record exists', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-1',
      headers: writeHeaders,
      payload: {
        url: 'https://www.avito.ru/items/test-1',
        status: 'bought',
        base_updated_at: null,
      },
    });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'conflict');
  });
});
