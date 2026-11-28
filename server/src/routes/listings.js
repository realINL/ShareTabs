import { ApiError } from '../errors.js';
import {
  parseBaseUpdatedAt,
  parseComment,
  parseExternalId,
  parseLookupBody,
  parseSite,
  parseStatus,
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
  app.post('/listings/lookup', async (request) => {
    const items = parseLookupBody(request.body);
    if (items.length === 0) return { items: [] };

    const params = [];
    const tuples = [];
    for (const item of items) {
      params.push(item.site, item.externalId);
      const n = params.length;
      tuples.push(`($${n - 1}, $${n})`);
    }

    const { rows } = await pool.query(
      `select ${COLUMNS} from listings where (site, external_id) in (${tuples.join(', ')})`,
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

    const existing = await findListing(pool, site, externalId);
    if (!existing) throw new ApiError(500, 'internal', 'Listing vanished during insert');
    return { created: false, listing: existing };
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
      const inserted = await pool.query(
        `insert into listings (site, external_id, url, title, status, comment, author)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (site, external_id) do nothing
         returning ${COLUMNS}`,
        [site, externalId, url, title, status, comment, author],
      );
      if (inserted.rows[0]) return inserted.rows[0];

      const existing = await findListing(pool, site, externalId);
      if (!existing) throw new ApiError(500, 'internal', 'Listing vanished during insert');
      throw new ApiError(409, 'conflict', 'Listing already exists', { listing: existing });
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
