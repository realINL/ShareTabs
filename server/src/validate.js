import { ApiError } from './errors.js';

export const SITES = ['avito', 'cian'];
export const STATUSES = ['seen', 'interesting', 'contacted', 'rejected', 'bought'];
export const MAX_LOOKUP_ITEMS = 200;

function bad(message) {
  throw new ApiError(400, 'validation_error', message);
}

export function parseSite(value) {
  if (typeof value !== 'string' || !SITES.includes(value)) {
    bad('site must be one of: ' + SITES.join(', '));
  }
  return value;
}

export function parseExternalId(value) {
  if (typeof value !== 'string') bad('external_id must be a string');
  const id = value.trim();
  if (id.length < 1 || id.length > 64) bad('external_id must be 1..64 characters');
  return id;
}

export function parseUrl(value, required) {
  if (value === null || value === undefined) {
    if (required) bad('url is required');
    return null;
  }
  if (typeof value !== 'string') bad('url must be a string');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    bad('url must be a valid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    bad('url must use http or https');
  }
  return value;
}

export function parseTitle(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') bad('title must be a string or null');
  const title = value.trim();
  if (!title) return null;
  if ([...title].length > 300) bad('title must be at most 300 characters');
  return title;
}

export function parseComment(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') bad('comment must be a string or null');
  const comment = value.trim();
  if (!comment) return null;
  if ([...comment].length > 500) bad('comment must be at most 500 characters');
  return comment;
}

export function parseStatus(value) {
  if (typeof value !== 'string' || !STATUSES.includes(value)) {
    bad('status must be one of: ' + STATUSES.join(', '));
  }
  return value;
}

export function parseBaseUpdatedAt(value) {
  if (value === null) return null;
  if (typeof value !== 'string') bad('base_updated_at must be an ISO timestamp or null');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) bad('base_updated_at must be a valid ISO timestamp');
  return date.toISOString();
}

export function requireAuthor(value) {
  if (typeof value !== 'string') bad('X-Author header is required');
  let author = value.trim();
  try {
    author = decodeURIComponent(author);
  } catch {
    // plain ASCII names without percent-encoding are accepted as-is
  }
  author = author.trim();
  const length = [...author].length;
  if (length < 1 || length > 32) bad('X-Author must be 1..32 characters');
  return author;
}

export function parseLookupBody(body) {
  if (!body || typeof body !== 'object') bad('body must be an object');
  const { items } = body;
  if (!Array.isArray(items)) bad('items must be an array');
  if (items.length === 0) return [];
  if (items.length > MAX_LOOKUP_ITEMS) bad('items must contain at most 200 entries');
  const result = [];
  const seen = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object') bad('each item must be an object');
    const site = parseSite(item.site);
    const externalId = parseExternalId(item.external_id);
    const url = item.url ? parseUrl(item.url, false) : null;
    const key = site + ':' + externalId;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ site, externalId, url });
  }
  return result;
}

export function parseStatusFilter(value) {
  if (value === undefined || value === null || value === '') return null;

  const raw = Array.isArray(value) ? value : [value];
  const values = raw
    .flatMap((item) => String(item).split(','))
    .map((item) => item.trim())
    .filter(Boolean);

  if (values.length === 0) return null;
  for (const status of values) {
    if (!STATUSES.includes(status)) {
      bad('status filter must contain only: ' + STATUSES.join(', '));
    }
  }
  return [...new Set(values)];
}

export function parseSiteFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  if (Array.isArray(value)) {
    if (value.length !== 1) bad('site filter must contain exactly one site');
    value = value[0];
  }
  return parseSite(value);
}

export function parseExportFormat(value) {
  if (value === undefined || value === null || value === '') return 'csv';
  if (value !== 'csv' && value !== 'json') bad('format must be csv or json');
  return value;
}
