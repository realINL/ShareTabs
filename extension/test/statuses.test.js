const test = require('node:test');
const assert = require('node:assert/strict');

const S = require('../src/lib/statuses.js');

test('stored statuses match the API contract', () => {
  assert.deepEqual(
    S.STATUSES.map((status) => status.value),
    ['seen', 'interesting', 'contacted', 'rejected', 'bought'],
  );
});

test('new is virtual and has a green color', () => {
  assert.equal(S.NEW.value, 'new');
  assert.equal(S.NEW.color, '#16a34a');
  assert.equal(S.getStatus('new'), S.NEW);
});

test('getStatus returns null for unknown values', () => {
  assert.equal(S.getStatus('new'), S.NEW);
  assert.equal(S.getStatus('interesting').label, 'Интересно');
  assert.equal(S.getStatus('nope'), null);
  assert.equal(S.isValidStoredStatus('new'), false);
  assert.equal(S.isValidStoredStatus('bought'), true);
});
