'use strict';

console.info('[ShareTabs] service worker started', chrome.runtime.getManifest().version);

const SETTINGS_KEY = 'settings';
const FILTERS_KEY = 'filters';
const CACHE_KEY = 'cache';
const QUEUE_KEY = 'queue';
const ALARM = 'sharetabs-flush';

const DEFAULT_SETTINGS = {
  nickname: '',
  apiBaseUrl: '',
  token: '',
  showNewBadge: true,
};

const DEFAULT_FILTERS = { hidden: [], onlyInteresting: false };

class ApiError extends Error {
  constructor(status, payload) {
    super((payload && payload.message) || 'Request failed');
    this.name = 'ApiError';
    this.status = status || 0;
    this.code = (payload && payload.code) || 'network_error';
    this.listing = (payload && payload.listing) || null;
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarm();
  const settings = await getSettings();
  if (!isConfigured(settings)) {
    chrome.runtime.openOptionsPage();
  }
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm().catch(() => {});
  processQueue().catch(() => {});
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) processQueue().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then((result) => sendResponse(result))
    .catch((error) => {
      sendResponse({
        ok: false,
        error: 'internal',
        message: String((error && error.message) || error),
      });
    });
  return true;
});

async function handleMessage(message) {
  if (!message || typeof message.type !== 'string') {
    return { ok: false, error: 'bad_message' };
  }

  switch (message.type) {
    case 'ping':
      return { ok: true, version: chrome.runtime.getManifest().version };
    case 'getState': {
      const [settings, filters, cache, queue] = await Promise.all([
        getSettings(),
        getFilters(),
        getCache(),
        getQueue(),
      ]);
      return { ok: true, settings, filters, cache, queued: queue.length };
    }
    case 'lookup':
      return lookup(message.keys || []);
    case 'seen':
      return seen(message.item);
    case 'save':
      return save(message);
    case 'setFilters':
      await setFilters(message.filters);
      return { ok: true };
    case 'saveSettings': {
      const settings = normalizeSettings(message.settings);
      await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
      await broadcast({ type: 'sharetabs:configChanged' }).catch(() => {});
      return { ok: true };
    }
    case 'testConnection':
      return testConnection(message.settings);
    case 'exportListings':
      return exportListings(message);
    case 'flush':
      await processQueue();
      return { ok: true, queued: (await getQueue()).length };
    default:
      return { ok: false, error: 'unknown_message' };
  }
}

function isConfigured(settings) {
  return Boolean(
    settings && settings.nickname && settings.apiBaseUrl && settings.token,
  );
}

function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    nickname: String(source.nickname || '').trim(),
    apiBaseUrl: String(source.apiBaseUrl || '').trim().replace(/\/+$/, ''),
    token: String(source.token || '').trim(),
    showNewBadge: source.showNewBadge !== false,
  };
}

async function broadcast(message) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;
    chrome.tabs.sendMessage(tab.id, message).catch(() => {});
  }
}

async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored[SETTINGS_KEY] || {}) };
}

async function getFilters() {
  const stored = await chrome.storage.local.get(FILTERS_KEY);
  return { ...DEFAULT_FILTERS, ...(stored[FILTERS_KEY] || {}) };
}

async function setFilters(filters) {
  const next = {
    hidden: Array.isArray(filters && filters.hidden) ? filters.hidden : [],
    onlyInteresting: Boolean(filters && filters.onlyInteresting),
  };
  await chrome.storage.local.set({ [FILTERS_KEY]: next });
}

async function getCache() {
  const stored = await chrome.storage.local.get(CACHE_KEY);
  const cache = stored[CACHE_KEY];
  return cache && typeof cache === 'object' ? cache : {};
}

async function setCache(cache) {
  await chrome.storage.local.set({ [CACHE_KEY]: cache });
}

async function getQueue() {
  const stored = await chrome.storage.local.get(QUEUE_KEY);
  return Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] : [];
}

async function setQueue(queue) {
  await chrome.storage.local.set({ [QUEUE_KEY]: queue });
}

function cacheKey(site, externalId) {
  return site + ':' + externalId;
}

function normalizeHost(hostname) {
  return String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
}

