import assert from 'node:assert/strict';
import test from 'node:test';

import { listingsToCsv } from '../src/csv.js';

const ROWS = [
  {
    site: 'avito',
    external_id: '2891234567',
    url: 'https://www.avito.ru/items/2891234567',
    title: 'iPhone "13" 128',
    status: 'interesting',
    comment: 'торг\nвозможен',
    author: 'Вася',
    created_at: new Date('2026-11-28T11:00:00.000Z'),
    updated_at: new Date('2026-11-28T11:05:00.000Z'),
  },
  {
    site: 'cian',
    external_id: '291234567',
    url: 'https://www.cian.ru/rent/flat/291234567',
    title: null,
    status: 'rejected',
    comment: null,
    author: 'Петя',
    created_at: new Date('2026-11-28T12:00:00.000Z'),
    updated_at: new Date('2026-11-28T12:05:00.000Z'),
  },
];

test('csv has header, labels and quoted values', () => {
  const csv = listingsToCsv(ROWS);

  assert.match(csv, /^"site","external_id","url","title","status","status_label","comment","author","created_at","updated_at"/);
  assert.match(csv, /"Интересно"/);
  assert.match(csv, /"Отказ"/);
  assert.match(csv, /"iPhone ""13"" 128"/);
  assert.match(csv, /"торг\nвозможен"/);
  assert.match(csv, /"2026-11-28T11:05:00\.000Z"/);
  assert.match(csv, /""/);
  assert.equal(csv.split('\r\n').length, 3);
});

test('empty rows produce only the header', () => {
  const csv = listingsToCsv([]);
  assert.equal(csv.split('\r\n').length, 1);
});
