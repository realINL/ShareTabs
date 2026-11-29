import { ApiError } from '../errors.js';
import { listingsToCsv } from '../csv.js';
import {
  parseBaseUpdatedAt,
  parseComment,
  parseExportFormat,
  parseExternalId,
  parseLookupBody,
  parseSite,
  parseSiteFilter,
  parseStatus,
  parseStatusFilter,
  parseTitle,
  parseUrl,
  requireAuthor,
} from '../validate.js';

const COLUMNS =
  'site, external_id, url, title, status, comment, author, created_at, updated_at';

async function findListing(pool, site, externalId) {
  const { rows } = await pool.query(
    `select ${COLUMNS} from listings where site = $1 and external_id = $2`,
    [site, externalId],
  );
  return rows[0] || null;
}

export async function listingRoutes(app, { pool }) {
  app.get('/listings/export', async (request, reply) => {
    const statuses = parseStatusFilter(request.query.status);
    const site = parseSiteFilter(request.query.site);
    const format = parseExportFormat(request.query.format);

    const where = [];
    const params = [];
    if (statuses) {
      params.push(statuses);
      where.push(`status = any($${params.length})`);
    }
    if (site) {
      params.push(site);
      where.push(`site = $${params.length}`);
    }

    const sql =
      `select ${COLUMNS} from listings` +
      (where.length ? ' where ' + where.join(' and ') : '') +
      ' order by updated_at desc';

    const { rows } = await pool.query(sql, params);
    reply.header('X-Total-Count', String(rows.length));

    if (format === 'json') {
      return { items: rows };
    }

    const today = new Date().toISOString().slice(0, 10);
    reply.type('text/csv; charset=utf-8');
    reply.header(
      'Content-Disposition',
      `attachment; filename="sharetabs-${today}.csv"`,
    );
    return '\uFEFF' + listingsToCsv(rows);
  });

  app.post('/listings/lookup', async (request) => {
    const items = parseLookupBody(request.body);
    if (items.length === 0) return { items: [] };

    const params = [];
    const keyTuples = [];
    const urlConditions = [];

    for (const item of items) {
      params.push(item.site, item.externalId);
      const n = params.length;
      keyTuples.push(`($${n - 1}, $${n})`);
    }

    for (const item of items) {
      if (!item.url) continue;
      params.push(item.site, item.url);
      const n = params.length;
      urlConditions.push(
        `(site = $${n - 1} and url_key = split_part($${n}, '?', 1))`,
      );
    }

    let where = `(site, external_id) in (${keyTuples.join(', ')})`;
    if (urlConditions.length > 0) {
      where += ' or ' + urlConditions.join(' or ');
    }

    const { rows } = await pool.query(
      `select ${COLUMNS} from listings where ${where}`,
      params,
    );

    return { items: rows };
  });

  app.get('/listings/:site/:external_id', async (request) => {
    const site = parseSite(request.params.site);
    const externalId = parseExternalId(request.params.external_id);
    const listing = await findListing(pool, site, externalId);
    if (!listing) throw new ApiError(404, 'not_found', 'Listing not found');
    return listing;
  });

  app.post('/listings/seen', async (request) => {
    const author = requireAuthor(request.headers['x-author']);
    const body = request.body || {};
    const site = parseSite(body.site);
    const externalId = parseExternalId(body.external_id);
    const url = parseUrl(body.url, true);
    const title = parseTitle(body.title);

    const existing = await pool.query(
      `select ${COLUMNS} from listings
       where site = $1 and (external_id = $2 or url_key = split_part($3, '?', 1))
       order by updated_at desc
       limit 1`,
      [site, externalId, url],
    );
    if (existing.rows[0]) {
      return { created: false, listing: existing.rows[0] };
    }

    const inserted = await pool.query(
      `insert into listings (site, external_id, url, title, status, author)
       values ($1, $2, $3, $4, 'seen', $5)
       on conflict (site, external_id) do nothing
       returning ${COLUMNS}`,
      [site, externalId, url, title, author],
    );

    if (inserted.rows[0]) {
      return { created: true, listing: inserted.rows[0] };
    }

    const conflict = await findListing(pool, site, externalId);
    if (!conflict) throw new ApiError(500, 'internal', 'Listing vanished during insert');
    return { created: false, listing: conflict };
  });

  app.put('/listings/:site/:external_id', async (request) => {
    const author = requireAuthor(request.headers['x-author']);
    const site = parseSite(request.params.site);
    const externalId = parseExternalId(request.params.external_id);
    const body = request.body || {};

    const url = parseUrl(body.url, true);
    const title = parseTitle(body.title);
    const status = parseStatus(body.status);
    const comment = parseComment(body.comment);

    if (!Object.prototype.hasOwnProperty.call(body, 'base_updated_at')) {
      throw new ApiError(400, 'validation_error', 'base_updated_at is required (null for create)');
    }
    const base = parseBaseUpdatedAt(body.base_updated_at);

    if (base === null) {
      const existing = await pool.query(
        `select ${COLUMNS} from listings
         where site = $1 and (external_id = $2 or url_key = split_part($3, '?', 1))
         order by updated_at desc
         limit 1`,
        [site, externalId, url],
      );
      if (existing.rows[0]) {
        throw new ApiError(409, 'conflict', 'Listing already exists', {
          listing: existing.rows[0],
        });
      }

      const inserted = await pool.query(
        `insert into listings (site, external_id, url, title, status, comment, author)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (site, external_id) do nothing
         returning ${COLUMNS}`,
        [site, externalId, url, title, status, comment, author],
      );
      if (inserted.rows[0]) return inserted.rows[0];

      const conflict = await findListing(pool, site, externalId);
      if (!conflict) throw new ApiError(500, 'internal', 'Listing vanished during insert');
      throw new ApiError(409, 'conflict', 'Listing already exists', { listing: conflict });
    }

    const updated = await pool.query(
      `update listings
       set url = $3,
           title = $4,
           status = $5,
           comment = $6,
           author = $7,
           updated_at = date_trunc('milliseconds', now())
       where site = $1 and external_id = $2 and updated_at = $8
       returning ${COLUMNS}`,
      [site, externalId, url, title, status, comment, author, base],
    );

    if (updated.rows[0]) return updated.rows[0];

    const existing = await findListing(pool, site, externalId);
    if (!existing) throw new ApiError(404, 'not_found', 'Listing not found');
    throw new ApiError(409, 'conflict', 'Listing was modified', { listing: existing });
  });
}
