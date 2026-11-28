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

  $('form').addEventListener('submit', onSave);
  $('test').addEventListener('click', onTest);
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

  const result = await chrome.runtime
    .sendMessage({ type: 'testConnection', settings })
    .catch(() => null);

  if (result && result.ok) {
    setStatus('Связь с сервером есть', 'ok');
    return;
  }

  const local = STNet.isPrivateHostname(new URL(settings.apiBaseUrl).hostname);
  const hint = local
    ? '. Если Chrome спрашивал доступ к локальной сети — разрешите его; затем перезагрузите расширение и повторите'
    : '';

  if (pageOk) {
    setStatus(
      'Связь из настроек есть, но фоновой части расширения нужен доступ к локальной сети. Перезагрузите расширение на chrome://extensions и повторите' +
        hint,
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
