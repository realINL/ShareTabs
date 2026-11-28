const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const dom = new JSDOM(
  '<!doctype html><html><body><div id="card"><a href="/moskva/item_2891234567">item</a></div></body></html>',
  { url: 'https://www.avito.ru/moskva/item_2891234567', pretendToBeVisual: true },
);

global.window = dom.window;
global.document = dom.window.document;
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);

const S = require('../src/lib/statuses.js');
require('../src/content/ui.js');
const UI = global.STUI;

const RECORD = {
  site: 'avito',
  external_id: '2891234567',
  status: 'interesting',
  comment: 'торг возможен',
  author: 'Вася',
  updated_at: '2026-11-28T11:05:00.000Z',
};

test('badge renders status, tooltip and reacts to clicks', () => {
  const card = document.getElementById('card');
  let clicks = 0;

  const host = UI.ensureBadge(card, () => {
    clicks += 1;
  });
  assert.equal(host.parentElement, card);

  const button = host.shadowRoot.querySelector('button');
  assert.ok(button);

  UI.setBadge(host, S.getStatus('interesting'), RECORD);
  assert.equal(button.textContent, 'Интересно');
  assert.match(button.title, /Вася/);
  assert.match(button.title, /торг возможен/);

  button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(clicks, 1);

  UI.hideBadge(host);
  assert.equal(host.style.display, 'none');
  UI.setBadge(host, S.getStatus('interesting'), RECORD);
  assert.equal(host.style.display, '');

  UI.removeBadge(host);
  assert.equal(card.querySelector('[data-sharetabs-badge]'), null);
});

test('filter bar renders chips, sync state and reset', () => {
  let lastChange = null;

  const bar = UI.createFilterBar({
    filters: { hidden: ['seen'], onlyInteresting: true },
    onChange(filters) {
      lastChange = filters;
    },
    onRefresh() {},
    onOpenOptions() {},
  });

  const root = bar.host.shadowRoot;
  assert.ok(root.querySelectorAll('.st-chip').length >= 7);

  bar.setSync('ok', 2);
  bar.setHidden(3);

  const text = root.textContent;
  assert.match(text, /Синхронизировано/);
  assert.match(text, /в очереди: 2/);
  assert.match(text, /Скрыто: 3/);

  const seenChip = [...root.querySelectorAll('.st-chip')].find((chip) =>
    chip.textContent.includes('Просмотрено'),
  );
  seenChip.click();
  assert.ok(lastChange);
  assert.equal(lastChange.hidden.includes('seen'), false);

  const reset = [...root.querySelectorAll('button')].find(
    (button) => button.textContent === 'Показать все',
  );
  reset.click();
  assert.deepEqual(lastChange, { hidden: [], onlyInteresting: false });

  bar.host.remove();
});

test('detail panel shows and updates the record', () => {
  const panel = UI.createDetailPanel({
    record: { ...RECORD, status: 'seen' },
    onSave: async () => ({ ok: true }),
    onDestroy() {},
  });

  const root = panel.host.shadowRoot;
  assert.match(root.textContent, /Статус объявления/);
  assert.match(root.textContent, /Просмотрено/);
  assert.match(root.textContent, /Вася/);

  panel.setRecord({ ...RECORD, status: 'bought', author: 'Петя' });
  assert.equal(root.querySelector('.st-title').textContent, 'Куплено');
  assert.match(root.querySelector('.st-meta').textContent, /Петя/);

  panel.setMessage('Настройте расширение', 'warn');
  assert.match(root.querySelector('.st-message').textContent, /Настройте/);

  panel.destroy();
});

test('popover opens and closes', () => {
  UI.openPopover(
    { left: 10, top: 10, right: 100, bottom: 40 },
    RECORD,
    async () => ({ ok: true }),
  );

  const hosts = [...document.querySelectorAll('[data-sharetabs-ui]')];
  const popoverHost = hosts.find(
    (host) => host.shadowRoot && host.shadowRoot.querySelector('.st-popover'),
  );
  assert.ok(popoverHost);

  UI.closePopover();
  assert.equal(popoverHost.shadowRoot.querySelector('.st-popover'), null);
});
