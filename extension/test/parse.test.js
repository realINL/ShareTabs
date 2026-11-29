const test = require('node:test');
const assert = require('node:assert/strict');

const P = require('../src/lib/parse.js');

test('detectSite handles hosts and subdomains', () => {
  assert.equal(P.detectSite('www.avito.ru'), 'avito');
  assert.equal(P.detectSite('avito.ru'), 'avito');
  assert.equal(P.detectSite('m.avito.ru'), 'avito');
  assert.equal(P.detectSite('www.cian.ru'), 'cian');
  assert.equal(P.detectSite('cian.ru'), 'cian');
  assert.equal(P.detectSite('example.com'), null);
  assert.equal(P.detectSite('avito.ru.evil.example'), null);
});

test('parseAvitoId supports tail, items and numeric segment', () => {
  assert.equal(
    P.parseAvitoId('/moskva/telefony/iphone_13_128gb_2891234567'),
    '2891234567',
  );
  assert.equal(P.parseAvitoId('/items/2891234567'), '2891234567');
  assert.equal(P.parseAvitoId('/moskva/some-page/2891234567/'), '2891234567');
  assert.equal(
    P.parseAvitoId('/moskva/telefony/iphone_2891234567/photo/1'),
    '2891234567',
  );
  assert.equal(P.parseAvitoId('/moskva/telefony/'), null);
});

test('parseCianId takes the trailing numeric segment', () => {
  assert.equal(P.parseCianId('/rent/flat/291234567/'), '291234567');
  assert.equal(P.parseCianId('/sale/flat/291234567'), '291234567');
  assert.equal(P.parseCianId('/rent/flat/291234567/photo/1'), '291234567');
  assert.equal(P.parseCianId('/rent/flat/moskva/'), null);
});

test('canonicalizeUrl drops query, hash and trailing slash', () => {
  assert.equal(
    P.canonicalizeUrl(
      'https://www.avito.ru/moskva/item_12345/?utm_source=x&b=2&a=1&yclid=9#frag',
    ),
    'https://www.avito.ru/moskva/item_12345',
  );
});

test('parses avito daily-rental url with context query', () => {
  const url =
    'https://www.avito.ru/dzerzhinskiy/doma_dachi_kottedzhi/9-k._kottedzh_500_m_8405906136?checkIn=2026-12-26&checkOut=2026-12-27&context=abc';
  const parsed = P.parseListingUrl(url);
  assert.equal(parsed.externalId, '8405906136');
  assert.equal(
    parsed.url,
    'https://www.avito.ru/dzerzhinskiy/doma_dachi_kottedzhi/9-k._kottedzh_500_m_8405906136',
  );
});

test('parseListingUrl returns site, id and canonical url', () => {
  assert.deepEqual(P.parseListingUrl('https://www.cian.ru/rent/flat/291234567/?utm_source=tg'), {
    site: 'cian',
    externalId: '291234567',
    url: 'https://www.cian.ru/rent/flat/291234567',
  });
});

test('parseListingUrl falls back to a stable hash id', () => {
  const first = P.parseListingUrl('https://www.avito.ru/moskva/no_numeric_id_here/');
  const second = P.parseListingUrl('https://www.avito.ru/moskva/no_numeric_id_here');
  assert.equal(first.site, 'avito');
  assert.match(first.externalId, /^h:[0-9a-f]{16}$/);
  assert.equal(first.externalId, second.externalId);
  assert.equal(P.parseListingUrl('https://example.com/foo'), null);
});

test('looksLikeDetail distinguishes detail URLs', () => {
  assert.equal(P.looksLikeDetail('avito', '/moskva/telefony/iphone_2891234567'), true);
  assert.equal(P.looksLikeDetail('avito', '/moskva/telefony/'), false);
  assert.equal(P.looksLikeDetail('cian', '/rent/flat/291234567/'), true);
  assert.equal(P.looksLikeDetail('cian', '/rent/flat/moskva/'), false);
});

test('sha1Hex matches known vectors', () => {
  assert.equal(P.sha1Hex(''), 'da39a3ee5e6b4b0d3255bfef95601890afd80709');
  assert.equal(P.sha1Hex('abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(P.sha1Hex('привет'), 'e24505f94db2b5df4c7c2596b0788e720e073021');
});
