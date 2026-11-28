const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const dom = new JSDOM(
  '<!doctype html><html><body><h1>2-к. квартира, 54 м²</h1></body></html>',
  { url: 'https://www.cian.ru/rent/flat/291234567/', pretendToBeVisual: true },
);

global.window = dom.window;
global.document = dom.window.document;
global.location = dom.window.location;
global.MutationObserver = dom.window.MutationObserver;
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.setInterval = () => 0;

const RECORD = {
  site: 'cian',
  external_id: '291234567',
  url: 'https://www.cian.ru/rent/flat/291234567',
  title: '2-к. квартира, 54 м²',
  status: 'seen',
  comment: null,
  author: 'Вася',
  created_at: '2026-11-28T11:00:00.000Z',
  updated_at: '2026-11-28T11:05:00.000Z',
};

const messages = [];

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
          cache: {},
          queued: 0,
        };
      }
      if (message.type === 'seen') {
        return { ok: true, created: true, listing: RECORD };
      }
      if (message.type === 'lookup') {
        return { ok: true, records: { 'cian:291234567': RECORD }, queued: 0 };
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

test('detail page marks as seen and renders the panel', async () => {
  await new Promise((resolve) => setTimeout(resolve, 150));

  const seenMessage = messages.find((message) => message.type === 'seen');
  assert.ok(seenMessage);
  assert.equal(seenMessage.item.externalId, '291234567');

  const panelHost = [...document.querySelectorAll('[data-sharetabs-ui]')].find(
    (host) => host.shadowRoot && host.shadowRoot.querySelector('.st-panel'),
  );
  assert.ok(panelHost);

  const root = panelHost.shadowRoot;
  assert.match(root.textContent, /Статус объявления/);
  assert.equal(root.querySelector('.st-title').textContent, 'Просмотрено');
  assert.match(root.querySelector('.st-meta').textContent, /Вася/);
});
