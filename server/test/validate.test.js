import assert from 'node:assert/strict';
import test from 'node:test';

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
} from '../src/validate.js';

const INVALID = { statusCode: 400, code: 'validation_error' };

test('parseSite accepts known sites and rejects others', () => {
  assert.equal(parseSite('avito'), 'avito');
  assert.equal(parseSite('cian'), 'cian');
  assert.throws(() => parseSite('yula'), (error) => error.code === INVALID.code);
});

test('parseExternalId enforces length', () => {
  assert.equal(parseExternalId(' 12345 '), '12345');
  assert.throws(() => parseExternalId(''));
  assert.throws(() => parseExternalId('x'.repeat(65)));
});

test('parseUrl requires http(s)', () => {
  assert.equal(parseUrl('https://www.avito.ru/a_12345', true), 'https://www.avito.ru/a_12345');
  assert.throws(() => parseUrl('ftp://example.com', true));
  assert.equal(parseUrl(null, false), null);
});

test('title and comment are trimmed, limited and empty-safe', () => {
  assert.equal(parseTitle('  iPhone  '), 'iPhone');
  assert.equal(parseTitle('   '), null);
  assert.throws(() => parseTitle('x'.repeat(301)));
  assert.equal(parseComment(' торг '), 'торг');
  assert.throws(() => parseComment('x'.repeat(501)));
});

test('parseStatus accepts only stored statuses', () => {
  assert.equal(parseStatus('interesting'), 'interesting');
  assert.throws(() => parseStatus('new'));
});

test('parseBaseUpdatedAt normalizes or rejects', () => {
  assert.equal(parseBaseUpdatedAt(null), null);
  assert.equal(
    parseBaseUpdatedAt('2026-11-28T11:05:00.123Z'),
    '2026-11-28T11:05:00.123Z',
  );
  assert.throws(() => parseBaseUpdatedAt('not a date'));
});

test('requireAuthor trims and enforces 1..32', () => {
  assert.equal(requireAuthor(' Вася '), 'Вася');
  assert.throws(() => requireAuthor(''));
  assert.throws(() => requireAuthor('x'.repeat(33)));
});

test('parseLookupBody dedupes and limits', () => {
  const items = parseLookupBody({
    items: [
      { site: 'avito', external_id: '1' },
      { site: 'avito', external_id: '1' },
      { site: 'cian', external_id: '2' },
    ],
  });
  assert.deepEqual(items, [
    { site: 'avito', externalId: '1', url: null },
    { site: 'cian', externalId: '2', url: null },
  ]);
  assert.deepEqual(
    parseLookupBody({
      items: [
        {
          site: 'avito',
          external_id: '3',
          url: 'https://www.avito.ru/items/3',
        },
      ],
    }),
    [
      {
        site: 'avito',
        externalId: '3',
        url: 'https://www.avito.ru/items/3',
      },
    ],
  );
  assert.throws(() =>
    parseLookupBody({ items: Array.from({ length: 201 }, (_, i) => ({ site: 'avito', external_id: String(i) })) }),
  );
});

test('parseStatusFilter supports comma lists, arrays and empty meaning all', () => {
  assert.equal(parseStatusFilter(undefined), null);
  assert.equal(parseStatusFilter(''), null);
  assert.deepEqual(parseStatusFilter('interesting,contacted'), ['interesting', 'contacted']);
  assert.deepEqual(parseStatusFilter(['interesting', 'rejected,seen']), [
    'interesting',
    'rejected',
    'seen',
  ]);
  assert.deepEqual(parseStatusFilter('seen,seen'), ['seen']);
  assert.throws(() => parseStatusFilter('new'));
});

test('parseSiteFilter and parseExportFormat validate', () => {
  assert.equal(parseSiteFilter(undefined), null);
  assert.equal(parseSiteFilter('avito'), 'avito');
  assert.throws(() => parseSiteFilter('yula'));
  assert.equal(parseExportFormat(undefined), 'csv');
  assert.equal(parseExportFormat('json'), 'json');
  assert.throws(() => parseExportFormat('xlsx'));
});