function ipv4Octets(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  if (octets.some((value) => value > 255)) return null;
  return octets;
}

function isLoopbackHost(hostname) {
  const host = normalizeHost(hostname);
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || host === '0.0.0.0') return true;
  const octets = ipv4Octets(host);
  return Boolean(octets && octets[0] === 127);
}

function isLocalNetworkHost(hostname) {
  const host = normalizeHost(hostname);
  if (!host) return false;
  if (host.endsWith('.local')) return true;
  if (host === 'fc00::' || /^f[cd][0-9a-f]{2}:/.test(host)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true;

  const octets = ipv4Octets(host);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function targetAddressSpaceFor(hostname) {
  if (isLoopbackHost(hostname)) return null;
  return isLocalNetworkHost(hostname) ? 'local' : null;
}

function toKey(item) {
  return cacheKey(item.site, item.externalId || item.external_id);
}

async function putCache(listing) {
  const cache = await getCache();
  cache[cacheKey(listing.site, listing.external_id)] = {
    listing,
    at: Date.now(),
  };
  await setCache(cache);
}

async function apiRequest(path, options = {}) {
  const settings = options.settings || (await getSettings());
  if (!settings.apiBaseUrl || !settings.token) {
    throw new ApiError(0, {
      code: 'not_configured',
      message: 'Расширение не настроено',
    });
  }

  const base = String(settings.apiBaseUrl).replace(/\/+$/, '');
  const headers = { Authorization: 'Bearer ' + settings.token };
  if (options.author) headers['X-Author'] = encodeURIComponent(options.author);
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const target = new URL(base + '/api' + path);
  const init = {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  };
  const addressSpace = targetAddressSpaceFor(target.hostname);
  if (addressSpace) init.targetAddressSpace = addressSpace;

  let response;
  try {
    response = await fetch(target.toString(), init);
  } catch {
    throw new ApiError(0, {
      code: 'network_error',
      message: 'Нет связи с сервером',
    });
  }

  let data = null;
  if (!response.ok) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    const error = (data && data.error) || {};
    throw new ApiError(response.status, {
      code: error.code || 'http_' + response.status,
      message: error.message || 'Ошибка сервера',
      listing: data && data.listing,
    });
  }

  if (options.raw) {
    const countHeader = response.headers.get('x-total-count');
    return {
      text: await response.text(),
      contentType: response.headers.get('content-type') || '',
      count: countHeader === null ? null : Number(countHeader),
    };
  }

  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return data;
}

function preferListing(current, candidate) {
  if (!current) return candidate;
  if (!candidate) return current;
  return new Date(candidate.updated_at) > new Date(current.updated_at)
    ? candidate
    : current;
}

function chunk(array, size) {
  const result = [];
  for (let i = 0; i < array.length; i += size) result.push(array.slice(i, i + size));
  return result;
}

async function lookup(keys) {
  const settings = await getSettings();
  if (!isConfigured(settings)) {
    return { ok: false, error: 'not_configured' };
  }

  if ((await getQueue()).length > 0) {
    await processQueue().catch(() => {});
  }

  const unique = new Map();
  for (const key of keys) {
    if (!key || typeof key.site !== 'string' || typeof key.externalId !== 'string') continue;
    unique.set(cacheKey(key.site, key.externalId), {
      site: key.site,
      externalId: key.externalId,
      url: typeof key.url === 'string' ? key.url : null,
    });
  }

  const records = {};
  const cache = await getCache();
  let cacheChanged = false;
  let queued = 0;

  try {
    for (const batch of chunk([...unique.values()], 200)) {
      const data = await apiRequest('/listings/lookup', {
        method: 'POST',
        settings,
        body: {
          items: batch.map((item) => ({
            site: item.site,
            external_id: item.externalId,
            url: item.url || null,
          })),
        },
      });

      const foundByKey = new Map();
      const foundByUrl = new Map();
      for (const listing of data.items || []) {
        foundByKey.set(cacheKey(listing.site, listing.external_id), listing);
        if (listing.url) {
          const urlKey = cacheKey(listing.site, listing.url);
          foundByUrl.set(urlKey, preferListing(foundByUrl.get(urlKey), listing));
        }
      }

      for (const item of batch) {
        const key = cacheKey(item.site, item.externalId);
        const listing =
          foundByKey.get(key) ||
          (item.url ? foundByUrl.get(cacheKey(item.site, item.url)) : null) ||
          null;

        records[key] = listing;

        if (listing) {
          cache[cacheKey(listing.site, listing.external_id)] = {
            listing,
            at: Date.now(),
          };
        }
        cache[key] = { listing, at: Date.now() };
        cacheChanged = true;
      }
      if (typeof data.queued === 'number') queued = data.queued;
    }

    if (cacheChanged) await setCache(cache);
    queued = (await getQueue()).length;
    return { ok: true, records, queued };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return {
      ok: false,
      error: error.code,
      message: error.message,
      queued: (await getQueue()).length,
    };
  }
}

function optimisticListing(item, status, author, comment) {
  const now = new Date().toISOString();
  return {
    site: item.site,
    external_id: item.externalId,
    url: item.url,
    title: item.title || null,
    status,
    comment: comment || null,
    author,
    created_at: now,
    updated_at: now,
  };
}

async function seen(item) {
  const settings = await getSettings();
  if (!isConfigured(settings)) return { ok: false, error: 'not_configured' };
  if (!item || !item.site || !item.externalId) {
    return { ok: false, error: 'validation_error', message: 'Некорректное объявление' };
  }

  try {
    const data = await apiRequest('/listings/seen', {
      method: 'POST',
      settings,
      author: settings.nickname,
      body: {
        site: item.site,
        external_id: item.externalId,
        url: item.url,
        title: item.title || null,
      },
    });
    await putCache(data.listing);
    return { ok: true, created: data.created, listing: data.listing };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 0) {
      await enqueue({ type: 'seen', item: normalizeItem(item) });
      return {
        ok: true,
        queued: true,
        created: true,
        listing: optimisticListing(item, 'seen', settings.nickname),
      };
    }
    return { ok: false, error: error.code, message: error.message };
  }
}

