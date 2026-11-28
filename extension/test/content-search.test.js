const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const dom = new JSDOM(
  `<!doctype html><html><body>
    <div data-marker="item" id="card1">
      <a href="https://www.avito.ru/moskva/x_2891234567"><h3>iPhone 13</h3></a>
    </div>
    <div data-marker="item" id="card2">
      <a href="https://www.avito.ru/moskva/x_2891234568"><h3>Pixel 7</h3></a>
    </div>
  </body></html>`,
  { url: 'https://www.avito.ru/moskva/telefony', pretendToBeVisual: true },
);

global.window = dom.window;
global.document = dom.window.document;
global.location = dom.window.location;
global.MutationObserver = dom.window.MutationObserver;
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.setInterval = () => 0;

const RECORD = {
  site: 'avito',
  external_id: '2891234567',
  status: 'interesting',
  comment: 'торг возможен',
  author: 'Петя',
  created_at: '2026-11-28T11:00:00.000Z',
  updated_at: '2026-11-28T11:05:00.000Z',
};

const CACHE = {
  'avito:2891234567': { listing: RECORD, at: Date.now() },
};

const messages = [];
let card2Record = null;

global.chrome = {
  runtime: {
    async sendMessage(message) {
      message = structuredClone(message);
      messages.push(message);
      if (message.type === 'getState') {
        return {
          ok: true,
          settings: {
            nickname: 'Вася',
            apiBaseUrl: 'https://server.test',
            token: 'token',
            showNewBadge: true,
          },
          filters: { hidden: [], onlyInteresting: false },
          cache: CACHE,
          queued: 0,
        };
      }
      if (message.type === 'lookup') {
        const records = {};
        for (const key of message.keys) {
          const id = key.site + ':' + key.externalId;
          records[id] =
            id === 'avito:2891234567'
              ? RECORD
              : id === 'avito:2891234568'
                ? card2Record
                : null;
        }
        return { ok: true, records, queued: 0 };
      }
      if (message.type === 'save') {
        return {
          ok: true,
          listing: {
            site: message.item.site,
            external_id: message.item.externalId,
            url: message.item.url,
            title: message.item.title,
            status: message.status,
            comment: message.comment,
            author: 'Вася',
            created_at: RECORD.created_at,
            updated_at: new Date().toISOString(),
          },
        };
      }
      return { ok: true };
    },
    onMessage: { addListener() {} },
    openOptionsPage() {},
  },
  storage: {
    local: {
      async get() {
        return {};
      },
      async set() {},
    },
  },
};

require('../src/lib/statuses.js');
require('../src/lib/parse.js');
require('../src/content/adapters.js');
require('../src/content/ui.js');
require('../src/content/content.js');

function badgeButton(card) {
  const host = [...card.children].find((child) =>
    child.hasAttribute('data-sharetabs-badge'),
  );
  return host ? host.shadowRoot.querySelector('button') : null;
}

test('search page paints cached and new badges and filters cards', async () => {
  await new Promise((resolve) => setTimeout(resolve, 150));

  const card1 = document.getElementById('card1');
  const card2 = document.getElementById('card2');

  assert.equal(badgeButton(card1).textContent, 'Интересно');
  assert.match(badgeButton(card1).title, /Петя/);
  assert.equal(badgeButton(card2).textContent, 'Новое');

  assert.ok(messages.some((message) => message.type === 'lookup'));

  const barHost = [...document.querySelectorAll('[data-sharetabs-ui]')].find(
    (host) => host.shadowRoot && host.shadowRoot.querySelector('.st-bar'),
  );
  assert.ok(barHost);

  card2Record = {
    site: 'avito',
    external_id: 'canonical-2',
    url: 'https://www.avito.ru/moskva/x_2891234568',
    title: 'Pixel 7',
    status: 'rejected',
    comment: null,
    author: 'Петя',
    created_at: RECORD.created_at,
    updated_at: '2026-11-28T11:10:00.000Z',
  };
  const refreshButton = [...barHost.shadowRoot.querySelectorAll('button')].find(
    (button) => button.textContent === 'Обновить',
  );
  refreshButton.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(badgeButton(card2).textContent, 'Отказ');

  badgeButton(card1).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));

  const popoverHost = [...document.querySelectorAll('[data-sharetabs-ui]')].find(
    (host) => host.shadowRoot && host.shadowRoot.querySelector('.st-popover'),
  );
  assert.ok(popoverHost);

  const popoverRoot = popoverHost.shadowRoot;
  const contacted = [...popoverRoot.querySelectorAll('.st-status')].find(
    (button) => button.textContent === 'Написали',
  );
  contacted.click();
  const saveButton = [...popoverRoot.querySelectorAll('button')].find(
    (button) => button.textContent === 'Сохранить',
  );
  saveButton.click();
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.equal(badgeButton(card1).textContent, 'Написали');
  const saveMessage = messages.filter((message) => message.type === 'save').pop();
  assert.ok(saveMessage);
  assert.equal(saveMessage.item.element, undefined);

  badgeButton(card2).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));

  const card2PopoverHost = [...document.querySelectorAll('[data-sharetabs-ui]')].find(
    (host) => host.shadowRoot && host.shadowRoot.querySelector('.st-popover'),
  );
  assert.ok(card2PopoverHost);
  const card2Root = card2PopoverHost.shadowRoot;
  const interesting = [...card2Root.querySelectorAll('.st-status')].find(
    (button) => button.textContent === 'Интересно',
  );
  interesting.click();
  [...card2Root.querySelectorAll('button')]
    .find((button) => button.textContent === 'Сохранить')
    .click();
  await new Promise((resolve) => setTimeout(resolve, 30));

  const card2SaveMessage = messages.filter((message) => message.type === 'save').pop();
  assert.equal(card2SaveMessage.item.externalId, 'canonical-2');
  assert.equal(badgeButton(card2).textContent, 'Интересно');

  const interestingChip = [...barHost.shadowRoot.querySelectorAll('.st-chip')].find(
    (chip) => chip.textContent.trim() === 'Интересно',
  );
  interestingChip.click();
  assert.equal(card2.style.display, 'none');
  assert.notEqual(card1.style.display, 'none');

  interestingChip.click();
  assert.equal(card2.style.display, '');
});
