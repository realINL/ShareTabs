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
  const writeHeaders = { ...auth, 'x-author': encodeURIComponent('Вася') };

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

  await t.test('lookup, seen and create fall back to url when external_id differs', async () => {
    const url = 'https://www.avito.ru/items/test-url-1';

    const created = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-url-1',
      headers: writeHeaders,
      payload: {
        url,
        title: 'URL fallback',
        status: 'seen',
        comment: null,
        base_updated_at: null,
      },
    });
    assert.equal(created.statusCode, 200);

    const lookup = await app.inject({
      method: 'POST',
      url: '/api/listings/lookup',
      headers: auth,
      payload: {
        items: [
          {
            site: 'avito',
            external_id: 'test-url-other',
            url,
          },
        ],
      },
    });
    assert.equal(lookup.statusCode, 200);
    assert.equal(lookup.json().items.length, 1);
    assert.equal(lookup.json().items[0].external_id, 'test-url-1');

    const seen = await app.inject({
      method: 'POST',
      url: '/api/listings/seen',
      headers: writeHeaders,
      payload: {
        site: 'avito',
        external_id: 'test-url-other',
        url,
        title: 'URL fallback',
      },
    });
    assert.equal(seen.statusCode, 200);
    assert.equal(seen.json().created, false);
    assert.equal(seen.json().listing.external_id, 'test-url-1');

    const lookupWithQuery = await app.inject({
      method: 'POST',
      url: '/api/listings/lookup',
      headers: auth,
      payload: {
        items: [
          {
            site: 'avito',
            external_id: 'test-url-other-2',
            url: url + '?checkIn=2026-12-26&context=abc',
          },
        ],
      },
    });
    assert.equal(lookupWithQuery.statusCode, 200);
    assert.equal(lookupWithQuery.json().items.length, 1);
    assert.equal(lookupWithQuery.json().items[0].external_id, 'test-url-1');

    const urlWithQuery = 'https://www.avito.ru/items/test-url-2?checkIn=2026-12-26';
    const createdWithQuery = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-url-2',
      headers: writeHeaders,
      payload: {
        url: urlWithQuery,
        title: 'URL key',
        status: 'seen',
        comment: null,
        base_updated_at: null,
      },
    });
    assert.equal(createdWithQuery.statusCode, 200);

    const lookupWithoutQuery = await app.inject({
      method: 'POST',
      url: '/api/listings/lookup',
      headers: auth,
      payload: {
        items: [
          {
            site: 'avito',
            external_id: 'test-url-other-3',
            url: 'https://www.avito.ru/items/test-url-2',
          },
        ],
      },
    });
    assert.equal(lookupWithoutQuery.statusCode, 200);
    assert.equal(lookupWithoutQuery.json().items.length, 1);
    assert.equal(lookupWithoutQuery.json().items[0].external_id, 'test-url-2');

    const conflict = await app.inject({
      method: 'PUT',
      url: '/api/listings/avito/test-url-other',
      headers: writeHeaders,
      payload: {
        url,
        title: 'URL fallback',
        status: 'contacted',
        comment: null,
        base_updated_at: null,
      },
    });
    assert.equal(conflict.statusCode, 409);
    assert.equal(conflict.json().listing.external_id, 'test-url-1');
  });

  await t.test('export filters by status and returns csv or json', async () => {
    async function create(id, status, author = 'Вася') {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/listings/avito/' + id,
        headers: { ...writeHeaders, 'x-author': encodeURIComponent(author) },
        payload: {
          url: 'https://www.avito.ru/items/' + id,
          title: id,
          status,
          comment: null,
          base_updated_at: null,
        },
      });
      assert.equal(res.statusCode, 200);
    }

    await create('test-export-1', 'contacted', 'Илья');
    await create('test-export-2', 'bought');
    await create('test-export-3', 'contacted');

    const csv = await app.inject({
      method: 'GET',
      url: '/api/listings/export?status=contacted&format=csv',
      headers: auth,
    });
    assert.equal(csv.statusCode, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.equal(csv.headers['x-total-count'], '2');
    assert.ok(csv.body.startsWith('\uFEFF'));
    assert.match(csv.body, /"status_label"/);
    assert.match(csv.body, /"Написали"/);
    assert.match(csv.body, /test-export-1/);
    assert.match(csv.body, /"Илья"/);
    assert.match(csv.body, /test-export-3/);
    assert.doesNotMatch(csv.body, /test-export-2/);

    const json = await app.inject({
      method: 'GET',
      url: '/api/listings/export?status=bought&site=avito&format=json',
      headers: auth,
    });
    assert.equal(json.statusCode, 200);
    assert.equal(json.headers['x-total-count'], '1');
    assert.equal(json.json().items.length, 1);
    assert.equal(json.json().items[0].external_id, 'test-export-2');

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/listings/export?status=new',
      headers: auth,
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.json().error.code, 'validation_error');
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
      headers: { ...writeHeaders, 'x-author': encodeURIComponent('Петя') },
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
