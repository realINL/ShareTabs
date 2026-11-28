'use strict';

const DEFAULTS = {
  nickname: '',
  apiBaseUrl: '',
  token: '',
  showNewBadge: true,
};

const $ = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', init);

async function init() {
  const stored = await chrome.storage.local.get('settings');
  const settings = { ...DEFAULTS, ...(stored.settings || {}) };

  $('nickname').value = settings.nickname;
  $('apiBaseUrl').value = settings.apiBaseUrl;
  $('token').value = settings.token;
  $('showNewBadge').checked = settings.showNewBadge !== false;
  $('version').textContent = chrome.runtime.getManifest().version;

  $('form').addEventListener('submit', onSave);
  $('test').addEventListener('click', onTest);
  initExport();
}

function initExport() {
  const container = $('exportStatuses');
  for (const status of STStatuses.STATUSES) {
    const label = document.createElement('label');
    label.className = 'status-check';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = status.value;
    input.checked = true;

    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = status.color;

    const text = document.createElement('span');
    text.textContent = status.label;

    label.append(input, dot, text);
    container.append(label);
  }

  $('exportButton').addEventListener('click', onExport);
}

async function onExport() {
  const statuses = [...$('exportStatuses').querySelectorAll('input:checked')].map(
    (input) => input.value,
  );
  if (statuses.length === 0) {
    setExportStatus('Выберите хотя бы один статус', 'err');
    return;
  }

  const format = $('exportFormat').value === 'json' ? 'json' : 'csv';
  const site = $('exportSite').value;
  const button = $('exportButton');
  button.disabled = true;
  setExportStatus('Готовим файл…');

  const result = await chrome.runtime
    .sendMessage({ type: 'exportListings', statuses, site, format })
    .catch((error) => ({
      ok: false,
      error: 'message_failed',
      message: String((error && error.message) || error),
    }));

  button.disabled = false;

  if (!result || !result.ok) {
    const message = (result && (result.message || result.error)) || 'нет ответа';
    setExportStatus('Ошибка: ' + message, 'err');
    return;
  }

  const filename =
    'sharetabs-' + new Date().toISOString().slice(0, 10) + '.' + format;
  const blob = new Blob([result.content], {
    type:
      format === 'json'
        ? 'application/json;charset=utf-8'
        : 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);

  const count =
    typeof result.count === 'number' ? ' · объявлений: ' + result.count : '';
  setExportStatus('Скачано: ' + filename + count, 'ok');
}

function setExportStatus(text, type) {
  const element = $('exportStatus');
  element.textContent = text || '';
  element.className = 'status' + (type ? ' ' + type : '');
}

function normalizeBase(value) {
  const raw = String(value || '').trim();
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

function readForm() {
  return {
    nickname: $('nickname').value.trim(),
    apiBaseUrl: normalizeBase($('apiBaseUrl').value),
    token: $('token').value.trim(),
    showNewBadge: $('showNewBadge').checked,
  };
}

function validate(settings) {
  const nicknameLength = [...settings.nickname].length;
  if (nicknameLength < 1 || nicknameLength > 32) {
    return 'Никнейм: от 1 до 32 символов';
  }

  let url;
  try {
    url = new URL(settings.apiBaseUrl);
  } catch {
    return 'Укажите корректный URL сервера';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'URL должен начинаться с https:// (или http:// для localhost)';
  }
  if (
    url.protocol === 'http:' &&
    !STNet.isPrivateHostname(url.hostname)
  ) {
    return 'HTTP разрешён только для localhost и приватных адресов локальной сети';
  }
  if (!settings.token) return 'Укажите токен';
  return null;
}

async function requestAccess(apiBaseUrl) {
  const origin = new URL(apiBaseUrl).origin;
  try {
    return await chrome.permissions.request({ origins: [origin + '/*'] });
  } catch {
    return false;
  }
}

async function onSave(event) {
  event.preventDefault();

  const settings = readForm();
  const error = validate(settings);
  if (error) {
    setStatus(error, 'err');
    return;
  }

  const granted = await requestAccess(settings.apiBaseUrl);
  if (!granted) {
    setStatus('Нужно разрешение на доступ к серверу — подтвердите запрос Chrome', 'err');
    return;
  }

  const result = await chrome.runtime
    .sendMessage({ type: 'saveSettings', settings })
    .catch(() => null);

  if (!result || !result.ok) {
    setStatus('Не удалось сохранить настройки', 'err');
    return;
  }
  setStatus('Сохранено', 'ok');
}

async function onTest() {
  const settings = readForm();
  const error = validate(settings);
  if (error) {
    setStatus(error, 'err');
    return;
  }

  const granted = await requestAccess(settings.apiBaseUrl);
  if (!granted) {
    setStatus('Нужно разрешение на доступ к серверу — подтвердите запрос Chrome', 'err');
    return;
  }

  setStatus('Проверяем…');

  let pageOk = false;
  let pageError = null;
  try {
    await healthFromPage(settings);
    pageOk = true;
  } catch (directError) {
    pageError = directError;
  }

  const ping = await workerPing();
  if (!ping || !ping.ok) {
    const reason =
      (ping && (ping.message || ping.error)) || 'нет ответа от service worker';
    setStatus(
      (pageOk ? 'Страница настроек подключилась, но ' : '') +
        'service worker не запустился (' +
        reason +
        '). Нажмите «Обновить» на chrome://extensions, проверьте «Ошибки» на карточке расширения и перезапустите Chrome',
      'err',
    );
    return;
  }

  let result = await workerTest(settings);
  if (!result || !result.ok) {
    await delay(500);
    result = await workerTest(settings);
  }

  if (result && result.ok) {
    setStatus('Связь с сервером есть', 'ok');
    return;
  }

  console.warn('[ShareTabs] service worker test failed', result, { pageOk, pageError });

  const local = STNet.isPrivateHostname(new URL(settings.apiBaseUrl).hostname);
  const hint = local
    ? '. Если Chrome спрашивал доступ к локальной сети — разрешите его; затем перезагрузите расширение и повторите'
    : '';

  if (pageOk) {
    setStatus(
      local
        ? 'Связь из настроек есть, но фоновой части расширения нужен доступ к локальной сети. Перезагрузите расширение на chrome://extensions и повторите' + hint
        : 'Страница настроек подключилась, но service worker не ответил' +
            (result && (result.message || result.error)
              ? ' (' + (result.message || result.error) + ')'
              : '') +
            '. Перезагрузите расширение на chrome://extensions; если не поможет — пришлите ошибку из консоли service worker',
      'warn',
    );
    return;
  }

  const message =
    (result && (result.message || result.error)) ||
    (pageError && pageError.message) ||
    'нет ответа';
  setStatus('Ошибка: ' + message + hint, 'err');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function workerTest(settings) {
  return chrome.runtime
    .sendMessage({ type: 'testConnection', settings })
    .catch((error) => ({
      ok: false,
      error: 'message_failed',
      message: String((error && error.message) || error),
    }));
}

function workerPing() {
  return chrome.runtime.sendMessage({ type: 'ping' }).catch((error) => ({
    ok: false,
    error: 'message_failed',
    message: String((error && error.message) || error),
  }));
}

async function healthFromPage(settings) {
  const base = String(settings.apiBaseUrl).replace(/\/+$/, '');
  const url = base + '/api/health';
  const hostname = new URL(url).hostname;
  const init = {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + settings.token },
    cache: 'no-store',
  };
  const addressSpace = STNet.targetAddressSpaceFor(hostname);
  if (addressSpace) init.targetAddressSpace = addressSpace;

  let response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error('Нет связи с сервером');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = data && data.error && data.error.message;
    throw new Error(message || 'HTTP ' + response.status);
  }
  return data;
}

function setStatus(text, type) {
  const element = $('status');
  element.textContent = text || '';
  element.className = 'status' + (type ? ' ' + type : '');
}
