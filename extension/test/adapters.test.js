const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://www.avito.ru/moskva/telefony',
  pretendToBeVisual: true,
});

global.window = dom.window;
global.document = dom.window.document;
global.location = dom.window.location;

require('../src/lib/parse.js');
require('../src/content/adapters.js');

const A = global.STAdapters;

test('picks the main link when a card also contains a similar listing link', () => {
  document.body.innerHTML = `
    <div data-marker="item" id="card">
      <a href="https://www.avito.ru/moskva/x_1111111111"><h3>Похожее</h3></a>
      <a data-marker="item-title" href="https://www.avito.ru/moskva/x_2222222222?checkIn=2026-12-26">
        <h3>Основное</h3>
      </a>
    </div>
  `;

  const cards = A.getCards('avito');
  assert.equal(cards.length, 1);
  assert.equal(cards[0].externalId, '2222222222');
  assert.equal(cards[0].element.id, 'card');
  assert.equal(
    cards[0].url,
    'https://www.avito.ru/moskva/x_2222222222',
  );
});

test('returns one entry per card and keeps cian ids', () => {
  document.body.innerHTML = `
    <div data-name="CardComponent" id="c1">
      <a data-name="CardComponentLink" href="https://www.cian.ru/rent/flat/291234567/?from=x">
        <h3>Квартира 1</h3>
      </a>
    </div>
    <div data-name="CardComponent" id="c2">
      <a data-name="CardComponentLink" href="https://www.cian.ru/rent/flat/291234568/">
        <h3>Квартира 2</h3>
      </a>
    </div>
  `;

  const cards = A.getCards('cian');
  assert.equal(cards.length, 2);
  assert.deepEqual(
    cards.map((card) => card.externalId).sort(),
    ['291234567', '291234568'],
  );
  assert.equal(
    cards.find((card) => card.externalId === '291234567').url,
    'https://www.cian.ru/rent/flat/291234567',
  );
});