async function save(message) {
  const settings = await getSettings();
  if (!isConfigured(settings)) return { ok: false, error: 'not_configured' };

  const item = normalizeItem(message.item);
  const status = message.status;
  const comment = message.comment || null;
  const baseUpdatedAt = message.baseUpdatedAt || null;

  if (!item.site || !item.externalId || !item.url) {
    return { ok: false, error: 'validation_error', message: 'Некорректное объявление' };
  }

  try {
    const listing = await apiRequest(
      '/listings/' + encodeURIComponent(item.site) + '/' + encodeURIComponent(item.externalId),
      {
        method: 'PUT',
        settings,
        author: settings.nickname,
        body: {
          url: item.url,
          title: item.title || null,
          status,
          comment,
          base_updated_at: baseUpdatedAt,
        },
      },
    );
    await putCache(listing);
    return { ok: true, listing };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;

    if (error.status === 409) {
      if (error.listing) await putCache(error.listing);
      return {
        ok: false,
        conflict: true,
        listing: error.listing,
        message: error.message,
      };
    }

    if (error.status === 0) {
      await enqueue({
        type: 'put',
        item,
        status,
        comment,
        baseUpdatedAt,
      });
      return { ok: false, queued: true };
    }

    return { ok: false, error: error.code, message: error.message };
  }
}

function normalizeItem(item) {
  return {
    site: item && item.site,
    externalId: (item && (item.externalId || item.external_id)) || '',
    url: (item && item.url) || '',
    title: (item && item.title) || null,
  };
}

async function enqueue(operation) {
  const queue = await getQueue();
  const item = operation.item || {};
  const key = item.site && item.externalId ? item.site + ':' + item.externalId : null;

  if (key) {
    const same = queue.filter(
      (op) => op.item && op.item.site + ':' + op.item.externalId === key,
    );
    if (same.length > 0) {
      for (const op of same) queue.splice(queue.indexOf(op), 1);
      if (operation.type === 'seen' && same.some((op) => op.type === 'put')) return;
      if (operation.type === 'put') {
        const firstPut = same.find((op) => op.type === 'put');
        operation.baseUpdatedAt = firstPut ? firstPut.baseUpdatedAt : null;
      }
    }
  }

  queue.push({
    ...operation,
    opId: crypto.randomUUID(),
    attempts: 0,
    nextAt: Date.now(),
  });
  await setQueue(queue);
}

async function ensureAlarm() {
  const alarm = await chrome.alarms.get(ALARM);
  if (!alarm) {
    chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  }
}

let queueRunning = false;

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    await processQueueInner();
  } finally {
    queueRunning = false;
  }
}

async function processQueueInner() {
  const settings = await getSettings();
  if (!isConfigured(settings)) return;

  const queue = await getQueue();
  if (queue.length === 0) return;

  const now = Date.now();
  const remaining = [];

  for (const operation of queue) {
    if ((operation.nextAt || 0) > now) {
      remaining.push(operation);
      continue;
    }

    try {
      if (operation.type === 'seen') {
        const data = await apiRequest('/listings/seen', {
          method: 'POST',
          settings,
          author: settings.nickname,
          body: {
            site: operation.item.site,
            external_id: operation.item.externalId,
            url: operation.item.url,
            title: operation.item.title || null,
          },
        });
        await putCache(data.listing);
      } else {
        await flushPut(operation, settings);
      }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;

      if (error.status === 409) {
        if (error.listing) await putCache(error.listing);
        continue;
      }
      if (error.status > 0 && error.status < 500) {
        continue;
      }

      operation.attempts = (operation.attempts || 0) + 1;
      const delay = Math.min(300_000, 10_000 * Math.pow(2, operation.attempts - 1));
      operation.nextAt = now + delay;
      remaining.push(operation);
    }
  }

  await setQueue(remaining);
}

async function flushPut(operation, settings) {
  let item = operation.item;

  const request = (baseUpdatedAt) =>
    apiRequest(
      '/listings/' + encodeURIComponent(item.site) + '/' + encodeURIComponent(item.externalId),
      {
        method: 'PUT',
        settings,
        author: settings.nickname,
        body: {
          url: item.url,
          title: item.title || null,
          status: operation.status,
          comment: operation.comment || null,
          base_updated_at: baseUpdatedAt,
        },
      },
    );

  let listing;
  try {
    listing = await request(operation.baseUpdatedAt || null);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;

    if (error.status === 404 && operation.baseUpdatedAt) {
      listing = await request(null);
    } else if (error.status === 409 && error.listing) {
      await putCache(error.listing);
      item = {
        site: error.listing.site,
        externalId: error.listing.external_id,
        url: error.listing.url,
        title: error.listing.title,
      };
      listing = await request(error.listing.updated_at);
    } else {
      throw error;
    }
  }
  await putCache(listing);
}

async function exportListings(message) {
  const settings = await getSettings();
  if (!isConfigured(settings)) {
    return { ok: false, error: 'not_configured', message: 'Расширение не настроено' };
  }

  const params = new URLSearchParams();
  const statuses = Array.isArray(message.statuses)
    ? message.statuses.filter((status) => typeof status === 'string' && status)
    : [];
  if (statuses.length > 0) params.set('status', statuses.join(','));
  if (message.site) params.set('site', message.site);
  const format = message.format === 'json' ? 'json' : 'csv';
  params.set('format', format);

  try {
    const data = await apiRequest('/listings/export?' + params.toString(), {
      settings,
      raw: true,
    });
    const content =
      format === 'csv' && !data.text.startsWith('\uFEFF')
        ? '\uFEFF' + data.text
        : data.text;
    return {
      ok: true,
      format,
      content,
      contentType: data.contentType,
      count: Number.isFinite(data.count) ? data.count : null,
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, error: error.code, message: error.message };
  }
}

async function testConnection(override) {  const settings = override && override.apiBaseUrl
    ? {
        apiBaseUrl: String(override.apiBaseUrl).replace(/\/+$/, ''),
        token: override.token,
        nickname: override.nickname || 'test',
      }
    : await getSettings();

  try {
    const data = await apiRequest('/health', { settings });
    return { ok: true, data };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, error: error.code, message: error.message, status: error.status };
  }
}
